import * as THREE from 'three';
import CameraControls from 'camera-controls';
import type {
  DeviceConfig,
  DoorPosterConfig,
  FurnitureConfig,
  MuseumInfo,
  PixelSpriteConfig,
} from '../types';
import { buildDoorPosterSpecimen, buildFurniture } from './models/furniture';
import { buildDevice } from './models/devices';
import { getPixelSpriteTexture } from './pixel-sprites';
import { disposeObject3D } from './builder';
import type { InteractiveRef } from './engine';

let museumControlsInstalled = false;
function ensureMuseumControlsInstalled(): void {
  if (museumControlsInstalled) return;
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
  museumControlsInstalled = true;
}

export interface MuseumSpecimen {
  id: string;
  key: string;
  ref: InteractiveRef;
  kind: 'furniture' | 'device' | 'door_poster' | 'sprite';
  title: string;
  category: string;
  room?: string;
  brand?: string;
  model?: string;
  price?: string;
  acquired?: string;
  comment?: string;
  specs?: string[];
  url?: string;
  featured?: boolean;
  museum?: MuseumInfo;
  furnitureConfig?: FurnitureConfig;
  deviceConfig?: DeviceConfig;
  doorPosterConfig?: DoorPosterConfig;
  spriteConfig?: PixelSpriteConfig;
}

export interface MuseumDeviceVisualState {
  isOn: boolean;
  available: boolean;
  brightness?: number;
  colorHex?: string;
  spinning?: boolean;
}

function prefersReducedMotion(): boolean {
  return (
    typeof window !== 'undefined' &&
    Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)
  );
}

export interface MuseumViewerOptions {
  isNight?: boolean;
  onAutoRotateChange?: (rotating: boolean) => void;
  onUserInteracted?: (dirty: boolean) => void;
}

/**
 * Lazy-loaded, self-contained 3D studio turntable viewer for the Museum Showcase modal.
 * Instantiated ONLY while the modal is open and 100% disposed on close (zero idle GPU/WebGL cost).
 */
export class MuseumViewerEngine {
  private readonly container: HTMLElement;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly controls: CameraControls;
  private readonly clock = new THREE.Clock();
  private readonly resizeObserver: ResizeObserver;

  private readonly keyLight: THREE.DirectionalLight;
  private readonly rimLight: THREE.DirectionalLight;
  private readonly hemiLight: THREE.HemisphereLight;
  private readonly shadowFloorMat: THREE.ShadowMaterial;
  private readonly floorHaloMat: THREE.MeshBasicMaterial;
  private readonly turntableGroup: THREE.Group;

  private envRenderTarget: THREE.WebGLRenderTarget | null = null;
  private bgCanvas: HTMLCanvasElement | null = null;
  private bgTexture: THREE.CanvasTexture | null = null;
  private specimenRoot: THREE.Group | null = null;
  private specimenDeviceHandle: ReturnType<typeof buildDevice> | null = null;
  private specimenDeviceKind: DeviceConfig['kind'] | undefined;
  private specimenWorldPoints: THREE.Vector3[] = [];
  private specimenViewDir = new THREE.Vector3(0.56, 0.34, 0.78).normalize();
  private lastVisualSig = '';
  private deviceSpinning = false;

  private isNight: boolean;
  private autoRotate = false;
  private userInteracted = false;
  private defaultHeroPos = new THREE.Vector3(1.55, 1.32, 2.05);
  private defaultHeroTarget = new THREE.Vector3(0, 0.45, 0);
  private readonly onAutoRotateChange?: (rotating: boolean) => void;
  private readonly onUserInteracted?: (dirty: boolean) => void;

  private rafId = 0;
  private needsRender = true;
  private disposed = false;

