import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import type { Home3DCardConfig, HomeAssistant, SelectedItemRef } from '../types';
import {
  buildDollhouseScene,
  disposeObject3D,
  type BuiltSceneHandles,
  type WallCutawayHandle,
} from './builder';
import { computeAtmosphere, SceneLighting, type AtmosphereMode, type AtmosphereState } from './lighting';
import { parseFiniteNumber } from '../state/entity-state';

export type ViewMode = '3d' | '2d';

export type InteractiveRef = { category: 'furniture' | 'device' | 'sprite'; id: string };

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
  onEmptyTap?: () => void;
  onCameraMove?: () => void;
  onInteractionEnd?: () => void;
  onHoverItem?: (hover: HoverItemInfo | null) => void;
  onViewModeSync?: (mode: ViewMode) => void;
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

const TOUCH_INTERACTION_DPR = 1.15;
const DPR_RESTORE_DELAY_MS = 180;
const POST_MULTITOUCH_COOLDOWN_MS = 180;

const FLOOR_PAN_Y = 0.25;
const CLOSEUP_TARGET_Y = 0.78;
const OVERVIEW_FOV = 26;
const CLOSEUP_FOV = 34;
const MIN_POLAR_3D = 0.18;
const MAX_POLAR_3D = 1.42;
const DAMPING_RATE = 11;
const DAMPING_EPS = 1e-4;

const ORTHO_BASE_FRUSTUM = 5.4;
const ORTHO_HEIGHT = 18;
const ORTHO_MIN_ZOOM = 0.45;
const ORTHO_MAX_ZOOM = 4.2;

type PointerGestureMode =
  | 'none'
  | 'pan'
  | 'orbit'
  | 'pending-edit-drag'
  | 'edit-drag'
  | 'multitouch';

interface TouchSnapshot {
  x: number;
  y: number;
}

