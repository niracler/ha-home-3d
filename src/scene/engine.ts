import * as THREE from 'three';
import CameraControls from 'camera-controls';
import type { Home3DCardConfig, HomeAssistant, SelectedItemRef } from '../types';
import {
  buildDollhouseScene,
  disposeObject3D,
  type BuiltSceneHandles,
  type WallCutawayHandle,
} from './builder';
import { computeAtmosphere, SceneLighting, type AtmosphereMode, type AtmosphereState } from './lighting';
import {
  getEntityTempUnit,
  isEntityAvailable,
  normalizeTempToCelsius,
  parseFiniteNumber,
} from '../state/entity-state';

let cameraControlsInstalled = false;
function ensureCameraControlsInstalled(): void {
  if (cameraControlsInstalled) return;
  CameraControls.install({
    THREE: {
      Vector2: THREE.Vector2,
      Vector3: THREE.Vector3,
      Vector4: THREE.Vector4,
      Quaternion: THREE.Quaternion,
      Matrix4: THREE.Matrix4,
      Spherical: THREE.Spherical,
      Box3: THREE.Box3,
      Sphere: THREE.Sphere,
      Raycaster: THREE.Raycaster,
      MathUtils: THREE.MathUtils,
      PerspectiveCamera: THREE.PerspectiveCamera,
      OrthographicCamera: THREE.OrthographicCamera,
    },
  });
  cameraControlsInstalled = true;
}

export type ViewMode = '3d' | '2d';
export type NavKey = 'w' | 'a' | 's' | 'd' | 'q' | 'e';

export type InteractiveRef =
  | { category: 'furniture'; id: string }
  | { category: 'device'; id: string }
  | { category: 'sprite'; id: string }
  | { category: 'door_poster'; id: string };

export interface HoverItemInfo {
  ref: InteractiveRef;
  /** Container-local coordinates in px relative to the stage element */
  x: number;
  y: number;
}

export interface EngineCallbacks {
  onDeviceTap?: (deviceId: string, x: number, y: number) => void;
  onSpriteTap?: (spriteId: string, x: number, y: number) => void;
  onFurnitureTap?: (furnitureId: string, x: number, y: number) => void;
  onDoorPosterTap?: (posterId: string, x: number, y: number) => void;
  onEmptyTap?: () => void;
  onCameraMove?: () => void;
  onCameraMovedChange?: (moved: boolean) => void;
  onInteractionEnd?: () => void;
  onHoverItem?: (hover: HoverItemInfo | null) => void;
  onViewModeSync?: (mode: ViewMode) => void;
  onRoomSync?: (roomId: string | null) => void;
  onSelectEditItem?: (ref: SelectedItemRef | null) => void;
  onDragMove?: (ref: SelectedItemRef, x: number, z: number) => void;
  onDragCommit?: (ref: SelectedItemRef, fromX: number, fromZ: number, toX: number, toZ: number) => void;
  onDragCancel?: (ref: SelectedItemRef, x: number, z: number) => void;
  onAtmosphereChange?: (atmo: AtmosphereState) => void;
}

export interface EnginePerfStats {
  drawCalls: number;
  triangles: number;
  shadowCasters: number;
  pointLights: number;
  visiblePointLights: number;
  pixelRatio: number;
  idlePixelRatio: number;
  alpha: boolean;
  touchDevice: boolean;
  shadowMapSize: number;
  rafActive: boolean;
}

function detectTouchDevice(): boolean {
  if (typeof window === 'undefined') return false;
  const coarse = typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches;
  const multiTouchApple =
    typeof navigator !== 'undefined' &&
    navigator.maxTouchPoints > 1 &&
    /iPad|iPhone|Macintosh/.test(navigator.userAgent);
  return coarse || multiTouchApple;
}