  constructor(container: HTMLElement, options: MuseumViewerOptions = {}) {
    ensureMuseumControlsInstalled();

    this.container = container;
    this.isNight = Boolean(options.isNight);
    this.onAutoRotateChange = options.onAutoRotateChange;
    this.onUserInteracted = options.onUserInteracted;

    this.scene = new THREE.Scene();

    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('webgl2', {
      alpha: false,
      antialias: true,
      depth: true,
      stencil: false,
      premultipliedAlpha: true,
      preserveDrawingBuffer: false,
      powerPreference: 'high-performance',
    });
    this.renderer = ctx
      ? new THREE.WebGLRenderer({ canvas, context: ctx, antialias: true })
      : new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.0;
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.renderer.domElement.style.touchAction = 'none';
    this.renderer.domElement.className = 'museum-canvas';
    this.renderer.domElement.tabIndex = 0;
    this.renderer.domElement.setAttribute('aria-label', '3D 藏品交互画布');
    this.container.appendChild(this.renderer.domElement);

    // Warm gallery PMREM environment for clean metal/glass highlights
    this.envRenderTarget = this.createStudioEnvironment();
    this.scene.environment = this.envRenderTarget.texture;
    this.scene.environmentIntensity = 0.36;

    // Three-point warm museum gallery lighting
    this.hemiLight = new THREE.HemisphereLight('#f8f5ef', '#b4a592', 0.72);
    this.scene.add(this.hemiLight);

    this.keyLight = new THREE.DirectionalLight('#fff6ea', 1.44);
    this.keyLight.position.set(2.4, 4.1, 2.8);
    this.keyLight.castShadow = true;
    this.keyLight.shadow.mapSize.set(1024, 1024);
    this.keyLight.shadow.camera.near = 0.5;
    this.keyLight.shadow.camera.far = 14;
    const d = 1.9;
    this.keyLight.shadow.camera.left = -d;
    this.keyLight.shadow.camera.right = d;
    this.keyLight.shadow.camera.top = d;
    this.keyLight.shadow.camera.bottom = -d;
    this.keyLight.shadow.bias = -0.0002;
    this.keyLight.shadow.normalBias = 0.008;
    this.keyLight.shadow.radius = 4.6;
    this.scene.add(this.keyLight);

    this.rimLight = new THREE.DirectionalLight('#dde8f4', 0.56);
    this.rimLight.position.set(-2.6, 2.4, -2.5);
    this.scene.add(this.rimLight);

    // Seamless gallery shadow-catcher floor (zero clunky CAD cylinder disk!)
    this.shadowFloorMat = new THREE.ShadowMaterial({
      color: '#1e1913',
      opacity: 0.16,
      depthWrite: false,
    });
    const shadowFloor = new THREE.Mesh(new THREE.PlaneGeometry(7.5, 7.5), this.shadowFloorMat);
    shadowFloor.rotation.x = -Math.PI / 2;
    shadowFloor.position.set(0, -0.001, 0);
    shadowFloor.receiveShadow = true;
    this.scene.add(shadowFloor);

    // Ultra-soft radial studio puddle beneath object for grounded museum poise (zero hard CAD ring)
    const haloCanvas = document.createElement('canvas');
    haloCanvas.width = 128;
    haloCanvas.height = 128;
    const hctx = haloCanvas.getContext('2d');
    if (hctx) {
      const hg = hctx.createRadialGradient(64, 64, 4, 64, 64, 62);
      hg.addColorStop(0, 'rgba(38, 32, 24, 0.42)');
      hg.addColorStop(0.55, 'rgba(38, 32, 24, 0.12)');
      hg.addColorStop(1, 'rgba(38, 32, 24, 0)');
      hctx.fillStyle = hg;
      hctx.fillRect(0, 0, 128, 128);
    }
    const haloTex = new THREE.CanvasTexture(haloCanvas);
    haloTex.userData = { disposable: true };
    this.floorHaloMat = new THREE.MeshBasicMaterial({
      map: haloTex,
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
    });
    const floorHalo = new THREE.Mesh(new THREE.PlaneGeometry(1.72, 1.72), this.floorHaloMat);
    floorHalo.rotation.x = -Math.PI / 2;
    floorHalo.position.set(0, -0.0015, 0);
    this.scene.add(floorHalo);

    this.turntableGroup = new THREE.Group();
    this.turntableGroup.name = 'museum:turntable';
    this.scene.add(this.turntableGroup);

    const w = Math.max(1, container.clientWidth);
    const h = Math.max(1, container.clientHeight);
    this.camera = new THREE.PerspectiveCamera(32, w / h, 0.04, 40);
    this.camera.position.copy(this.defaultHeroPos);

    this.controls = new CameraControls(this.camera, this.renderer.domElement);
    this.controls.dollyToCursor = true;
    this.controls.smoothTime = 0.14;
    this.controls.draggingSmoothTime = 0.06;
    this.controls.minPolarAngle = 0.15;
    this.controls.maxPolarAngle = 1.65;
    this.controls.minDistance = 0.95;
    this.controls.maxDistance = 6.2;
    this.controls.dollySpeed = 0.8;
    this.controls.truckSpeed = 1.2;
    this.controls.restThreshold = 0.008;
    this.controls.mouseButtons.left = CameraControls.ACTION.ROTATE;
    this.controls.mouseButtons.right = CameraControls.ACTION.TRUCK;
    this.controls.mouseButtons.middle = CameraControls.ACTION.TRUCK;
    this.controls.mouseButtons.wheel = CameraControls.ACTION.DOLLY;
    this.controls.touches.one = CameraControls.ACTION.TOUCH_ROTATE;
    this.controls.touches.two = CameraControls.ACTION.TOUCH_DOLLY_TRUCK;
    this.controls.touches.three = CameraControls.ACTION.TOUCH_TRUCK;
    void this.controls.setLookAt(
      this.defaultHeroPos.x,
      this.defaultHeroPos.y,
      this.defaultHeroPos.z,
      this.defaultHeroTarget.x,
      this.defaultHeroTarget.y,
      this.defaultHeroTarget.z,
      false,
    );
    this.controls.update(0);

    this.controls.addEventListener('controlstart', () => {
      if (this.autoRotate) {
        this.autoRotate = false;
        this.onAutoRotateChange?.(false);
      }
      this.markUserInteracted(true);
      this.requestRender();
    });
    this.controls.addEventListener('control', () => this.requestRender());
    this.controls.addEventListener('transitionstart', () => this.requestRender());
    this.renderer.domElement.addEventListener('wheel', this.onWheelWake, { passive: true });
    document.addEventListener('visibilitychange', this.onVisibilityChange);

    this.applyTheme();

    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(this.container);
    this.handleResize();
    this.requestRender();
  }