export class DollhouseEngine {
  private readonly container: HTMLElement;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly lighting: SceneLighting;
  private readonly perspCamera: THREE.PerspectiveCamera;
  private readonly orthoCamera: THREE.OrthographicCamera;
  private activeCamera: THREE.Camera;
  /** Maintained purely as camera state container (controls.target / minDistance / maxDistance); unified input controller owns all gestures. */
  private readonly controls: OrbitControls;
  private readonly raycaster = new THREE.Raycaster();
  private readonly floorPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  private readonly floorPanPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -FLOOR_PAN_Y);
  private readonly pointer = new THREE.Vector2();
  private readonly clock = new THREE.Clock();

  private handles: BuiltSceneHandles | null = null;
  private solidWallMeshes: THREE.Object3D[] = [];
  private readonly upperWallMeshToHandle = new Map<THREE.Object3D, WallCutawayHandle>();
  private readonly wallShadowCasters = new Map<string, THREE.Mesh[]>();
  private readonly wallShadowOn = new Map<string, boolean>();
  private readonly wallCutawayTargetLow = new Set<string>();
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
  private currentAtmo: AtmosphereState = computeAtmosphere(12);
  private lastAtmoSignature = '';
  private lastStageBgCenter = '';
  private lastStageBgEdge = '';
  private selectedRef: SelectedItemRef | null = null;
  private hoveredRef: InteractiveRef | null = null;
  private forcedHighlightRef: InteractiveRef | null = null;
  private hasInitialEase = false;
  private elapsedSec = 0;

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
  private readonly tmpSpherical = new THREE.Spherical();
  private readonly panAnchorWorld = new THREE.Vector3();
  private hasPanAnchorWorld = false;
  private envRenderTarget: THREE.WebGLRenderTarget | null = null;
  private tracePlane: THREE.Mesh | null = null;
  private traceTexture: THREE.Texture | null = null;
  private traceVisible = false;
  private traceLoader = new THREE.TextureLoader();

  // Camera smooth animation state
  private animTargetPos: THREE.Vector3 | null = null;
  private animTargetLook: THREE.Vector3 | null = null;
  private animTargetZoom: number | null = null;
  private animSpeed = 6.5;
  private drawerOffsetPx = 0;
  private drawerTargetOffsetPx = 0;

  // Unified Classic 3D Model Showcase gesture state machine
  private readonly activePointers = new Set<number>();
  private readonly touchPoints = new Map<number, TouchSnapshot>();
  private gestureMode: PointerGestureMode = 'none';
  private primaryPointerId: number | null = null;
  private lastPrimaryPos = { x: 0, y: 0 };
  private pointerDownPos = { x: 0, y: 0 };
  private pointerDownTime = 0;
  private wasMultiTouch = false;
  private cameraMoved = false;
  private postMultiTouchUntil = 0;

  // 2-finger midpoint pinch-zoom + ground-plane pan trackers
  private hasPrevTwoFinger = false;
  private prevTouchDist = 0;
  private prevTouchMid = { x: 0, y: 0 };

  // Lightweight exponential damping (inertia) velocities for silky 3D showcase coasting
  private velAzimuth = 0;
  private velPolar = 0;
  private velPanX = 0;
  private velPanZ = 0;
  private lastMoveTimestampMs = 0;
  private lastVelocityInputMs = 0;

  // Edit-mode single-pointer drag ownership (only allowed on ALREADY-SELECTED item after >4px move)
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
    this.container = container;
    this.callbacks = callbacks;
    this.interactionClassTarget = container.closest('.root') ?? container.parentElement ?? container;

    this.isTouchDevice = detectTouchDevice();
    const dpr = window.devicePixelRatio || 1;
    this.idlePixelRatio = Math.min(dpr, 2);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#f3f2ee');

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
    this.renderer.setClearColor('#f3f2ee', 1);
    this.renderer.setPixelRatio(this.idlePixelRatio);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.shadowMap.needsUpdate = true;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.06;
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.renderer.domElement.style.touchAction = 'none';
    this.renderer.domElement.className = 'stage-canvas';
    this.container.appendChild(this.renderer.domElement);

    this.envRenderTarget = this.createStudioEnvironment();
    this.scene.environment = this.envRenderTarget.texture;
    this.scene.environmentIntensity = 0.55;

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
    this.orthoCamera.position.set(3.6, ORTHO_HEIGHT, 4.2);
    this.orthoCamera.up.set(0, 0, -1);
    this.orthoCamera.lookAt(3.6, 0, 4.2);

    this.activeCamera = this.perspCamera;

    // Keep OrbitControls disconnected from DOM input (enabled=false) so our unified gesture engine
    // owns 100% of pointer/touch/wheel events with zero fighting, zero pageX drift, and zero 2->1 snap!
    this.controls = new OrbitControls(this.perspCamera, this.renderer.domElement);
    this.controls.enabled = false;
    this.controls.enableDamping = false;
    this.controls.screenSpacePanning = false;
    this.controls.minPolarAngle = MIN_POLAR_3D;
    this.controls.maxPolarAngle = MAX_POLAR_3D;
    this.controls.minDistance = 1.45;
    this.controls.maxDistance = 42;
    this.controls.target.set(3.6, FLOOR_PAN_Y, 4.2);
    this.perspCamera.lookAt(this.controls.target);

    this.setupEditorHelpers();
    this.bindEvents();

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

  private createStudioEnvironment(): THREE.WebGLRenderTarget {
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    pmrem.compileEquirectangularShader();

    const envScene = new THREE.Scene();
    envScene.background = new THREE.Color('#eae5dc');

    const topPanel = new THREE.Mesh(
      new THREE.PlaneGeometry(14, 14),
      new THREE.MeshBasicMaterial({ color: '#ffffff', side: THREE.DoubleSide }),
    );
    topPanel.position.set(0, 7, 0);
    topPanel.rotation.x = Math.PI / 2;
    envScene.add(topPanel);

    const warmSoftbox = new THREE.Mesh(
      new THREE.PlaneGeometry(10, 6),
      new THREE.MeshBasicMaterial({ color: '#fff2df', side: THREE.DoubleSide }),
    );
    warmSoftbox.position.set(7, 3.5, 5);
    warmSoftbox.lookAt(0, 0, 0);
    envScene.add(warmSoftbox);

    const coolSoftbox = new THREE.Mesh(
      new THREE.PlaneGeometry(10, 6),
      new THREE.MeshBasicMaterial({ color: '#dce9f7', side: THREE.DoubleSide }),
    );
    coolSoftbox.position.set(-7, 4, -5);
    coolSoftbox.lookAt(0, 0, 0);
    envScene.add(coolSoftbox);

    const warmFloor = new THREE.Mesh(
      new THREE.PlaneGeometry(18, 18),
      new THREE.MeshBasicMaterial({ color: '#c8b69d', side: THREE.DoubleSide }),
    );
    warmFloor.position.set(0, -4, 0);
    warmFloor.rotation.x = -Math.PI / 2;
    envScene.add(warmFloor);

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
    el.addEventListener('pointerdown', this.onPointerDown);
    el.addEventListener('pointermove', this.onPointerMove);
    el.addEventListener('pointerup', this.onPointerUp);
    el.addEventListener('pointercancel', this.onPointerCancel);
    el.addEventListener('pointerleave', this.onPointerLeave);
    el.addEventListener('wheel', this.onWheel, { passive: false });
    el.addEventListener('contextmenu', this.onContextMenu);
    window.addEventListener('pointerup', this.onWindowPointerEnd);
    window.addEventListener('pointercancel', this.onWindowPointerEnd);
    document.addEventListener('visibilitychange', this.onVisibilityChange);
  }

  private onContextMenu = (ev: MouseEvent): void => {
    ev.preventDefault();
  };

  private onVisibilityChange = (): void => {
    if (document.hidden) {
      if (this.rafId) {
        cancelAnimationFrame(this.rafId);
        this.rafId = 0;
      }
      return;
    }
    this.clock.getDelta();
    this.requestRender(400);
  };

  /** Returns true while the user is actively touching/gesturing or a camera tween is running. */
  isInteracting(): boolean {
    return (
      this.interactingFlag ||
      this.activePointers.size > 0 ||
      this.animTargetPos !== null ||
      this.draggingRef !== null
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
        this.activePointers.size > 0 || this.animTargetPos !== null || this.draggingRef !== null;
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
    this.renderer.domElement.style.touchAction = enabled ? 'none' : 'pan-y';
    if (!enabled) {
      this.clearHover();
      this.resetDampingVelocity();
      this.gestureMode = 'none';
      this.primaryPointerId = null;
      this.hasPanAnchorWorld = false;
    }
  }

  // ---------------------------------------------------------------------------
  // Classic 3D Showcase & 2D Floor-Plane Camera Primitives + Adaptive Lens
  // ---------------------------------------------------------------------------

  private resetDampingVelocity(): void {
    this.velAzimuth = 0;
    this.velPolar = 0;
    this.velPanX = 0;
    this.velPanZ = 0;
    this.lastVelocityInputMs = 0;
  }

  private hasDampingVelocity(): boolean {
    return (
      Math.abs(this.velAzimuth) > DAMPING_EPS ||
      Math.abs(this.velPolar) > DAMPING_EPS ||
      Math.abs(this.velPanX) > DAMPING_EPS ||
      Math.abs(this.velPanZ) > DAMPING_EPS
    );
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

  /** Synchronizes perspective FOV, elevated close-up focus height, and horizontal pan plane to current zoom distance. */
  private syncAdaptiveCameraLens(): void {
    const target = this.controls.target;
    const dist = this.perspCamera.position.distanceTo(target);
    const { fov, targetY } = this.computeAdaptiveLensForDist(dist);

    if (Math.abs(fov - this.perspCamera.fov) > 0.04) {
      this.perspCamera.fov = fov;
      this.perspCamera.updateProjectionMatrix();
    }

    const dy = targetY - target.y;
    if (Math.abs(dy) > 1e-5) {
      target.y = targetY;
      this.perspCamera.position.y += dy;
    }
    this.floorPanPlane.constant = -target.y;
    this.perspCamera.lookAt(target);
    this.perspCamera.updateMatrixWorld();
  }

  /** Intersects a viewport client coordinate with the active horizontal pan plane (`y = controls.target.y`). */
  private intersectFloorPanPlane(clientX: number, clientY: number, out: THREE.Vector3): boolean {
    const rect = this.renderer.domElement.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return false;
    this.pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this.pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.pointer, this.perspCamera);
    const hit = this.raycaster.ray.intersectPlane(this.floorPanPlane, out);
    if (!hit) return false;
    // Clamp grazing rays far away near horizon so pan never explodes
    const maxRaySpan = Math.max(24, this.controls.maxTargetRadius * 3.5);
    const center = this.controls.cursor;
    const dx = out.x - center.x;
    const dz = out.z - center.z;
    const dist = Math.hypot(dx, dz);
    if (dist > maxRaySpan) {
      const s = maxRaySpan / dist;
      out.x = center.x + dx * s;
      out.z = center.z + dz * s;
    }
    return true;
  }

  /** Clamps `controls.target` inside `maxTargetRadius`, syncing adaptive height/FOV while preserving camera offset. */
  private clampTargetToFloorBounds(): void {
    const target = this.controls.target;
    const offset = this.tmpVec.copy(this.perspCamera.position).sub(target);
    const dist = offset.length();
    const { fov, targetY } = this.computeAdaptiveLensForDist(dist);

    target.y = targetY;
    const cx = this.controls.cursor.x;
    const cz = this.controls.cursor.z;
    const dx = target.x - cx;
    const dz = target.z - cz;
    const maxR = Math.max(4, this.controls.maxTargetRadius);
    const horizDist = Math.hypot(dx, dz);
    if (horizDist > maxR) {
      const s = maxR / horizDist;
      target.x = cx + dx * s;
      target.z = cz + dz * s;
    }

    this.perspCamera.position.copy(target).add(offset);
    this.floorPanPlane.constant = -target.y;
    if (Math.abs(fov - this.perspCamera.fov) > 0.04) {
      this.perspCamera.fov = fov;
      this.perspCamera.updateProjectionMatrix();
    }
    this.perspCamera.lookAt(target);
    this.perspCamera.updateMatrixWorld();
  }

  /** Screen-space fallback pan along the horizontal ground plane (used for trackpad wheel & steep rays). */
  private pan3DByScreenDelta(dxPx: number, dyPx: number): void {
    const rect = this.renderer.domElement.getBoundingClientRect();
    if (rect.height <= 0) return;

    const target = this.controls.target;
    const dist = this.perspCamera.position.distanceTo(target);
    const fovRad = THREE.MathUtils.degToRad(this.perspCamera.fov);
    const worldPerPx = (2 * dist * Math.tan(fovRad * 0.5)) / rect.height;

    // Project camera right & forward onto horizontal XZ plane so panning NEVER changes height
    const right = new THREE.Vector3().setFromMatrixColumn(this.perspCamera.matrixWorld, 0);
    right.y = 0;
    if (right.lengthSq() > 1e-6) right.normalize();

    const forward = new THREE.Vector3();
    this.perspCamera.getWorldDirection(forward);
    forward.y = 0;
    if (forward.lengthSq() > 1e-6) forward.normalize();

    // Scale forward speed gently by viewing elevation so steep low views feel balanced
    const rel = this.tmpVec.copy(this.perspCamera.position).sub(target);
    const sinElev = Math.max(0.32, rel.y / Math.max(0.01, rel.length()));

    const shiftX = -dxPx * worldPerPx * right.x + (dyPx * worldPerPx / sinElev) * forward.x;
    const shiftZ = -dxPx * worldPerPx * right.z + (dyPx * worldPerPx / sinElev) * forward.z;

    target.x += shiftX;
    target.z += shiftZ;
    this.perspCamera.position.x += shiftX;
    this.perspCamera.position.z += shiftZ;
    this.clampTargetToFloorBounds();
  }

  /** 1:1 floor-anchored pan: keeps `panAnchorWorld` pinned directly beneath `(clientX, clientY)`. */
  private pan3DToMatchAnchor(clientX: number, clientY: number): void {
    if (!this.hasPanAnchorWorld) return;
    const curHit = this.tmpVec2;
    if (!this.intersectFloorPanPlane(clientX, clientY, curHit)) return;

    const dx = this.panAnchorWorld.x - curHit.x;
    const dz = this.panAnchorWorld.z - curHit.z;
    // Guard against grazing-angle jumps
    const stepLen = Math.hypot(dx, dz);
    const maxStep = 1.6;
    const scale = stepLen > maxStep ? maxStep / stepLen : 1;

    const sx = dx * scale;
    const sz = dz * scale;
    this.controls.target.x += sx;
    this.controls.target.z += sz;
    this.perspCamera.position.x += sx;
    this.perspCamera.position.z += sz;
    this.clampTargetToFloorBounds();
  }

  /** Orbits 3D camera around `controls.target` while keeping `target.y = FLOOR_PAN_Y` and `phi ∈ [MIN_POLAR_3D, MAX_POLAR_3D]`. */
  private orbit3D(deltaAzimuthRad: number, deltaPolarRad: number): void {
    const target = this.controls.target;
    const rel = this.tmpVec.copy(this.perspCamera.position).sub(target);

    // Azimuth orbit around vertical axis (positive delta orbits camera left -> model spins right)
    if (Math.abs(deltaAzimuthRad) > 1e-6) {
      const cos = Math.cos(deltaAzimuthRad);
      const sin = Math.sin(deltaAzimuthRad);
      const rx = rel.x * cos - rel.z * sin;
      const rz = rel.x * sin + rel.z * cos;
      rel.x = rx;
      rel.z = rz;
    }

    // Apply polar pitch tilt around target (clamped cleanly inside [MIN_POLAR_3D, MAX_POLAR_3D])
    if (Math.abs(deltaPolarRad) > 1e-6) {
      this.tmpSpherical.setFromVector3(rel);
      this.tmpSpherical.phi = THREE.MathUtils.clamp(
        this.tmpSpherical.phi + deltaPolarRad,
        MIN_POLAR_3D,
        MAX_POLAR_3D,
      );
      rel.setFromSpherical(this.tmpSpherical);
    }

    this.perspCamera.position.copy(target).add(rel);
    this.clampTargetToFloorBounds();
  }

  /**
   * Zooms 3D camera smoothly toward the exact floor point under `(clientX, clientY)`
   * while keeping `controls.target.y` locked at `FLOOR_PAN_Y` (never dives underground or climbs into the sky!).
   * `zoomFactor > 1` zooms IN (reduces distance); `zoomFactor < 1` zooms OUT (increases distance).
   */
  private zoom3DAtClientPoint(zoomFactor: number, clientX: number, clientY: number): void {
    if (!Number.isFinite(zoomFactor) || zoomFactor <= 0) return;
    const target = this.controls.target;
    const rel = this.tmpVec.copy(this.perspCamera.position).sub(target);
    const prevDist = rel.length();
    const nextDist = THREE.MathUtils.clamp(
      prevDist / zoomFactor,
      this.controls.minDistance,
      this.controls.maxDistance,
    );
    const actualRatio = nextDist / Math.max(1e-5, prevDist);
    if (Math.abs(actualRatio - 1) < 1e-5) return;

    const anchor = this.tmpVec2;
    const hasAnchor = this.intersectFloorPanPlane(clientX, clientY, anchor);

    // Scale camera distance along view ray
    rel.multiplyScalar(actualRatio);
    this.perspCamera.position.copy(target).add(rel);

    // Shift both camera and target horizontally so the floor point under the cursor stays pinned!
    if (hasAnchor) {
      const shiftX = (anchor.x - target.x) * (1 - actualRatio);
      const shiftZ = (anchor.z - target.z) * (1 - actualRatio);
      target.x += shiftX;
      target.z += shiftZ;
      this.perspCamera.position.x += shiftX;
      this.perspCamera.position.z += shiftZ;
    }

    this.clampTargetToFloorBounds();
  }

  // ---------------------------------------------------------------------------
  // Wheel / Trackpad Gesture Handler (Smooth Cursor-Anchored Zoom in 3D & 2D)
  // ---------------------------------------------------------------------------

  private onWheel = (ev: WheelEvent): void => {
    if (!this.interactiveEnabled) return;
    ev.preventDefault();

    this.resetDampingVelocity();
    this.animTargetPos = null;
    this.animTargetLook = null;
    this.animTargetZoom = null;
    this.clearHover();
    this.beginInteraction();
    this.callbacks.onCameraMove?.();

    // Normalize line/page wheel modes, then clamp gently so mouse wheel, trackpad scroll,
    // and trackpad pinch all zoom smoothly toward the cursor with zero 10x jumps!
    let normDelta = ev.deltaY;
    if (ev.deltaMode === 1) normDelta *= 16;
    else if (ev.deltaMode === 2) normDelta *= 100;
    const clamped = THREE.MathUtils.clamp(normDelta, -40, 40);
    const rate = ev.ctrlKey ? 0.014 : 0.0045;
    const zoomFactor = Math.exp(-clamped * rate);

    if (this.viewMode === '2d') {
      this.zoom2DAtClientPoint(zoomFactor, ev.clientX, ev.clientY);
    } else {
      this.zoom3DAtClientPoint(zoomFactor, ev.clientX, ev.clientY);
    }
    this.requestRender();
  };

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
    this.wallShadowCasters.clear();
    this.wallShadowOn.clear();
    this.wallCutawayTargetLow.clear();
    for (const wall of this.handles.wallCutaways) {
      for (const mesh of wall.upperSolidMeshes) {
        this.upperWallMeshToHandle.set(mesh, wall);
      }
      this.wallShadowCasters.set(
        wall.id,
        wall.upperSolidMeshes.filter((m) => m.castShadow),
      );
      this.wallShadowOn.set(wall.id, true);
    }

    const center = this.getCenter();
    const size = new THREE.Vector3();
    this.handles.roomCenterBounds.getSize(size);
    this.controls.cursor.set(center.x, FLOOR_PAN_Y, center.z);
    this.controls.maxTargetRadius = Math.max(Math.max(size.x, size.z) * 0.95, 6.0);

    this.resetDampingVelocity();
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
        this.callbacks.onViewModeSync?.('3d');
        if (!this.hasInitialEase) {
          this.hasInitialEase = true;
          this.focusRoom(null, false);
          const target = this.controls.target.clone();
          const finalPos = this.perspCamera.position.clone();
          const rel = finalPos.clone().sub(target);
          const startRel = rel.clone().multiplyScalar(1.12);
          const cos = Math.cos(-0.14);
          const sin = Math.sin(-0.14);
          const rx = startRel.x * cos - startRel.z * sin;
          const rz = startRel.x * sin + startRel.z * cos;
          this.perspCamera.position.set(target.x + rx, target.y + startRel.y + 0.5, target.z + rz);
          this.perspCamera.lookAt(target);
          this.syncAdaptiveCameraLens();
          this.animTargetPos = finalPos;
          this.animTargetLook = target;
          this.animTargetZoom = null;
          this.animSpeed = 4.2;
        } else {
          this.focusRoom(null, false);
        }
      }
    }
    this.updateWallCutaways(0, true);
    this.refreshAtmosphere();
    this.invalidateShadows();
    this.requestRender(650);
  }

  /**
   * Sims-style dynamic camera-facing wall cutaway controller:
   * - 2D mode: every wall stands full height (`targetOpen = 1`).
   * - 3D mode: front outer walls facing the camera lower smoothly (with diagonal hysteresis);
   *   interior partition walls stay up in Overview and lower when blocking a focused room.
   * Returns `true` while any wall is actively animating.
   */
  private updateWallCutaways(dt: number, instant = false): boolean {
    if (!this.handles || this.handles.wallCutaways.length === 0) return false;

    const is2D = this.viewMode === '2d';
    if (is2D) {
      this.wallCutawayTargetLow.clear();
    }

    const camX = this.perspCamera.position.x;
    const camZ = this.perspCamera.position.z;

    let focusRoomCenterX = 0;
    let focusRoomCenterZ = 0;
    let hasFocusRoom = false;
    if (!is2D && this.currentRoomId && this.config) {
      const room = this.config.rooms.find((r) => r.id === this.currentRoomId);
      if (room) {
        this.tmpBox.makeEmpty();
        for (const b of [room.bounds, ...(room.extra_bounds ?? [])]) {
          this.tmpBox.expandByPoint(this.tmpVec.set(b.x, 0, b.z));
          this.tmpBox.expandByPoint(this.tmpVec.set(b.x + b.width, 0, b.z + b.depth));
        }
        if (!this.tmpBox.isEmpty()) {
          this.tmpBox.getCenter(this.tmpBoxCenter);
          focusRoomCenterX = this.tmpBoxCenter.x;
          focusRoomCenterZ = this.tmpBoxCenter.z;
          hasFocusRoom = true;
        }
      }
    }

    let animating = false;
    let shadowDirty = false;
    const blend = instant ? 1 : 1 - Math.exp(-12 * dt);

    for (const wall of this.handles.wallCutaways) {
      let targetOpen = 1;

      if (!is2D) {
        const dxCam = camX - wall.midX;
        const dzCam = camZ - wall.midZ;
        const camDist = Math.hypot(dxCam, dzCam);
        const toCamX = camDist > 1e-4 ? dxCam / camDist : 0;
        const toCamZ = camDist > 1e-4 ? dzCam / camDist : 0;

        if (wall.isOuter) {
          const dotOut = wall.normalX * toCamX + wall.normalZ * toCamZ;
          const wasLow = this.wallCutawayTargetLow.has(wall.id);
          const shouldLower = instant ? dotOut > 0.12 : wasLow ? dotOut > 0.06 : dotOut > 0.18;
          if (shouldLower) {
            this.wallCutawayTargetLow.add(wall.id);
            targetOpen = 0;
          } else {
            this.wallCutawayTargetLow.delete(wall.id);
          }
        } else if (hasFocusRoom && this.currentRoomId && wall.adjacentRoomIds.includes(this.currentRoomId)) {
          const rDx = focusRoomCenterX - wall.midX;
          const rDz = focusRoomCenterZ - wall.midZ;
          const rLen = Math.hypot(rDx, rDz);
          if (rLen > 1e-4) {
            const toRoomX = rDx / rLen;
            const toRoomZ = rDz / rLen;
            const camSide = dxCam * wall.normalX + dzCam * wall.normalZ;
            const roomSide = rDx * wall.normalX + rDz * wall.normalZ;
            const oppositeSides = camSide * roomSide < 0;
            const dotCamRoom = toCamX * toRoomX + toCamZ * toRoomZ;
            const wasLow = this.wallCutawayTargetLow.has(wall.id);
            const dotThreshold = instant ? -0.15 : wasLow ? -0.08 : -0.20;
            if (oppositeSides && dotCamRoom < dotThreshold) {
              this.wallCutawayTargetLow.add(wall.id);
              targetOpen = 0;
            } else {
              this.wallCutawayTargetLow.delete(wall.id);
            }
          } else {
            this.wallCutawayTargetLow.delete(wall.id);
          }
        } else {
          this.wallCutawayTargetLow.delete(wall.id);
        }
      }

      if (instant) {
        wall.currentOpen = targetOpen;
      } else {
        const diff = targetOpen - wall.currentOpen;
        if (Math.abs(diff) < 0.008) {
          wall.currentOpen = targetOpen;
        } else {
          wall.currentOpen += diff * blend;
          animating = true;
        }
      }

      const open = wall.currentOpen;
      wall.upperGroup.scale.y = Math.max(0.001, open);
      wall.upperGroup.visible = open > 0.03;
      wall.detailGroup.visible = open > 0.72;
      wall.cutawayCapMesh.visible = open < 0.15;

      const showAttached = open > 0.55;
      for (const obj of wall.attachedObjects) {
        if (obj.visible !== showAttached) {
          obj.visible = showAttached;
        }
      }

      const shouldCastShadow = open > 0.5;
      if (this.wallShadowOn.get(wall.id) !== shouldCastShadow) {
        this.wallShadowOn.set(wall.id, shouldCastShadow);
        const casters = this.wallShadowCasters.get(wall.id);
        if (casters && casters.length > 0) {
          for (const mesh of casters) {
            mesh.castShadow = shouldCastShadow;
          }
          shadowDirty = true;
        }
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
    // Synchronize 3D lamps/emissives immediately in the same JS turn (0ms optimistic reflection!)
    if (this.handles) {
      const sync = this.lighting.syncDevices(
        this.handles,
        this.hass,
        this.currentAtmo.nightFactor,
        this.elapsedSec,
        0.016,
      );
      if (sync.doorsMoved) this.renderer.shadowMap.needsUpdate = true;
    }
    this.requestRender(250);
  }

  setViewMode(mode: ViewMode, animate = true): void {
    this.viewMode = mode;
    this.clearHover();
    this.resetDampingVelocity();
    this.animTargetPos = null;
    this.animTargetLook = null;
    this.animTargetZoom = null;
    this.gestureMode = 'none';
    this.primaryPointerId = null;
    this.hasPanAnchorWorld = false;

    if (mode === '2d') {
      this.activeCamera = this.orthoCamera;
      this.drawerTargetOffsetPx = 0;
      this.drawerOffsetPx = 0;
      this.perspCamera.clearViewOffset();
      this.perspCamera.updateProjectionMatrix();
      this.orthoCamera.up.set(0, 0, -1);
      this.focusRoom(this.currentRoomId, false);
    } else {
      this.activeCamera = this.perspCamera;
      this.recomputeDrawerOffset();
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
      this.clearHover();
    }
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
    this.clearHover();
    this.resetDampingVelocity();
    this.beginInteraction();
    const target = this.controls.target.clone();
    const rel = this.perspCamera.position.clone().sub(target);
    const { targetY } = this.computeAdaptiveLensForDist(rel.length());
    target.y = targetY;
    const angle = Math.PI / 2;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    const nx = rel.x * cos - rel.z * sin;
    const nz = rel.x * sin + rel.z * cos;
    this.animTargetLook = target;
    this.animTargetPos = target.clone().add(new THREE.Vector3(nx, rel.y, nz));
    this.animTargetZoom = null;
    this.animSpeed = 6.8;
    this.requestRender(650);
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

  getAtmosphere(): AtmosphereState {
    return this.currentAtmo;
  }

  private getEffectiveHour(): { hour: number; mode: AtmosphereMode } {
    if (this.manualHour !== null) return { hour: this.manualHour, mode: 'simulated' };
    if (this.config?.theme_mode === 'day') return { hour: 11.5, mode: 'fixed_day' };
    if (this.config?.theme_mode === 'night') return { hour: 21.5, mode: 'fixed_night' };

    // Always preserve true local clock hour in realtime mode — live sun.sun elevationDeg/azimuthDeg
    // already drives nightFactor & lighting, so 18:15 winter sunset reads `🌙 18:15` instead of `21:00`!
    const now = new Date();
    const localHour = now.getHours() + now.getMinutes() / 60;
    return { hour: localHour, mode: 'realtime' };
  }

  private refreshAtmosphere(): void {
    const northAngleDeg = this.config?.north_angle ?? 0;
    const sunId = this.config?.sun_entity ?? 'sun.sun';
    const sunEntity = this.hass?.states?.[sunId];

    const { hour, mode } = this.getEffectiveHour();
    const useRealtimeSun = mode === 'realtime';

    const rawElev = parseFiniteNumber(sunEntity?.attributes?.elevation);
    const rawAz = parseFiniteNumber(sunEntity?.attributes?.azimuth);
    const elevationDeg = useRealtimeSun && rawElev !== null ? rawElev : undefined;
    const azimuthDeg = useRealtimeSun && rawAz !== null ? rawAz : undefined;

    const atmo = computeAtmosphere(hour, { elevationDeg, azimuthDeg, northAngleDeg, mode });
    this.currentAtmo = atmo;
    const shadowDirty = this.lighting.applyAtmosphere(this.scene, this.handles, atmo, this.getCenter());
    if (shadowDirty) {
      this.renderer.shadowMap.needsUpdate = true;
    }

    // Mutate CSS vars & notify HUD ONLY when atmosphere values actually changed
    if (atmo.bgCenterHex !== this.lastStageBgCenter) {
      this.lastStageBgCenter = atmo.bgCenterHex;
      this.container.style.setProperty('--stage-bg-center', atmo.bgCenterHex);
    }
    if (atmo.bgEdgeHex !== this.lastStageBgEdge) {
      this.lastStageBgEdge = atmo.bgEdgeHex;
      this.container.style.setProperty('--stage-bg-edge', atmo.bgEdgeHex);
    }
    this.renderer.toneMappingExposure = THREE.MathUtils.lerp(1.06, 1.14, atmo.nightFactor);

    const roundedMin = Math.floor(atmo.hour * 60);
    const sig = `${roundedMin}|${atmo.nightFactor.toFixed(2)}|${atmo.mode}|${atmo.source}|${Math.round(atmo.elevationDeg)}|${Math.round(atmo.azimuthDeg)}`;
    if (sig !== this.lastAtmoSignature) {
      this.lastAtmoSignature = sig;
      this.callbacks.onAtmosphereChange?.(atmo);
    }
    this.requestRender();
  }

  focusRoom(roomId: string | null, animate = true): void {
    if (!this.config || !this.handles) return;
    this.currentRoomId = roomId;
    this.clearHover();
    this.resetDampingVelocity();
    if (animate) this.beginInteraction();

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

      if (animate) {
        this.animTargetPos = new THREE.Vector3(boxCenter.x, ORTHO_HEIGHT, boxCenter.z);
        this.animTargetLook = new THREE.Vector3(boxCenter.x, 0, boxCenter.z);
        this.animTargetZoom = orthoZoom;
        this.animSpeed = 7.5;
      } else {
        this.orthoCamera.position.set(boxCenter.x, ORTHO_HEIGHT, boxCenter.z);
        this.orthoCamera.up.set(0, 0, -1);
        this.orthoCamera.lookAt(boxCenter.x, 0, boxCenter.z);
        this.orthoCamera.zoom = orthoZoom;
        this.orthoCamera.updateProjectionMatrix();
        this.orthoCamera.updateMatrixWorld();
      }
      this.requestRender(animate ? 550 : 0);
      return;
    }

    // Choose clean 3D showcase viewing angle:
    // - Overview: classic SE isometric angle
    // - Single room: crisp interior showcase elevation (phi ≈ 0.88 rad) looking cleanly into cutaway interior
    let dir: THREE.Vector3;
    if (roomId) {
      let hx = customOffset ? customOffset[0] : this.perspCamera.position.x - this.controls.target.x;
      let hz = customOffset ? customOffset[2] : this.perspCamera.position.z - this.controls.target.z;
      const hLen = Math.hypot(hx, hz);
      if (hLen < 0.05) {
        hx = 1.04;
        hz = 1.1;
      } else {
        hx /= hLen;
        hz /= hLen;
      }
      const roomPhi = 0.88;
      const sinPhi = Math.sin(roomPhi);
      dir = new THREE.Vector3(hx * sinPhi, Math.cos(roomPhi), hz * sinPhi).normalize();
    } else {
      dir = customOffset
        ? new THREE.Vector3(...customOffset).normalize()
        : new THREE.Vector3(1.04, 1.46, 1.1).normalize();
    }

    const fwd = dir.clone().negate();
    const camRight = new THREE.Vector3().crossVectors(fwd, THREE.Object3D.DEFAULT_UP).normalize();
    const camUp = new THREE.Vector3().crossVectors(camRight, fwd).normalize();

    const fillV = roomId ? (aspect < 0.8 ? 0.72 : 0.80) : aspect < 0.8 ? 0.68 : 0.74;
    const fillH = roomId ? (aspect < 0.8 ? 0.86 : 0.84) : aspect < 0.8 ? 0.84 : 0.78;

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
    const desiredDist = Math.max(this.controls.minDistance, minFitDist, customDist);

    const finalLens = this.computeAdaptiveLensForDist(desiredDist);
    effectiveTarget.y = finalLens.targetY;

    this.controls.maxDistance = Math.max(42, desiredDist * 1.75);

    const desiredPos = effectiveTarget.clone().addScaledVector(dir, desiredDist);
    if (animate) {
      this.animTargetPos = desiredPos;
      this.animTargetLook = effectiveTarget;
      this.animTargetZoom = null;
      this.animSpeed = 6.5;
    } else {
      this.perspCamera.position.copy(desiredPos);
      this.controls.target.copy(effectiveTarget);
      this.syncAdaptiveCameraLens();
      this.updateWallCutaways(0, true);
    }
    this.requestRender(animate ? 650 : 0);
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

  private findObjectForRef(ref: SelectedItemRef): THREE.Object3D | null {
    if (!this.handles) return null;
    if (ref.category === 'furniture') return this.handles.furnitureMeshes.get(ref.id) ?? null;
    if (ref.category === 'device') return this.handles.deviceHandles.get(ref.id)?.root ?? null;
    if (ref.category === 'sprite') return this.handles.spriteMeshes.get(ref.id) ?? null;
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
            out.union(this.tmpItemBox);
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

  private toLocalCoords(ev: PointerEvent): { x: number; y: number } {
    const rect = this.container.getBoundingClientRect();
    return {
      x: ev.clientX - rect.left,
      y: ev.clientY - rect.top,
    };
  }

  private updatePointerNDC(ev: PointerEvent): void {
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointer.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
    this.pointer.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;
  }

  private pickInteractive(ev: PointerEvent, skipPassiveFloor = false): InteractiveRef | null {
    if (!this.handles) return null;
    this.updatePointerNDC(ev);
    this.raycaster.setFromCamera(this.pointer, this.activeCamera);

    let closestWallDist = Infinity;
    if (!this.editMode && this.solidWallMeshes.length > 0) {
      const blockingWalls: THREE.Object3D[] = [];
      for (const wallMesh of this.solidWallMeshes) {
        if (!this.isObjectEffectivelyVisible(wallMesh)) continue;
        const cutaway = this.upperWallMeshToHandle.get(wallMesh);
        if (cutaway && cutaway.currentOpen < 0.5) continue;
        blockingWalls.push(wallMesh);
      }
      if (blockingWalls.length > 0) {
        const wallHits = this.raycaster.intersectObjects(blockingWalls, false);
        if (wallHits.length > 0) {
          closestWallDist = wallHits[0].distance;
        }
      }
    }

    const hits = this.raycaster.intersectObjects(this.handles.interactiveObjects, true);
    for (const h of hits) {
      if (!this.isObjectEffectivelyVisible(h.object)) continue;
      if (h.object.userData?.isContactShadow) continue;
      if (h.distance > closestWallDist + 0.025) break;

      const { category, id } = h.object.userData as { category?: string; id?: string };
      if ((category === 'device' || category === 'furniture' || category === 'sprite') && id) {
        if (skipPassiveFloor && category === 'furniture' && !this.isHoverableFurniture(id)) {
          continue;
        }
        return { category, id };
      }
    }
    return null;
  }

  private intersectFloor(ev: PointerEvent): THREE.Vector3 | null {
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
    if (sx < 0 || sx > w || sy < 0 || sy > h) return fallbackLocal;
    return { x: sx, y: sy };
  }

  /** Zooms the vertical 2D orthographic camera around an exact viewport client coordinate (scroll-invariant). */
  private zoom2DAtClientPoint(zoomFactor: number, clientX: number, clientY: number): void {
    const rect = this.renderer.domElement.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const ndcX = ((clientX - rect.left) / rect.width) * 2 - 1;
    const ndcY = -((clientY - rect.top) / rect.height) * 2 + 1;

    const before = new THREE.Vector3(ndcX, ndcY, 0).unproject(this.orthoCamera);
    const nextZoom = THREE.MathUtils.clamp(
      this.orthoCamera.zoom * zoomFactor,
      ORTHO_MIN_ZOOM,
      ORTHO_MAX_ZOOM,
    );
    if (Math.abs(nextZoom - this.orthoCamera.zoom) < 1e-5) return;

    this.orthoCamera.zoom = nextZoom;
    this.orthoCamera.updateProjectionMatrix();
    const after = new THREE.Vector3(ndcX, ndcY, 0).unproject(this.orthoCamera);

    this.orthoCamera.position.x += before.x - after.x;
    this.orthoCamera.position.z += before.z - after.z;
    this.orthoCamera.position.y = ORTHO_HEIGHT;
    this.orthoCamera.up.set(0, 0, -1);
    this.orthoCamera.lookAt(this.orthoCamera.position.x, 0, this.orthoCamera.position.z);
    this.orthoCamera.updateMatrixWorld();
  }

  private pan2DByScreenDelta(dxPx: number, dyPx: number): void {
    const rect = this.renderer.domElement.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const visW = (this.orthoCamera.right - this.orthoCamera.left) / this.orthoCamera.zoom;
    const visH = (this.orthoCamera.top - this.orthoCamera.bottom) / this.orthoCamera.zoom;
    this.orthoCamera.position.x -= (dxPx / rect.width) * visW;
    this.orthoCamera.position.z -= (dyPx / rect.height) * visH;
    this.orthoCamera.position.y = ORTHO_HEIGHT;
    this.orthoCamera.up.set(0, 0, -1);
    this.orthoCamera.lookAt(this.orthoCamera.position.x, 0, this.orthoCamera.position.z);
    this.orthoCamera.updateMatrixWorld();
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
    this.updateSelectionRing();
    this.callbacks.onDragCancel?.(ref, this.dragStartPos.x, this.dragStartPos.z);
    this.invalidateShadows();
  }

  private resetTwoFingerTrackers(): void {
    if (this.touchPoints.size === 2) {
      const pts = Array.from(this.touchPoints.values());
      this.prevTouchDist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      this.prevTouchMid = {
        x: (pts[0].x + pts[1].x) * 0.5,
        y: (pts[0].y + pts[1].y) * 0.5,
      };
      this.hasPrevTwoFinger = true;
    } else {
      this.hasPrevTwoFinger = false;
      this.prevTouchDist = 0;
    }
  }

  // ---------------------------------------------------------------------------
  // Unified Classic 3D Model Showcase Pointer Event Handlers
  // ---------------------------------------------------------------------------

  private onPointerDown = (ev: PointerEvent): void => {
    if (!this.interactiveEnabled) return;
    this.beginInteraction();

    this.resetDampingVelocity();
    this.animTargetPos = null;
    this.animTargetLook = null;
    this.animTargetZoom = null;

    this.activePointers.add(ev.pointerId);
    if (ev.pointerType === 'touch') {
      this.touchPoints.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
    }

    if (this.activePointers.size > 1) {
      this.wasMultiTouch = true;
      this.gestureMode = 'multitouch';
      this.pendingEditDragRef = null;
      this.hasPanAnchorWorld = false;
      this.lastMoveTimestampMs = performance.now();
      this.clearHover();
      this.callbacks.onCameraMove?.();

      // P0-6: Immediately rollback any uncommitted edit drag when 2nd finger lands
      if (this.draggingRef) {
        this.cancelActiveDrag();
      }
      this.resetTwoFingerTrackers();
      return;
    }

    // Fresh single pointer down
    const now = performance.now();
    this.wasMultiTouch = false;
    this.cameraMoved = false;
    this.primaryPointerId = ev.pointerId;
    this.pointerDownPos = { x: ev.clientX, y: ev.clientY };
    this.lastPrimaryPos = { x: ev.clientX, y: ev.clientY };
    this.pointerDownTime = now;
    this.lastMoveTimestampMs = now;
    this.pendingEditDragRef = null;
    this.hasPanAnchorWorld = false;

    // Edit Mode Anti-Accidental-Drag: ONLY arm drag if pressing down on the ALREADY-SELECTED item!
    if (
      this.editMode &&
      this.selectedRef &&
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
          this.pendingEditDragRef = picked;
          this.dragPointerId = ev.pointerId;
          this.dragStartPos = { x: obj.position.x, z: obj.position.z };
          this.dragActuallyMoved = false;
          this.dragOffset.set(obj.position.x - floorHit.x, 0, obj.position.z - floorHit.z);
          this.gestureMode = 'pending-edit-drag';
          this.renderer.domElement.setPointerCapture(ev.pointerId);
          return;
        }
      }
    }

    if (this.viewMode === '3d') {
      // Classic 3D Model Showcase:
      // - Right-drag / Middle-drag / Shift+Left / Alt+Left -> 1:1 ground-plane PAN (y = FLOOR_PAN_Y)
      // - Touch 1-finger / Mouse Left-drag -> smooth 3D ORBIT around controls.target
      const isMousePan =
        ev.pointerType !== 'touch' &&
        (ev.button === 2 || ev.button === 1 || (ev.button === 0 && (ev.shiftKey || ev.altKey)));

      if (isMousePan) {
        this.gestureMode = 'pan';
        this.hasPanAnchorWorld = this.intersectFloorPanPlane(ev.clientX, ev.clientY, this.panAnchorWorld);
        this.renderer.domElement.setPointerCapture(ev.pointerId);
        return;
      }

      if (ev.pointerType === 'touch' || ev.button === 0) {
        this.gestureMode = 'orbit';
        if (ev.pointerType !== 'touch') {
          this.renderer.domElement.setPointerCapture(ev.pointerId);
        }
      }
      return;
    }

    // 2D Mode: Touch 1-finger / Mouse Left, Middle, or Right drag -> 1:1 flat top-down PAN
    if (ev.pointerType === 'touch' || ev.button === 0 || ev.button === 1 || ev.button === 2) {
      this.gestureMode = 'pan';
      if (ev.pointerType !== 'touch') {
        this.renderer.domElement.setPointerCapture(ev.pointerId);
      }
    }
  };

  private onPointerLeave = (): void => {
    this.clearHover();
  };

  private cleanupPointer(pointerId: number): void {
    const wasTwoTouch = this.touchPoints.size >= 2;
    this.activePointers.delete(pointerId);
    this.touchPoints.delete(pointerId);

    if (this.primaryPointerId === pointerId) {
      this.primaryPointerId = null;
      this.hasPanAnchorWorld = false;
    }

    if (wasTwoTouch && this.touchPoints.size === 1) {
      // Zero 2->1 release-snap: kill damping velocity, engage cooldown, and reset remaining finger anchor!
      this.resetDampingVelocity();
      this.postMultiTouchUntil = performance.now() + POST_MULTITOUCH_COOLDOWN_MS;
      const [remId, remPt] = Array.from(this.touchPoints.entries())[0];
      this.primaryPointerId = remId;
      this.lastPrimaryPos = { x: remPt.x, y: remPt.y };
      this.pointerDownPos = { x: remPt.x, y: remPt.y };
      this.lastMoveTimestampMs = performance.now();
      this.hasPanAnchorWorld = false;
      this.gestureMode = this.viewMode === '3d' ? 'orbit' : 'pan';
      this.resetTwoFingerTrackers();
      return;
    }

    if (wasTwoTouch || this.touchPoints.size < 2) {
      this.resetTwoFingerTrackers();
    }

    if (this.activePointers.size === 0) {
      const now = performance.now();
      const heldStill = now - this.lastVelocityInputMs > 80;
      const inMultiCooldown = now < this.postMultiTouchUntil;
      if (heldStill || inMultiCooldown || this.gestureMode === 'edit-drag') {
        this.resetDampingVelocity();
      } else if (this.hasDampingVelocity()) {
        this.velAzimuth *= 0.72;
        this.velPolar *= 0.72;
        this.velPanX *= 0.72;
        this.velPanZ *= 0.72;
        this.requestRender();
      }

      this.wasMultiTouch = false;
      this.gestureMode = 'none';
      this.pendingEditDragRef = null;
      this.hasPanAnchorWorld = false;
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
    this.resetDampingVelocity();
    this.pendingEditDragRef = null;
    this.cleanupPointer(ev.pointerId);
    this.clearHover();
  };

  private handleTwoFingerTouchMove(): void {
    const pts = Array.from(this.touchPoints.values());
    if (pts.length !== 2) return;
    const p0 = pts[0];
    const p1 = pts[1];

    const dist = Math.hypot(p1.x - p0.x, p1.y - p0.y);
    const midX = (p0.x + p1.x) * 0.5;
    const midY = (p0.y + p1.y) * 0.5;

    if (!this.hasPrevTwoFinger || this.prevTouchDist < 1) {
      this.resetTwoFingerTrackers();
      return;
    }

    const now = performance.now();
    const dtSample = THREE.MathUtils.clamp((now - this.lastMoveTimestampMs) / 1000, 0.012, 0.05);
    this.lastMoveTimestampMs = now;

    const dMidX = midX - this.prevTouchMid.x;
    const dMidY = midY - this.prevTouchMid.y;
    const pinchRatio = dist > 1 && this.prevTouchDist > 1 ? dist / this.prevTouchDist : 1;
    const isStrongPinch = Math.abs(pinchRatio - 1) > 0.025;

    if (this.viewMode === '2d') {
      const prevX = this.orthoCamera.position.x;
      const prevZ = this.orthoCamera.position.z;
      if (Math.abs(dMidX) > 0.1 || Math.abs(dMidY) > 0.1) {
        this.pan2DByScreenDelta(dMidX, dMidY);
      }
      if (!isStrongPinch && (Math.abs(dMidX) > 0.1 || Math.abs(dMidY) > 0.1)) {
        const wDx = this.orthoCamera.position.x - prevX;
        const wDz = this.orthoCamera.position.z - prevZ;
        this.velAzimuth = 0;
        this.velPolar = 0;
        this.velPanX = THREE.MathUtils.clamp(THREE.MathUtils.lerp(this.velPanX, wDx / dtSample, 0.45), -14, 14);
        this.velPanZ = THREE.MathUtils.clamp(THREE.MathUtils.lerp(this.velPanZ, wDz / dtSample, 0.45), -14, 14);
        this.lastVelocityInputMs = now;
      } else {
        this.resetDampingVelocity();
      }
      if (dist > 1 && this.prevTouchDist > 1) {
        this.zoom2DAtClientPoint(pinchRatio, midX, midY);
      }
    } else {
      // 3D Classic Model Showcase 2-finger: pure ground-plane pan + midpoint floor-anchored pinch zoom
      const prevTx = this.controls.target.x;
      const prevTz = this.controls.target.z;
      if (Math.abs(dMidX) > 0.1 || Math.abs(dMidY) > 0.1) {
        this.pan3DByScreenDelta(dMidX, dMidY);
      }
      if (!isStrongPinch && (Math.abs(dMidX) > 0.1 || Math.abs(dMidY) > 0.1)) {
        const wDx = this.controls.target.x - prevTx;
        const wDz = this.controls.target.z - prevTz;
        this.velAzimuth = 0;
        this.velPolar = 0;
        this.velPanX = THREE.MathUtils.clamp(THREE.MathUtils.lerp(this.velPanX, wDx / dtSample, 0.45), -14, 14);
        this.velPanZ = THREE.MathUtils.clamp(THREE.MathUtils.lerp(this.velPanZ, wDz / dtSample, 0.45), -14, 14);
        this.lastVelocityInputMs = now;
      } else {
        this.resetDampingVelocity();
      }
      if (Math.abs(pinchRatio - 1) > 0.001) {
        this.zoom3DAtClientPoint(pinchRatio, midX, midY);
      }
    }

    this.prevTouchDist = dist;
    this.prevTouchMid = { x: midX, y: midY };
    this.cameraMoved = true;
    this.callbacks.onCameraMove?.();
    this.requestRender();
  }

  private onPointerMove = (ev: PointerEvent): void => {
    if (!this.interactiveEnabled) return;

    if (ev.pointerType === 'touch' && this.touchPoints.has(ev.pointerId)) {
      this.touchPoints.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
      if (this.touchPoints.size === 2) {
        this.beginInteraction();
        this.handleTwoFingerTouchMove();
        return;
      }
    }

    // Edit-mode drag engagement (> 4px threshold on already-selected item)
    if (this.editMode && this.gestureMode === 'pending-edit-drag' && ev.pointerId === this.dragPointerId) {
      const movedPx = Math.hypot(ev.clientX - this.pointerDownPos.x, ev.clientY - this.pointerDownPos.y);
      if (movedPx > 4 && this.pendingEditDragRef) {
        this.draggingRef = this.pendingEditDragRef;
        this.pendingEditDragRef = null;
        this.gestureMode = 'edit-drag';
      } else {
        return;
      }
    }

    if (this.editMode && this.gestureMode === 'edit-drag' && this.draggingRef) {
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

    // Active single-pointer camera gesture (3D Orbit / Ground-Plane Pan / 2D Pan)
    if (
      ev.pointerId === this.primaryPointerId &&
      (this.gestureMode === 'pan' || this.gestureMode === 'orbit') &&
      this.activePointers.size === 1
    ) {
      const now = performance.now();
      if (ev.pointerType === 'touch' && now < this.postMultiTouchUntil) {
        // Absorb residual 2->1 finger jitter cleanly without triggering orbit or pan snap
        this.lastPrimaryPos = { x: ev.clientX, y: ev.clientY };
        this.pointerDownPos = { x: ev.clientX, y: ev.clientY };
        if (this.viewMode === '3d' && this.gestureMode === 'pan') {
          this.hasPanAnchorWorld = this.intersectFloorPanPlane(ev.clientX, ev.clientY, this.panAnchorWorld);
        }
        return;
      }

      const dx = ev.clientX - this.lastPrimaryPos.x;
      const dy = ev.clientY - this.lastPrimaryPos.y;
      const totalDist = Math.hypot(ev.clientX - this.pointerDownPos.x, ev.clientY - this.pointerDownPos.y);
      const startThreshold = ev.pointerType === 'touch' ? 6 : 3;

      if (!this.cameraMoved && totalDist < startThreshold) {
        return;
      }

      this.beginInteraction();

      const dtSample = THREE.MathUtils.clamp((now - this.lastMoveTimestampMs) / 1000, 0.012, 0.05);
      this.lastMoveTimestampMs = now;

      if (this.gestureMode === 'orbit' && this.viewMode === '3d') {
        const rect = this.renderer.domElement.getBoundingClientRect();
        const scale = (Math.PI * 1.45) / Math.max(240, rect.height);
        const dAz = dx * scale;
        const dPol = -dy * scale;
        this.orbit3D(dAz, dPol);
        this.velAzimuth = THREE.MathUtils.clamp(
          THREE.MathUtils.lerp(this.velAzimuth, dAz / dtSample, 0.45),
          -4.5,
          4.5,
        );
        this.velPolar = THREE.MathUtils.clamp(
          THREE.MathUtils.lerp(this.velPolar, dPol / dtSample, 0.45),
          -3.0,
          3.0,
        );
        this.velPanX = 0;
        this.velPanZ = 0;
        this.lastVelocityInputMs = now;
      } else if (this.viewMode === '2d') {
        const prevX = this.orthoCamera.position.x;
        const prevZ = this.orthoCamera.position.z;
        this.pan2DByScreenDelta(dx, dy);
        const wDx = this.orthoCamera.position.x - prevX;
        const wDz = this.orthoCamera.position.z - prevZ;
        this.velAzimuth = 0;
        this.velPolar = 0;
        this.velPanX = THREE.MathUtils.clamp(
          THREE.MathUtils.lerp(this.velPanX, wDx / dtSample, 0.45),
          -14,
          14,
        );
        this.velPanZ = THREE.MathUtils.clamp(
          THREE.MathUtils.lerp(this.velPanZ, wDz / dtSample, 0.45),
          -14,
          14,
        );
        this.lastVelocityInputMs = now;
      } else {
        const prevTx = this.controls.target.x;
        const prevTz = this.controls.target.z;
        if (!this.hasPanAnchorWorld) {
          this.hasPanAnchorWorld = this.intersectFloorPanPlane(
            this.lastPrimaryPos.x,
            this.lastPrimaryPos.y,
            this.panAnchorWorld,
          );
        }
        if (this.hasPanAnchorWorld) {
          this.pan3DToMatchAnchor(ev.clientX, ev.clientY);
        } else {
          this.pan3DByScreenDelta(dx, dy);
        }
        const wDx = this.controls.target.x - prevTx;
        const wDz = this.controls.target.z - prevTz;
        this.velAzimuth = 0;
        this.velPolar = 0;
        this.velPanX = THREE.MathUtils.clamp(
          THREE.MathUtils.lerp(this.velPanX, wDx / dtSample, 0.45),
          -14,
          14,
        );
        this.velPanZ = THREE.MathUtils.clamp(
          THREE.MathUtils.lerp(this.velPanZ, wDz / dtSample, 0.45),
          -14,
          14,
        );
        this.lastVelocityInputMs = now;
      }

      this.lastPrimaryPos = { x: ev.clientX, y: ev.clientY };
      this.cameraMoved = true;
      this.clearHover();
      this.callbacks.onCameraMove?.();
      this.requestRender();
      return;
    }

    // Suppress hover raycast while buttons pressed or touch active
    if (ev.buttons !== 0 || this.activePointers.size > 0 || ev.pointerType === 'touch') {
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
      this.renderer.domElement.style.cursor = 'pointer';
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
    const hadCameraMoved = this.cameraMoved;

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

    // Touch-friendly tap tolerances vs mouse precision, strictly gated against multitouch & camera movement
    const dist = Math.hypot(ev.clientX - this.pointerDownPos.x, ev.clientY - this.pointerDownPos.y);
    const dt = performance.now() - this.pointerDownTime;
    const isTouch = ev.pointerType === 'touch';
    const maxTapDist = isTouch ? 14 : 6;
    const maxTapDt = isTouch ? 450 : 350;
    const isNonPrimaryMouse = !isTouch && (ev.button !== 0 || ev.shiftKey || ev.altKey);

    if (hadMultiTouch || hadCameraMoved || isNonPrimaryMouse || dist > maxTapDist || dt > maxTapDt) {
      return;
    }

    const picked = this.pickInteractive(ev, !this.editMode);
    if (this.editMode) {
      // Edit mode tap: select clicked item (or deselect on empty space)
      this.selectedRef = picked;
      this.callbacks.onSelectEditItem?.(picked);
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
    } else {
      this.callbacks.onEmptyTap?.();
    }
  };

  private getItemFootprint(ref: SelectedItemRef): { halfX: number; halfZ: number; wallMounted: boolean } {
    if (!this.config) return { halfX: 0.16, halfZ: 0.16, wallMounted: false };
    if (ref.category === 'furniture') {
      const f = this.config.furniture.find((i) => i.id === ref.id);
      if (!f) return { halfX: 0.2, halfZ: 0.2, wallMounted: false };
      const wallMounted = f.kind === 'wall_poster' || f.kind === 'curtain' || f.kind === 'towel_rack';
      const rad = ((f.rotation ?? 0) * Math.PI) / 180;
      const c = Math.abs(Math.cos(rad));
      const s = Math.abs(Math.sin(rad));
      const hx = (f.width * c + f.depth * s) / 2;
      const hz = (f.width * s + f.depth * c) / 2;
      if (wallMounted) {
        return { halfX: Math.min(hx, 0.04), halfZ: Math.min(hz, 0.04), wallMounted: true };
      }
      return { halfX: Math.max(0.1, hx), halfZ: Math.max(0.1, hz), wallMounted: false };
    }
    if (ref.category === 'device') {
      const d = this.config.devices.find((i) => i.id === ref.id);
      const wallMounted =
        d?.kind === 'ac' ||
        d?.kind === 'door_sensor' ||
        (d?.kind === 'donut_lamp' && (d.y ?? 0) >= 0.8);
      if (wallMounted) return { halfX: 0.04, halfZ: 0.04, wallMounted: true };

      const obj = this.findObjectForRef(ref);
      if (obj) {
        this.computeVisibleBox(obj, this.tmpBox);
        if (!this.tmpBox.isEmpty()) {
          this.tmpBox.getSize(this.tmpBoxSize);
          return {
            halfX: Math.max(0.12, this.tmpBoxSize.x / 2),
            halfZ: Math.max(0.12, this.tmpBoxSize.z / 2),
            wallMounted: false,
          };
        }
      }
      const r = d?.kind === 'pc' ? 0.72 : d?.kind === 'tv' ? 0.36 : 0.16;
      return { halfX: r, halfZ: r, wallMounted: false };
    }
    return { halfX: 0.15, halfZ: 0.15, wallMounted: false };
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
    const { halfX, halfZ, wallMounted } = this.getItemFootprint(ref);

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

        const t = THREE.MathUtils.clamp(((x - wall.x1) * dx + (z - wall.z1) * dz) / lenSq, 0, 1);
        const along = t * len;

        const isVertical = Math.abs(dx) < 0.05;
        const isHorizontal = Math.abs(dz) < 0.05;
        const itemPerpHalf = isVertical ? halfX : isHorizontal ? halfZ : Math.min(halfX, halfZ);
        const itemAlongHalf = isVertical ? halfZ : isHorizontal ? halfX : Math.max(halfX, halfZ);

        const fitsThroughOpening =
          !wallMounted &&
          (wall.openings ?? []).some(
            (op) =>
              (op.type === 'door' || op.type === 'arch' || op.type === 'sliding_door') &&
              op.width >= itemAlongHalf * 2 + 0.04 &&
              Math.abs(along - op.offset) <= op.width * 0.5 - itemAlongHalf,
          );
        if (fitsThroughOpening) continue;

        const qx = wall.x1 + dx * t;
        const qz = wall.z1 + dz * t;
        const vx = x - qx;
        const vz = z - qz;
        const dist = Math.hypot(vx, vz);

        const wallHalf = (wall.thickness ?? 0.14) / 2;
        const minClear = wallMounted ? wallHalf + 0.005 : wallHalf + itemPerpHalf + 0.02;

        if (dist < minClear) {
          let nxDir: number;
          let nzDir: number;
          if (dist > 0.0001) {
            nxDir = vx / dist;
            nzDir = vz / dist;
          } else {
            nxDir = -dz / len;
            nzDir = dx / len;
          }
          x = qx + nxDir * minClear;
          z = qz + nzDir * minClear;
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

  private animate = (): void => {
    this.rafId = 0;
    if (this.disposed || document.hidden) return;

    const dt = Math.min(this.clock.getDelta(), 0.05);
    this.elapsedSec += dt;

    let keepRunning = false;

    if (this.animTargetPos && this.animTargetLook) {
      const alpha = 1 - Math.exp(-this.animSpeed * dt);
      if (this.viewMode === '2d') {
        this.orthoCamera.position.x = THREE.MathUtils.lerp(this.orthoCamera.position.x, this.animTargetPos.x, alpha);
        this.orthoCamera.position.z = THREE.MathUtils.lerp(this.orthoCamera.position.z, this.animTargetPos.z, alpha);
        this.orthoCamera.position.y = ORTHO_HEIGHT;
        if (this.animTargetZoom !== null) {
          this.orthoCamera.zoom = THREE.MathUtils.lerp(this.orthoCamera.zoom, this.animTargetZoom, alpha);
          this.orthoCamera.updateProjectionMatrix();
        }
        this.orthoCamera.up.set(0, 0, -1);
        this.orthoCamera.lookAt(this.orthoCamera.position.x, 0, this.orthoCamera.position.z);

        const posClose = Math.hypot(
          this.orthoCamera.position.x - this.animTargetPos.x,
          this.orthoCamera.position.z - this.animTargetPos.z,
        ) < 0.015;
        const zoomClose = this.animTargetZoom === null || Math.abs(this.orthoCamera.zoom - this.animTargetZoom) < 0.008;
        if (posClose && zoomClose) {
          this.orthoCamera.position.set(this.animTargetPos.x, ORTHO_HEIGHT, this.animTargetPos.z);
          if (this.animTargetZoom !== null) {
            this.orthoCamera.zoom = this.animTargetZoom;
            this.orthoCamera.updateProjectionMatrix();
          }
          this.orthoCamera.lookAt(this.animTargetPos.x, 0, this.animTargetPos.z);
          this.animTargetPos = null;
          this.animTargetLook = null;
          this.animTargetZoom = null;
        } else {
          keepRunning = true;
        }
      } else {
        this.perspCamera.position.lerp(this.animTargetPos, alpha);
        this.controls.target.lerp(this.animTargetLook, alpha);
        this.syncAdaptiveCameraLens();
        if (
          this.perspCamera.position.distanceTo(this.animTargetPos) < 0.025 &&
          this.controls.target.distanceTo(this.animTargetLook) < 0.025
        ) {
          this.perspCamera.position.copy(this.animTargetPos);
          this.controls.target.copy(this.animTargetLook);
          this.syncAdaptiveCameraLens();
          this.animTargetPos = null;
          this.animTargetLook = null;
          this.animTargetZoom = null;
        } else {
          keepRunning = true;
        }
      }
    } else if (this.activePointers.size === 0 && !this.draggingRef && this.hasDampingVelocity()) {
      // Silky exponential inertia decay after gesture release; snaps cleanly to 0 for idle RAF sleep
      const hasOrbitVel = Math.abs(this.velAzimuth) > DAMPING_EPS || Math.abs(this.velPolar) > DAMPING_EPS;
      const hasPanVel = Math.abs(this.velPanX) > DAMPING_EPS || Math.abs(this.velPanZ) > DAMPING_EPS;

      if (this.viewMode === '3d') {
        if (hasOrbitVel) {
          this.orbit3D(this.velAzimuth * dt, this.velPolar * dt);
        }
        if (hasPanVel) {
          this.controls.target.x += this.velPanX * dt;
          this.controls.target.z += this.velPanZ * dt;
          this.perspCamera.position.x += this.velPanX * dt;
          this.perspCamera.position.z += this.velPanZ * dt;
          this.clampTargetToFloorBounds();
        }
      } else if (hasPanVel) {
        this.orthoCamera.position.x += this.velPanX * dt;
        this.orthoCamera.position.z += this.velPanZ * dt;
        this.orthoCamera.position.y = ORTHO_HEIGHT;
        this.orthoCamera.up.set(0, 0, -1);
        this.orthoCamera.lookAt(this.orthoCamera.position.x, 0, this.orthoCamera.position.z);
        this.orthoCamera.updateMatrixWorld();
      }

      const decay = Math.exp(-DAMPING_RATE * dt);
      this.velAzimuth *= decay;
      this.velPolar *= decay;
      this.velPanX *= decay;
      this.velPanZ *= decay;

      if (Math.abs(this.velAzimuth) < DAMPING_EPS) this.velAzimuth = 0;
      if (Math.abs(this.velPolar) < DAMPING_EPS) this.velPolar = 0;
      if (Math.abs(this.velPanX) < DAMPING_EPS) this.velPanX = 0;
      if (Math.abs(this.velPanZ) < DAMPING_EPS) this.velPanZ = 0;

      if (this.hasDampingVelocity()) {
        keepRunning = true;
      }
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

    if (this.handles) {
      const sync = this.lighting.syncDevices(
        this.handles,
        this.hass,
        this.currentAtmo.nightFactor,
        this.elapsedSec,
        dt,
      );
      if (sync.animating) keepRunning = true;
      if (sync.doorsMoved) this.renderer.shadowMap.needsUpdate = true;
    }

    this.renderer.render(this.scene, this.activeCamera);
    this.needsRender = false;

    if (keepRunning || performance.now() < this.continuousFramesUntil || this.needsRender) {
      this.rafId = requestAnimationFrame(this.animate);
    }
  };

  dispose(): void {
    this.disposed = true;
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
    el.removeEventListener('pointerdown', this.onPointerDown);
    el.removeEventListener('pointermove', this.onPointerMove);
    el.removeEventListener('pointerup', this.onPointerUp);
    el.removeEventListener('pointercancel', this.onPointerCancel);
    el.removeEventListener('pointerleave', this.onPointerLeave);
    el.removeEventListener('wheel', this.onWheel);
    el.removeEventListener('contextmenu', this.onContextMenu);
    window.removeEventListener('pointerup', this.onWindowPointerEnd);
    window.removeEventListener('pointercancel', this.onWindowPointerEnd);
    document.removeEventListener('visibilitychange', this.onVisibilityChange);
    this.controls.dispose();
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