function prefersReducedMotion(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

/** Critically-damped spring (Game Programming Gems 4 / Apple & camera-controls smoothDamp): C1-continuous, zero overshoot. */
function smoothDampScalar(
  current: number,
  target: number,
  velocity: number,
  smoothTime: number,
  dt: number,
): { value: number; velocity: number } {
  const st = Math.max(0.0001, smoothTime);
  const omega = 2 / st;
  const x = omega * dt;
  const exp = 1 / (1 + x + 0.48 * x * x + 0.235 * x * x * x);
  const change = current - target;
  const temp = (velocity + omega * change) * dt;
  let nextVel = (velocity - omega * temp) * exp;
  let nextVal = target + (change + temp) * exp;
  // Prevent tiny asymptotic overshooting around target
  if ((target - current > 0) === (nextVal > target)) {
    nextVal = target;
    nextVel = 0;
  }
  return { value: nextVal, velocity: nextVel };
}

const INTERACTIVE_SMOOTH_3D = 0.14;
const INTERACTIVE_SMOOTH_2D = 0.12;
/** Velvety critically-damped wall cutaway spring matched 1:1 with camera glide (~1.1s calm travel, zero flash). */
const WALL_CUTAWAY_SMOOTH_TIME = 0.36;
/** Polar angle thresholds (rad from vertical): high ~74° Overview keeps ALL walls standing; tilting below ~57° activates outer-wall cutaway. */
const OUTER_CUTAWAY_POLAR_ENTER = 0.58;
const OUTER_CUTAWAY_POLAR_EXIT = 0.44;

const TOUCH_INTERACTION_DPR = 1.15;
const DPR_RESTORE_DELAY_MS = 180;

const FLOOR_PAN_Y = 0.25;
const CLOSEUP_TARGET_Y = 0.78;
const OVERVIEW_FOV = 26;
const CLOSEUP_FOV = 34;
const MIN_POLAR_3D = 0.18;
const MAX_POLAR_3D = 1.42;

const ORTHO_BASE_FRUSTUM = 5.4;
const ORTHO_HEIGHT = 18;
const ORTHO_MIN_ZOOM = 0.45;
const ORTHO_MAX_ZOOM = 4.2;

export class DollhouseEngine {
  private readonly container: HTMLElement;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly lighting: SceneLighting;
  private readonly perspCamera: THREE.PerspectiveCamera;
  private readonly orthoCamera: THREE.OrthographicCamera;
  private activeCamera: THREE.Camera;
  private readonly perspControls: CameraControls;
  private readonly orthoControls: CameraControls;
  private readonly raycaster = new THREE.Raycaster();
  private readonly floorPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  private readonly pointer = new THREE.Vector2();
  private readonly clock = new THREE.Clock();

  private handles: BuiltSceneHandles | null = null;
  private solidWallMeshes: THREE.Object3D[] = [];
  private readonly upperWallMeshToHandle = new Map<THREE.Object3D, WallCutawayHandle>();
  private readonly clippedInteractiveToWall = new Map<THREE.Object3D, WallCutawayHandle>();
  private readonly wallShadowCasters = new Map<string, THREE.Mesh[]>();
  private readonly wallShadowOn = new Map<string, boolean>();
  private readonly wallCutawayTargetLow = new Set<string>();
  private readonly wallCutawayVel = new Map<string, number>();
  private readonly tmpSpherical = new THREE.Spherical();
  private outerCutawayPitchActive = false;
  private glideSmoothUntil = 0;
  private config: Home3DCardConfig | null = null;
  private hass: HomeAssistant | undefined;
  private callbacks: EngineCallbacks;

  private viewMode: ViewMode = '3d';
  private currentRoomId: string | null = null;
  private isDrawerOpen = false;
  private editMode = false;
  private readOnly = false;
  private interactiveEnabled = true;
  private snapToGrid = true;
  private preventWallClip = true;
  private manualHour: number | null = null;
  private rainOverride: boolean | null = null;
  private heatmapEnabled = false;
  private currentAtmo: AtmosphereState = computeAtmosphere(12);
  private lastAtmoSignature = '';
  private lastStageBgCenter = '';
  private lastStageBgEdge = '';
  private selectedRef: SelectedItemRef | null = null;
  private hoveredRef: InteractiveRef | null = null;
  private forcedHighlightRef: InteractiveRef | null = null;
  private hasInitialEase = false;
  private elapsedSec = 0;

  // Short-lived Q-elastic item bounce animations (e.g. tapping BLÅHAJ sharks)
  private readonly activeBounces = new Map<
    string,
    {
      startMs: number;
      baseY: number;
      baseRotY: number;
      baseScaleX: number;
      baseScaleY: number;
      baseScaleZ: number;
    }
  >();

  private gridHelper: THREE.GridHelper | null = null;
  private selectionRing: THREE.Mesh | null = null;
  private hoverReticle: THREE.Group | null = null;
  private hoverFillMat: THREE.MeshBasicMaterial | null = null;
  private hoverEdgeMat: THREE.MeshBasicMaterial | null = null;
  private hoverTargetOpacity = 0;
  private hoverCurrentOpacity = 0;
  private readonly tmpBox = new THREE.Box3();
  private readonly tmpItemBox = new THREE.Box3();
  private readonly tmpBoxCenter = new THREE.Vector3();
  private readonly tmpBoxSize = new THREE.Vector3();
  private readonly tmpProj = new THREE.Vector3();
  private readonly tmpVec = new THREE.Vector3();
  private readonly tmpVec2 = new THREE.Vector3();
  private envRenderTarget: THREE.WebGLRenderTarget | null = null;
  private tracePlane: THREE.Mesh | null = null;
  private traceTexture: THREE.Texture | null = null;
  private traceVisible = false;
  private traceLoader = new THREE.TextureLoader();

  // Camera controls & keyboard navigation state
  private controlsDragging = false;
  private controlsTransitioning = false;
  private panModifierActive = false;
  private readonly heldNavKeys = new Set<NavKey>();
  private drawerOffsetPx = 0;
  private drawerTargetOffsetPx = 0;

  // Pointer tracking for clean tap-vs-drag gating & edit-mode select-then-drag
  private readonly activePointers = new Set<number>();
  private pointerDownPos = { x: 0, y: 0 };
  private pointerDownTime = 0;
  private wasMultiTouch = false;
  private pendingEditDragRef: SelectedItemRef | null = null;
  private draggingRef: SelectedItemRef | null = null;
  private dragPointerId: number | null = null;
  private dragStartPos = { x: 0, z: 0 };
  private dragOffset = new THREE.Vector3();
  private dragActuallyMoved = false;

  // Hover throttle & on-demand rendering
  private lastHoverCheckMs = 0;
  private rafId = 0;
  private needsRender = true;
  private continuousFramesUntil = 0;
  private clockTimer: number | null = null;
  private resizeObserver: ResizeObserver;
  private disposed = false;

  // Adaptive resolution + blur bypass + interaction status for HUD coalescing
  private readonly isTouchDevice: boolean;
  private readonly idlePixelRatio: number;
  private dprRestoreTimer: number | null = null;
  private interactingFlag = false;
  private readonly interactionClassTarget: HTMLElement;

  constructor(container: HTMLElement, callbacks: EngineCallbacks) {
    ensureCameraControlsInstalled();

    this.container = container;
    this.callbacks = callbacks;
    this.interactionClassTarget = container.closest('.root') ?? container.parentElement ?? container;

    this.isTouchDevice = detectTouchDevice();
    const dpr = window.devicePixelRatio || 1;
    this.idlePixelRatio = Math.min(dpr, 2);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#d4dbdf');

    // Opaque WebGL2 context avoids iOS CoreAnimation alpha-compositing readback under frosted overlays
    const canvas = document.createElement('canvas');
    const opaqueContext = canvas.getContext('webgl2', {
      alpha: false,
      antialias: true,
      depth: true,
      stencil: false,
      premultipliedAlpha: true,
      preserveDrawingBuffer: false,
      powerPreference: 'high-performance',
    });
    this.renderer = opaqueContext
      ? new THREE.WebGLRenderer({ canvas, context: opaqueContext, antialias: true })
      : new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'high-performance' });
    this.renderer.setClearColor('#d4dbdf', 1);
    this.renderer.setPixelRatio(this.idlePixelRatio);
    this.renderer.localClippingEnabled = true;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.shadowMap.needsUpdate = true;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.96;
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.renderer.domElement.style.touchAction = 'none';
    this.renderer.domElement.className = 'stage-canvas';
    this.renderer.domElement.tabIndex = 0;
    this.renderer.domElement.setAttribute('aria-label', '3D 居家模型交互画布');
    this.container.appendChild(this.renderer.domElement);

    this.envRenderTarget = this.createStudioEnvironment();
    this.scene.environment = this.envRenderTarget.texture;
    this.scene.environmentIntensity = 0.25;

    this.lighting = new SceneLighting(this.scene);

    const w = Math.max(1, container.clientWidth);
    const h = Math.max(1, container.clientHeight);
    this.perspCamera = new THREE.PerspectiveCamera(OVERVIEW_FOV, w / h, 0.05, 140);
    this.perspCamera.position.set(13, 13.8, 15);

    const aspect = w / h;
    this.orthoCamera = new THREE.OrthographicCamera(
      -ORTHO_BASE_FRUSTUM * aspect,
      ORTHO_BASE_FRUSTUM * aspect,
      ORTHO_BASE_FRUSTUM,
      -ORTHO_BASE_FRUSTUM,
      0.1,
      60,
    );
    this.orthoCamera.up.set(0, 1, 0);
    this.orthoCamera.position.set(3.6, ORTHO_HEIGHT, 4.2001);
    this.orthoCamera.lookAt(3.6, 0, 4.2);

    this.activeCamera = this.perspCamera;

    // Bind capture-phase pointerdown BEFORE camera-controls attaches so edit-mode select-then-drag
    // cleanly preempts camera controls on the already-selected item without fighting!
    this.setupEditorHelpers();
    this.bindEvents();

    const el = this.renderer.domElement;

    // 3D Sketchfab / Classic Showcase CameraControls
    this.perspControls = new CameraControls(this.perspCamera, el);
    this.perspControls.dollyToCursor = true;
    this.perspControls.smoothTime = 0.14;
    this.perspControls.draggingSmoothTime = 0.06;
    this.perspControls.minPolarAngle = MIN_POLAR_3D;
    this.perspControls.maxPolarAngle = MAX_POLAR_3D;
    this.perspControls.minDistance = 1.45;
    this.perspControls.maxDistance = 42;
    this.perspControls.dollySpeed = 0.72;
    this.perspControls.truckSpeed = 1.6;
    this.perspControls.boundaryEnclosesCamera = false;
    this.perspControls.boundaryFriction = 0;
    this.perspControls.restThreshold = 0.01;
    this.perspControls.mouseButtons.left = CameraControls.ACTION.ROTATE;
    this.perspControls.mouseButtons.right = CameraControls.ACTION.TRUCK;
    this.perspControls.mouseButtons.middle = CameraControls.ACTION.TRUCK;
    this.perspControls.mouseButtons.wheel = CameraControls.ACTION.DOLLY;
    this.perspControls.touches.one = CameraControls.ACTION.TOUCH_ROTATE;
    this.perspControls.touches.two = CameraControls.ACTION.TOUCH_DOLLY_TRUCK;
    this.perspControls.touches.three = CameraControls.ACTION.TOUCH_TRUCK;
    void this.perspControls.setLookAt(13, 13.8, 15, 3.6, FLOOR_PAN_Y, 4.2, false);
    this.perspControls.update(0);

    // 2D Top-Down Orthographic CameraControls (locked North -Z UP, flat 0° tilt)
    this.orthoControls = new CameraControls(this.orthoCamera, el);
    this.orthoControls.enabled = false;
    this.orthoControls.dollyToCursor = true;
    this.orthoControls.smoothTime = 0.12;
    this.orthoControls.draggingSmoothTime = 0.05;
    this.orthoControls.minZoom = ORTHO_MIN_ZOOM;
    this.orthoControls.maxZoom = ORTHO_MAX_ZOOM;
    this.orthoControls.minPolarAngle = 0;
    this.orthoControls.maxPolarAngle = 0;
    this.orthoControls.minAzimuthAngle = 0;
    this.orthoControls.maxAzimuthAngle = 0;
    this.orthoControls.truckSpeed = 1.0;
    this.orthoControls.boundaryEnclosesCamera = false;
    this.orthoControls.boundaryFriction = 0;
    this.orthoControls.restThreshold = 0.01;
    this.orthoControls.mouseButtons.left = CameraControls.ACTION.TRUCK;
    this.orthoControls.mouseButtons.right = CameraControls.ACTION.TRUCK;
    this.orthoControls.mouseButtons.middle = CameraControls.ACTION.TRUCK;
    this.orthoControls.mouseButtons.wheel = CameraControls.ACTION.ZOOM;
    this.orthoControls.touches.one = CameraControls.ACTION.TOUCH_TRUCK;
    this.orthoControls.touches.two = CameraControls.ACTION.TOUCH_ZOOM_TRUCK;
    this.orthoControls.touches.three = CameraControls.ACTION.TOUCH_TRUCK;
    void this.orthoControls.setLookAt(3.6, ORTHO_HEIGHT, 4.2001, 3.6, 0, 4.2, false);
    this.orthoControls.update(0);

    this.bindControlEvents(this.perspControls);
    this.bindControlEvents(this.orthoControls);

    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(this.container);
    this.handleResize();
    this.clockTimer = window.setInterval(() => {
      if (!document.hidden && this.manualHour === null) {
        this.refreshAtmosphere();
      }
    }, 30_000);
    this.requestRender(600);
    requestAnimationFrame(() => {
      if (!this.disposed) {
        this.renderer.domElement.classList.add('revealed');
      }
    });
  }

  private get activeControls(): CameraControls {
    return this.viewMode === '2d' ? this.orthoControls : this.perspControls;
  }

  get controls(): CameraControls {
    return this.activeControls;
  }

  private customCameraMoved = false;
  private preNudgePose: { pos: THREE.Vector3; target: THREE.Vector3 } | null = null;
  private controlStartPos = new THREE.Vector3();
  private controlStartTarget = new THREE.Vector3();
  private controlStartZoom = 1;
  private controlMovedPastThreshold = false;
  private roomFocusTransitionUntil = 0;

  private setCustomCameraMoved(moved: boolean): void {
    if (this.customCameraMoved === moved) return;
    this.customCameraMoved = moved;
    this.callbacks.onCameraMovedChange?.(moved);
  }

  private beginCameraGlide(smoothTime = 0.32, holdMs = 950): void {
    if (prefersReducedMotion()) return;
    this.perspControls.smoothTime = smoothTime;
    this.orthoControls.smoothTime = Math.min(0.24, smoothTime);
    this.glideSmoothUntil = Math.max(this.glideSmoothUntil, performance.now() + holdMs);
  }

  private restoreInteractiveSmooth(): void {
    this.glideSmoothUntil = 0;
    if (this.perspControls.smoothTime !== INTERACTIVE_SMOOTH_3D) {
      this.perspControls.smoothTime = INTERACTIVE_SMOOTH_3D;
    }
    if (this.orthoControls.smoothTime !== INTERACTIVE_SMOOTH_2D) {
      this.orthoControls.smoothTime = INTERACTIVE_SMOOTH_2D;
    }
  }

  private bindControlEvents(ctrl: CameraControls): void {
    ctrl.addEventListener('controlstart', () => {
      if (ctrl !== this.activeControls) return;
      this.restoreInteractiveSmooth();
      this.controlsDragging = true;
      this.controlMovedPastThreshold = false;
      ctrl.getPosition(this.controlStartPos, false);
      ctrl.getTarget(this.controlStartTarget, false);
      this.controlStartZoom = this.viewMode === '2d' ? this.orthoCamera.zoom : this.perspControls.distance;
      this.beginInteraction();
      this.clearHover();
      this.requestRender();
    });
    ctrl.addEventListener('control', () => {
      if (ctrl !== this.activeControls) return;
      this.clearHover();
      if (!this.controlMovedPastThreshold) {
        const curPos = ctrl.getPosition(this.tmpVec, false);
        const curTarget = ctrl.getTarget(this.tmpVec2, false);
        const curZoom = this.viewMode === '2d' ? this.orthoCamera.zoom : this.perspControls.distance;
        const moved =
          curPos.distanceTo(this.controlStartPos) > 0.08 ||
          curTarget.distanceTo(this.controlStartTarget) > 0.05 ||
          Math.abs(curZoom - this.controlStartZoom) > 0.04;
        if (moved) {
          this.controlMovedPastThreshold = true;
          this.preNudgePose = null;
          this.setCustomCameraMoved(true);
          this.callbacks.onCameraMove?.();
        }
      } else {
        this.callbacks.onCameraMove?.();
      }
      this.requestRender();
    });
    ctrl.addEventListener('controlend', () => {
      if (ctrl !== this.activeControls) return;
      this.controlsDragging = false;
      this.controlMovedPastThreshold = false;
      this.scheduleInteractionSettle();
      this.requestRender();
    });
    ctrl.addEventListener('transitionstart', () => {
      if (ctrl !== this.activeControls) return;
      this.controlsTransitioning = true;
      this.clearHover();
      this.requestRender();
    });
    ctrl.addEventListener('rest', () => {
      if (ctrl !== this.activeControls) return;
      this.controlsTransitioning = false;
      this.scheduleInteractionSettle();
    });
  }

  private syncControlsEnabled(): void {
    const allow = this.interactiveEnabled && !this.draggingRef && !this.pendingEditDragRef;
    this.perspControls.enabled = allow && this.viewMode === '3d';
    this.orthoControls.enabled = allow && this.viewMode === '2d';
    // camera-controls mutates domElement.style.touchAction when `.enabled` toggles;
    // keep vertical mobile scroll free whenever interactive canvas capture is paused.
    this.renderer.domElement.style.touchAction = this.interactiveEnabled ? 'none' : 'pan-y';
  }

  private createStudioEnvironment(): THREE.WebGLRenderTarget {
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    pmrem.compileEquirectangularShader();

    const envScene = new THREE.Scene();
    envScene.background = new THREE.Color('#dad5cc');

    const topPanel = new THREE.Mesh(
      new THREE.PlaneGeometry(14, 14),
      new THREE.MeshBasicMaterial({ color: '#fbfaf6', side: THREE.DoubleSide }),
    );
    topPanel.position.set(0, 7, 0);
    topPanel.rotation.x = Math.PI / 2;
    envScene.add(topPanel);

    const warmSoftbox = new THREE.Mesh(
      new THREE.PlaneGeometry(10, 6),
      new THREE.MeshBasicMaterial({ color: '#fff6ea', side: THREE.DoubleSide }),
    );
    warmSoftbox.position.set(7, 3.5, 5);
    warmSoftbox.lookAt(0, 0, 0);
    envScene.add(warmSoftbox);

    const coolSoftbox = new THREE.Mesh(
      new THREE.PlaneGeometry(10, 6),
      new THREE.MeshBasicMaterial({ color: '#e5eef6', side: THREE.DoubleSide }),
    );
    coolSoftbox.position.set(-7, 4, -5);
    coolSoftbox.lookAt(0, 0, 0);
    envScene.add(coolSoftbox);

    const neutralFloor = new THREE.Mesh(
      new THREE.PlaneGeometry(18, 18),
      new THREE.MeshBasicMaterial({ color: '#c1bab0', side: THREE.DoubleSide }),
    );
    neutralFloor.position.set(0, -4, 0);
    neutralFloor.rotation.x = -Math.PI / 2;
    envScene.add(neutralFloor);

    const rt = pmrem.fromScene(envScene, 0.04);
    disposeObject3D(envScene);
    pmrem.dispose();
    return rt;
  }

  private setupEditorHelpers(): void {
    this.gridHelper = new THREE.GridHelper(16, 32, '#a3998b', '#cfc7b9');
    this.gridHelper.position.set(4, 0.006, 4);
    this.gridHelper.visible = false;
    this.scene.add(this.gridHelper);

    const ringGeo = new THREE.RingGeometry(0.28, 0.35, 32);
    ringGeo.rotateX(-Math.PI / 2);
    const ringMat = new THREE.MeshBasicMaterial({
      color: '#d96333',
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.9,
    });
    this.selectionRing = new THREE.Mesh(ringGeo, ringMat);
    this.selectionRing.position.set(0, 0.03, 0);
    this.selectionRing.visible = false;
    this.scene.add(this.selectionRing);

    this.hoverReticle = new THREE.Group();
    this.hoverReticle.visible = false;
    this.hoverFillMat = new THREE.MeshBasicMaterial({
      color: '#d97548',
      transparent: true,
      opacity: 0,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const fillGeo = new THREE.PlaneGeometry(1, 1);
    fillGeo.rotateX(-Math.PI / 2);
    const fillMesh = new THREE.Mesh(fillGeo, this.hoverFillMat);
    fillMesh.renderOrder = 3;
    this.hoverReticle.add(fillMesh);

    this.hoverEdgeMat = new THREE.MeshBasicMaterial({
      color: '#d97548',
      transparent: true,
      opacity: 0,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const corners: Array<[number, number]> = [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ];
    for (const [sx, sz] of corners) {
      const hBar = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), this.hoverEdgeMat);
      hBar.name = `corner_h_${sx}_${sz}`;
      hBar.userData = { sx, sz, axis: 'x' };
      hBar.renderOrder = 4;
      this.hoverReticle.add(hBar);

      const vBar = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), this.hoverEdgeMat);
      vBar.name = `corner_v_${sx}_${sz}`;
      vBar.userData = { sx, sz, axis: 'z' };
      vBar.renderOrder = 4;
      this.hoverReticle.add(vBar);
    }
    this.scene.add(this.hoverReticle);
  }

  private bindEvents(): void {
    const el = this.renderer.domElement;
    el.addEventListener('pointerdown', this.onPointerDown, true);
    el.addEventListener('pointermove', this.onPointerMove);
    el.addEventListener('pointerup', this.onPointerUp);
    el.addEventListener('pointercancel', this.onPointerCancel);
    el.addEventListener('pointerleave', this.onPointerLeave);
    el.addEventListener('wheel', this.onCanvasWheelWake, { passive: true });
    el.addEventListener('dblclick', this.onDoubleClick);
    window.addEventListener('pointerup', this.onWindowPointerEnd);
    window.addEventListener('pointercancel', this.onWindowPointerEnd);
    document.addEventListener('visibilitychange', this.onVisibilityChange);
  }

  private onCanvasWheelWake = (): void => {
    if (!this.interactiveEnabled) return;
    this.restoreInteractiveSmooth();
    this.clearHover();
    this.beginInteraction();
    this.callbacks.onCameraMove?.();
    this.requestRender();
  };

  private onVisibilityChange = (): void => {
    if (document.hidden) {
      this.clearHeldNavKeys();
      this.setPanModifierActive(false);
      if (this.rafId) {
        cancelAnimationFrame(this.rafId);
        this.rafId = 0;
      }
      return;
    }
    this.clock.getDelta();
    this.requestRender(400);
  };

  /** Returns true while the user is actively touching/gesturing or a camera transition is running. */
  isInteracting(): boolean {
    return (
      this.interactingFlag ||
      this.controlsDragging ||
      this.controlsTransitioning ||
      this.activePointers.size > 0 ||
      this.draggingRef !== null ||
      this.heldNavKeys.size > 0
    );
  }

  /** Wake on-demand render loop; optionally keep continuous frames for `holdMs`. */
  requestRender(holdMs = 0): void {
    if (this.disposed) return;
    this.needsRender = true;
    if (holdMs > 0) {
      this.continuousFramesUntil = Math.max(this.continuousFramesUntil, performance.now() + holdMs);
    }
    if (!document.hidden && !this.rafId) {
      this.clock.getDelta();
      this.rafId = requestAnimationFrame(this.animate);
    }
  }

  /** Enters active interaction state: drops to 1.15x DPR & pauses backdrop-filter on touch devices, and pauses non-urgent HUD DOM ticks. */
  private beginInteraction(): void {
    if (this.disposed) return;
    this.interactingFlag = true;
    if (this.isTouchDevice) {
      this.interactionClassTarget.classList.add('is-interacting');
      if (this.interactionClassTarget !== this.container) {
        this.container.classList.add('is-interacting');
      }
      const targetDpr = Math.min(this.idlePixelRatio, TOUCH_INTERACTION_DPR);
      if (this.renderer.getPixelRatio() !== targetDpr) {
        this.renderer.setPixelRatio(targetDpr);
      }
    }
    this.scheduleInteractionSettle();
  }

  private endInteractionVisuals(): void {
    this.interactingFlag = false;
    this.interactionClassTarget.classList.remove('is-interacting');
    if (this.interactionClassTarget !== this.container) {
      this.container.classList.remove('is-interacting');
    }
  }

  private scheduleInteractionSettle(): void {
    if (this.disposed) return;
    if (this.dprRestoreTimer !== null) {
      clearTimeout(this.dprRestoreTimer);
    }
    this.dprRestoreTimer = window.setTimeout(() => {
      this.dprRestoreTimer = null;
      if (this.disposed) return;
      const stillActive =
        this.controlsDragging ||
        this.activePointers.size > 0 ||
        this.draggingRef !== null ||
        this.heldNavKeys.size > 0;
      if (stillActive) {
        this.scheduleInteractionSettle();
        return;
      }
      this.endInteractionVisuals();
      if (this.isTouchDevice && this.renderer.getPixelRatio() !== this.idlePixelRatio) {
        this.renderer.setPixelRatio(this.idlePixelRatio);
        this.requestRender();
      }
      this.callbacks.onInteractionEnd?.();
    }, DPR_RESTORE_DELAY_MS);
  }

  /** Read-only performance telemetry for automated benchmarks. Values reflect the most recent frame. */
  getPerfStats(): EnginePerfStats {
    let shadowCasters = 0;
    let pointLights = 0;
    let visiblePointLights = 0;
    this.scene.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh && obj.castShadow) shadowCasters++;
      if ((obj as THREE.PointLight).isPointLight) {
        pointLights++;
        let vis = true;
        let cur: THREE.Object3D | null = obj;
        while (cur) {
          if (!cur.visible) {
            vis = false;
            break;
          }
          cur = cur.parent;
        }
        if (vis) visiblePointLights++;
      }
    });
    return {
      drawCalls: this.renderer.info.render.calls,
      triangles: this.renderer.info.render.triangles,
      shadowCasters,
      pointLights,
      visiblePointLights,
      pixelRatio: this.renderer.getPixelRatio(),
      idlePixelRatio: this.idlePixelRatio,
      alpha: this.renderer.getContextAttributes()?.alpha ?? false,
      touchDevice: this.isTouchDevice,
      shadowMapSize: this.lighting.sunLight.shadow.mapSize.x,
      rafActive: this.rafId !== 0,
    };
  }

  private invalidateShadows(): void {
    this.renderer.shadowMap.needsUpdate = true;
    this.requestRender();
  }

  /** Enables or pauses canvas gesture interception (used by blog embeds so page scroll isn't hijacked). */
  setInteractive(enabled: boolean): void {
    this.interactiveEnabled = enabled;
    this.syncControlsEnabled();
    this.renderer.domElement.style.touchAction = enabled ? 'none' : 'pan-y';
    if (!enabled) {
      this.clearHover();
      this.clearHeldNavKeys();
      this.setPanModifierActive(false);
      this.perspControls.cancel();
      this.orthoControls.cancel();
    }
  }

  /** Momentary Pan Modifier (holding Space or Shift swaps 3D left-drag from ROTATE to TRUCK). */
  setPanModifierActive(active: boolean): void {
    const next = Boolean(active) && this.interactiveEnabled && this.viewMode === '3d' && !this.editMode;
    this.panModifierActive = next;
    this.perspControls.mouseButtons.left = next
      ? CameraControls.ACTION.TRUCK
      : CameraControls.ACTION.ROTATE;
    if (!this.editMode) {
      this.renderer.domElement.style.cursor = next ? 'grab' : 'default';
    }
  }

  /** Marks a continuous keyboard navigation key (`w/a/s/d/q/e`) held or released. */
  setNavKeyHeld(key: NavKey, held: boolean): void {
    if (held) {
      if (!this.interactiveEnabled) return;
      this.heldNavKeys.add(key);
      this.clearHover();
      this.beginInteraction();
      this.setCustomCameraMoved(true);
      this.callbacks.onCameraMove?.();
      this.requestRender();
    } else {
      this.heldNavKeys.delete(key);
      if (this.heldNavKeys.size === 0) {
        this.scheduleInteractionSettle();
      }
    }
  }

  clearHeldNavKeys(): void {
    if (this.heldNavKeys.size === 0) return;
    this.heldNavKeys.clear();
    this.scheduleInteractionSettle();
  }

  /** Smooth discrete keyboard zoom (`+1` zooms in, `-1` zooms out). */
  zoomByKeyboard(direction: 1 | -1): void {
    if (!this.interactiveEnabled) return;
    const smooth = !prefersReducedMotion();
    this.clearHover();
    this.beginInteraction();
    this.setCustomCameraMoved(true);
    this.callbacks.onCameraMove?.();
    if (this.viewMode === '2d') {
      const step = Math.max(0.24, this.orthoCamera.zoom * 0.28);
      void this.orthoControls.zoom(direction * step, smooth);
      if (!smooth) this.orthoControls.update(0);
    } else {
      const step = Math.max(0.55, this.perspControls.distance * 0.22);
      void this.perspControls.dolly(direction * step, smooth);
      if (!smooth) this.perspControls.update(0);
    }
    this.requestRender(smooth ? 450 : 0);
  }

  /** Computes smooth adaptive FOV (`26°` overview → `34°` close-up) and target height (`0.25m` → `0.78m`). */
  private computeAdaptiveLensForDist(dist: number): { fov: number; targetY: number } {
    const rawT = THREE.MathUtils.clamp((10.5 - dist) / (10.5 - 1.6), 0, 1);
    const smoothT = rawT * rawT * (3 - 2 * rawT);
    return {
      fov: THREE.MathUtils.lerp(OVERVIEW_FOV, CLOSEUP_FOV, smoothT),
      targetY: THREE.MathUtils.lerp(FLOOR_PAN_Y, CLOSEUP_TARGET_Y, smoothT),
    };
  }

  private syncAdaptiveFov(): void {
    if (this.viewMode !== '3d') return;
    const dist = this.perspControls.distance;
    const { fov } = this.computeAdaptiveLensForDist(dist);
    if (Math.abs(fov - this.perspCamera.fov) > 0.04) {
      this.perspCamera.fov = fov;
      this.perspCamera.updateProjectionMatrix();
    }
  }

  setDrawerOpen(open: boolean): void {
    this.isDrawerOpen = open;
    this.recomputeDrawerOffset();
    this.requestRender(450);
  }

  private recomputeDrawerOffset(): void {
    const w = this.container.clientWidth;
    this.drawerTargetOffsetPx = this.isDrawerOpen && w >= 860 && this.viewMode === '3d' ? 148 : 0;
  }

  setConfig(config: Home3DCardConfig, preserveCamera = false): void {
    this.config = config;
    this.readOnly = Boolean(config.readonly);
    if (this.readOnly && this.editMode) {
      this.setEditMode(false);
    }
    if (this.handles) {
      this.scene.remove(this.handles.root);
      disposeObject3D(this.handles.root);
    }
    this.handles = buildDollhouseScene(config, () => {
      if (!this.disposed) this.requestRender();
    });
    this.scene.add(this.handles.root);
    this.solidWallMeshes = this.collectSolidWallMeshes(this.handles.root);

    this.upperWallMeshToHandle.clear();
    this.clippedInteractiveToWall.clear();
    this.wallShadowCasters.clear();
    this.wallShadowOn.clear();
    this.wallCutawayTargetLow.clear();
    this.wallCutawayVel.clear();
    this.outerCutawayPitchActive = false;
    for (const wall of this.handles.wallCutaways) {
      for (const mesh of wall.upperSolidMeshes) {
        this.upperWallMeshToHandle.set(mesh, wall);
      }
      for (const mesh of wall.clippedInteractiveMeshes) {
        this.clippedInteractiveToWall.set(mesh, wall);
      }
      this.wallShadowCasters.set(
        wall.id,
        wall.upperSolidMeshes.filter((m) => m.castShadow),
      );
      this.wallShadowOn.set(wall.id, true);
    }

    // Configure generous horizontal floor boundary + strict vertical Y lock so panning never flies underground/skyward
    const b = this.handles.roomCenterBounds;
    const padX = Math.max(2.5, (b.max.x - b.min.x) * 0.45);
    const padZ = Math.max(2.5, (b.max.z - b.min.z) * 0.45);
    this.perspControls.setBoundary(
      new THREE.Box3(
        new THREE.Vector3(b.min.x - padX, FLOOR_PAN_Y, b.min.z - padZ),
        new THREE.Vector3(b.max.x + padX, CLOSEUP_TARGET_Y + 0.35, b.max.z + padZ),
      ),
    );
    this.orthoControls.setBoundary(
      new THREE.Box3(
        new THREE.Vector3(b.min.x - padX, -0.5, b.min.z - padZ),
        new THREE.Vector3(b.max.x + padX, 0.5, b.max.z + padZ),
      ),
    );

    this.activeBounces.clear();
    this.hoveredRef = null;
    this.forcedHighlightRef = null;
    this.updateHoverReticle();
    this.rebuildTraceUnderlay();
    this.updateSelectionRing();

    if (!preserveCamera) {
      this.currentRoomId = null;
      const targetMode: ViewMode = config.default_mode ?? '3d';
      if (targetMode === '2d') {
        this.setViewMode('2d', false);
      } else {
        this.viewMode = '3d';
        this.activeCamera = this.perspCamera;
        this.syncControlsEnabled();
        this.callbacks.onViewModeSync?.('3d');
        if (!this.hasInitialEase && !prefersReducedMotion()) {
          this.hasInitialEase = true;
          this.focusRoom(null, false);
          const target = this.perspControls.getTarget(new THREE.Vector3(), true);
          const finalPos = this.perspControls.getPosition(new THREE.Vector3(), true);
          const rel = finalPos.clone().sub(target);
          // Subtle refined architectural breath-in from slightly wider overhead angle
          const startRel = rel.clone().multiplyScalar(1.08);
          const cos = Math.cos(-0.06);
          const sin = Math.sin(-0.06);
          const rx = startRel.x * cos - startRel.z * sin;
          const rz = startRel.x * sin + startRel.z * cos;
          void this.perspControls.setLookAt(
            target.x + rx,
            target.y + startRel.y + 0.65,
            target.z + rz,
            target.x,
            target.y,
            target.z,
            false,
          );
          this.perspControls.update(0);
          this.beginCameraGlide(0.36, 1150);
          void this.perspControls.setLookAt(
            finalPos.x,
            finalPos.y,
            finalPos.z,
            target.x,
            target.y,
            target.z,
            true,
          );
        } else {
          this.hasInitialEase = true;
          this.focusRoom(null, false);
        }
      }
    }
    this.updateWallCutaways(0, true);
    this.syncRoomHeatmaps();
    this.refreshAtmosphere();
    this.invalidateShadows();
    this.requestRender(900);
  }

  /**
   * Heyanpo-inspired minimalist exterior-only GPU cutaway with critically-damped architectural spring:
   * - 2D mode or high bird's-eye Overview (`polar < 0.44..0.58 rad`): EVERY wall stands full height.
   * - Programmatic transitions (`focusRoom` / `rotateOrbitQuarter`): previews the destination camera pose at `t = 0`
   *   so all affected outer walls glide smoothly TOGETHER in choreographed unison with the camera crane (~820ms),
   *   instead of waiting mid-flight and flashing down abruptly one by one.
   * - Manual 3D orbit/tilt: uses live camera angle with wide hysteresis and C1-continuous critically-damped spring
   *   (`smoothTime = 0.24s`) so walls glide like a calm architectural model and never blink or chatter.
   * Returns `true` while any outer wall is actively animating.
   */
  private updateWallCutaways(dt: number, instant = false): boolean {
    if (!this.handles || this.handles.wallCutaways.length === 0) return false;

    const is2D = this.viewMode === '2d';
    const useDestinationPose = !is2D && !this.controlsDragging && this.glideSmoothUntil > 0;
    this.perspControls.getSpherical(this.tmpSpherical, useDestinationPose);
    const polarAngle = this.tmpSpherical.phi;

    if (is2D) {
      this.outerCutawayPitchActive = false;
      this.wallCutawayTargetLow.clear();
    } else if (instant || useDestinationPose) {
      this.outerCutawayPitchActive = polarAngle > (OUTER_CUTAWAY_POLAR_ENTER + OUTER_CUTAWAY_POLAR_EXIT) * 0.5;
    } else if (this.outerCutawayPitchActive) {
      if (polarAngle < OUTER_CUTAWAY_POLAR_EXIT) {
        this.outerCutawayPitchActive = false;
      }
    } else if (polarAngle > OUTER_CUTAWAY_POLAR_ENTER) {
      this.outerCutawayPitchActive = true;
    }

    this.perspControls.getPosition(this.tmpVec2, useDestinationPose);
    this.perspControls.getTarget(this.tmpVec, useDestinationPose);
    const horizDx = this.tmpVec2.x - this.tmpVec.x;
    const horizDz = this.tmpVec2.z - this.tmpVec.z;
    const horizDist = Math.hypot(horizDx, horizDz);
    const toCamDirX = horizDist > 1e-4 ? horizDx / horizDist : 0;
    const toCamDirZ = horizDist > 1e-4 ? horizDz / horizDist : 1;

    const snap = instant || prefersReducedMotion();
    let animating = false;
    let shadowDirty = false;

    for (const wall of this.handles.wallCutaways) {
      let targetOpen = 1;
      if (!is2D && this.outerCutawayPitchActive && horizDist > 0.35) {
        const wasLow = this.wallCutawayTargetLow.has(wall.id);
        const dotOut = wall.normalX * toCamDirX + wall.normalZ * toCamDirZ;
        const shouldLower =
          instant || useDestinationPose ? dotOut > 0.16 : wasLow ? dotOut > 0.06 : dotOut > 0.28;
        if (shouldLower) {
          this.wallCutawayTargetLow.add(wall.id);
          targetOpen = 0;
        } else {
          this.wallCutawayTargetLow.delete(wall.id);
        }
      } else {
        this.wallCutawayTargetLow.delete(wall.id);
      }

      const prevOpen = wall.currentOpen;
      if (snap) {
        this.wallCutawayVel.set(wall.id, 0);
        wall.currentOpen = targetOpen;
      } else {
        const curVel = this.wallCutawayVel.get(wall.id) ?? 0;
        if (Math.abs(targetOpen - wall.currentOpen) < 0.0025 && Math.abs(curVel) < 0.01) {
          wall.currentOpen = targetOpen;
          this.wallCutawayVel.set(wall.id, 0);
        } else {
          const next = smoothDampScalar(
            wall.currentOpen,
            targetOpen,
            curVel,
            WALL_CUTAWAY_SMOOTH_TIME,
            Math.max(dt, 1 / 120),
          );
          wall.currentOpen = next.value;
          this.wallCutawayVel.set(wall.id, next.velocity);
          if (Math.abs(targetOpen - next.value) >= 0.0025 || Math.abs(next.velocity) >= 0.01) {
            animating = true;
          } else {
            wall.currentOpen = targetOpen;
            this.wallCutawayVel.set(wall.id, 0);
          }
        }
      }

      const open = wall.currentOpen;
      const openChanged = Math.abs(open - prevOpen) > 1e-4;
      const cutY =
        open <= 0.004
          ? -0.01
          : open >= 0.996
            ? wall.fullHeight + 0.06
            : THREE.MathUtils.lerp(0, wall.fullHeight + 0.06, open);

      wall.clipPlane.constant = cutY;
      wall.upperGroup.scale.y = 1;
      wall.upperGroup.visible = open > 0.005;
      wall.detailGroup.visible = true;
      wall.cutawayCapMesh.visible = cutY <= wall.cutawayHeight + 0.015;

      for (const sp of wall.attachedSprites) {
        const showSp = cutY >= sp.anchorY - 0.02;
        if (sp.obj.visible !== showSp) {
          sp.obj.visible = showSp;
        }
      }

      const shouldCastShadow = open > 0.08;
      const casters = this.wallShadowCasters.get(wall.id);
      if (this.wallShadowOn.get(wall.id) !== shouldCastShadow) {
        this.wallShadowOn.set(wall.id, shouldCastShadow);
        if (casters && casters.length > 0) {
          for (const mesh of casters) {
            mesh.castShadow = shouldCastShadow;
          }
          shadowDirty = true;
        }
      } else if (shouldCastShadow && casters && casters.length > 0 && openChanged) {
        shadowDirty = true;
      }
    }

    if (shadowDirty) {
      this.renderer.shadowMap.needsUpdate = true;
    }
    return animating;
  }

  private collectSolidWallMeshes(root: THREE.Object3D): THREE.Object3D[] {
    const out: THREE.Object3D[] = [];
    for (const child of root.children) {
      if (child.userData?.category !== 'wall') continue;
      child.traverse((node) => {
        if (!(node instanceof THREE.Mesh)) return;
        const mats = Array.isArray(node.material) ? node.material : [node.material];
        const isTransparentGlass = mats.every((m) => m && 'transparent' in m && (m as THREE.Material).transparent);
        if (!isTransparentGlass) {
          out.push(node);
        }
      });
    }
    return out;
  }

  setHass(hass: HomeAssistant | undefined): void {
    this.hass = hass;
    if (this.traceVisible && !this.tracePlane && this.config?.trace_underlay?.camera_entity) {
      this.rebuildTraceUnderlay();
    }
    this.refreshAtmosphere();
    this.syncRoomHeatmaps();
    // Synchronize 3D lamps/emissives/avatar/vacuum immediately in the same JS turn (0ms optimistic reflection!)
    if (this.handles) {
      const sync = this.lighting.syncDevices(
        this.handles,
        this.hass,
        this.currentAtmo,
        this.elapsedSec,
        0.016,
        this.config,
      );
      if (sync.doorsMoved || sync.shadowsMoved) this.renderer.shadowMap.needsUpdate = true;
    }
    this.requestRender(250);
  }

  setViewMode(mode: ViewMode, animate = true): void {
    this.viewMode = mode;
    this.clearHover();
    this.setPanModifierActive(false);
    this.perspControls.cancel();
    this.orthoControls.cancel();

    if (mode === '2d') {
      this.activeCamera = this.orthoCamera;
      this.drawerTargetOffsetPx = 0;
      this.drawerOffsetPx = 0;
      this.perspCamera.clearViewOffset();
      this.perspCamera.updateProjectionMatrix();
      this.syncControlsEnabled();
      this.focusRoom(this.currentRoomId, false);
    } else {
      this.activeCamera = this.perspCamera;
      this.recomputeDrawerOffset();
      this.syncControlsEnabled();
      this.focusRoom(this.currentRoomId, animate);
    }

    this.updateWallCutaways(0, true);
    this.callbacks.onViewModeSync?.(mode);
    this.requestRender(500);
  }

  getViewMode(): ViewMode {
    return this.viewMode;
  }

  setEditMode(enabled: boolean): void {
    const next = this.readOnly ? false : enabled;
    this.editMode = next;
    if (this.gridHelper) {
      this.gridHelper.visible = next;
    }
    if (!next) {
      this.cancelActiveDrag();
      this.pendingEditDragRef = null;
      this.selectedRef = null;
      this.setTraceVisible(false);
    } else {
      this.setPanModifierActive(false);
      this.clearHover();
    }
    this.syncControlsEnabled();
    this.updateSelectionRing();
    this.requestRender();
  }

  setReadOnly(readonly: boolean): void {
    this.readOnly = readonly;
    if (readonly && this.editMode) {
      this.setEditMode(false);
    }
  }

  highlightItem(ref: InteractiveRef | null): void {
    this.forcedHighlightRef = ref;
    this.updateHoverReticle();
    this.requestRender(350);
  }

  setSnapToGrid(snap: boolean): void {
    this.snapToGrid = snap;
  }

  setPreventWallClip(enabled: boolean): void {
    this.preventWallClip = enabled;
  }

  rotateOrbitQuarter(): void {
    if (this.viewMode !== '3d') return;
    const smooth = !prefersReducedMotion();
    this.clearHover();
    this.setCustomCameraMoved(true);
    if (smooth) {
      this.beginInteraction();
      this.beginCameraGlide(0.24, 720);
    }
    void this.perspControls.rotate(Math.PI / 2, 0, smooth);
    if (!smooth) {
      this.perspControls.update(0);
      this.updateWallCutaways(0, true);
    }
    this.requestRender(smooth ? 800 : 0);
  }

  /** Smoothly flies camera to a curated postcard camera preset (triggering room cutaway if preset.room is set). */
  focusPreset(
    preset: {
      id: string;
      name: string;
      target: [number, number, number];
      offset: [number, number, number];
      room?: string;
    },
    animate = true,
  ): void {
    if (!this.config || !this.handles) return;
    this.clearHover();
    if (this.viewMode !== '3d') {
      this.viewMode = '3d';
      this.activeCamera = this.perspCamera;
      this.recomputeDrawerOffset();
      this.syncControlsEnabled();
      this.callbacks.onViewModeSync?.('3d');
    }
    this.currentRoomId = preset.room ?? null;
    this.setCustomCameraMoved(true);
    const shouldAnimate = animate && !prefersReducedMotion();
    if (shouldAnimate) {
      this.beginInteraction();
      this.beginCameraGlide(0.28, 820);
    }

    const target = new THREE.Vector3(preset.target[0], preset.target[1], preset.target[2]);
    const offset = new THREE.Vector3(preset.offset[0], preset.offset[1], preset.offset[2]);
    if (offset.length() < this.perspControls.minDistance) {
      offset.normalize().multiplyScalar(this.perspControls.minDistance);
    }
    const desiredPos = target.clone().add(offset);

    void this.perspControls.setLookAt(
      desiredPos.x,
      desiredPos.y,
      desiredPos.z,
      target.x,
      target.y,
      target.z,
      shouldAnimate,
    );
    if (!shouldAnimate) {
      this.perspControls.update(0);
      this.syncAdaptiveFov();
      this.updateWallCutaways(0, true);
    }
    this.requestRender(shouldAnimate ? 1400 : 0);
  }

  /** Smoothly focuses & zooms onto a specific interactive furniture/device/sprite item (`F` key or double-click). */
  focusItem(ref: InteractiveRef, animate = true): void {
    const obj = this.findObjectForRef(ref);
    if (!obj) return;
    this.computeVisibleBox(obj, this.tmpBox);
    if (this.tmpBox.isEmpty()) return;
    this.tmpBox.getCenter(this.tmpBoxCenter);
    this.tmpBox.getSize(this.tmpBoxSize);

    const shouldAnimate = animate && !prefersReducedMotion();
    this.clearHover();
    this.preNudgePose = null;
    this.setCustomCameraMoved(true);
    if (shouldAnimate) this.beginInteraction();

    if (this.viewMode === '2d') {
      void this.orthoControls.setLookAt(
        this.tmpBoxCenter.x,
        ORTHO_HEIGHT,
        this.tmpBoxCenter.z + 0.0001,
        this.tmpBoxCenter.x,
        0,
        this.tmpBoxCenter.z,
        shouldAnimate,
      );
      void this.orthoControls.zoomTo(Math.min(ORTHO_MAX_ZOOM, Math.max(this.orthoCamera.zoom, 2.2)), shouldAnimate);
      if (!shouldAnimate) this.orthoControls.update(0);
      this.requestRender(shouldAnimate ? 650 : 0);
      return;
    }

    const curPos = this.perspControls.getPosition(this.tmpVec, true);
    const curTarget = this.perspControls.getTarget(this.tmpVec2, true);
    const dir = curPos.sub(curTarget);
    if (dir.lengthSq() < 1e-4) {
      dir.set(1.04, 1.46, 1.1);
    }
    dir.normalize();

    const maxDim = Math.max(this.tmpBoxSize.x, this.tmpBoxSize.y, this.tmpBoxSize.z, 0.3);
    const desiredDist = THREE.MathUtils.clamp(maxDim * 2.4 + 1.35, 2.0, 4.8);
    const ty = THREE.MathUtils.clamp(this.tmpBoxCenter.y, FLOOR_PAN_Y, CLOSEUP_TARGET_Y + 0.25);
    const desiredPos = new THREE.Vector3(this.tmpBoxCenter.x, ty, this.tmpBoxCenter.z).addScaledVector(
      dir,
      desiredDist,
    );

    void this.perspControls.setLookAt(
      desiredPos.x,
      desiredPos.y,
      desiredPos.z,
      this.tmpBoxCenter.x,
      ty,
      this.tmpBoxCenter.z,
      shouldAnimate,
    );
    if (!shouldAnimate) {
      this.perspControls.update(0);
      this.syncAdaptiveFov();
      this.updateWallCutaways(0, true);
    }
    this.requestRender(shouldAnimate ? 1400 : 0);
  }

  /**
   * Subtle non-compounding spatial "lean-in" when opening a State 2 card:
   * - Never sets `customCameraMoved` (keeps Overview / Room tab semantics honest!)
   * - Always computes from the first saved `preNudgePose` so repeated clicks never drift/zoom further
   * - Returns the item's top-center anchor projected from the destination pose (matching Hover anchor)
   */
  nudgeTowardItem(ref: InteractiveRef): { x: number; y: number } | null {
    const obj = this.findObjectForRef(ref);
    if (!obj) return null;
    this.computeVisibleBox(obj, this.tmpBox);
    if (this.tmpBox.isEmpty()) return null;
    this.tmpBox.getCenter(this.tmpBoxCenter);
    const topAnchor = new THREE.Vector3(this.tmpBoxCenter.x, this.tmpBox.max.y, this.tmpBoxCenter.z);

    const w = Math.max(1, this.container.clientWidth);
    const h = Math.max(1, this.container.clientHeight);
    const projectPoint = (cam: THREE.Camera, worldPt: THREE.Vector3): { x: number; y: number } | null => {
      const ndc = worldPt.clone().project(cam);
      const sx = (ndc.x * 0.5 + 0.5) * w;
      const sy = (-ndc.y * 0.5 + 0.5) * h;
      if (ndc.z > 1) return null;
      return {
        x: THREE.MathUtils.clamp(sx, 24, w - 24),
        y: THREE.MathUtils.clamp(sy, 64, h - 72),
      };
    };

    // Skip camera nudge during an active room transition, in 2D, or under reduced-motion
    if (
      this.viewMode !== '3d' ||
      prefersReducedMotion() ||
      performance.now() < this.roomFocusTransitionUntil
    ) {
      return projectPoint(this.activeCamera, topAnchor);
    }

    if (!this.preNudgePose) {
      this.preNudgePose = {
        pos: this.perspControls.getPosition(new THREE.Vector3(), false),
        target: this.perspControls.getTarget(new THREE.Vector3(), false),
      };
    }

    const basePos = this.preNudgePose.pos;
    const baseTarget = this.preNudgePose.target;
    const offset = basePos.clone().sub(baseTarget);
    const baseDist = offset.length();
    if (baseDist < 4.4) {
      return projectPoint(this.perspCamera, topAnchor);
    }

    const nextTarget = baseTarget.clone().lerp(
      new THREE.Vector3(
        this.tmpBoxCenter.x,
        THREE.MathUtils.clamp(this.tmpBoxCenter.y, FLOOR_PAN_Y, CLOSEUP_TARGET_Y + 0.12),
        this.tmpBoxCenter.z,
      ),
      0.14,
    );
    const nextDist = Math.max(4.0, baseDist * 0.95);
    const nextPos = nextTarget.clone().addScaledVector(offset.normalize(), nextDist);

    const simCam = this.perspCamera.clone();
    simCam.fov = this.computeAdaptiveLensForDist(nextDist).fov;
    simCam.position.copy(nextPos);
    simCam.lookAt(nextTarget);
    simCam.updateMatrixWorld();
    simCam.updateProjectionMatrix();
    const resting = projectPoint(simCam, topAnchor);

    void this.perspControls.setLookAt(
      nextPos.x,
      nextPos.y,
      nextPos.z,
      nextTarget.x,
      nextTarget.y,
      nextTarget.z,
      true,
    );
    this.beginCameraGlide(0.22, 540);
    this.requestRender(560);
    return resting;
  }

  /** Smoothly restores the camera back to its pre-nudge Overview/Room pose when closing a State 2 card. */
  restorePreNudgePose(): void {
    const saved = this.preNudgePose;
    this.preNudgePose = null;
    if (!saved || this.viewMode !== '3d') return;
    const smooth = !prefersReducedMotion();
    if (smooth) this.beginCameraGlide(0.22, 540);
    void this.perspControls.setLookAt(
      saved.pos.x,
      saved.pos.y,
      saved.pos.z,
      saved.target.x,
      saved.target.y,
      saved.target.z,
      smooth,
    );
    if (!smooth) this.perspControls.update(0);
    this.requestRender(smooth ? 560 : 0);
  }

  /** Smoothly centers & zooms closer onto an arbitrary world point (double-click on floor). */
  focusAtPoint(worldPoint: THREE.Vector3, animate = true): void {
    const shouldAnimate = animate && !prefersReducedMotion();
    this.clearHover();
    this.preNudgePose = null;
    this.setCustomCameraMoved(true);
    if (shouldAnimate) this.beginInteraction();

    if (this.viewMode === '2d') {
      void this.orthoControls.setLookAt(
        worldPoint.x,
        ORTHO_HEIGHT,
        worldPoint.z + 0.0001,
        worldPoint.x,
        0,
        worldPoint.z,
        shouldAnimate,
      );
      void this.orthoControls.zoomTo(
        Math.min(ORTHO_MAX_ZOOM, Math.max(this.orthoCamera.zoom * 1.45, 1.85)),
        shouldAnimate,
      );
      if (!shouldAnimate) this.orthoControls.update(0);
      this.requestRender(shouldAnimate ? 650 : 0);
      return;
    }

    const curPos = this.perspControls.getPosition(this.tmpVec, true);
    const curTarget = this.perspControls.getTarget(this.tmpVec2, true);
    const rel = curPos.sub(curTarget);
    const curDist = Math.max(this.perspControls.minDistance, rel.length());
    const dir = rel.lengthSq() > 1e-4 ? rel.normalize() : new THREE.Vector3(1.04, 1.46, 1.1).normalize();
    const nextDist = THREE.MathUtils.clamp(curDist * 0.55, 2.2, 5.2);
    const { targetY } = this.computeAdaptiveLensForDist(nextDist);
    const ty = THREE.MathUtils.clamp(Math.max(worldPoint.y, targetY), FLOOR_PAN_Y, CLOSEUP_TARGET_Y + 0.2);
    const desiredPos = new THREE.Vector3(worldPoint.x, ty, worldPoint.z).addScaledVector(dir, nextDist);

    void this.perspControls.setLookAt(
      desiredPos.x,
      desiredPos.y,
      desiredPos.z,
      worldPoint.x,
      ty,
      worldPoint.z,
      shouldAnimate,
    );
    if (!shouldAnimate) {
      this.perspControls.update(0);
      this.syncAdaptiveFov();
      this.updateWallCutaways(0, true);
    }
    this.requestRender(shouldAnimate ? 1400 : 0);
  }

  /** Triggers a 600ms Q-elastic spring hop & tail wiggle on a collectible furniture item (respects reduced-motion). */
  triggerItemBounce(furnitureId: string): void {
    if (prefersReducedMotion()) return;
    const obj = this.handles?.furnitureMeshes.get(furnitureId);
    if (!obj) return;
    const existing = this.activeBounces.get(furnitureId);
    if (existing) {
      existing.startMs = performance.now();
    } else {
      this.activeBounces.set(furnitureId, {
        startMs: performance.now(),
        baseY: obj.position.y,
        baseRotY: obj.rotation.y,
        baseScaleX: obj.scale.x,
        baseScaleY: obj.scale.y,
        baseScaleZ: obj.scale.z,
      });
    }
    this.requestRender(650);
  }

  /** Projects an interactive item's top center to stage-local pixel coordinates, returning null if off-screen. */
  projectItemAnchor(ref: InteractiveRef): { x: number; y: number } | null {
    const obj = this.findObjectForRef(ref);
    if (!obj) return null;
    this.computeVisibleBox(obj, this.tmpBox);
    if (this.tmpBox.isEmpty()) return null;
    this.tmpBox.getCenter(this.tmpBoxCenter);
    this.activeCamera.updateMatrixWorld();
    this.tmpProj.set(this.tmpBoxCenter.x, this.tmpBox.max.y, this.tmpBoxCenter.z);
    this.tmpProj.project(this.activeCamera);
    const w = this.container.clientWidth || 1;
    const h = this.container.clientHeight || 1;
    const sx = (this.tmpProj.x * 0.5 + 0.5) * w;
    const sy = (-this.tmpProj.y * 0.5 + 0.5) * h;
    if (this.tmpProj.z > 1 || sx < 0 || sx > w || sy < 0 || sy > h) {
      return null;
    }
    return { x: sx, y: sy };
  }

  /** Toggles per-room floor thermal heatmap overlays colored by live temperature sensors. */
  setHeatmapEnabled(enabled: boolean): void {
    this.heatmapEnabled = enabled;
    this.syncRoomHeatmaps();
    this.requestRender();
  }

  private syncRoomHeatmaps(): void {
    if (!this.handles || !this.config) return;
    const states = this.hass?.states;

    const roomTemps = new Map<string, number>();
    let sumTemp = 0;
    let countTemp = 0;

    for (const room of this.config.rooms) {
      if (!room.temperature_entity || !states) continue;
      const entity = states[room.temperature_entity];
      if (!isEntityAvailable(entity)) continue;
      const raw = parseFiniteNumber(entity.state);
      if (raw === null) continue;
      const c = normalizeTempToCelsius(raw, getEntityTempUnit(entity));
      roomTemps.set(room.id, c);
      sumTemp += c;
      countTemp++;
    }
    const fallbackTemp = countTemp > 0 ? sumTemp / countTemp : 21;

    const coolColor = new THREE.Color('#5ea8e6');
    const mintColor = new THREE.Color('#7ec8a3');
    const warmColor = new THREE.Color('#eb8c54');
    const tmpC = new THREE.Color();

    for (const room of this.config.rooms) {
      const meshes = this.handles.roomHeatmapOverlays.get(room.id);
      const mat = this.handles.roomHeatmapMaterials.get(room.id);
      if (!meshes || !mat) continue;

      const hasDirectSensor = roomTemps.has(room.id);
      const tC = roomTemps.get(room.id) ?? fallbackTemp;
      if (tC <= 17) {
        tmpC.copy(coolColor);
      } else if (tC <= 21) {
        tmpC.copy(coolColor).lerp(mintColor, (tC - 17) / 4);
      } else if (tC < 26) {
        tmpC.copy(mintColor).lerp(warmColor, (tC - 21) / 5);
      } else {
        tmpC.copy(warmColor);
      }

      mat.color.copy(tmpC);
      mat.opacity = hasDirectSensor ? 0.3 : 0.18;
      for (const m of meshes) {
        m.visible = this.heatmapEnabled;
      }
    }
  }

  setSelectedItem(ref: SelectedItemRef | null): void {
    this.selectedRef = ref;
    this.updateSelectionRing();
    this.requestRender();
  }

  setTraceVisible(visible: boolean): void {
    this.traceVisible = visible;
    if (visible && !this.tracePlane) {
      this.rebuildTraceUnderlay();
    }
    if (this.tracePlane) {
      this.tracePlane.visible = visible;
    }
    this.requestRender();
  }

  updateTraceUnderlayTransform(): void {
    const tu = this.config?.trace_underlay;
    if (!tu || !this.tracePlane) return;
    this.tracePlane.position.set(tu.x, 0.015, tu.z);
    this.tracePlane.rotation.set(-Math.PI / 2, 0, -(tu.rotation ?? 0) * (Math.PI / 180));
    this.tracePlane.scale.set(tu.width, tu.depth, 1);
    const mat = this.tracePlane.material as THREE.MeshBasicMaterial;
    mat.opacity = tu.opacity ?? 0.45;
    this.requestRender();
  }

  private disposeTraceUnderlay(): void {
    if (this.tracePlane) {
      this.scene.remove(this.tracePlane);
      this.tracePlane.geometry.dispose();
      (this.tracePlane.material as THREE.Material).dispose();
      this.tracePlane = null;
    }
    if (this.traceTexture) {
      this.traceTexture.dispose();
      this.traceTexture = null;
    }
  }

  private rebuildTraceUnderlay(): void {
    this.disposeTraceUnderlay();
    const tu = this.config?.trace_underlay;
    if (!tu) return;

    let url = tu.image_url;
    if (!url && tu.camera_entity && this.hass) {
      const pic = this.hass.states[tu.camera_entity]?.attributes?.entity_picture;
      if (typeof pic === 'string' && pic.length > 0) {
        url = this.hass.hassUrl ? this.hass.hassUrl(pic) : pic;
      }
    }
    if (!url) return;

    const tex = this.traceLoader.load(url, () => this.requestRender());
    tex.colorSpace = THREE.SRGBColorSpace;
    this.traceTexture = tex;
    const mat = new THREE.MeshBasicMaterial({
      map: tex,
      transparent: true,
      opacity: tu.opacity ?? 0.45,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), mat);
    mesh.renderOrder = 2;
    mesh.visible = this.traceVisible;
    this.tracePlane = mesh;
    this.scene.add(mesh);
    this.updateTraceUnderlayTransform();
  }

  setManualHour(hour: number | null): void {
    this.manualHour = hour;
    this.refreshAtmosphere();
    this.invalidateShadows();
  }

  setRainOverride(override: boolean | null): void {
    this.rainOverride = override;
    this.refreshAtmosphere();
    this.invalidateShadows();
  }

  getAtmosphere(): AtmosphereState {
    return this.currentAtmo;
  }

  private getEffectiveHour(): { hour: number; mode: AtmosphereMode } {
    if (this.manualHour !== null) return { hour: this.manualHour, mode: 'simulated' };
    if (this.config?.theme_mode === 'day') return { hour: 11.5, mode: 'fixed_day' };
    if (this.config?.theme_mode === 'night') return { hour: 21.5, mode: 'fixed_night' };

    const now = new Date();
    const localHour = now.getHours() + now.getMinutes() / 60;
    return { hour: localHour, mode: 'realtime' };
  }

  private refreshAtmosphere(): void {
    const northAngleDeg = this.config?.north_angle ?? 0;
    const sunId = this.config?.sun_entity ?? 'sun.sun';
    const sunEntity = this.hass?.states?.[sunId];
    const weatherEntity = this.config?.weather_entity
      ? this.hass?.states?.[this.config.weather_entity]
      : undefined;

    const { hour, mode } = this.getEffectiveHour();
    const useRealtimeSun = mode === 'realtime';

    const rawElev = parseFiniteNumber(sunEntity?.attributes?.elevation);
    const rawAz = parseFiniteNumber(sunEntity?.attributes?.azimuth);
    const rawRising = sunEntity?.attributes?.rising;
    const elevationDeg = useRealtimeSun && rawElev !== null ? rawElev : undefined;
    const azimuthDeg = useRealtimeSun && rawAz !== null ? rawAz : undefined;
    const rising = useRealtimeSun && typeof rawRising === 'boolean' ? rawRising : undefined;
    const weatherState = isEntityAvailable(weatherEntity) ? String(weatherEntity.state) : undefined;

    const atmo = computeAtmosphere(hour, {
      elevationDeg,
      azimuthDeg,
      northAngleDeg,
      mode,
      rising,
      weatherState,
      rainOverride: this.rainOverride,
    });
    this.currentAtmo = atmo;
    const shadowDirty = this.lighting.applyAtmosphere(this.scene, this.handles, atmo, this.getCenter());
    if (shadowDirty) {
      this.renderer.shadowMap.needsUpdate = true;
    }

    if (atmo.bgCenterHex !== this.lastStageBgCenter) {
      this.lastStageBgCenter = atmo.bgCenterHex;
      this.container.style.setProperty('--stage-bg-center', atmo.bgCenterHex);
    }
    if (atmo.bgEdgeHex !== this.lastStageBgEdge) {
      this.lastStageBgEdge = atmo.bgEdgeHex;
      this.container.style.setProperty('--stage-bg-edge', atmo.bgEdgeHex);
    }
    this.renderer.toneMappingExposure = atmo.exposure;

    const roundedMin = Math.floor(atmo.hour * 60);
    const sig = `${roundedMin}|${atmo.nightFactor.toFixed(2)}|${atmo.stage}|${atmo.weatherState}|${atmo.isRaining ? 1 : 0}|${atmo.mode}|${atmo.source}|${Math.round(atmo.elevationDeg)}|${Math.round(atmo.azimuthDeg)}`;
    if (sig !== this.lastAtmoSignature) {
      this.lastAtmoSignature = sig;
      this.callbacks.onAtmosphereChange?.(atmo);
    }
    this.requestRender();
  }

  /** Computes the outward open-facade direction for a room from its bordering exterior walls (or open perimeter edges). */
  private computeRoomOpenDirection(roomId: string, roomBox: THREE.Box3): { hx: number; hz: number } {
    let sx = 0;
    let sz = 0;
    let matchedOuter = 0;
    if (this.handles) {
      for (const wall of this.handles.wallCutaways) {
        if (wall.adjacentRoomIds.includes(roomId)) {
          sx += wall.normalX;
          sz += wall.normalZ;
          matchedOuter++;
        }
      }
    }

    // Rooms bounded by open railings (e.g. balconies) have no solid cutaway walls — inspect outer floorplan perimeter
    if (matchedOuter === 0 && this.handles) {
      const outer = this.handles.roomCenterBounds;
      const eps = 0.25;
      if (Math.abs(roomBox.min.x - outer.min.x) <= eps) sx -= 1;
      if (Math.abs(roomBox.max.x - outer.max.x) <= eps) sx += 1;
      if (Math.abs(roomBox.min.z - outer.min.z) <= eps) sz -= 1;
      if (Math.abs(roomBox.max.z - outer.max.z) <= eps) sz += 1;
    }

    // If opposite walls cancel on one axis, apply a subtle architectural 3/4 diagonal bias so views never look dead-flat
    if (Math.hypot(sx, sz) < 0.15) {
      sx = 0.65;
      sz = 0.76;
    } else if (Math.abs(sx) < 0.15) {
      sx += 0.42;
    } else if (Math.abs(sz) < 0.15) {
      sz += 0.42;
    }
    const len = Math.hypot(sx, sz) || 1;
    return { hx: sx / len, hz: sz / len };
  }

  focusRoom(roomId: string | null, animate = true): void {
    if (!this.config || !this.handles) return;
    const shouldAnimate = animate && !prefersReducedMotion();
    this.currentRoomId = roomId;
    this.preNudgePose = null;
    this.roomFocusTransitionUntil = shouldAnimate ? performance.now() + 920 : 0;
    this.setCustomCameraMoved(false);
    this.clearHover();
    if (shouldAnimate) {
      this.beginInteraction();
      this.beginCameraGlide(0.34, 1300);
    }

    const w = Math.max(1, this.container.clientWidth);
    const h = Math.max(1, this.container.clientHeight);
    const aspect = w / h;

    const box = new THREE.Box3();
    let customTarget: [number, number, number] | undefined;
    let customOffset: [number, number, number] | undefined;

    if (roomId) {
      const room = this.config.rooms.find((r) => r.id === roomId);
      if (room) {
        for (const b of [room.bounds, ...(room.extra_bounds ?? [])]) {
          box.expandByPoint(new THREE.Vector3(b.x, 0, b.z));
          box.expandByPoint(new THREE.Vector3(b.x + b.width, 1.85, b.z + b.depth));
        }
        customTarget = room.camera?.target;
        customOffset = room.camera?.offset;
      }
    }

    if (box.isEmpty()) {
      box.copy(this.handles.roomCenterBounds);
    }

    const boxCenter = new THREE.Vector3();
    const boxSize = new THREE.Vector3();
    box.getCenter(boxCenter);
    box.getSize(boxSize);

    const target = customTarget
      ? new THREE.Vector3(customTarget[0], FLOOR_PAN_Y, customTarget[2])
      : new THREE.Vector3(boxCenter.x, FLOOR_PAN_Y, boxCenter.z);

    if (this.viewMode === '2d') {
      const visBaseW = ORTHO_BASE_FRUSTUM * 2 * aspect;
      const visBaseH = ORTHO_BASE_FRUSTUM * 2;
      const zoomX = (visBaseW * 0.8) / Math.max(0.8, boxSize.x);
      const zoomZ = (visBaseH * 0.72) / Math.max(0.8, boxSize.z);
      const orthoZoom = THREE.MathUtils.clamp(Math.min(zoomX, zoomZ), ORTHO_MIN_ZOOM, ORTHO_MAX_ZOOM);

      void this.orthoControls.setLookAt(
        boxCenter.x,
        ORTHO_HEIGHT,
        boxCenter.z + 0.0001,
        boxCenter.x,
        0,
        boxCenter.z,
        shouldAnimate,
      );
      void this.orthoControls.zoomTo(orthoZoom, shouldAnimate);
      if (!shouldAnimate) {
        this.orthoControls.update(0);
      }
      this.requestRender(shouldAnimate ? 550 : 0);
      return;
    }

    // Choose clean 3D architectural framing:
    // - Overview: Heyanpo-inspired high ~74° architectural bird's-eye tilt (`polar ≈ 0.27 rad`) where ALL walls stand full height!
    // - Single room: smoothly glides to the room's natural open exterior facade (`phi ≈ 0.78 rad`, ~45°) so only near-side outer walls slice down while all interior partitions frame the room!
    let dir: THREE.Vector3;
    if (roomId) {
      let hx: number;
      let hz: number;
      if (customOffset) {
        hx = customOffset[0];
        hz = customOffset[2];
        const hLen = Math.hypot(hx, hz);
        if (hLen < 0.05) {
          ({ hx, hz } = this.computeRoomOpenDirection(roomId, box));
        } else {
          hx /= hLen;
          hz /= hLen;
        }
      } else {
        ({ hx, hz } = this.computeRoomOpenDirection(roomId, box));
      }
      const roomPhi = 0.78;
      const sinPhi = Math.sin(roomPhi);
      dir = new THREE.Vector3(hx * sinPhi, Math.cos(roomPhi), hz * sinPhi).normalize();
    } else {
      // Calm, upright Heyanpo-style ~74° architectural overhead tilt (only ~7° yaw whisper so 3D <-> 2D feels twist-free)
      dir = customOffset
        ? new THREE.Vector3(...customOffset).normalize()
        : aspect < 0.78
          ? new THREE.Vector3(0.025, 0.968, 0.248).normalize()
          : new THREE.Vector3(0.034, 0.964, 0.264).normalize();
    }

    const fwd = dir.clone().negate();
    const camRight = new THREE.Vector3().crossVectors(fwd, THREE.Object3D.DEFAULT_UP).normalize();
    const camUp = new THREE.Vector3().crossVectors(camRight, fwd).normalize();

    const fillV = aspect < 0.78 ? 0.84 : 0.8;
    const fillH = aspect < 0.78 ? 0.96 : 0.84;

    const corners = [
      new THREE.Vector3(box.min.x, box.min.y, box.min.z),
      new THREE.Vector3(box.max.x, box.min.y, box.min.z),
      new THREE.Vector3(box.min.x, box.min.y, box.max.z),
      new THREE.Vector3(box.max.x, box.min.y, box.max.z),
      new THREE.Vector3(box.min.x, box.max.y, box.min.z),
      new THREE.Vector3(box.max.x, box.max.y, box.min.z),
      new THREE.Vector3(box.min.x, box.max.y, box.max.z),
      new THREE.Vector3(box.max.x, box.max.y, box.max.z),
    ];

    let effectiveTarget = target;
    const computeFitDist = (t: THREE.Vector3, fovDeg: number): number => {
      const tanV = Math.tan(THREE.MathUtils.degToRad(fovDeg * 0.5));
      const tanH = tanV * aspect;
      let maxDist = roomId ? 2.4 : 3.2;
      for (const c of corners) {
        const rel = this.tmpVec.copy(c).sub(t);
        const rx = Math.abs(rel.dot(camRight));
        const ry = Math.abs(rel.dot(camUp));
        const towardCam = rel.dot(dir);
        const needed = Math.max(rx / (tanH * fillH), ry / (tanV * fillV)) + towardCam;
        if (needed > maxDist) maxDist = needed;
      }
      return maxDist;
    };

    let minFitDist = computeFitDist(effectiveTarget, OVERVIEW_FOV);
    if (customTarget && customOffset) {
      const boxCenterDist = computeFitDist(
        new THREE.Vector3(boxCenter.x, FLOOR_PAN_Y, boxCenter.z),
        OVERVIEW_FOV,
      );
      if (minFitDist > boxCenterDist * 1.25) {
        effectiveTarget = new THREE.Vector3(boxCenter.x, FLOOR_PAN_Y, boxCenter.z);
        minFitDist = boxCenterDist;
      }
    }

    if (roomId) {
      const estLens = this.computeAdaptiveLensForDist(minFitDist);
      effectiveTarget.y = estLens.targetY;
      minFitDist = computeFitDist(effectiveTarget, estLens.fov);
    }

    const customDist = customOffset
      ? new THREE.Vector3(...customOffset).length() * (roomId ? 1.05 : 1.32)
      : 0;
    const desiredDist = Math.max(this.perspControls.minDistance, minFitDist, customDist);

    const finalLens = this.computeAdaptiveLensForDist(desiredDist);
    effectiveTarget.y = finalLens.targetY;

    this.perspControls.maxDistance = Math.max(42, desiredDist * 1.75);

    const desiredPos = effectiveTarget.clone().addScaledVector(dir, desiredDist);
    void this.perspControls.setLookAt(
      desiredPos.x,
      desiredPos.y,
      desiredPos.z,
      effectiveTarget.x,
      effectiveTarget.y,
      effectiveTarget.z,
      shouldAnimate,
    );
    if (!shouldAnimate) {
      this.perspControls.update(0);
      this.syncAdaptiveFov();
      this.updateWallCutaways(0, true);
    }
    this.requestRender(shouldAnimate ? 1400 : 0);
  }

  private getCenter(): THREE.Vector3 {
    if (!this.handles) return new THREE.Vector3(3.6, 0, 4.2);
    const c = new THREE.Vector3();
    this.handles.roomCenterBounds.getCenter(c);
    c.y = 0;
    return c;
  }

  private updateSelectionRing(): void {
    if (!this.selectionRing || !this.handles || !this.selectedRef || !this.editMode) {
      if (this.selectionRing) this.selectionRing.visible = false;
      return;
    }
    const obj = this.findObjectForRef(this.selectedRef);
    if (!obj) {
      this.selectionRing.visible = false;
      return;
    }
    this.selectionRing.visible = true;
    this.selectionRing.position.set(obj.position.x, 0.03, obj.position.z);
  }

  private findObjectForRef(ref: SelectedItemRef | InteractiveRef): THREE.Object3D | null {
    if (!this.handles) return null;
    if (ref.category === 'furniture') return this.handles.furnitureMeshes.get(ref.id) ?? null;
    if (ref.category === 'device') return this.handles.deviceHandles.get(ref.id)?.root ?? null;
    if (ref.category === 'sprite') return this.handles.spriteMeshes.get(ref.id) ?? null;
    if (ref.category === 'door_poster') return this.handles.doorPosterMeshes.get(ref.id) ?? null;
    return null;
  }

  private computeVisibleBox(obj: THREE.Object3D, out: THREE.Box3): THREE.Box3 {
    out.makeEmpty();
    obj.updateWorldMatrix(true, true);

    const walk = (node: THREE.Object3D): void => {
      if (!node.visible) return;
      if (node.userData?.isHitProxy || node.userData?.isContactShadow) return;
      if (node instanceof THREE.Mesh || node instanceof THREE.Sprite) {
        const mats = Array.isArray(node.material) ? node.material : [node.material];
        const isInvisibleHitSphere = mats.every(
          (m) => m && 'opacity' in m && (m as THREE.MeshBasicMaterial).opacity === 0,
        );
        if (!isInvisibleHitSphere) {
          this.tmpItemBox.setFromObject(node);
          if (!this.tmpItemBox.isEmpty()) {
            const clippedWall = this.clippedInteractiveToWall.get(node);
            if (clippedWall) {
              const cutY = clippedWall.clipPlane.constant;
              if (this.tmpItemBox.min.y <= cutY + 0.005) {
                if (this.tmpItemBox.max.y > cutY) {
                  this.tmpItemBox.max.y = Math.max(this.tmpItemBox.min.y, cutY);
                }
                out.union(this.tmpItemBox);
              }
            } else {
              out.union(this.tmpItemBox);
            }
          }
        }
      }
      for (const child of node.children) {
        walk(child);
      }
    };

    walk(obj);
    if (out.isEmpty()) {
      out.setFromObject(obj);
    }
    return out;
  }

  private updateHoverReticle(): void {
    const activeRef = !this.editMode ? (this.hoveredRef ?? this.forcedHighlightRef) : null;
    if (!this.hoverReticle || !this.hoverFillMat || !this.hoverEdgeMat || !activeRef) {
      this.hoverTargetOpacity = 0;
      return;
    }
    const obj = this.findObjectForRef(activeRef);
    if (!obj) {
      this.hoverTargetOpacity = 0;
      return;
    }
    this.computeVisibleBox(obj, this.tmpBox);
    if (this.tmpBox.isEmpty()) {
      this.hoverTargetOpacity = 0;
      return;
    }
    this.tmpBox.getCenter(this.tmpBoxCenter);
    this.tmpBox.getSize(this.tmpBoxSize);

    const pad = 0.08;
    const w = Math.max(0.28, this.tmpBoxSize.x + pad * 2);
    const d = Math.max(0.28, this.tmpBoxSize.z + pad * 2);
    const baseY = Math.max(0.014, this.tmpBox.min.y + 0.012);

    this.hoverReticle.position.set(this.tmpBoxCenter.x, baseY, this.tmpBoxCenter.z);
    this.hoverReticle.visible = true;

    const accentHex =
      activeRef.category === 'device'
        ? '#d97548'
        : activeRef.category === 'sprite'
          ? '#6a8e7f'
          : '#c88c58';
    this.hoverFillMat.color.set(accentHex);
    this.hoverEdgeMat.color.set(accentHex);

    const fillMesh = this.hoverReticle.children[0] as THREE.Mesh;
    fillMesh.scale.set(w, 1, d);

    const arm = THREE.MathUtils.clamp(Math.min(w, d) * 0.28, 0.07, 0.24);
    const thick = 0.022;
    const hw = w / 2;
    const hd = d / 2;

    for (let i = 1; i < this.hoverReticle.children.length; i++) {
      const bar = this.hoverReticle.children[i] as THREE.Mesh;
      const { sx, sz, axis } = bar.userData as { sx: number; sz: number; axis: 'x' | 'z' };
      if (axis === 'x') {
        bar.scale.set(arm, 1, thick);
        bar.position.set(sx * (hw - arm / 2), 0.002, sz * (hd - thick / 2));
      } else {
        bar.scale.set(thick, 1, arm);
        bar.position.set(sx * (hw - thick / 2), 0.002, sz * (hd - arm / 2));
      }
    }

    this.hoverTargetOpacity = 1;
    this.requestRender(350);
  }

  private clearHover(): void {
    if (this.hoveredRef !== null) {
      this.hoveredRef = null;
      this.updateHoverReticle();
      this.callbacks.onHoverItem?.(null);
      this.requestRender(200);
    }
  }

  private isHoverableFurniture(id: string): boolean {
    const f = this.config?.furniture.find((i) => i.id === id);
    if (!f) return false;
    if (f.kind === 'rug' && !f.note) return false;
    return true;
  }

  private isObjectEffectivelyVisible(obj: THREE.Object3D): boolean {
    let cur: THREE.Object3D | null = obj;
    while (cur) {
      if (!cur.visible) return false;
      cur = cur.parent;
    }
    return true;
  }

  private toLocalCoords(ev: { clientX: number; clientY: number }): { x: number; y: number } {
    const rect = this.container.getBoundingClientRect();
    return {
      x: ev.clientX - rect.left,
      y: ev.clientY - rect.top,
    };
  }

  private updatePointerNDC(ev: { clientX: number; clientY: number }): void {
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointer.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
    this.pointer.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;
  }

  private pickInteractive(
    ev: { clientX: number; clientY: number },
    skipPassiveFloor = false,
  ): InteractiveRef | null {
    if (!this.handles) return null;
    this.updatePointerNDC(ev);
    this.raycaster.setFromCamera(this.pointer, this.activeCamera);

    let closestWallDist = Infinity;
    if (!this.editMode && this.solidWallMeshes.length > 0) {
      const blockingWalls: THREE.Object3D[] = [];
      for (const wallMesh of this.solidWallMeshes) {
        if (!this.isObjectEffectivelyVisible(wallMesh)) continue;
        blockingWalls.push(wallMesh);
      }
      if (blockingWalls.length > 0) {
        const wallHits = this.raycaster.intersectObjects(blockingWalls, false);
        for (const wh of wallHits) {
          const cutaway =
            this.upperWallMeshToHandle.get(wh.object) ?? this.clippedInteractiveToWall.get(wh.object);
          if (cutaway && wh.point.y > cutaway.clipPlane.constant + 0.005) continue;
          closestWallDist = wh.distance;
          break;
        }
      }
    }

    const hits = this.raycaster.intersectObjects(this.handles.interactiveObjects, true);
    for (const h of hits) {
      if (!this.isObjectEffectivelyVisible(h.object)) continue;
      if (h.object.userData?.isContactShadow) continue;
      const clippedWall = this.clippedInteractiveToWall.get(h.object);
      if (clippedWall && h.point.y > clippedWall.clipPlane.constant + 0.005) continue;
      if (h.distance > closestWallDist + 0.025) break;

      const { category, id } = h.object.userData as { category?: string; id?: string };
      if (
        (category === 'device' ||
          category === 'furniture' ||
          category === 'sprite' ||
          category === 'door_poster') &&
        id
      ) {
        if (this.editMode && category === 'door_poster') {
          continue;
        }
        if (skipPassiveFloor && category === 'furniture' && !this.isHoverableFurniture(id)) {
          continue;
        }
        return { category, id };
      }
    }
    return null;
  }

  private intersectFloor(ev: { clientX: number; clientY: number }): THREE.Vector3 | null {
    this.updatePointerNDC(ev);
    this.raycaster.setFromCamera(this.pointer, this.activeCamera);
    const out = new THREE.Vector3();
    return this.raycaster.ray.intersectPlane(this.floorPlane, out);
  }

  private projectHoverAnchor(ref: InteractiveRef, fallbackLocal: { x: number; y: number }): { x: number; y: number } {
    const obj = this.findObjectForRef(ref);
    if (!obj) return fallbackLocal;
    this.computeVisibleBox(obj, this.tmpBox);
    if (this.tmpBox.isEmpty()) return fallbackLocal;
    this.tmpBox.getSize(this.tmpBoxSize);
    if (this.tmpBoxSize.x > 1.35 || this.tmpBoxSize.z > 1.35) {
      return fallbackLocal;
    }
    this.tmpBox.getCenter(this.tmpBoxCenter);
    this.tmpProj.set(this.tmpBoxCenter.x, this.tmpBox.max.y, this.tmpBoxCenter.z);
    this.tmpProj.project(this.activeCamera);
    const w = this.container.clientWidth || 1;
    const h = this.container.clientHeight || 1;
    const sx = (this.tmpProj.x * 0.5 + 0.5) * w;
    const sy = (-this.tmpProj.y * 0.5 + 0.5) * h;
    if (this.tmpProj.z > 1 || sx < 0 || sx > w || sy < 0 || sy > h) return fallbackLocal;
    return { x: sx, y: sy };
  }

  private cancelActiveDrag(): void {
    if (!this.draggingRef) return;
    const ref = this.draggingRef;
    const obj = this.findObjectForRef(ref);
    if (obj) {
      obj.position.x = this.dragStartPos.x;
      obj.position.z = this.dragStartPos.z;
    }
    if (this.dragPointerId !== null && this.renderer.domElement.hasPointerCapture(this.dragPointerId)) {
      this.renderer.domElement.releasePointerCapture(this.dragPointerId);
    }
    this.draggingRef = null;
    this.dragPointerId = null;
    this.dragActuallyMoved = false;
    this.syncControlsEnabled();
    this.updateSelectionRing();
    this.callbacks.onDragCancel?.(ref, this.dragStartPos.x, this.dragStartPos.z);
    this.invalidateShadows();
  }

  // ---------------------------------------------------------------------------
  // Pointer Handlers (Edit-Mode Select-Then-Drag + Hover + Tap + Double-Click)
  // Camera orbit/pan/zoom/touch gestures are owned by `camera-controls`.
  // ---------------------------------------------------------------------------

  private onDoubleClick = (ev: MouseEvent): void => {
    if (!this.interactiveEnabled || this.editMode || !this.handles) return;
    this.callbacks.onCameraMove?.();

    const picked = this.pickInteractive(ev, true);
    if (picked) {
      this.focusItem(picked, true);
      return;
    }

    const hit = this.intersectFloor(ev);
    if (hit) {
      const b = this.handles.roomCenterBounds;
      const inFootprint =
        hit.x >= b.min.x - 0.35 &&
        hit.x <= b.max.x + 0.35 &&
        hit.z >= b.min.z - 0.35 &&
        hit.z <= b.max.z + 0.35;
      if (inFootprint) {
        this.focusAtPoint(hit, true);
        return;
      }
    }

    // Double-clicking empty studio backdrop resets cleanly to overview
    this.callbacks.onRoomSync?.(null);
    this.focusRoom(null, true);
  };

  private onPointerDown = (ev: PointerEvent): void => {
    if (!this.interactiveEnabled) return;
    this.beginInteraction();

    this.activePointers.add(ev.pointerId);
    if (this.activePointers.size > 1) {
      this.wasMultiTouch = true;
      this.pendingEditDragRef = null;
      this.clearHover();
      this.callbacks.onCameraMove?.();
      // Immediately rollback any uncommitted edit drag when 2nd finger lands so pinch/pan takes over
      if (this.draggingRef) {
        this.cancelActiveDrag();
      }
      this.syncControlsEnabled();
      return;
    }

    this.wasMultiTouch = false;
    this.pointerDownPos = { x: ev.clientX, y: ev.clientY };
    this.pointerDownTime = performance.now();
    this.pendingEditDragRef = null;

    // Edit Mode Anti-Accidental-Drag: ONLY preempt camera-controls when pressing down on the ALREADY-SELECTED item!
    if (
      this.editMode &&
      this.selectedRef &&
      !this.panModifierActive &&
      (ev.pointerType === 'touch' || (ev.button === 0 && !ev.shiftKey && !ev.altKey))
    ) {
      const picked = this.pickInteractive(ev, false);
      if (
        picked &&
        picked.category === this.selectedRef.category &&
        picked.id === this.selectedRef.id
      ) {
        const obj = this.findObjectForRef(picked);
        const floorHit = this.intersectFloor(ev);
        if (obj && floorHit) {
          this.pendingEditDragRef = this.selectedRef;
          this.dragPointerId = ev.pointerId;
          this.dragStartPos = { x: obj.position.x, z: obj.position.z };
          this.dragActuallyMoved = false;
          this.dragOffset.set(obj.position.x - floorHit.x, 0, obj.position.z - floorHit.z);
          this.syncControlsEnabled();
          this.renderer.domElement.setPointerCapture(ev.pointerId);
        }
      }
    }
  };

  private onPointerLeave = (): void => {
    this.clearHover();
  };

  private cleanupPointer(pointerId: number): void {
    this.activePointers.delete(pointerId);
    if (this.activePointers.size === 0) {
      this.wasMultiTouch = false;
      this.pendingEditDragRef = null;
      this.syncControlsEnabled();
      this.scheduleInteractionSettle();
    }
  }

  private onWindowPointerEnd = (ev: PointerEvent): void => {
    if (this.draggingRef && ev.pointerId === this.dragPointerId) {
      this.cancelActiveDrag();
    }
    this.cleanupPointer(ev.pointerId);
  };

  private onPointerCancel = (ev: PointerEvent): void => {
    if (this.draggingRef && ev.pointerId === this.dragPointerId) {
      this.cancelActiveDrag();
    }
    this.pendingEditDragRef = null;
    this.cleanupPointer(ev.pointerId);
    this.clearHover();
  };

  private onPointerMove = (ev: PointerEvent): void => {
    if (!this.interactiveEnabled) return;

    // Edit-mode drag engagement (> 4px threshold on already-selected item)
    if (this.editMode && this.pendingEditDragRef && ev.pointerId === this.dragPointerId) {
      const movedPx = Math.hypot(ev.clientX - this.pointerDownPos.x, ev.clientY - this.pointerDownPos.y);
      if (movedPx > 4) {
        this.draggingRef = this.pendingEditDragRef;
        this.pendingEditDragRef = null;
      } else {
        return;
      }
    }

    if (this.editMode && this.draggingRef) {
      if (ev.pointerId !== this.dragPointerId) return;
      const hit = this.intersectFloor(ev);
      const obj = this.findObjectForRef(this.draggingRef);
      if (hit && obj) {
        let nx = hit.x + this.dragOffset.x;
        let nz = hit.z + this.dragOffset.z;
        if (this.preventWallClip) {
          const clamped = this.clampPosition(this.draggingRef, obj.position.x, obj.position.z, nx, nz);
          nx = clamped.x;
          nz = clamped.z;
        }
        if (this.snapToGrid) {
          nx = Math.round(nx * 20) / 20;
          nz = Math.round(nz * 20) / 20;
          if (this.preventWallClip) {
            const postSnap = this.resolveWallCollision(this.draggingRef, nx, nz);
            nx = Math.round(postSnap.x * 100) / 100;
            nz = Math.round(postSnap.z * 100) / 100;
          }
        } else {
          nx = Math.round(nx * 100) / 100;
          nz = Math.round(nz * 100) / 100;
        }
        if (Math.hypot(nx - this.dragStartPos.x, nz - this.dragStartPos.z) > 0.001) {
          this.dragActuallyMoved = true;
        }
        obj.position.x = nx;
        obj.position.z = nz;
        this.updateSelectionRing();
        this.callbacks.onDragMove?.(this.draggingRef, nx, nz);
        this.invalidateShadows();
      }
      return;
    }

    // Suppress hover raycast while dragging, buttons pressed, or touch active
    if (
      ev.buttons !== 0 ||
      this.controlsDragging ||
      this.activePointers.size > 0 ||
      ev.pointerType === 'touch'
    ) {
      this.clearHover();
      return;
    }

    const now = performance.now();
    if (now - this.lastHoverCheckMs < 24) return;
    this.lastHoverCheckMs = now;

    const picked = this.pickInteractive(ev, !this.editMode);
    if (this.editMode) {
      const isSelected =
        picked &&
        this.selectedRef &&
        picked.category === this.selectedRef.category &&
        picked.id === this.selectedRef.id;
      this.renderer.domElement.style.cursor = isSelected ? 'move' : picked ? 'pointer' : 'grab';
      return;
    }

    if (picked) {
      this.renderer.domElement.style.cursor = this.panModifierActive ? 'grab' : 'pointer';
      const changed =
        !this.hoveredRef ||
        this.hoveredRef.category !== picked.category ||
        this.hoveredRef.id !== picked.id;
      this.hoveredRef = picked;
      if (changed) {
        this.updateHoverReticle();
      }
      const local = this.toLocalCoords(ev);
      const anchor = this.projectHoverAnchor(picked, local);
      this.callbacks.onHoverItem?.({ ref: picked, x: anchor.x, y: anchor.y });
    } else {
      this.renderer.domElement.style.cursor = 'grab';
      this.clearHover();
    }
  };

  private onPointerUp = (ev: PointerEvent): void => {
    if (!this.interactiveEnabled) return;

    const hadMultiTouch = this.wasMultiTouch || this.activePointers.size > 1;

    if (this.renderer.domElement.hasPointerCapture(ev.pointerId)) {
      this.renderer.domElement.releasePointerCapture(ev.pointerId);
    }

    // Complete committed edit drag
    if (this.draggingRef) {
      if (ev.pointerId !== this.dragPointerId) {
        this.cleanupPointer(ev.pointerId);
        return;
      }
      const finishedRef = this.draggingRef;
      const moved = this.dragActuallyMoved;
      const obj = this.findObjectForRef(finishedRef);
      const finalX = obj ? obj.position.x : this.dragStartPos.x;
      const finalZ = obj ? obj.position.z : this.dragStartPos.z;
      const fromX = this.dragStartPos.x;
      const fromZ = this.dragStartPos.z;

      this.draggingRef = null;
      this.dragPointerId = null;
      this.dragActuallyMoved = false;
      this.cleanupPointer(ev.pointerId);
      if (moved) {
        this.callbacks.onDragCommit?.(finishedRef, fromX, fromZ, finalX, finalZ);
        this.invalidateShadows();
      }
      return;
    }

    this.pendingEditDragRef = null;
    this.cleanupPointer(ev.pointerId);

    // Touch-friendly tap tolerances vs mouse precision, strictly gated against multitouch & drags
    const dist = Math.hypot(ev.clientX - this.pointerDownPos.x, ev.clientY - this.pointerDownPos.y);
    const dt = performance.now() - this.pointerDownTime;
    const isTouch = ev.pointerType === 'touch';
    const maxTapDist = isTouch ? 14 : 6;
    const maxTapDt = isTouch ? 550 : 500;
    const isNonPrimaryMouse = !isTouch && (ev.button !== 0 || ev.shiftKey || ev.altKey || this.panModifierActive);

    if (hadMultiTouch || isNonPrimaryMouse || dist > maxTapDist || dt > maxTapDt) {
      return;
    }

    const picked = this.pickInteractive(ev, !this.editMode);
    if (this.editMode) {
      const editRef: SelectedItemRef | null =
        picked && picked.category !== 'door_poster' ? picked : null;
      this.selectedRef = editRef;
      this.callbacks.onSelectEditItem?.(editRef);
      this.updateSelectionRing();
      this.requestRender();
      return;
    }

    const local = this.toLocalCoords(ev);
    if (picked?.category === 'device') {
      const anchor = this.projectHoverAnchor(picked, local);
      this.callbacks.onDeviceTap?.(picked.id, anchor.x, anchor.y);
    } else if (picked?.category === 'sprite') {
      const anchor = this.projectHoverAnchor(picked, local);
      this.callbacks.onSpriteTap?.(picked.id, anchor.x, anchor.y);
    } else if (picked?.category === 'furniture') {
      const anchor = this.projectHoverAnchor(picked, local);
      this.callbacks.onFurnitureTap?.(picked.id, anchor.x, anchor.y);
    } else if (picked?.category === 'door_poster') {
      const anchor = this.projectHoverAnchor(picked, local);
      this.callbacks.onDoorPosterTap?.(picked.id, anchor.x, anchor.y);
    } else {
      this.callbacks.onEmptyTap?.();
    }
  };

  private getItemFootprint(ref: SelectedItemRef): {
    halfX: number;
    halfZ: number;
    localHalfX: number;
    localHalfZ: number;
    rotRad: number;
    wallMounted: boolean;
  } {
    if (!this.config) {
      return { halfX: 0.16, halfZ: 0.16, localHalfX: 0.16, localHalfZ: 0.16, rotRad: 0, wallMounted: false };
    }
    if (ref.category === 'furniture') {
      const f = this.config.furniture.find((i) => i.id === ref.id);
      if (!f) {
        return { halfX: 0.2, halfZ: 0.2, localHalfX: 0.2, localHalfZ: 0.2, rotRad: 0, wallMounted: false };
      }
      const wallMounted = f.kind === 'wall_poster' || f.kind === 'curtain' || f.kind === 'towel_rack';
      const rad = ((f.rotation ?? 0) * Math.PI) / 180;
      const c = Math.abs(Math.cos(rad));
      const s = Math.abs(Math.sin(rad));
      const localHalfX = Math.max(0.1, f.width / 2);
      const localHalfZ = Math.max(0.1, f.depth / 2);
      const hx = (f.width * c + f.depth * s) / 2;
      const hz = (f.width * s + f.depth * c) / 2;
      if (wallMounted) {
        const thinX = Math.min(hx, 0.04);
        const thinZ = Math.min(hz, 0.04);
        return {
          halfX: thinX,
          halfZ: thinZ,
          localHalfX: thinX,
          localHalfZ: thinZ,
          rotRad: rad,
          wallMounted: true,
        };
      }
      return {
        halfX: Math.max(0.1, hx),
        halfZ: Math.max(0.1, hz),
        localHalfX,
        localHalfZ,
        rotRad: rad,
        wallMounted: false,
      };
    }
    if (ref.category === 'device') {
      const d = this.config.devices.find((i) => i.id === ref.id);
      const wallMounted =
        d?.kind === 'ac' ||
        d?.kind === 'door_sensor' ||
        (d?.kind === 'donut_lamp' && (d.y ?? 0) >= 0.8);
      if (wallMounted) {
        return { halfX: 0.04, halfZ: 0.04, localHalfX: 0.04, localHalfZ: 0.04, rotRad: 0, wallMounted: true };
      }

      const obj = this.findObjectForRef(ref);
      if (obj) {
        this.computeVisibleBox(obj, this.tmpBox);
        if (!this.tmpBox.isEmpty()) {
          this.tmpBox.getSize(this.tmpBoxSize);
          const hx = Math.max(0.12, this.tmpBoxSize.x / 2);
          const hz = Math.max(0.12, this.tmpBoxSize.z / 2);
          return {
            halfX: hx,
            halfZ: hz,
            localHalfX: hx,
            localHalfZ: hz,
            rotRad: 0,
            wallMounted: false,
          };
        }
      }
      const r = d?.kind === 'pc' ? 0.72 : d?.kind === 'tv' ? 0.36 : 0.16;
      return { halfX: r, halfZ: r, localHalfX: r, localHalfZ: r, rotRad: 0, wallMounted: false };
    }
    return { halfX: 0.15, halfZ: 0.15, localHalfX: 0.15, localHalfZ: 0.15, rotRad: 0, wallMounted: false };
  }

  clampPosition(
    ref: SelectedItemRef,
    fromX: number,
    fromZ: number,
    toX: number,
    toZ: number,
  ): { x: number; z: number } {
    if (!this.config || !this.preventWallClip) {
      return { x: toX, z: toZ };
    }
    const maxAxisDelta = Math.max(Math.abs(toX - fromX), Math.abs(toZ - fromZ));
    if (maxAxisDelta < 0.0005) {
      const resolved = this.resolveWallCollision(ref, toX, toZ);
      return {
        x: Math.round(resolved.x * 100) / 100,
        z: Math.round(resolved.z * 100) / 100,
      };
    }
    const maxStep = 0.03;
    const steps = Math.min(240, Math.max(1, Math.ceil(maxAxisDelta / maxStep)));

    let curX = fromX;
    let curZ = fromZ;
    for (let i = 0; i < steps; i++) {
      const remX = toX - curX;
      const remZ = toZ - curZ;
      if (Math.abs(remX) < 0.0005 && Math.abs(remZ) < 0.0005) break;
      const stepX = THREE.MathUtils.clamp(remX, -maxStep, maxStep);
      const stepZ = THREE.MathUtils.clamp(remZ, -maxStep, maxStep);
      const next = this.resolveWallCollision(ref, curX + stepX, curZ + stepZ);
      if (Math.hypot(next.x - curX, next.z - curZ) < 0.0005) break;
      curX = next.x;
      curZ = next.z;
    }
    return {
      x: Math.round(curX * 100) / 100,
      z: Math.round(curZ * 100) / 100,
    };
  }

  private resolveWallCollision(ref: SelectedItemRef, rawX: number, rawZ: number): { x: number; z: number } {
    if (!this.config) return { x: rawX, z: rawZ };
    const { halfX, halfZ, localHalfX, localHalfZ, rotRad, wallMounted } = this.getItemFootprint(ref);
    const cosR = Math.cos(rotRad);
    const sinR = Math.sin(rotRad);
    const projectFootprint = (ax: number, az: number): number =>
      localHalfX * Math.abs(ax * cosR - az * sinR) + localHalfZ * Math.abs(ax * sinR + az * cosR);

    let x = rawX;
    let z = rawZ;

    if (this.handles) {
      const b = this.handles.roomCenterBounds;
      const margin = wallMounted ? 0.01 : 0.08;
      const padX = Math.min(halfX + margin, (b.max.x - b.min.x) * 0.45);
      const padZ = Math.min(halfZ + margin, (b.max.z - b.min.z) * 0.45);
      x = THREE.MathUtils.clamp(x, b.min.x + padX, b.max.x - padX);
      z = THREE.MathUtils.clamp(z, b.min.z + padZ, b.max.z - padZ);
    }

    for (let iter = 0; iter < 3; iter++) {
      for (const wall of this.config.walls) {
        const dx = wall.x2 - wall.x1;
        const dz = wall.z2 - wall.z1;
        const lenSq = dx * dx + dz * dz;
        if (lenSq < 0.0001) continue;
        const len = Math.sqrt(lenSq);

        const ux = dx / len;
        const uz = dz / len;
        const wnx = -uz;
        const wnz = ux;
        const itemPerpHalf = projectFootprint(wnx, wnz);
        const itemAlongHalf = projectFootprint(ux, uz);

        const relX = x - wall.x1;
        const relZ = z - wall.z1;
        const sAlong = relX * ux + relZ * uz;
        const sPerp = relX * wnx + relZ * wnz;

        const fitsThroughOpening =
          !wallMounted &&
          sAlong >= 0 &&
          sAlong <= len &&
          (wall.openings ?? []).some(
            (op) =>
              (op.type === 'door' || op.type === 'arch' || op.type === 'sliding_door') &&
              op.width >= itemAlongHalf * 2 + 0.04 &&
              Math.abs(sAlong - op.offset) <= op.width * 0.5 - itemAlongHalf,
          );
        if (fitsThroughOpening) continue;

        const wallHalf = (wall.thickness ?? 0.14) / 2;
        const alongClear = wallMounted ? 0.005 : itemAlongHalf + 0.02;
        const perpClear = wallMounted ? wallHalf + 0.005 : wallHalf + itemPerpHalf + 0.02;

        const alongDiff = sAlong - len * 0.5;
        const alongOverlap = len * 0.5 + alongClear - Math.abs(alongDiff);
        const perpOverlap = perpClear - Math.abs(sPerp);

        if (alongOverlap > 0 && perpOverlap > 0) {
          if (perpOverlap <= alongOverlap) {
            const signP = sPerp >= 0 ? 1 : -1;
            x += wnx * signP * perpOverlap;
            z += wnz * signP * perpOverlap;
          } else {
            const signA = alongDiff >= 0 ? 1 : -1;
            x += ux * signA * alongOverlap;
            z += uz * signA * alongOverlap;
          }
        }
      }
    }

    return { x, z };
  }

  private handleResize(): void {
    const w = Math.max(1, this.container.clientWidth);
    const h = Math.max(1, this.container.clientHeight);
    this.renderer.setSize(w, h, false);

    this.perspCamera.aspect = w / h;
    this.recomputeDrawerOffset();
    if (this.drawerOffsetPx > 0.5 && w >= 860 && this.viewMode === '3d') {
      this.perspCamera.setViewOffset(w, h, this.drawerOffsetPx, 0, w, h);
    } else {
      this.drawerOffsetPx = 0;
      this.perspCamera.clearViewOffset();
    }
    this.perspCamera.updateProjectionMatrix();

    const aspect = w / h;
    this.orthoCamera.left = -ORTHO_BASE_FRUSTUM * aspect;
    this.orthoCamera.right = ORTHO_BASE_FRUSTUM * aspect;
    this.orthoCamera.top = ORTHO_BASE_FRUSTUM;
    this.orthoCamera.bottom = -ORTHO_BASE_FRUSTUM;
    this.orthoCamera.updateProjectionMatrix();
    this.requestRender();
  }

  private applyHeldKeyboardNav(dt: number): boolean {
    if (this.heldNavKeys.size === 0 || !this.interactiveEnabled) return false;
    const ctrl = this.activeControls;

    let fwd = 0;
    let right = 0;
    let yaw = 0;
    if (this.heldNavKeys.has('w')) fwd += 1;
    if (this.heldNavKeys.has('s')) fwd -= 1;
    if (this.heldNavKeys.has('d')) right += 1;
    if (this.heldNavKeys.has('a')) right -= 1;
    if (this.viewMode === '3d') {
      if (this.heldNavKeys.has('q')) yaw -= 1;
      if (this.heldNavKeys.has('e')) yaw += 1;
    }

    const panLen = Math.hypot(fwd, right);
    if (panLen > 0) {
      const panSpeed =
        this.viewMode === '3d'
          ? THREE.MathUtils.clamp(this.perspControls.distance * 0.48, 1.8, 7.5)
          : THREE.MathUtils.clamp(6.0 / Math.max(0.45, this.orthoCamera.zoom), 1.4, 9.0);
      const nx = (right / panLen) * panSpeed * dt;
      const nz = (fwd / panLen) * panSpeed * dt;
      if (Math.abs(nx) > 1e-5) void ctrl.truck(nx, 0, true);
      if (Math.abs(nz) > 1e-5) void ctrl.forward(nz, true);
    }
    if (yaw !== 0 && this.viewMode === '3d') {
      void this.perspControls.rotate(yaw * 1.55 * dt, 0, true);
    }
    return panLen > 0 || yaw !== 0;
  }

  private animate = (): void => {
    this.rafId = 0;
    if (this.disposed || document.hidden) return;

    const dt = Math.min(this.clock.getDelta(), 0.05);
    this.elapsedSec += dt;

    let keepRunning = false;

    if (this.applyHeldKeyboardNav(dt)) {
      keepRunning = true;
    }

    const controlsUpdated = this.activeControls.update(dt);
    if (controlsUpdated) {
      keepRunning = true;
      this.syncAdaptiveFov();
    } else if (this.glideSmoothUntil > 0 && performance.now() >= this.glideSmoothUntil) {
      this.restoreInteractiveSmooth();
    }

    // Sims-style dynamic camera-facing wall cutaway update
    if (this.updateWallCutaways(dt, false)) {
      keepRunning = true;
    }

    if (this.viewMode === '3d' && Math.abs(this.drawerOffsetPx - this.drawerTargetOffsetPx) > 0.3) {
      const w = Math.max(1, this.container.clientWidth);
      const h = Math.max(1, this.container.clientHeight);
      this.drawerOffsetPx = THREE.MathUtils.lerp(
        this.drawerOffsetPx,
        this.drawerTargetOffsetPx,
        1 - Math.exp(-9 * dt),
      );
      if (this.drawerOffsetPx < 0.4 && this.drawerTargetOffsetPx === 0) {
        this.drawerOffsetPx = 0;
        this.perspCamera.clearViewOffset();
      } else {
        this.perspCamera.setViewOffset(w, h, this.drawerOffsetPx, 0, w, h);
      }
      this.perspCamera.updateProjectionMatrix();
      keepRunning = true;
    }

    if (this.hoverReticle && this.hoverFillMat && this.hoverEdgeMat) {
      const hoverAlpha = 1 - Math.exp(-14 * dt);
      this.hoverCurrentOpacity = THREE.MathUtils.lerp(
        this.hoverCurrentOpacity,
        this.hoverTargetOpacity,
        hoverAlpha,
      );
      if (this.hoverCurrentOpacity < 0.01 && this.hoverTargetOpacity === 0) {
        this.hoverCurrentOpacity = 0;
        this.hoverReticle.visible = false;
      } else {
        const settled = Math.abs(this.hoverCurrentOpacity - this.hoverTargetOpacity) < 0.01;
        if (settled) this.hoverCurrentOpacity = this.hoverTargetOpacity;
        this.hoverReticle.visible = true;
        this.hoverFillMat.opacity = 0.09 * this.hoverCurrentOpacity;
        this.hoverEdgeMat.opacity = 0.82 * this.hoverCurrentOpacity;
        if (!settled) keepRunning = true;
      }
    }

    if (this.activeBounces.size > 0 && this.handles) {
      const nowMs = performance.now();
      const durMs = 600;
      for (const [id, b] of Array.from(this.activeBounces.entries())) {
        const obj = this.handles.furnitureMeshes.get(id);
        if (!obj) {
          this.activeBounces.delete(id);
          continue;
        }
        const elapsed = nowMs - b.startMs;
        if (elapsed >= durMs) {
          obj.position.y = b.baseY;
          obj.rotation.y = b.baseRotY;
          obj.scale.set(b.baseScaleX, b.baseScaleY, b.baseScaleZ);
          this.activeBounces.delete(id);
        } else {
          const u = elapsed / durMs;
          const env = Math.exp(-4.5 * u);
          const hop = Math.abs(Math.sin(u * Math.PI * 2)) * 0.14 * env;
          const wiggle = Math.sin(u * Math.PI * 5) * 0.24 * env;
          const stretch = Math.sin(u * Math.PI * 4) * 0.14 * env;
          obj.position.y = b.baseY + hop;
          obj.rotation.y = b.baseRotY + wiggle;
          obj.scale.set(
            b.baseScaleX * (1 - stretch * 0.5),
            b.baseScaleY * (1 + stretch),
            b.baseScaleZ * (1 - stretch * 0.5),
          );
          keepRunning = true;
        }
      }
    }

    if (this.handles) {
      const sync = this.lighting.syncDevices(
        this.handles,
        this.hass,
        this.currentAtmo,
        this.elapsedSec,
        dt,
        this.config,
      );
      if (sync.animating) keepRunning = true;
      if (sync.doorsMoved || sync.shadowsMoved) this.renderer.shadowMap.needsUpdate = true;
    }

    this.renderer.render(this.scene, this.activeCamera);
    this.needsRender = false;

    if (keepRunning || performance.now() < this.continuousFramesUntil || this.needsRender) {
      this.rafId = requestAnimationFrame(this.animate);
    }
  };

  dispose(): void {
    this.disposed = true;
    this.clearHeldNavKeys();
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = 0;
    }
    if (this.clockTimer !== null) {
      clearInterval(this.clockTimer);
      this.clockTimer = null;
    }
    if (this.dprRestoreTimer !== null) {
      clearTimeout(this.dprRestoreTimer);
      this.dprRestoreTimer = null;
    }
    this.endInteractionVisuals();
    this.resizeObserver.disconnect();
    const el = this.renderer.domElement;
    el.removeEventListener('pointerdown', this.onPointerDown, true);
    el.removeEventListener('pointermove', this.onPointerMove);
    el.removeEventListener('pointerup', this.onPointerUp);
    el.removeEventListener('pointercancel', this.onPointerCancel);
    el.removeEventListener('pointerleave', this.onPointerLeave);
    el.removeEventListener('wheel', this.onCanvasWheelWake);
    el.removeEventListener('dblclick', this.onDoubleClick);
    window.removeEventListener('pointerup', this.onWindowPointerEnd);
    window.removeEventListener('pointercancel', this.onWindowPointerEnd);
    document.removeEventListener('visibilitychange', this.onVisibilityChange);
    this.perspControls.dispose();
    this.orthoControls.dispose();
    this.disposeTraceUnderlay();
    if (this.gridHelper) {
      this.scene.remove(this.gridHelper);
      this.gridHelper.dispose();
    }
    if (this.selectionRing) {
      this.scene.remove(this.selectionRing);
      disposeObject3D(this.selectionRing);
    }
    if (this.hoverReticle) {
      this.scene.remove(this.hoverReticle);
      disposeObject3D(this.hoverReticle);
    }
    if (this.handles) {
      this.scene.remove(this.handles.root);
      disposeObject3D(this.handles.root);
    }
    if (this.envRenderTarget) {
      this.scene.environment = null;
      this.envRenderTarget.dispose();
      this.envRenderTarget = null;
    }
    this.scene.background = null;
    this.lighting.dispose();
    this.renderer.dispose();
    el.remove();
  }
}