  private markUserInteracted(dirty: boolean): void {
    if (this.userInteracted === dirty) return;
    this.userInteracted = dirty;
    this.onUserInteracted?.(dirty);
  }

  private onWheelWake = (): void => {
    if (this.autoRotate) {
      this.autoRotate = false;
      this.onAutoRotateChange?.(false);
    }
    this.markUserInteracted(true);
    this.requestRender();
  };

  private onVisibilityChange = (): void => {
    if (!document.hidden && !this.disposed) {
      this.clock.getDelta();
      this.requestRender();
    }
  };

  private createStudioEnvironment(): THREE.WebGLRenderTarget {
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    pmrem.compileEquirectangularShader();

    const envScene = new THREE.Scene();
    envScene.background = new THREE.Color('#dbd6cd');

    const topPanel = new THREE.Mesh(
      new THREE.PlaneGeometry(12, 12),
      new THREE.MeshBasicMaterial({ color: '#fcfbf8', side: THREE.DoubleSide }),
    );
    topPanel.position.set(0, 6, 0);
    topPanel.rotation.x = Math.PI / 2;
    envScene.add(topPanel);

    const keyBox = new THREE.Mesh(
      new THREE.PlaneGeometry(8, 5),
      new THREE.MeshBasicMaterial({ color: '#fff7eb', side: THREE.DoubleSide }),
    );
    keyBox.position.set(5, 3, 4);
    keyBox.lookAt(0, 0, 0);
    envScene.add(keyBox);

    const rimBox = new THREE.Mesh(
      new THREE.PlaneGeometry(8, 5),
      new THREE.MeshBasicMaterial({ color: '#e2ecf7', side: THREE.DoubleSide }),
    );
    rimBox.position.set(-5, 3, -4);
    rimBox.lookAt(0, 0, 0);
    envScene.add(rimBox);

    const rt = pmrem.fromScene(envScene, 0.04);
    disposeObject3D(envScene);
    pmrem.dispose();
    return rt;
  }

  setTheme(isNight: boolean): void {
    if (this.isNight === isNight) return;
    this.isNight = isNight;
    this.applyTheme();
    this.requestRender();
  }

  private applyTheme(): void {
    const centerHex = this.isNight ? '#35312b' : '#f5f2eb';
    const edgeHex = this.isNight ? '#1e1c19' : '#e6e1d7';
    this.renderer.setClearColor(centerHex, 1);

    if (!this.bgCanvas) {
      this.bgCanvas = document.createElement('canvas');
      this.bgCanvas.width = 512;
      this.bgCanvas.height = 512;
    }
    const ctx = this.bgCanvas.getContext('2d');
    if (ctx) {
      const grad = ctx.createRadialGradient(256, 224, 0, 256, 224, 368);
      grad.addColorStop(0, centerHex);
      grad.addColorStop(1, edgeHex);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 512, 512);

      // Subtle gallery paper grain harmonizing with main dollhouse backdrop
      let seed = 4219;
      const nextRand = () => {
        seed = (seed * 16807) % 2147483647;
        return (seed - 1) / 2147483646;
      };
      const darkA = this.isNight ? 0.036 : 0.018;
      const lightA = this.isNight ? 0.022 : 0.022;
      for (let i = 0; i < 1800; i++) {
        const px = nextRand() * 512;
        const py = nextRand() * 512;
        ctx.fillStyle =
          i % 2 === 0
            ? `rgba(42, 35, 28, ${darkA * (0.5 + nextRand() * 0.5)})`
            : `rgba(255, 252, 245, ${lightA * (0.5 + nextRand() * 0.5)})`;
        ctx.fillRect(px, py, 1.5, 1.5);
      }
    }
    if (!this.bgTexture) {
      this.bgTexture = new THREE.CanvasTexture(this.bgCanvas);
      this.bgTexture.colorSpace = THREE.SRGBColorSpace;
    } else {
      this.bgTexture.needsUpdate = true;
    }
    this.scene.background = this.bgTexture;

    this.shadowFloorMat.opacity = this.isNight ? 0.24 : 0.14;
    this.floorHaloMat.opacity = this.isNight ? 0.36 : 0.24;
    this.hemiLight.intensity = this.isNight ? 0.76 : 0.76;
    this.keyLight.intensity = this.isNight ? 1.46 : 1.44;
    this.rimLight.intensity = this.isNight ? 0.94 : 0.64;
  }

  setAutoRotate(enabled: boolean): void {
    if (this.autoRotate === enabled) return;
    this.autoRotate = enabled;
    this.onAutoRotateChange?.(enabled);
    if (this.specimenWorldPoints.length > 0) {
      this.computeSafeCameraPose(enabled);
      if (!this.userInteracted) {
        const smooth = !prefersReducedMotion();
        void this.controls.setLookAt(
          this.defaultHeroPos.x,
          this.defaultHeroPos.y,
          this.defaultHeroPos.z,
          this.defaultHeroTarget.x,
          this.defaultHeroTarget.y,
          this.defaultHeroTarget.z,
          smooth,
        );
        if (!smooth) this.controls.update(0);
      }
    }
    if (enabled) this.requestRender();
  }

  toggleAutoRotate(): boolean {
    this.setAutoRotate(!this.autoRotate);
    return this.autoRotate;
  }

  isAutoRotating(): boolean {
    return this.autoRotate;
  }

  resize(): void {
    this.handleResize();
  }

  resetView(animate = true): void {
    const doAnimate = animate && !prefersReducedMotion();
    this.turntableGroup.rotation.y = 0;
    this.markUserInteracted(false);
    void this.controls.setLookAt(
      this.defaultHeroPos.x,
      this.defaultHeroPos.y,
      this.defaultHeroPos.z,
      this.defaultHeroTarget.x,
      this.defaultHeroTarget.y,
      this.defaultHeroTarget.z,
      doAnimate,
    );
    if (!doAnimate) this.controls.update(0);
    this.requestRender();
  }

  /** Live-syncs controllable device materials & spinning parts inside the 3D postcard (dirty-checked). */
  syncDeviceVisualState(state: MuseumDeviceVisualState): void {
    const handle = this.specimenDeviceHandle;
    if (!handle || this.disposed) return;
    const sig = `${state.isOn ? 1 : 0}|${state.available ? 1 : 0}|${state.brightness ?? ''}|${state.colorHex ?? ''}|${state.spinning ? 1 : 0}`;
    if (sig === this.lastVisualSig) return;
    this.lastVisualSig = sig;

    const isPc = this.specimenDeviceKind === 'pc';
    const scale = state.isOn ? Math.max(0.28, state.brightness ?? 1) : 0;
    const tint = state.colorHex ? new THREE.Color(state.colorHex) : null;

    for (const mat of handle.emissiveMaterials) {
      if (tint && !isPc) {
        mat.emissive.copy(tint);
      }
      mat.emissiveIntensity = state.isOn ? (isPc ? 0.76 : 0.92 * scale) : 0.06;
    }
    if (handle.screenMat) {
      handle.screenMat.emissiveIntensity = state.isOn ? 0.68 : 0.04;
    }
    this.deviceSpinning = Boolean(state.spinning && handle.spinGroup && !prefersReducedMotion());
    this.requestRender();
  }

  /**
   * Computes exact default hero camera pose from the posed specimen's transformed mesh OBB corners
   * so EVERY model stays strictly within safe stage margins across desktop, portrait, and landscape!
   * When `includeSpinEnvelope` is true, also sweeps 8 turntable azimuth angles around Y so auto-rotate never clips.
   */
  private computeSafeCameraPose(includeSpinEnvelope = false): void {
    if (this.specimenWorldPoints.length === 0) return;

    const w = Math.max(120, this.container.clientWidth || 452);
    const h = Math.max(120, this.container.clientHeight || 318);
    const aspect = Math.max(0.45, w / h);
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();

    const dir = this.specimenViewDir.clone().normalize();
    const fwd = dir.clone().negate();
    const camRight = new THREE.Vector3().crossVectors(fwd, THREE.Object3D.DEFAULT_UP);
    if (camRight.lengthSq() < 1e-5) camRight.set(1, 0, 0);
    camRight.normalize();
    const camUp = new THREE.Vector3().crossVectors(camRight, fwd).normalize();

    let evalPoints = this.specimenWorldPoints;
    if (includeSpinEnvelope) {
      const swept: THREE.Vector3[] = [];
      for (let step = 0; step < 8; step++) {
        const ang = (step * Math.PI) / 4;
        const c = Math.cos(ang);
        const s = Math.sin(ang);
        for (const p of this.specimenWorldPoints) {
          swept.push(new THREE.Vector3(p.x * c + p.z * s, p.y, -p.x * s + p.z * c));
        }
      }
      evalPoints = swept;
    }

    const centroid = new THREE.Vector3();
    for (const p of evalPoints) centroid.add(p);
    centroid.divideScalar(evalPoints.length);

    let minRx = Infinity;
    let maxRx = -Infinity;
    let minRy = Infinity;
    let maxRy = -Infinity;
    for (const p of evalPoints) {
      const rel = p.clone().sub(centroid);
      const rx = rel.dot(camRight);
      const ry = rel.dot(camUp);
      if (rx < minRx) minRx = rx;
      if (rx > maxRx) maxRx = rx;
      if (ry < minRy) minRy = ry;
      if (ry > maxRy) maxRy = ry;
    }

    const optTarget = centroid
      .clone()
      .addScaledVector(camRight, (minRx + maxRx) * 0.5)
      .addScaledVector(camUp, (minRy + maxRy) * 0.5);

    const padX = Math.max(24, w * 0.06);
    const padTop = Math.max(30, h * 0.09);
    const padBottom = Math.max(40, h * 0.13);
    const safeHalfW = Math.max(0.48, 1 - (padX * 2) / w);
    const safeHalfH = Math.max(0.45, 1 - (padTop + padBottom) / h);
    const ndcShiftUp = (padBottom - padTop) / h;

    const tanV = Math.tan(THREE.MathUtils.degToRad(this.camera.fov * 0.5));
    const tanH = tanV * aspect;

    let minDist = 1.15;
    for (const p of evalPoints) {
      const rel = p.clone().sub(optTarget);
      const rx = Math.abs(rel.dot(camRight));
      const ry = Math.abs(rel.dot(camUp));
      const rz = rel.dot(dir);
      const needH = rx / (tanH * safeHalfW) + rz;
      const needV = ry / (tanV * safeHalfH) + rz;
      if (needH > minDist) minDist = needH;
      if (needV > minDist) minDist = needV;
    }

    const finalDist = minDist * 1.07;
    // Shift camera target slightly downward along camUp so the projected model lifts clearly above bottom hint
    optTarget.addScaledVector(camUp, -finalDist * tanV * ndcShiftUp);

    this.defaultHeroTarget.copy(optTarget);
    this.defaultHeroPos.copy(optTarget).addScaledVector(dir, finalDist);
  }

  /**
   * Swaps the displayed 3D specimen cleanly in place without recreating the WebGL context.
   */
  setSpecimen(specimen: MuseumSpecimen, initialVisual?: MuseumDeviceVisualState): void {
    if (this.disposed) return;
    this.specimenDeviceHandle = null;
    this.specimenDeviceKind = undefined;
    this.specimenWorldPoints = [];
    this.lastVisualSig = '';
    this.deviceSpinning = false;
    if (this.specimenRoot) {
      this.turntableGroup.remove(this.specimenRoot);
      disposeObject3D(this.specimenRoot);
      this.specimenRoot = null;
    }

    const holder = new THREE.Group();
    holder.name = `specimen:${specimen.id}`;
    const rawGroup = new THREE.Group();
    holder.add(rawGroup);

    const onAssetLoad = () => {
      if (!this.disposed) this.requestRender();
    };

    const isArtwork =
      specimen.kind === 'door_poster' || specimen.furnitureConfig?.kind === 'wall_poster';
    let deviceKind: DeviceConfig['kind'] | undefined;
    const furnitureKind = specimen.furnitureConfig?.kind;

    if (specimen.kind === 'furniture' && specimen.furnitureConfig) {
      // Mouse model faces -Z (front buttons & MagSpeed wheel) with left thumb wing on -X;
      // rotate 180° so the iconic front + thumb wheel present cleanly toward the +X/+Z hero camera.
      const heroRot = furnitureKind === 'mouse' ? 180 : 0;
      buildFurniture(
        { ...specimen.furnitureConfig, x: 0, y: 0, z: 0, rotation: heroRot },
        rawGroup,
        { hasCustomBedding: false, onAssetLoad },
      );
      // Prop dakimakura forward at a 39° gallery easel incline (+X tilts -Z head up and +Y art face toward +Z camera)
      if (furnitureKind === 'dakimakura') {
        rawGroup.rotation.x = 0.68;
      }
    } else if (specimen.kind === 'device' && specimen.deviceConfig) {
      deviceKind = specimen.deviceConfig.kind;
      const handle = buildDevice(
        { ...specimen.deviceConfig, x: 0, y: 0, z: 0, rotation: 0 },
        rawGroup,
      );
      this.specimenDeviceHandle = handle;
      this.specimenDeviceKind = deviceKind;
      if (handle.pointLight) {
        handle.pointLight.intensity = 0;
      }
      if (handle.wallGlowMat) {
        handle.wallGlowMat.opacity = 0;
      }
    } else if (specimen.kind === 'door_poster' && specimen.doorPosterConfig) {
      const scroll = buildDoorPosterSpecimen(specimen.doorPosterConfig, onAssetLoad, true);
      rawGroup.add(scroll);
    } else if (specimen.kind === 'sprite' && specimen.spriteConfig) {
      const tex = getPixelSpriteTexture(
        specimen.spriteConfig.preset ?? 'cat_sleep',
        specimen.spriteConfig.image_url,
        onAssetLoad,
      );
      const standGroup = new THREE.Group();
      const base = new THREE.Mesh(
        new THREE.CylinderGeometry(0.28, 0.30, 0.032, 32),
        new THREE.MeshStandardMaterial({
          color: '#ede8de',
          roughness: 0.35,
          metalness: 0.05,
        }),
      );
      base.position.y = 0.016;
      const slot = new THREE.Mesh(
        new THREE.BoxGeometry(0.32, 0.022, 0.045),
        new THREE.MeshStandardMaterial({
          color: '#d8d1c4',
          roughness: 0.45,
        }),
      );
      slot.position.y = 0.036;
      const card = new THREE.Mesh(
        new THREE.PlaneGeometry(0.92, 0.92),
        new THREE.MeshStandardMaterial({
          map: tex,
          transparent: true,
          alphaTest: 0.15,
          side: THREE.DoubleSide,
          roughness: 0.45,
          metalness: 0.02,
        }),
      );
      card.position.y = 0.49;
      standGroup.add(base, slot, card);
      rawGroup.add(standGroup);
    }

    // Hide embedded room contact shadows / hit proxies & enable crisp studio castShadow on solid meshes
    rawGroup.updateWorldMatrix(true, true);
    const box = new THREE.Box3();
    const itemBox = new THREE.Box3();
    const visibleMeshes: THREE.Mesh[] = [];

    rawGroup.traverse((node) => {
      if (node.userData?.isContactShadow || node.userData?.isHitProxy) {
        node.visible = false;
        return;
      }
      if (node instanceof THREE.Mesh) {
        const mats = Array.isArray(node.material) ? node.material : [node.material];
        const allInvisible = mats.every(
          (m) => m && 'opacity' in m && (m as THREE.MeshBasicMaterial).opacity === 0,
        );
        if (allInvisible) {
          node.visible = false;
          return;
        }
        const isTransparent = mats.every((m) => m && 'transparent' in m && m.transparent);
        if (!isTransparent) {
          node.castShadow = true;
        }
        node.receiveShadow = true;
        visibleMeshes.push(node);
        itemBox.setFromObject(node);
        if (!itemBox.isEmpty()) {
          box.union(itemBox);
        }
      }
    });

    let scaledHeight = 0.8;
    if (!box.isEmpty()) {
      const size = new THREE.Vector3();
      const center = new THREE.Vector3();
      box.getSize(size);
      box.getCenter(center);

      const maxDim = Math.max(size.x, size.y, size.z, 0.04);
      const targetSpan = isArtwork ? 1.24 : 1.28;
      const scale = targetSpan / maxDim;

      rawGroup.scale.setScalar(scale);
      const liftY = isArtwork ? 0.1 : 0.002;
      rawGroup.position.set(
        -center.x * scale,
        -box.min.y * scale + liftY,
        -center.z * scale,
      );
      scaledHeight = size.y * scale + liftY;
    }

    this.turntableGroup.rotation.y = 0;
    this.turntableGroup.add(holder);
    this.specimenRoot = holder;
    holder.updateWorldMatrix(true, true);

    // Collect exact transformed local OBB corners of every visible mesh (accurate even for 39° tilted pillow!)
    const pts: THREE.Vector3[] = [];
    for (const mesh of visibleMeshes) {
      if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
      const lb = mesh.geometry.boundingBox;
      if (!lb || lb.isEmpty()) continue;
      const xs = [lb.min.x, lb.max.x];
      const ys = [lb.min.y, lb.max.y];
      const zs = [lb.min.z, lb.max.z];
      for (const x of xs) {
        for (const y of ys) {
          for (const z of zs) {
            pts.push(new THREE.Vector3(x, y, z).applyMatrix4(mesh.matrixWorld));
          }
        }
      }
    }
    this.specimenWorldPoints = pts;

    // Choose refined product-photography view direction by silhouette class
    if (isArtwork) {
      this.specimenViewDir.set(0.14, 0.06, 0.99).normalize();
    } else if (furnitureKind === 'dakimakura') {
      this.specimenViewDir.set(0.18, 0.24, 0.95).normalize();
    } else if (furnitureKind === 'bed' || furnitureKind === 'desk' || furnitureKind === 'scale') {
      this.specimenViewDir.set(0.52, 0.72, 0.72).normalize();
    } else if (deviceKind === 'pc') {
      this.specimenViewDir.set(0.48, 0.28, 0.84).normalize();
    } else if (deviceKind === 'humidifier' || deviceKind === 'raspberry_pi') {
      this.specimenViewDir.set(0.44, 0.42, 0.78).normalize();
    } else if (furnitureKind === 'mouse') {
      this.specimenViewDir.set(0.52, 0.44, 0.74).normalize();
    } else {
      const isFlat = scaledHeight < 0.44;
      this.specimenViewDir.set(0.56, isFlat ? 0.56 : 0.30, 0.78).normalize();
    }

    this.computeSafeCameraPose(this.autoRotate);

    if (this.specimenDeviceHandle) {
      this.syncDeviceVisualState(
        initialVisual ?? { isOn: true, available: true },
      );
    }

    void this.controls.setLookAt(
      this.defaultHeroPos.x,
      this.defaultHeroPos.y,
      this.defaultHeroPos.z,
      this.defaultHeroTarget.x,
      this.defaultHeroTarget.y,
      this.defaultHeroTarget.z,
      false,
    );
    this.controls.update(0);
    this.markUserInteracted(false);
    this.requestRender();
  }

  private handleResize(): void {
    if (this.disposed) return;
    const w = Math.max(1, this.container.clientWidth);
    const h = Math.max(1, this.container.clientHeight);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    // Always refresh default hero pose for the new viewport so Reset View stays safe after manual rotate + resize!
    if (this.specimenWorldPoints.length > 0) {
      this.computeSafeCameraPose(this.autoRotate);
      if (!this.userInteracted) {
        void this.controls.setLookAt(
          this.defaultHeroPos.x,
          this.defaultHeroPos.y,
          this.defaultHeroPos.z,
          this.defaultHeroTarget.x,
          this.defaultHeroTarget.y,
          this.defaultHeroTarget.z,
          false,
        );
        this.controls.update(0);
      }
    }
    this.requestRender();
  }

  requestRender(): void {
    if (this.disposed) return;
    this.needsRender = true;
    if (!document.hidden && !this.rafId) {
      this.clock.getDelta();
      this.rafId = requestAnimationFrame(this.animate);
    }
  }

  private animate = (): void => {
    this.rafId = 0;
    if (this.disposed || document.hidden) return;

    const dt = Math.min(this.clock.getDelta(), 0.05);
    let keepRunning = false;

    if (this.autoRotate) {
      this.turntableGroup.rotation.y += 0.26 * dt;
      keepRunning = true;
    }

    if (this.deviceSpinning && this.specimenDeviceHandle?.spinGroup) {
      this.specimenDeviceHandle.spinGroup.rotation.z -= 7.2 * dt;
      keepRunning = true;
    }

    if (this.controls.update(dt)) {
      keepRunning = true;
    }

    this.renderer.render(this.scene, this.camera);
    this.needsRender = false;

    if (keepRunning || this.needsRender) {
      this.rafId = requestAnimationFrame(this.animate);
    }
  };

  dispose(): void {
    this.disposed = true;
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = 0;
    }
    this.resizeObserver.disconnect();
    this.renderer.domElement.removeEventListener('wheel', this.onWheelWake);
    document.removeEventListener('visibilitychange', this.onVisibilityChange);
    this.controls.dispose();
    if (this.specimenRoot) {
      this.turntableGroup.remove(this.specimenRoot);
      disposeObject3D(this.specimenRoot);
      this.specimenRoot = null;
    }
    disposeObject3D(this.scene);
    if (this.envRenderTarget) {
      this.scene.environment = null;
      this.envRenderTarget.dispose();
      this.envRenderTarget = null;
    }
    if (this.bgTexture) {
      this.bgTexture.dispose();
      this.bgTexture = null;
    }
    this.bgCanvas = null;
    this.scene.background = null;
    const gl = this.renderer.getContext();
    this.renderer.dispose();
    gl?.getExtension('WEBGL_lose_context')?.loseContext();
    this.renderer.domElement.remove();
  }
}
