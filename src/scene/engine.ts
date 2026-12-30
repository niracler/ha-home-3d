import * as THREE from 'three';
import CameraControls from 'camera-controls';
import { acceleratedRaycast, computeBoundsTree, disposeBoundsTree } from 'three-mesh-bvh';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import type {
  DeviceBindingConfig,
  DioramaConfig,
  ExhibitConfig,
  RoomConfig,
} from '../schema/diorama.ts';
import {
  describeBindingState,
  type BindingState,
  type EntityStateMap,
  type TelemetryReading,
} from '../state/entity-state.ts';
import {
  DEFAULT_CUTAWAY_HEIGHT,
  computeOrthoHalfHeight,
  computePerspectiveFitDistance,
  evaluateCutawayStates,
  inferWallOutwardNormal,
  stepWallOpenness,
  type CutawayWallDescriptor,
  type ViewportMode,
} from './cutaway-math.ts';
import {
  POINTER_DRAG_THRESHOLD_PX,
  beginPointerGesture,
  cancelPointerGesture,
  consumePointerGestureLongPress,
  declutterMarkerPositions,
  finishPointerGesture,
  resolveClosestMarkerHit,
  updatePointerGestureMove,
  type PointerGestureState,
  type ScreenMarkerPoint,
} from './gestures.ts';
import {
  InteractionEffectManager,
  type TriggerInteractionResult,
} from './interactions.ts';
import {
  clampHorizontalEffectTravels as clampHorizontalEffectTravelsHelper,
  createCornerBracketBoxGeometry,
  createDeviceEffectRig,
  createSelectionFrameRig,
  disposeSelectionFrameRig,
  positionSelectionFrameOnBox,
  stepDeviceEffects,
  type DeviceEffectRig,
  type EffectTextureCache,
  type SelectionFrameRig,
} from './effects.ts';
import {
  DEFAULT_SAFE_AREA_INSETS,
  computeCameraTargetBoundary,
  computeOrbitCameraBasis,
  computeRevealOverlayOffsetDelta,
  computeSafeAreaFitParams,
  computeSafeAreaFocalOffset,
  computeSmartFocusAzimuth,
  projectBoxOntoCameraBasis,
  type SafeAreaInsets,
} from './framing.ts';
import {
  computeEffectiveRoomDaylightFactor,
  computeSunLighting,
  kelvinToHex,
  parseRoomIlluminance,
  type SunLightingPlan,
  type SunOverride,
} from './lighting.ts';

export { createCornerBracketBoxGeometry };
export type { SafeAreaInsets };

CameraControls.install({ THREE });
THREE.BufferGeometry.prototype.computeBoundsTree = computeBoundsTree;
THREE.BufferGeometry.prototype.disposeBoundsTree = disposeBoundsTree;
THREE.Mesh.prototype.raycast = acceleratedRaycast;

export interface ProjectedBindingMarker {
  bindingId: string;
  x: number;
  y: number;
  visible: boolean;
}

export interface InteractiveTargetRef {
  kind: 'binding' | 'exhibit';
  id: string;
}

export interface SceneEngineCallbacks {
  onSelectBinding?: (bindingId: string, state: BindingState) => void;
  onSelectExhibit?: (exhibitId: string, result: TriggerInteractionResult) => void;
  onInspectBinding?: (bindingId: string, state: BindingState) => void;
  onInspectExhibit?: (exhibitId: string) => void;
  onLongPressBinding?: (bindingId: string, state: BindingState) => void;
  onHoverBinding?: (bindingId: string | null) => void;
  onHoverTarget?: (target: InteractiveTargetRef | null) => void;
  onEmptyCanvasTap?: () => void;
  onCameraDragStart?: () => void;
  onFocusTarget?: (target: InteractiveTargetRef | null) => void;
  onLightingChange?: (plan: SunLightingPlan) => void;
  onViewModeChange?: (mode: ViewportMode) => void;
  onRoomChange?: (roomId: string | null) => void;
  onInteractionChange?: (interacting: boolean) => void;
  onFrameRendered?: (markers: readonly ProjectedBindingMarker[]) => void;
  onLoaded?: (info: LoadedDioramaInfo) => void;
  onError?: (error: Error) => void;
}

export interface LoadedDioramaInfo {
  modelUrl: string;
  cutawayWallIds: string[];
  roomIds: string[];
  missingRoomObjects: string[];
  boundNodeIds: string[];
  missingBindingObjects: string[];
  exhibitNodeIds: string[];
  missingExhibitObjects: string[];
}

export interface SceneEngineOptions {
  themeMode?: 'auto' | 'day' | 'night';
  initialMode?: ViewportMode;
  readOnly?: boolean;
  callbacks?: SceneEngineCallbacks;
}

interface CutawayWallRig {
  descriptor: CutawayWallDescriptor;
  root: THREE.Object3D;
  box: THREE.Box3;
  clipPlane: THREE.Plane;
  capPlaneMesh: THREE.Mesh;
  stencilMeshes: THREE.Mesh[];
  openness: number;
  targetOpen: boolean;
}

interface AuthoredLightRef {
  light: THREE.PointLight | THREE.SpotLight;
  baseIntensity: number;
  baseColor: THREE.Color;
  currentIntensity: number;
  targetIntensity: number;
}

interface EmissiveMaterialRef {
  material: THREE.MeshStandardMaterial;
  baseColor: THREE.Color;
  baseEmissive: THREE.Color;
  baseIntensity: number;
  currentIntensity: number;
  targetIntensity: number;
  isScreenLike: boolean;
}

interface RoomShadedMaterialRef {
  material: THREE.MeshStandardMaterial;
  baseColor: THREE.Color;
  baseEnvMapIntensity: number;
}

interface RoomRig {
  config: RoomConfig;
  box: THREE.Box3;
  center: THREE.Vector3;
  radius: number;
  width: number;
  depth: number;
  currentDaylightFactor: number;
  targetDaylightFactor: number;
  shadedMaterials: RoomShadedMaterialRef[];
  floorShadeMesh: THREE.Mesh | null;
  floorShadeMaterial: THREE.MeshBasicMaterial | null;
}

interface BoundNodeRig {
  binding: DeviceBindingConfig;
  root: THREE.Object3D;
  interactionTarget: THREE.Object3D;
  parentWall: CutawayWallRig | null;
  localAnchor: THREE.Vector3;
  localCenter: THREE.Vector3;
  worldMaxExtent: number;
  meshes: THREE.Mesh[];
  lights: AuthoredLightRef[];
  emissives: EmissiveMaterialRef[];
  indicatorEmissives: EmissiveMaterialRef[];
  louverMesh: THREE.Object3D | null;
  louverRestX: number;
  louverCurrentX: number;
  louverTargetX: number;
  rotorNode: THREE.Object3D | null;
  rotorSpeed: number;
  rotorTargetSpeed: number;
  fanRestY: number;
  oscillating: boolean;
  oscPhase: number;
  effectRig: DeviceEffectRig | null;
  doorRestY: number;
  doorOpenAngleRad: number;
  doorCurrentProgress: number;
  doorTargetProgress: number;
  lastState: BindingState;
}

interface ExhibitNodeRig {
  exhibit: ExhibitConfig;
  root: THREE.Object3D;
  parentWall: CutawayWallRig | null;
  localAnchor: THREE.Vector3;
  localCenter: THREE.Vector3;
  meshes: THREE.Mesh[];
  emissiveMaterials: Set<THREE.Material>;
}

const MAX_DPR = 2;
const TOUCH_INTERACTION_DPR = 1.15;
const DPR_RESTORE_DELAY_MS = 180;
const AMBIENT_FRAME_INTERVAL_MS = 50;
const HOVER_PICK_THROTTLE_MS = 32;
const NON_SHADOW_MESH_RE = /(?:floor|plinth|rug|mat|ao|poster|scroll|led|screen|indicator|bounds)/i;
const CONTACT_AO_MESH_RE = /^contact[_-]?ao(?:_|$)/i;
const SPRITE_NODE_RE = /^sprite(?:[:_]|sp_|$)/i;
const SECTION_CAP_COLOR = 0x26221f;
const PRESS_EMISSIVE = new THREE.Color(0x5b768f);
const SCREEN_OFF_COLOR = new THREE.Color(0x1b1f25);
const LONG_PRESS_MS = 420;
const TOUCH_MARKER_FALLBACK_RADIUS_PX = 10;
const EMPTY_SPACE_ASSIST_RADIUS_FINE_PX = 6;
const EMPTY_SPACE_ASSIST_RADIUS_TOUCH_PX = 10;
const OCCLUSION_EPSILON_M = 0.05;
const DOOR_SMOOTH_TIME_SEC = 0.08;
const DEFAULT_FOV_DEG = 24;
const DEFAULT_AZIMUTH_DEG = 6;
const DEFAULT_POLAR_DEG = 34;
const DEFAULT_DISTANCE_SCALE = 0.94;
const DEFAULT_ROOM_POLAR_DEG = 35;
const DEFAULT_ROOM_DISTANCE_SCALE = 0.84;

function isCutawayWallNode(obj: THREE.Object3D): boolean {
  if (obj.userData?.hakoniwa_cutaway === true) return true;
  if (obj.userData?.hakoniwa_cutaway === false) return false;
  return /^wall(?:_|$)/i.test(obj.name);
}

function normalizePunctualLightIntensity(rawIntensity: number): number {
  if (!Number.isFinite(rawIntensity) || rawIntensity <= 0) return 5.5;
  // Blender's default glTF export converts Watts to high candela counts (~54 cd/W);
  // scale down into Three.js exposure=1.0 range while leaving already-calibrated lights intact.
  if (rawIntensity > 40) {
    return Math.min(16, Math.max(3.0, rawIntensity / 300));
  }
  return rawIntensity;
}

function cloneMaterialWithClipping(
  mat: THREE.Material,
  clipPlane: THREE.Plane | null,
  trackedMaterials: Set<THREE.Material>,
): THREE.Material {
  trackedMaterials.add(mat);
  const cloned = mat.clone();
  if (clipPlane) {
    cloned.clippingPlanes = [clipPlane];
    cloned.clipShadows = true;
  }
  trackedMaterials.add(cloned);
  return cloned;
}

export type FrameScheduleMode = 'stop' | 'immediate' | 'ambient';

export interface FrameScheduleInput {
  visible: boolean;
  needsRender: boolean;
  activeAnimating: boolean;
  ambientAnimating: boolean;
}

/**
 * Decides the next render-loop scheduling cadence:
 * - `'stop'` when hidden/offscreen or completely idle (0% CPU/GPU),
 * - `'immediate'` (native 60-120 fps rAF) for camera motion, wall/door/light transitions, or click feedback,
 * - `'ambient'` (~20 fps timer-paced rAF) when only steady-state ambient motion (rotors/airflow/mist/notes) runs.
 */
export function decideNextFrameSchedule(input: FrameScheduleInput): FrameScheduleMode {
  if (!input.visible) return 'stop';
  if (input.needsRender || input.activeAnimating) return 'immediate';
  if (input.ambientAnimating) return 'ambient';
  return 'stop';
}

/**
 * Wraps a door node's visual children into a dedicated child pivot so Home Assistant magnetic
 * sensor rotation (`node.rotation.y`) stays completely decoupled from decorative knock offsets.
 */
export function wrapDoorKnockPivot(node: THREE.Object3D): THREE.Group {
  const existing = node.children.find(
    (c): c is THREE.Group => c instanceof THREE.Group && c.userData?.hakoniwaDoorKnockPivot === true,
  );
  if (existing) return existing;

  const pivot = new THREE.Group();
  pivot.name = 'HakoniwaDoorKnockPivot';
  pivot.userData.hakoniwaDoorKnockPivot = true;
  const movable = node.children.filter((c) => !c.userData?.hakoniwaInternal);
  for (const child of movable) {
    pivot.add(child);
  }
  node.add(pivot);
  return pivot;
}

const PERCENT_METRIC_RE = /(?:cpu|load|util|percent|usage)/i;

/**
 * Selects a normalized `[0, 1]` fan speed load factor from switch telemetry readings by matching
 * explicit units first (`%` before `W`), preventing high-wattage sensors from saturating fan speed.
 */
export function selectFanLoadFactor(telemetry: readonly TelemetryReading[]): number {
  const available = telemetry.filter((t) => t.availability === 'available' && t.value !== null);
  if (available.length === 0) return 0.35;

  const percentReading = available.find((t) => t.unit?.trim() === '%');
  if (percentReading && percentReading.value !== null) {
    return Math.max(0, Math.min(1, percentReading.value / 100));
  }

  const namedCpuReading = available.find(
    (t) =>
      (!t.unit || t.unit.trim() === '') &&
      PERCENT_METRIC_RE.test(t.entityId) &&
      t.value !== null &&
      t.value >= 0 &&
      t.value <= 100,
  );
  if (namedCpuReading && namedCpuReading.value !== null) {
    return Math.max(0, Math.min(1, namedCpuReading.value / 100));
  }

  const wattReading = available.find((t) => t.unit !== null && /^w$/i.test(t.unit.trim()));
  if (wattReading && wattReading.value !== null) {
    return Math.max(0.15, Math.min(1, wattReading.value / 350));
  }

  return 0.35;
}

/**
 * Converts a Home Assistant `[r, g, b]` (0–255 sRGB) triple into a Three.js linear working-space Color.
 */
export function haRgbToLinearColor(rgb: readonly [number, number, number]): THREE.Color {
  return new THREE.Color().setRGB(rgb[0] / 255, rgb[1] / 255, rgb[2] / 255, THREE.SRGBColorSpace);
}

/**
 * Looks up a named glTF node in a loaded Three.js scene, falling back to Three.js's
 * `PropertyBinding.sanitizeNodeName` transform because `GLTFLoader` strips characters such as `:`
 * from exported node names (e.g. `sprite:sp_marisa` -> `spritesp_marisa`).
 */
/**
 * Resolves an embedded glTF 2.0 `AnimationClip` authored for a specific Binding or Exhibit
 * (e.g., skeletal plush tail wag or morph-target mattress dent) before falling back to procedural
 * rigid-body micro-animations.
 */
export function findEmbeddedInteractionClip(
  clips: readonly THREE.AnimationClip[],
  targetId: string,
  objectName: string,
  effectName?: string,
): THREE.AnimationClip | null {
  if (clips.length === 0) return null;
  const normalize = (value: string): string =>
    value.trim().toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');

  const normId = normalize(targetId);
  const normObj = normalize(objectName);
  const shortObj = normObj.includes('_') ? normObj.replace(/^(?:furniture|device|sprite|door_poster)_/, '') : normObj;
  const normEffect = effectName ? normalize(effectName) : '';

  const candidates = [
    `interact_${normId}`,
    `interact_${normObj}`,
    shortObj !== normObj ? `interact_${shortObj}` : '',
    normId,
    normObj,
    shortObj !== normObj ? shortObj : '',
    normEffect ? `interact_${normEffect}` : '',
  ].filter(Boolean);

  for (const key of candidates) {
    const found = clips.find((clip) => normalize(clip.name) === key);
    if (found) return found;
  }
  return null;
}

/**
 * Perceptual indoor lighting curves separating lamp diffuser glow from room spill so low
 * dim levels (e.g., 4%) remain softly legible while 0% / 4% / 50% / 100% stay visually distinct.
 */
export function isContactAoMeshName(name: string): boolean {
  return CONTACT_AO_MESH_RE.test(name);
}

export function isBillboardSpriteNode(obj: Pick<THREE.Object3D, 'name' | 'userData'>): boolean {
  return (
    obj.userData?.category === 'sprite' ||
    obj.userData?.hakoniwa_billboard === true ||
    SPRITE_NODE_RE.test(obj.name)
  );
}

/**
 * Converts a synthetic trackpad pinch `wheel` event's `deltaY` (`ctrlKey === true`) into a
 * bounded positive zoom scale factor (> 1 zooms in, < 1 zooms out).
 */
export function computeSunShadowIntensity(viewMode: ViewportMode): number {
  return viewMode === '2d' ? 0 : 1;
}

export function computeTrackpadPinchScale(deltaY: number): number {
  if (!Number.isFinite(deltaY) || deltaY === 0) return 1;
  const clamped = THREE.MathUtils.clamp(-deltaY, -120, 120);
  return Math.exp(clamped * 0.016);
}

export function computeLightDimmingFactors(
  on: boolean,
  brightnessPercent: number | null,
): { lightFactor: number; emissiveFactor: number } {
  if (!on) return { lightFactor: 0, emissiveFactor: 0 };
  const raw = THREE.MathUtils.clamp((brightnessPercent ?? 100) / 100, 0, 1);
  return {
    lightFactor: Math.pow(raw, 0.85),
    emissiveFactor: 0.20 + 0.80 * Math.pow(raw, 0.78),
  };
}

export function findSceneNodeByName(
  sceneRoot: THREE.Object3D,
  objectName: string,
): THREE.Object3D | undefined {
  const direct = sceneRoot.getObjectByName(objectName);
  if (direct) return direct;
  const sanitized = THREE.PropertyBinding.sanitizeNodeName(objectName);
  if (sanitized && sanitized !== objectName) {
    return sceneRoot.getObjectByName(sanitized);
  }
  return undefined;
}

const NAMED_ROTOR_RE = /(?:spin|blade|rotor|impeller|case_fan)/i;

/**
 * Finds the rotatable fan or PC case-fan rotor inside a bound device node.
 * Explicit rotor names match BOTH direct `THREE.Mesh` blades (e.g. `Fan_Rotor` / `Fan_Blade`)
 * and group wrappers, while structural child-count heuristics stay scoped to non-Mesh groups.
 */
export function findRotorNode(root: THREE.Object3D, entityId: string): THREE.Object3D | null {
  const isFanEntity = entityId.startsWith('fan.');
  const isSwitchEntity = entityId.startsWith('switch.');
  let namedMatch: THREE.Object3D | null = null;
  let heuristicMatch: THREE.Object3D | null = null;

  root.traverse((child) => {
    if (child === root || child.userData?.hakoniwaInternal) return;
    if (!namedMatch && NAMED_ROTOR_RE.test(child.name)) {
      namedMatch = child;
      return;
    }
    if (namedMatch || heuristicMatch) return;
    if (child instanceof THREE.Mesh) return;

    if (isFanEntity && child.children.length >= 5) {
      heuristicMatch = child;
      return;
    }

    // Detect compact 3D PC case-fan rotor subgroups (hub + square blade disc in local XY).
    if (
      isSwitchEntity &&
      child.children.length >= 2 &&
      child.children.length <= 6 &&
      child.children.every((c) => c instanceof THREE.Mesh)
    ) {
      let maxX = 0;
      let maxY = 0;
      let maxZ = 0;
      for (const c of child.children) {
        const mesh = c as THREE.Mesh;
        mesh.geometry.computeBoundingBox();
        const bb = mesh.geometry.boundingBox;
        if (!bb) continue;
        maxX = Math.max(maxX, bb.max.x - bb.min.x);
        maxY = Math.max(maxY, bb.max.y - bb.min.y);
        maxZ = Math.max(maxZ, bb.max.z - bb.min.z);
      }
      if (
        maxX >= 0.05 &&
        maxX <= 0.14 &&
        maxY >= 0.05 &&
        maxY <= 0.14 &&
        maxZ <= 0.03 &&
        Math.abs(maxX - maxY) < 0.02
      ) {
        heuristicMatch = child;
      }
    }
  });

  return namedMatch ?? heuristicMatch;
}

/**
 * Transforms an AC louver's world position and front orientation cleanly into the AC binding
 * node's local space so airflow aligns accurately even when the louver lives inside nested or
 * rotated glTF subgroups.
 */
export function computeLocalLouverPose(
  node: THREE.Object3D,
  louverMesh: THREE.Object3D,
  nodeCenterWorld: THREE.Vector3,
): { position: THREE.Vector3; rotationY: number } {
  node.updateMatrixWorld(true);
  louverMesh.updateMatrixWorld(true);

  const louverWorldPos = louverMesh.getWorldPosition(new THREE.Vector3());
  const louverWorldQuat = louverMesh.getWorldQuaternion(new THREE.Quaternion());
  const forwardWorld = new THREE.Vector3(0, 0, 1).applyQuaternion(louverWorldQuat);
  forwardWorld.y = 0;

  const outwardHintWorld = new THREE.Vector3(
    louverWorldPos.x - nodeCenterWorld.x,
    0,
    louverWorldPos.z - nodeCenterWorld.z,
  );
  if (forwardWorld.lengthSq() < 1e-4) {
    if (outwardHintWorld.lengthSq() > 1e-4) {
      forwardWorld.copy(outwardHintWorld).normalize();
    } else {
      forwardWorld.set(0, 0, 1).applyQuaternion(node.getWorldQuaternion(new THREE.Quaternion()));
      forwardWorld.y = 0;
      if (forwardWorld.lengthSq() > 1e-4) {
        forwardWorld.normalize();
      } else {
        forwardWorld.set(0, 0, 1);
      }
    }
  } else {
    forwardWorld.normalize();
    // Ensure airflow always streams outward from the AC body rather than back into the casing.
    if (outwardHintWorld.lengthSq() > 1e-4 && forwardWorld.dot(outwardHintWorld) < 0) {
      forwardWorld.negate();
    }
  }

  const invNodeQuat = node.getWorldQuaternion(new THREE.Quaternion()).invert();
  const localForward = forwardWorld.clone().applyQuaternion(invNodeQuat);
  localForward.y = 0;
  if (localForward.lengthSq() > 1e-4) {
    localForward.normalize();
  } else {
    localForward.set(0, 0, 1);
  }

  const localPos = node.worldToLocal(louverWorldPos.clone());
  localPos.addScaledVector(localForward, 0.03);
  localPos.y -= 0.02;

  return {
    position: localPos,
    rotationY: Math.atan2(localForward.x, localForward.z),
  };
}

function isObjectVisibleInHierarchy(obj: THREE.Object3D): boolean {
  let cursor: THREE.Object3D | null = obj;
  while (cursor) {
    if (!cursor.visible) return false;
    cursor = cursor.parent;
  }
  return true;
}

/**
 * Resolves the clicked/hovered binding from nearest-first raycast intersections across all visible
 * model geometry: skips invisible or plane-clipped hits, passes through unbound transparent panes
 * (such as window glass), and stops at the first opaque unbound occluder.
 */
export function resolvePickedBinding(
  hits: readonly THREE.Intersection[],
  meshToBindingId: ReadonlyMap<THREE.Object3D, string>,
): string | null {
  for (const hit of hits) {
    if (!isObjectVisibleInHierarchy(hit.object)) continue;
    const mesh = hit.object as THREE.Mesh;
    const mat = Array.isArray(mesh.material)
      ? (mesh.material[hit.face?.materialIndex ?? 0] ?? mesh.material[0])
      : mesh.material;

    if (mat?.clippingPlanes && mat.clippingPlanes.length > 0) {
      const clipped = mat.clippingPlanes.some((plane) => plane.distanceToPoint(hit.point) < -0.005);
      if (clipped) continue;
    }

    const bindingId = meshToBindingId.get(mesh);
    if (bindingId) return bindingId;

    const isOpaque = !mat || !mat.transparent || mat.opacity >= 0.95;
    if (isOpaque) return null;
  }
  return null;
}

export interface MagneticPickCandidate {
  bindingId: string;
  screenX: number;
  screenY: number;
  cameraDistance: number;
  occluded: boolean;
}

/**
 * Checks whether an opaque unbound mesh blocks line-of-sight between the camera and a bound node's
 * world target point before reaching that binding.
 */
export function isTargetOccludedByHits(
  hits: readonly THREE.Intersection[],
  meshToBindingId: ReadonlyMap<THREE.Object3D, string>,
  targetBindingId: string,
  targetDistance: number,
): boolean {
  for (const hit of hits) {
    if (!isObjectVisibleInHierarchy(hit.object)) continue;
    const mesh = hit.object as THREE.Mesh;
    const mat = Array.isArray(mesh.material)
      ? (mesh.material[hit.face?.materialIndex ?? 0] ?? mesh.material[0])
      : mesh.material;

    if (mat?.clippingPlanes && mat.clippingPlanes.length > 0) {
      const clipped = mat.clippingPlanes.some((plane) => plane.distanceToPoint(hit.point) < -0.005);
      if (clipped) continue;
    }

    if (meshToBindingId.get(mesh) === targetBindingId) {
      return false;
    }

    if (hit.distance >= targetDistance - OCCLUSION_EPSILON_M) {
      return false;
    }

    const isOpaque = !mat || !mat.transparent || mat.opacity >= 0.95;
    if (isOpaque) {
      return true;
    }
  }
  return false;
}

/**
 * Resolves the nearest unoccluded bound node within a screen-space tolerance radius when an exact
 * mesh raycast misses small or narrow 3D devices (such as desk lamps or wall sconces).
 */
export function resolveMagneticBinding(
  pointerX: number,
  pointerY: number,
  candidates: readonly MagneticPickCandidate[],
  maxRadiusPx: number,
): string | null {
  let bestId: string | null = null;
  let bestDistPx = maxRadiusPx;
  let bestCamDist = Number.POSITIVE_INFINITY;

  for (const candidate of candidates) {
    if (candidate.occluded) continue;
    const distPx = Math.hypot(candidate.screenX - pointerX, candidate.screenY - pointerY);
    if (distPx > maxRadiusPx) continue;
    if (
      distPx < bestDistPx - 0.5 ||
      (Math.abs(distPx - bestDistPx) <= 0.5 && candidate.cameraDistance < bestCamDist)
    ) {
      bestId = candidate.bindingId;
      bestDistPx = distPx;
      bestCamDist = candidate.cameraDistance;
    }
  }
  return bestId;
}

interface ClosableBitmapSource {
  close: () => void;
}

function isClosableImageBitmap(value: unknown): value is ClosableBitmapSource {
  if (typeof ImageBitmap !== 'undefined' && value instanceof ImageBitmap) {
    return true;
  }
  return (
    typeof value === 'object' &&
    value !== null &&
    'close' in value &&
    typeof (value as { close?: unknown }).close === 'function' &&
    'width' in value &&
    'height' in value
  );
}

/**
 * Disposes all unique geometries, materials, textures (excluding any shared scene environment
 * texture), and ImageBitmap texture sources owned by a loaded model tree.
 */
export function disposeObjectResources(
  root: THREE.Object3D | null,
  extraGeometries: Iterable<THREE.BufferGeometry> = [],
  extraMaterials: Iterable<THREE.Material> = [],
  excludedTexture: THREE.Texture | null = null,
): void {
  const geometries = new Set<THREE.BufferGeometry>(extraGeometries);
  const materials = new Set<THREE.Material>(extraMaterials);
  const textures = new Set<THREE.Texture>();
  const bitmaps = new Set<ClosableBitmapSource>();

  if (root) {
    root.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        geometries.add(obj.geometry);
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (const m of mats) {
          if (m) materials.add(m);
        }
      }
    });
  }

  for (const mat of materials) {
    for (const val of Object.values(mat)) {
      if (val instanceof THREE.Texture && val !== excludedTexture) {
        textures.add(val);
      }
    }
  }

  for (const tex of textures) {
    const data: unknown = tex.source?.data;
    if (isClosableImageBitmap(data)) {
      bitmaps.add(data);
    }
    tex.dispose();
  }
  for (const bmp of bitmaps) {
    bmp.close();
  }
  for (const geo of geometries) {
    geo.disposeBoundsTree?.();
    geo.dispose();
  }
  for (const mat of materials) {
    mat.dispose();
  }
}

export class HakoniwaSceneEngine {
  private readonly container: HTMLElement;
  private readonly callbacks: SceneEngineCallbacks;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly perspCamera: THREE.PerspectiveCamera;
  private readonly orthoCamera: THREE.OrthographicCamera;
  private readonly perspControls: CameraControls;
  private readonly orthoControls: CameraControls;
  private readonly loader: GLTFLoader;
  private readonly pmremGenerator: THREE.PMREMGenerator;
  private readonly envRenderTarget: THREE.WebGLRenderTarget;

  private readonly sunLight: THREE.DirectionalLight;
  private readonly fillLight: THREE.DirectionalLight;
  private readonly hemiLight: THREE.HemisphereLight;
  private readonly plinthShadowPlane: THREE.Mesh;
  private plinthShadowTexture: THREE.CanvasTexture | null = null;
  private backdropCanvas: HTMLCanvasElement | null = null;
  private backdropTexture: THREE.CanvasTexture | null = null;
  private lastBackdropKey = '';
  private roomShadeTexture: THREE.CanvasTexture | null = null;
  private focusedDaylightScaleCurrent = 1;
  private focusedDaylightScaleTarget = 1;
  private readonly raycaster = new THREE.Raycaster();
  private readonly pointerNdc = new THREE.Vector2();
  private readonly tmpLosNdc = new THREE.Vector2();
  private readonly tmpCamPos = new THREE.Vector3();
  private readonly tmpTarget = new THREE.Vector3();
  private readonly tmpAnchor = new THREE.Vector3();
  private readonly tmpCenter = new THREE.Vector3();
  private readonly tmpProjectedCenter = new THREE.Vector3();
  private readonly tmpParentQuat = new THREE.Quaternion();
  private readonly tmpFrameBox = new THREE.Box3();
  private readonly tmpFrameCenter = new THREE.Vector3();
  private readonly tmpFrameSize = new THREE.Vector3();
  private readonly hoverFrame: SelectionFrameRig;
  private readonly inspectedFrame: SelectionFrameRig;

  private readonly resizeObserver: ResizeObserver;
  private intersectionObserver: IntersectionObserver | null = null;
  private isContainerIntersecting = true;
  private readonly interactionManager: InteractionEffectManager;
  private animationMixer: THREE.AnimationMixer | null = null;
  private animationClips: THREE.AnimationClip[] = [];
  private readonly activeEmbeddedActions = new Set<THREE.AnimationAction>();
  private readonly onAnimationFinished = (ev: { action: THREE.AnimationAction }): void => {
    this.activeEmbeddedActions.delete(ev.action);
  };
  private readonly disposableGeometries = new Set<THREE.BufferGeometry>();
  private readonly disposableMaterials = new Set<THREE.Material>();
  private readonly effectTextures: EffectTextureCache = {
    airflow: null,
    mistRing: null,
    musicNotes: [null, null],
  };

  private viewMode: ViewportMode;
  private themeMode: 'auto' | 'day' | 'night';
  private readOnly: boolean;
  private sunOverride?: SunOverride;
  private lastLightingPlan: SunLightingPlan;

  private dioramaConfig: DioramaConfig | null = null;
  private modelGroup: THREE.Group | null = null;
  private dioramaBox = new THREE.Box3(new THREE.Vector3(-2.7, 0, -2.2), new THREE.Vector3(2.7, 2.2, 2.2));
  private dioramaRadius = 3.6;
  private dioramaCenter = new THREE.Vector3(0, 0.75, 0);
  private modelFootprint = { width: 5.4, depth: 4.4 };
  private baseSafeAreaInsets: SafeAreaInsets = { ...DEFAULT_SAFE_AREA_INSETS };
  private overlaySafeAreaInsets: SafeAreaInsets | null = null;
  private overlayOffsetApplied = false;
  private lastFinePointerPos: { x: number; y: number } | null = null;
  private lastOrbitPreset = {
    azimuthDeg: DEFAULT_AZIMUTH_DEG,
    polarDeg: DEFAULT_POLAR_DEG,
    distanceScale: DEFAULT_DISTANCE_SCALE,
  };
  private hasCustom3DCamera = false;
  private hasCustom2DCamera = false;
  private activeRoomId: string | null = null;
  private preFocusRoomId: string | null = null;
  private focusedTargetId: string | null = null;
  private reducedMotion = false;
  private reducedMotionQuery: MediaQueryList | null = null;

  private cutawayWalls: CutawayWallRig[] = [];
  private cutawayActive = false;
  private roomRigs = new Map<string, RoomRig>();
  private boundRigs = new Map<string, BoundNodeRig>();
  private exhibitRigs = new Map<string, ExhibitNodeRig>();
  private billboardSprites: Array<{ wrapper: THREE.Object3D; quad: THREE.Object3D }> = [];
  private meshToBindingId = new Map<THREE.Object3D, string>();
  private pickableMeshes: THREE.Mesh[] = [];
  private latestStates: EntityStateMap = {};

  private hoveredBindingId: string | null = null;
  private inspectedTargetId: string | null = null;
  private pressedTargetId: string | null = null;
  private showMarkers = false;
  private lastDisplayedMarkers = new Map<string, ScreenMarkerPoint>();
  private activePointerGesture: PointerGestureState | null = null;
  private rightDownPos: { x: number; y: number } | null = null;
  private suppressNextContextMenu = false;
  private readonly activePointerIds = new Set<number>();
  private webkitPinchActive = false;
  private lastWebkitGestureScale = 1;
  private longPressTimer: number | null = null;
  private lastHoverPickMs = 0;
  private effectClockSec = 0;

  private readonly isCoarsePointer: boolean;
  private interacting = false;
  private controlsDragging = false;
  private dprRestoreTimer: number | null = null;
  private readonly lastShadowSunPos = new THREE.Vector3(Number.NaN, Number.NaN, Number.NaN);
  private shadowDirtyFor3D = true;

  private lastWidth = 0;
  private lastHeight = 0;
  private lastDpr = 0;

  private rafId = 0;
  private ambientTimerId: number | null = null;
  private inTick = false;
  private lastFrameTimeMs = 0;
  private needsRender = true;
  private markersDirty = true;
  private prevInteractionsActive = false;
  private disposed = false;
  private loadSeq = 0;
  private stateSeq = 0;

  constructor(container: HTMLElement, options: SceneEngineOptions = {}) {
    this.container = container;
    this.callbacks = options.callbacks ?? {};
    this.viewMode = options.initialMode ?? '3d';
    this.themeMode = options.themeMode ?? 'auto';
    this.readOnly = options.readOnly ?? false;
    this.isCoarsePointer =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(pointer: coarse)').matches;

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      stencil: true,
      alpha: false,
      powerPreference: 'default',
    });
    this.renderer.localClippingEnabled = true;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.shadowMap.type = this.isCoarsePointer ? THREE.PCFShadowMap : THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.AgXToneMapping;
    this.renderer.toneMappingExposure = 1.0;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.renderer.domElement.setAttribute('aria-hidden', 'true');
    this.container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.interactionManager = new InteractionEffectManager(this.scene, () => this.requestRender());
    this.hoverFrame = createSelectionFrameRig(this.scene, 0xd97548, false);
    this.inspectedFrame = createSelectionFrameRig(this.scene, 0xe8894a, true);

    this.pmremGenerator = new THREE.PMREMGenerator(this.renderer);
    const roomEnv = new RoomEnvironment();
    this.envRenderTarget = this.pmremGenerator.fromScene(roomEnv, 0.04);
    roomEnv.dispose();
    this.scene.environment = this.envRenderTarget.texture;

    this.hemiLight = new THREE.HemisphereLight(0xf5f4ee, 0xb69c80, 0.64);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(0xfff1d6, 2.1);
    this.sunLight.castShadow = true;
    const shadowMapDim = this.isCoarsePointer ? 1024 : 2048;
    this.sunLight.shadow.mapSize.set(shadowMapDim, shadowMapDim);
    this.sunLight.shadow.bias = -0.00025;
    this.sunLight.shadow.normalBias = 0.018;
    this.sunLight.shadow.radius = this.isCoarsePointer ? 1.8 : 2.8;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    this.fillLight = new THREE.DirectionalLight(0xdbe8f5, 0.26);
    this.fillLight.castShadow = false;
    this.scene.add(this.fillLight);
    this.scene.add(this.fillLight.target);

    const shadowGeo = new THREE.PlaneGeometry(1, 1);
    shadowGeo.rotateX(-Math.PI / 2);
    this.plinthShadowTexture = this.createPlinthContactTexture();
    const shadowMat = new THREE.MeshBasicMaterial({
      map: this.plinthShadowTexture,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
    });
    this.plinthShadowPlane = new THREE.Mesh(shadowGeo, shadowMat);
    this.plinthShadowPlane.receiveShadow = false;
    this.plinthShadowPlane.castShadow = false;
    this.plinthShadowPlane.position.y = -0.18;
    this.plinthShadowPlane.visible = this.viewMode === '3d';
    this.plinthShadowPlane.userData.hakoniwaInternal = true;
    this.scene.add(this.plinthShadowPlane);

    this.perspCamera = new THREE.PerspectiveCamera(DEFAULT_FOV_DEG, 1, 0.1, 120);
    this.orthoCamera = new THREE.OrthographicCamera(-3.5, 3.5, 3.5, -3.5, 0.1, 80);

    this.perspControls = new CameraControls(this.perspCamera, this.renderer.domElement);
    this.perspControls.dollyToCursor = false;
    this.perspControls.smoothTime = 0.14;
    this.perspControls.draggingSmoothTime = 0.06;
    this.perspControls.minPolarAngle = THREE.MathUtils.degToRad(8);
    this.perspControls.maxPolarAngle = THREE.MathUtils.degToRad(74);
    this.perspControls.minDistance = 1.1;
    this.perspControls.maxDistance = 18;
    this.perspControls.minZoom = 1;
    this.perspControls.maxZoom = 1;
    this.perspControls.dollySpeed = 0.72;
    this.perspControls.truckSpeed = 1.4;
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

    this.orthoControls = new CameraControls(this.orthoCamera, this.renderer.domElement);
    this.orthoControls.dollyToCursor = false;
    this.orthoControls.smoothTime = 0.12;
    this.orthoControls.draggingSmoothTime = 0.05;
    this.orthoControls.minZoom = 0.75;
    this.orthoControls.maxZoom = 4.0;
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

    this.syncControlsEnabled();
    this.bindControlEvents(this.perspControls, true);
    this.bindControlEvents(this.orthoControls, false);

    this.loader = new GLTFLoader();
    this.loader.setMeshoptDecoder(MeshoptDecoder);

    this.lastLightingPlan = computeSunLighting(undefined, 0, this.themeMode);
    this.applyLightingPlan(this.lastLightingPlan);

    this.renderer.domElement.addEventListener('pointermove', this.onPointerMove);
    this.renderer.domElement.addEventListener('pointerdown', this.onPointerDown);
    this.renderer.domElement.addEventListener('pointerup', this.onPointerUp);
    this.renderer.domElement.addEventListener('pointercancel', this.onPointerCancel);
    this.renderer.domElement.addEventListener('pointerleave', this.onPointerLeave);
    this.renderer.domElement.addEventListener('contextmenu', this.onContextMenu);
    this.container.addEventListener('wheel', this.onPinchWheelCapture, {
      passive: false,
      capture: true,
    });
    this.container.addEventListener('gesturestart', this.onWebkitGestureStart as EventListener, {
      passive: false,
    });
    this.container.addEventListener('gesturechange', this.onWebkitGestureChange as EventListener, {
      passive: false,
    });
    this.container.addEventListener('gestureend', this.onWebkitGestureEnd as EventListener, {
      passive: false,
    });
    window.addEventListener('pointerup', this.onWindowPointerEnd);
    window.addEventListener('pointercancel', this.onWindowPointerEnd);

    if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
      this.reducedMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
      this.reducedMotion = this.reducedMotionQuery.matches;
      this.reducedMotionQuery.addEventListener?.('change', this.onReducedMotionChange);
    }

    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', this.onVisibilityChange);
    }
    if (typeof IntersectionObserver !== 'undefined') {
      this.intersectionObserver = new IntersectionObserver(
        (entries) => {
          const latest = entries[entries.length - 1];
          if (!latest) return;
          this.setContainerIntersecting(latest.isIntersecting);
        },
        { threshold: 0 },
      );
      this.intersectionObserver.observe(this.container);
    }

    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(this.container);
    this.handleResize();
  }

  private isViewportVisible(): boolean {
    const docHidden = typeof document !== 'undefined' && document.hidden;
    return !docHidden && this.isContainerIntersecting;
  }

  private pauseRenderLoop(): void {
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = 0;
    }
    if (this.ambientTimerId !== null) {
      window.clearTimeout(this.ambientTimerId);
      this.ambientTimerId = null;
    }
  }

  private onVisibilityChange = (): void => {
    if (this.disposed) return;
    if (!this.isViewportVisible()) {
      this.pauseRenderLoop();
      return;
    }
    this.markersDirty = true;
    this.requestRender();
  };

  private setContainerIntersecting(intersecting: boolean): void {
    if (this.disposed || this.isContainerIntersecting === intersecting) return;
    this.isContainerIntersecting = intersecting;
    if (!this.isViewportVisible()) {
      this.pauseRenderLoop();
      return;
    }
    this.markersDirty = true;
    this.requestRender();
  }

  private onReducedMotionChange = (ev: MediaQueryListEvent): void => {
    this.reducedMotion = ev.matches;
    this.updateDeviceEffects(0);
    this.requestRender();
  };

  private get activeCamera(): THREE.PerspectiveCamera | THREE.OrthographicCamera {
    return this.viewMode === '2d' ? this.orthoCamera : this.perspCamera;
  }

  private get activeControls(): CameraControls {
    return this.viewMode === '2d' ? this.orthoControls : this.perspControls;
  }

  private syncControlsEnabled(): void {
    this.perspControls.enabled = this.viewMode === '3d';
    this.orthoControls.enabled = this.viewMode === '2d';
  }

  private invalidateShadows(): void {
    if (this.viewMode === '2d') {
      this.shadowDirtyFor3D = true;
      this.renderer.shadowMap.needsUpdate = false;
      return;
    }
    this.shadowDirtyFor3D = false;
    this.renderer.shadowMap.needsUpdate = true;
  }

  private bindControlEvents(controls: CameraControls, isPerspective: boolean): void {
    controls.addEventListener('update', () => {
      if (!this.inTick) this.requestRender();
    });
    controls.addEventListener('control', () => {
      if (this.controlsDragging) {
        this.beginTouchInteraction();
      }
      if (!this.inTick) this.requestRender();
    });
    controls.addEventListener('controlstart', () => {
      this.controlsDragging = true;
      this.overlayOffsetApplied = false;
      this.applyHoverHighlight(null);
      this.callbacks.onCameraDragStart?.();
      if (isPerspective) {
        this.hasCustom3DCamera = true;
      } else {
        this.hasCustom2DCamera = true;
      }
    });
    controls.addEventListener('controlend', () => {
      this.controlsDragging = false;
      this.scheduleTouchInteractionSettle();
    });
    controls.addEventListener('rest', () => {
      if (this.disposed || this.controlsDragging || !this.lastFinePointerPos) return;
      if ((isPerspective && this.viewMode !== '3d') || (!isPerspective && this.viewMode !== '2d')) return;
      const hit = this.pickBindingAtClientPos(this.lastFinePointerPos.x, this.lastFinePointerPos.y, 'mouse');
      this.applyHoverHighlight(hit);
    });
  }

  private beginTouchInteraction(): void {
    if (!this.isCoarsePointer || this.disposed) return;
    if (this.dprRestoreTimer !== null) {
      window.clearTimeout(this.dprRestoreTimer);
      this.dprRestoreTimer = null;
    }
    if (!this.interacting) {
      this.interacting = true;
      this.callbacks.onInteractionChange?.(true);
    }
    const targetDpr = Math.min(this.lastDpr || MAX_DPR, TOUCH_INTERACTION_DPR);
    if (targetDpr > 0 && this.renderer.getPixelRatio() !== targetDpr) {
      this.renderer.setPixelRatio(targetDpr);
      this.requestRender();
    }
  }

  private scheduleTouchInteractionSettle(): void {
    if (!this.isCoarsePointer || !this.interacting || this.disposed) return;
    if (this.dprRestoreTimer !== null) {
      window.clearTimeout(this.dprRestoreTimer);
    }
    this.dprRestoreTimer = window.setTimeout(() => {
      this.dprRestoreTimer = null;
      if (this.disposed) return;
      if (this.controlsDragging || this.activePointerIds.size > 0) {
        this.scheduleTouchInteractionSettle();
        return;
      }
      this.interacting = false;
      this.callbacks.onInteractionChange?.(false);
      if (this.lastDpr > 0 && this.renderer.getPixelRatio() !== this.lastDpr) {
        this.renderer.setPixelRatio(this.lastDpr);
        this.requestRender();
      }
    }, DPR_RESTORE_DELAY_MS);
  }

  /** Supersedes any in-flight `loadDiorama` request so it disposes cleanly instead of replacing the rendered model. */
  cancelPendingLoad(): void {
    this.loadSeq += 1;
  }

  async loadDiorama(config: DioramaConfig, initialStates?: EntityStateMap): Promise<LoadedDioramaInfo> {
    const token = ++this.loadSeq;
    const startStateSeq = this.stateSeq;

    const gltf = await this.loader.loadAsync(config.model);
    if (this.disposed || token !== this.loadSeq) {
      disposeObjectResources(gltf.scene, [], [], this.envRenderTarget.texture);
      throw new Error('Diorama load superseded or engine disposed');
    }

    this.clearLoadedModel();
    this.dioramaConfig = config;
    if (initialStates && this.stateSeq === startStateSeq) {
      this.latestStates = initialStates;
    }

    const root = new THREE.Group();
    root.name = 'HakoniwaModelRoot';
    root.add(gltf.scene);

    // Center XZ at origin while preserving authored floor elevation at Y = 0.
    root.updateMatrixWorld(true);
    const rawBox = new THREE.Box3().setFromObject(gltf.scene);
    const rawCenter = rawBox.getCenter(new THREE.Vector3());
    gltf.scene.position.x -= rawCenter.x;
    gltf.scene.position.z -= rawCenter.z;
    root.updateMatrixWorld(true);

    const bounds = new THREE.Box3().setFromObject(gltf.scene);
    const size = bounds.getSize(new THREE.Vector3());
    const center = bounds.getCenter(new THREE.Vector3());
    this.dioramaBox.copy(bounds);
    this.dioramaCenter.set(center.x, Math.max(0.55, size.y * 0.34), center.z);
    this.dioramaRadius = Math.max(1.8, Math.hypot(size.x, size.z) * 0.5);
    this.modelFootprint = {
      width: Math.max(1.0, size.x),
      depth: Math.max(1.0, size.z),
    };
    const targetBoundary = computeCameraTargetBoundary(bounds, 0.2);
    this.perspControls.setBoundary(targetBoundary);
    this.orthoControls.setBoundary(targetBoundary);
    this.perspControls.minDistance = Math.max(1.0, Math.min(1.4, this.dioramaRadius * 0.25));
    this.perspControls.maxDistance = Math.max(12, this.dioramaRadius * 4.2);

    const meshBox = new THREE.Box3();
    const meshSize = new THREE.Vector3();
    gltf.scene.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        if (isContactAoMeshName(obj.name)) {
          obj.userData.hakoniwaInternal = true;
          obj.castShadow = false;
          obj.receiveShadow = false;
          obj.renderOrder = 1;
          for (const mat of mats) {
            if (!mat) continue;
            mat.transparent = true;
            mat.depthWrite = false;
            mat.polygonOffset = true;
            mat.polygonOffsetFactor = -1;
            mat.polygonOffsetUnits = -1;
          }
          return;
        }
        const isTransparent = mats.some((m) => m && m.transparent);
        let casts = false;
        if (!isTransparent && !NON_SHADOW_MESH_RE.test(obj.name)) {
          meshBox.setFromObject(obj);
          meshBox.getSize(meshSize);
          casts = Math.max(meshSize.x, meshSize.y, meshSize.z) >= 0.28;
        }
        obj.castShadow = casts;
        obj.receiveShadow = true;
      }
    });

    this.scene.add(root);
    this.modelGroup = root;
    this.animationClips = gltf.animations ?? [];
    if (this.animationClips.length > 0) {
      this.animationMixer = new THREE.AnimationMixer(gltf.scene);
      this.animationMixer.addEventListener('finished', this.onAnimationFinished);
    }
    this.plinthShadowPlane.position.set(center.x, bounds.min.y - 0.006, center.z);
    this.plinthShadowPlane.scale.set(
      this.modelFootprint.width + 0.85,
      1,
      this.modelFootprint.depth + 0.85,
    );
    this.plinthShadowPlane.visible = this.viewMode === '3d';
    this.configureSunShadowFrustum(this.dioramaRadius * 1.6);

    this.setupCutawayWalls(gltf.scene, center);
    const { roomIds, missingRoomObjects } = this.setupRooms(gltf.scene, config.rooms);
    const { boundNodeIds, missingBindingObjects } = this.setupDeviceBindings(gltf.scene, config.bindings);
    const { exhibitNodeIds, missingExhibitObjects } = this.setupExhibits(gltf.scene, config.exhibits);
    this.setupBillboardSprites(gltf.scene);
    this.setupRoomIlluminanceRigs(gltf.scene, root);

    this.pickableMeshes = [];
    gltf.scene.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh) || obj.userData.hakoniwaInternal) return;
      const include =
        this.meshToBindingId.has(obj) ||
        (Array.isArray(obj.material) ? obj.material : [obj.material]).some(
          (m) => !m || !m.transparent || m.opacity >= 0.95,
        );
      if (!include) return;
      if (
        obj.geometry &&
        obj.geometry.attributes?.position &&
        obj.geometry.attributes.position.count >= 3 &&
        !obj.geometry.boundsTree
      ) {
        obj.geometry.computeBoundsTree();
      }
      this.pickableMeshes.push(obj);
    });
    this.clampHorizontalEffectTravels();

    this.updateOrthographicFrustum();
    // Pre-position both cameras cleanly at overview so switching 3D <-> 2D never sweeps the
    // orthographic camera upward from y=0 through furniture and sprites.
    this.positionOrthographicCameraForRoom(null, false);
    this.orthoControls.update(0);
    this.resetView(false);
    this.updateStates(this.latestStates);
    this.updateCutaways(0, true);
    this.updateDoorAnimations(0, true);
    this.updateSmoothDeviceVisuals(0, true);
    this.updateDeviceEffects(0);
    this.invalidateShadows();
    // Pre-warm interaction glow/particle material variants and compile all WebGL shaders once on
    // load while static lights stay visible=true and runtime-toggled helper meshes (cutaway caps,
    // stencil planes, room shade planes, selection reticles, device effects) are temporarily shown
    // so the first 3D <-> 2D switch, cutaway, hover, or device activation never stalls compilation.
    this.interactionManager.prewarm();
    const hiddenToRestore: THREE.Object3D[] = [];
    const forceVisibleForCompile = (obj: THREE.Object3D | null | undefined): void => {
      if (obj && !obj.visible) {
        obj.visible = true;
        hiddenToRestore.push(obj);
      }
    };
    forceVisibleForCompile(this.plinthShadowPlane);
    forceVisibleForCompile(this.hoverFrame.group);
    forceVisibleForCompile(this.inspectedFrame.group);
    for (const roomRig of this.roomRigs.values()) {
      forceVisibleForCompile(roomRig.floorShadeMesh);
    }
    for (const wall of this.cutawayWalls) {
      forceVisibleForCompile(wall.capPlaneMesh);
      for (const sm of wall.stencilMeshes) {
        forceVisibleForCompile(sm);
      }
    }
    for (const rig of this.boundRigs.values()) {
      forceVisibleForCompile(rig.effectRig?.group);
    }
    this.renderer.compile(this.scene, this.perspCamera);
    for (const obj of hiddenToRestore) {
      obj.visible = false;
    }
    this.renderFrame();

    const info: LoadedDioramaInfo = {
      modelUrl: config.model,
      cutawayWallIds: this.cutawayWalls.map((w) => w.descriptor.id),
      roomIds,
      missingRoomObjects,
      boundNodeIds,
      missingBindingObjects,
      exhibitNodeIds,
      missingExhibitObjects,
    };
    this.callbacks.onLoaded?.(info);
    return info;
  }

  private setupRooms(
    sceneRoot: THREE.Object3D,
    rooms: readonly RoomConfig[],
  ): { roomIds: string[]; missingRoomObjects: string[] } {
    sceneRoot.updateMatrixWorld(true);
    const roomIds: string[] = [];
    const missingRoomObjects: string[] = [];

    for (const room of rooms) {
      const node = findSceneNodeByName(sceneRoot, room.object);
      if (!node) {
        missingRoomObjects.push(room.object);
        continue;
      }

      const box = new THREE.Box3().setFromObject(node);
      let center: THREE.Vector3;
      let width: number;
      let depth: number;

      if (box.isEmpty()) {
        center = node.getWorldPosition(new THREE.Vector3());
        center.y = Math.max(0.55, center.y);
        width = 1.8;
        depth = 1.8;
      } else {
        const size = box.getSize(new THREE.Vector3());
        center = box.getCenter(new THREE.Vector3());
        center.y = Math.max(0.45, Math.min(1.2, box.min.y + Math.max(0.55, size.y * 0.42)));
        width = Math.max(1.2, size.x);
        depth = Math.max(1.2, size.z);
      }

      const radius = Math.max(0.95, Math.hypot(width, depth) * 0.5);
      const roomBox = box.isEmpty()
        ? new THREE.Box3(
            new THREE.Vector3(center.x - width * 0.5, 0, center.z - depth * 0.5),
            new THREE.Vector3(center.x + width * 0.5, 2.0, center.z + depth * 0.5),
          )
        : box.clone();
      this.roomRigs.set(room.id, {
        config: room,
        box: roomBox,
        center,
        radius,
        width,
        depth,
        currentDaylightFactor: 1,
        targetDaylightFactor: 1,
        shadedMaterials: [],
        floorShadeMesh: null,
        floorShadeMaterial: null,
      });
      roomIds.push(room.id);
    }

    return { roomIds, missingRoomObjects };
  }

  private createRoomShadeTexture(): THREE.CanvasTexture | null {
    if (this.roomShadeTexture) return this.roomShadeTexture;
    if (typeof document === 'undefined') return null;
    const canvas = document.createElement('canvas');
    canvas.width = 128;
    canvas.height = 128;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.clearRect(0, 0, 128, 128);
    ctx.save();
    ctx.filter = 'blur(6px)';
    ctx.fillStyle = '#181a22';
    ctx.fillRect(8, 8, 112, 112);
    ctx.restore();
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    this.roomShadeTexture = tex;
    return tex;
  }

  private setupRoomIlluminanceRigs(sceneRoot: THREE.Object3D, modelRoot: THREE.Group): void {
    const illuminanceRooms = Array.from(this.roomRigs.values()).filter((r) =>
      Boolean(r.config.illuminance_entity),
    );
    if (illuminanceRooms.length === 0) return;

    const protectedMaterials = new Set<THREE.Material>();
    for (const rig of this.boundRigs.values()) {
      for (const em of rig.emissives) protectedMaterials.add(em.material);
      for (const em of rig.indicatorEmissives) protectedMaterials.add(em.material);
    }

    const shadeTex = this.createRoomShadeTexture();
    const tmpCenter = new THREE.Vector3();
    for (const roomRig of illuminanceRooms) {
      roomRig.box.getCenter(tmpCenter);
      const planeW = Math.max(0.4, roomRig.width - 0.08);
      const planeD = Math.max(0.4, roomRig.depth - 0.08);
      const geo = new THREE.PlaneGeometry(planeW, planeD);
      geo.rotateX(-Math.PI / 2);
      const mat = new THREE.MeshBasicMaterial({
        color: shadeTex ? 0xffffff : 0x181a22,
        map: shadeTex,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(tmpCenter.x, Math.max(0.004, roomRig.box.min.y + 0.004), tmpCenter.z);
      mesh.renderOrder = 1;
      mesh.castShadow = false;
      mesh.receiveShadow = false;
      mesh.visible = false;
      mesh.userData.hakoniwaInternal = true;
      mesh.raycast = () => {};
      modelRoot.add(mesh);
      this.disposableGeometries.add(geo);
      this.disposableMaterials.add(mat);
      roomRig.floorShadeMesh = mesh;
      roomRig.floorShadeMaterial = mat;
    }

    const claimedMaterials = new Set<THREE.Material>();
    const meshBox = new THREE.Box3();
    const meshSize = new THREE.Vector3();
    const meshCenter = new THREE.Vector3();
    const SKIP_SHADE_RE =
      /(?:wall|floor|plinth|bounds|poster|scroll|sprite|led|screen|indicator|glow|bulb|shade|emitter)/i;

    sceneRoot.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh) || obj.userData.hakoniwaInternal) return;
      if (isCutawayWallNode(obj) || SKIP_SHADE_RE.test(obj.name)) return;
      if (this.findAncestorWall(obj) !== null) return;

      meshBox.setFromObject(obj);
      if (meshBox.isEmpty()) return;
      meshBox.getCenter(meshCenter);
      meshBox.getSize(meshSize);

      let targetRoom: RoomRig | null = null;
      for (const roomRig of illuminanceRooms) {
        if (
          meshCenter.x >= roomRig.box.min.x &&
          meshCenter.x <= roomRig.box.max.x &&
          meshCenter.z >= roomRig.box.min.z &&
          meshCenter.z <= roomRig.box.max.z &&
          meshSize.x <= roomRig.width + 0.25 &&
          meshSize.z <= roomRig.depth + 0.25
        ) {
          targetRoom = roomRig;
          break;
        }
      }
      if (!targetRoom) return;

      const assignMaterial = (mat: THREE.Material): THREE.Material => {
        if (!(mat instanceof THREE.MeshStandardMaterial)) return mat;
        if (protectedMaterials.has(mat) || (mat.emissiveIntensity > 0 && mat.emissive.getHex() !== 0)) {
          return mat;
        }
        let targetMat = mat;
        if (claimedMaterials.has(mat) || !this.disposableMaterials.has(mat)) {
          targetMat = mat.clone();
          this.disposableMaterials.add(targetMat);
        }
        claimedMaterials.add(targetMat);
        targetRoom.shadedMaterials.push({
          material: targetMat,
          baseColor: targetMat.color.clone(),
          baseEnvMapIntensity: targetMat.envMapIntensity,
        });
        return targetMat;
      };

      if (Array.isArray(obj.material)) {
        obj.material = obj.material.map(assignMaterial);
      } else if (obj.material) {
        obj.material = assignMaterial(obj.material);
      }
    });
  }

  private applyRoomDaylightVisual(roomRig: RoomRig): void {
    const f = roomRig.currentDaylightFactor;
    const albedoScale = THREE.MathUtils.lerp(0.62, 1.0, f);
    const envScale = THREE.MathUtils.lerp(0.32, 1.0, f);
    for (const ref of roomRig.shadedMaterials) {
      ref.material.color.copy(ref.baseColor).multiplyScalar(albedoScale);
      ref.material.envMapIntensity = ref.baseEnvMapIntensity * envScale;
    }
    if (roomRig.floorShadeMesh && roomRig.floorShadeMaterial) {
      const opacity = Math.max(0, 1 - f) * 0.34;
      roomRig.floorShadeMaterial.opacity = opacity;
      roomRig.floorShadeMesh.visible = opacity >= 0.005;
    }
  }

  private refreshRoomIlluminanceTargets(): void {
    const sunElev = this.lastLightingPlan.elevationDeg;
    for (const roomRig of this.roomRigs.values()) {
      const entityId = roomRig.config.illuminance_entity;
      if (!entityId) {
        roomRig.targetDaylightFactor = 1;
        continue;
      }
      const reading = parseRoomIlluminance(
        this.latestStates[entityId],
        roomRig.config.illuminance_full_lux,
      );
      roomRig.targetDaylightFactor = computeEffectiveRoomDaylightFactor(reading, sunElev);
    }

    const activeRoom = this.activeRoomId ? this.roomRigs.get(this.activeRoomId) : undefined;
    if (activeRoom && activeRoom.config.illuminance_entity) {
      this.focusedDaylightScaleTarget = THREE.MathUtils.lerp(0.68, 1.0, activeRoom.targetDaylightFactor);
    } else {
      this.focusedDaylightScaleTarget = 1;
    }
  }

  private applyFocusedDaylightScale(): void {
    const plan = this.lastLightingPlan;
    const is2D = this.viewMode === '2d';
    const scale = this.focusedDaylightScaleCurrent;
    this.scene.environmentIntensity = plan.envIntensity * scale;
    this.sunLight.intensity = (is2D ? plan.sunIntensity * 0.45 : plan.sunIntensity) * scale;
    this.fillLight.intensity = (is2D ? plan.fillIntensity * 0.8 : plan.fillIntensity) * scale;
    this.hemiLight.intensity = (is2D ? plan.hemiIntensity * 1.15 : plan.hemiIntensity) * scale;
  }

  private configureSunShadowFrustum(extent: number): void {
    const cam = this.sunLight.shadow.camera;
    cam.left = -extent;
    cam.right = extent;
    cam.top = extent;
    cam.bottom = -extent;
    cam.near = 0.5;
    cam.far = extent * 6;
    cam.updateProjectionMatrix();
  }

  private setupCutawayWalls(sceneRoot: THREE.Object3D, dioramaCenter: THREE.Vector3): void {
    sceneRoot.updateMatrixWorld(true);
    const wallRoots: THREE.Object3D[] = [];

    const collectWalls = (obj: THREE.Object3D): void => {
      if (isCutawayWallNode(obj)) {
        wallRoots.push(obj);
        return;
      }
      for (const child of obj.children) {
        collectWalls(child);
      }
    };
    collectWalls(sceneRoot);

    wallRoots.forEach((wallRoot, index) => {
      const box = new THREE.Box3().setFromObject(wallRoot);
      const wallCenter = box.getCenter(new THREE.Vector3());
      const fullHeight = Math.max(DEFAULT_CUTAWAY_HEIGHT + 0.1, box.max.y);
      const explicitNormal = Array.isArray(wallRoot.userData?.hakoniwa_normal)
        ? (wallRoot.userData.hakoniwa_normal as [number, number, number])
        : undefined;
      const outwardNormal = inferWallOutwardNormal(
        wallRoot.name,
        { x: wallCenter.x, z: wallCenter.z },
        { x: dioramaCenter.x, z: dioramaCenter.z },
        explicitNormal,
      );

      const clipPlane = new THREE.Plane(new THREE.Vector3(0, -1, 0), fullHeight + 0.05);
      const stencilMeshes: THREE.Mesh[] = [];

      const meshesToProcess: THREE.Mesh[] = [];
      wallRoot.traverse((node) => {
        if (node instanceof THREE.Mesh && !node.userData.hakoniwaInternal) {
          meshesToProcess.push(node);
        }
      });

      const backStencilMat = new THREE.MeshBasicMaterial({
        depthWrite: false,
        depthTest: false,
        colorWrite: false,
        side: THREE.BackSide,
        clippingPlanes: [clipPlane],
        stencilWrite: true,
        stencilFunc: THREE.AlwaysStencilFunc,
        stencilFail: THREE.IncrementWrapStencilOp,
        stencilZFail: THREE.IncrementWrapStencilOp,
        stencilZPass: THREE.IncrementWrapStencilOp,
      });
      const frontStencilMat = new THREE.MeshBasicMaterial({
        depthWrite: false,
        depthTest: false,
        colorWrite: false,
        side: THREE.FrontSide,
        clippingPlanes: [clipPlane],
        stencilWrite: true,
        stencilFunc: THREE.AlwaysStencilFunc,
        stencilFail: THREE.DecrementWrapStencilOp,
        stencilZFail: THREE.DecrementWrapStencilOp,
        stencilZPass: THREE.DecrementWrapStencilOp,
      });
      this.disposableMaterials.add(backStencilMat);
      this.disposableMaterials.add(frontStencilMat);

      for (const mesh of meshesToProcess) {
        if (Array.isArray(mesh.material)) {
          mesh.material = mesh.material.map((m) =>
            cloneMaterialWithClipping(m, clipPlane, this.disposableMaterials),
          );
        } else if (mesh.material) {
          mesh.material = cloneMaterialWithClipping(mesh.material, clipPlane, this.disposableMaterials);
        }

        const isStructuralWallMesh =
          mesh === wallRoot ||
          mesh.userData?.hakoniwa_structural === true ||
          (!mesh.userData.hakoniwa_no_cap &&
            !(Array.isArray(mesh.material) ? mesh.material[0]?.transparent : mesh.material?.transparent) &&
            mesh.parent === wallRoot &&
            /^wall/i.test(mesh.name));

        if (isStructuralWallMesh) {
          const backMesh = new THREE.Mesh(mesh.geometry, backStencilMat);
          backMesh.renderOrder = 10 + index * 3;
          backMesh.frustumCulled = false;
          backMesh.visible = false;
          backMesh.userData.hakoniwaInternal = true;
          mesh.add(backMesh);

          const frontMesh = new THREE.Mesh(mesh.geometry, frontStencilMat);
          frontMesh.renderOrder = 11 + index * 3;
          frontMesh.frustumCulled = false;
          frontMesh.visible = false;
          frontMesh.userData.hakoniwaInternal = true;
          mesh.add(frontMesh);

          stencilMeshes.push(backMesh, frontMesh);
        }
      }

      const capGeo = new THREE.PlaneGeometry(
        Math.max(0.2, box.max.x - box.min.x + 0.16),
        Math.max(0.2, box.max.z - box.min.z + 0.16),
      );
      capGeo.rotateX(-Math.PI / 2);
      const capMat = new THREE.MeshStandardMaterial({
        color: SECTION_CAP_COLOR,
        roughness: 0.9,
        metalness: 0.0,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        stencilWrite: true,
        stencilRef: 0,
        stencilFunc: THREE.NotEqualStencilFunc,
        stencilFail: THREE.ZeroStencilOp,
        stencilZFail: THREE.ZeroStencilOp,
        stencilZPass: THREE.ZeroStencilOp,
      });
      this.disposableGeometries.add(capGeo);
      this.disposableMaterials.add(capMat);

      const capPlaneMesh = new THREE.Mesh(capGeo, capMat);
      capPlaneMesh.position.set(wallCenter.x, DEFAULT_CUTAWAY_HEIGHT, wallCenter.z);
      capPlaneMesh.renderOrder = 12 + index * 3;
      capPlaneMesh.receiveShadow = true;
      capPlaneMesh.visible = false;
      capPlaneMesh.userData.hakoniwaInternal = true;
      this.scene.add(capPlaneMesh);

      this.cutawayWalls.push({
        descriptor: {
          id: wallRoot.name || `wall_${index}`,
          outwardNormal,
          fullHeight,
          cutawayHeight: DEFAULT_CUTAWAY_HEIGHT,
        },
        root: wallRoot,
        box: box.clone(),
        clipPlane,
        capPlaneMesh,
        stencilMeshes,
        openness: 1,
        targetOpen: true,
      });
    });
  }

  private findAncestorWall(obj: THREE.Object3D): CutawayWallRig | null {
    let cursor: THREE.Object3D | null = obj;
    while (cursor) {
      const wall = this.cutawayWalls.find((w) => w.root === cursor);
      if (wall) return wall;
      cursor = cursor.parent;
    }
    return null;
  }

  private setupDeviceBindings(
    sceneRoot: THREE.Object3D,
    bindings: readonly DeviceBindingConfig[],
  ): { boundNodeIds: string[]; missingBindingObjects: string[] } {
    const boundNodeIds: string[] = [];
    const missingBindingObjects: string[] = [];

    for (const binding of bindings) {
      const node = findSceneNodeByName(sceneRoot, binding.object);
      if (!node) {
        missingBindingObjects.push(binding.object);
        continue;
      }

      const parentWall = this.findAncestorWall(node);
      const meshes: THREE.Mesh[] = [];
      const lights: AuthoredLightRef[] = [];
      const emissives: EmissiveMaterialRef[] = [];
      const indicatorEmissives: EmissiveMaterialRef[] = [];
      let louverMesh: THREE.Object3D | null = null;
      const rotorNode = findRotorNode(node, binding.entity);
      const isFanEntity = binding.entity.startsWith('fan.');
      const isSwitchEntity = binding.entity.startsWith('switch.');

      node.traverse((child) => {
        if (child.userData.hakoniwaInternal) return;

        if (!louverMesh && /(?:louver|flap|vane)/i.test(child.name)) {
          louverMesh = child;
        }

        if (child instanceof THREE.PointLight || child instanceof THREE.SpotLight) {
          const calibrated = normalizePunctualLightIntensity(child.intensity);
          child.intensity = calibrated;
          child.visible = true;
          child.decay = 2;
          if (!child.distance || child.distance <= 0) {
            child.distance = 6.0;
          }
          lights.push({
            light: child,
            baseIntensity: calibrated,
            baseColor: child.color.clone(),
            currentIntensity: calibrated,
            targetIntensity: calibrated,
          });
        } else if (child instanceof THREE.Mesh) {
          if (Array.isArray(child.material)) {
            child.material = child.material.map((m) =>
              cloneMaterialWithClipping(m, parentWall?.clipPlane ?? null, this.disposableMaterials),
            );
          } else if (child.material) {
            child.material = cloneMaterialWithClipping(
              child.material,
              parentWall?.clipPlane ?? null,
              this.disposableMaterials,
            );
          }

          meshes.push(child);
          this.meshToBindingId.set(child, binding.id);

          const mats = Array.isArray(child.material) ? child.material : [child.material];
          const isScreenLike = /(?:screen|monitor|display|tv|panel)/i.test(child.name);
          const isIndicator =
            isScreenLike || /(?:led|indicator|ring|glow|bulb|shade|emitter)/i.test(child.name);
          for (const mat of mats) {
            if (mat instanceof THREE.MeshStandardMaterial) {
              const hasEmissive = mat.emissiveIntensity > 0 && mat.emissive.getHex() !== 0;
              if (hasEmissive || isIndicator) {
                const ref: EmissiveMaterialRef = {
                  material: mat,
                  baseColor: mat.color.clone(),
                  baseEmissive: hasEmissive ? mat.emissive.clone() : new THREE.Color(0xffd296),
                  baseIntensity: hasEmissive ? mat.emissiveIntensity : 1.6,
                  currentIntensity: mat.emissiveIntensity,
                  targetIntensity: mat.emissiveIntensity,
                  isScreenLike,
                };
                emissives.push(ref);
                indicatorEmissives.push(ref);
              }
            }
          }
        }
      });

      const nodeBox = new THREE.Box3();
      for (const mesh of meshes) {
        nodeBox.expandByObject(mesh);
      }
      if (nodeBox.isEmpty()) {
        nodeBox.setFromObject(node);
      }
      const boxSize = nodeBox.getSize(new THREE.Vector3());
      const boxCenterWorld = nodeBox.getCenter(new THREE.Vector3());

      if (binding.entity.startsWith('light.') && lights.length === 0) {
        const centerLocal = node.worldToLocal(boxCenterWorld.clone());
        const fallback = new THREE.PointLight(0xffd494, 0, 5.5, 2);
        fallback.visible = true;
        fallback.position.copy(centerLocal);
        node.add(fallback);
        lights.push({
          light: fallback,
          baseIntensity: 5.5,
          baseColor: fallback.color.clone(),
          currentIntensity: 0,
          targetIntensity: 0,
        });
      }

      // Attach physically accurate visualizers (zero dynamic PointLights for 0ms shader compile):
      // - AC: feathered louver-aligned airflow
      // - Standing fan (with rotor): horizontal forward breeze (+ real blade spin & oscillation)
      // - Air purifier (fan without rotor): delicate vertical clean-air updraft
      // - Dehumidifier / humidifier: subtle vertical dry-air or mist updraft
      // - Fragrance diffuser (switch with companion_light): delicate golden scent wisps
      // - Media player: floating musical notes
      let effectRig: DeviceEffectRig | null = null;
      const isDiffuserLike =
        isSwitchEntity &&
        (Boolean(binding.companion_light) || /diffuser|香氛/i.test(`${binding.object} ${binding.name}`));
      const isDehumidifierLike =
        binding.entity.startsWith('humidifier.') &&
        /dehumidifier|抽湿|除湿/i.test(`${binding.entity} ${binding.object} ${binding.name}`);

      const effectResources = {
        geometries: this.disposableGeometries,
        materials: this.disposableMaterials,
        textures: this.effectTextures,
      };
      const baseFx = {
        node,
        nodeBox,
        boxSize,
        boxCenterWorld,
        dioramaCenter: this.dioramaCenter,
        clipPlane: parentWall?.clipPlane ?? null,
        resources: effectResources,
      };

      if (binding.entity.startsWith('climate.') && !nodeBox.isEmpty()) {
        effectRig = createDeviceEffectRig({
          ...baseFx,
          kind: 'airflow',
          louverPose: louverMesh ? computeLocalLouverPose(node, louverMesh, boxCenterWorld) : null,
        });
      } else if (isFanEntity && rotorNode && !nodeBox.isEmpty()) {
        effectRig = createDeviceEffectRig({ ...baseFx, kind: 'fan_breeze', rotorNode });
      } else if (isFanEntity && !nodeBox.isEmpty()) {
        effectRig = createDeviceEffectRig({ ...baseFx, kind: 'updraft', colorHex: 0x5ef2ad, maxOpacity: 0.66 });
      } else if (binding.entity.startsWith('humidifier.') && !nodeBox.isEmpty()) {
        effectRig = createDeviceEffectRig({
          ...baseFx,
          kind: 'updraft',
          colorHex: isDehumidifierLike ? 0xffc65c : 0x6cd8ff,
          maxOpacity: isDehumidifierLike ? 0.66 : 0.68,
        });
      } else if (isDiffuserLike && !nodeBox.isEmpty()) {
        effectRig = createDeviceEffectRig({ ...baseFx, kind: 'scent_mist' });
      } else if (binding.entity.startsWith('media_player.') && !nodeBox.isEmpty()) {
        effectRig = createDeviceEffectRig({ ...baseFx, kind: 'music_notes' });
      }

      const anchorWorld = boxCenterWorld.clone();
      anchorWorld.y = nodeBox.isEmpty() ? 0.6 : nodeBox.max.y + 0.06;
      const localAnchor = node.worldToLocal(anchorWorld.clone());
      const centerTargetWorld = nodeBox.isEmpty() ? anchorWorld.clone() : boxCenterWorld.clone();
      const localCenter = node.worldToLocal(centerTargetWorld);

      const rawOpenAngle = node.userData?.hakoniwa_open_angle;
      const openAngleDeg = typeof rawOpenAngle === 'number' && Number.isFinite(rawOpenAngle) ? rawOpenAngle : 75;
      const louverRestX = louverMesh ? (louverMesh as THREE.Object3D).rotation.x : 0;

      const initialState = describeBindingState(binding, this.latestStates);
      const isDoorBinding =
        binding.entity.startsWith('binary_sensor.') &&
        (binding.interaction === 'knock' ||
          (initialState.kind === 'binary_sensor' &&
            (initialState.deviceClass === 'door' || initialState.deviceClass === 'opening')) ||
          /(?:door|entry|门)/i.test(`${binding.entity} ${binding.object} ${binding.name}`));
      const interactionTarget = isDoorBinding ? wrapDoorKnockPivot(node) : node;

      this.boundRigs.set(binding.id, {
        binding,
        root: node,
        interactionTarget,
        parentWall,
        localAnchor,
        localCenter,
        worldMaxExtent: nodeBox.isEmpty() ? 0.35 : Math.max(boxSize.x, boxSize.y, boxSize.z),
        meshes,
        lights,
        emissives,
        indicatorEmissives,
        louverMesh,
        louverRestX,
        louverCurrentX: louverRestX,
        louverTargetX: louverRestX,
        rotorNode,
        rotorSpeed: 0,
        rotorTargetSpeed: 0,
        fanRestY: node.rotation.y,
        oscillating: false,
        oscPhase: 0,
        effectRig,
        doorRestY: node.rotation.y,
        doorOpenAngleRad: THREE.MathUtils.degToRad(openAngleDeg),
        doorCurrentProgress: 0,
        doorTargetProgress: 0,
        lastState: initialState,
      });
      boundNodeIds.push(binding.id);
    }

    return { boundNodeIds, missingBindingObjects };
  }

  private setupExhibits(
    sceneRoot: THREE.Object3D,
    exhibits: readonly ExhibitConfig[],
  ): { exhibitNodeIds: string[]; missingExhibitObjects: string[] } {
    const exhibitNodeIds: string[] = [];
    const missingExhibitObjects: string[] = [];

    for (const exhibit of exhibits) {
      const node = findSceneNodeByName(sceneRoot, exhibit.object);
      if (!node) {
        missingExhibitObjects.push(exhibit.object);
        continue;
      }

      const parentWall = this.findAncestorWall(node);
      const meshes: THREE.Mesh[] = [];
      const emissiveMaterials = new Set<THREE.Material>();

      node.traverse((child) => {
        if (child.userData.hakoniwaInternal) return;
        if (!(child instanceof THREE.Mesh)) return;

        // Avoid double-cloning materials if this Exhibit is mounted inside a Binding (e.g. door poster).
        if (!this.meshToBindingId.has(child)) {
          if (Array.isArray(child.material)) {
            child.material = child.material.map((m) =>
              cloneMaterialWithClipping(m, parentWall?.clipPlane ?? null, this.disposableMaterials),
            );
          } else if (child.material) {
            child.material = cloneMaterialWithClipping(
              child.material,
              parentWall?.clipPlane ?? null,
              this.disposableMaterials,
            );
          }
        }

        meshes.push(child);
        // Runs after setupDeviceBindings so child Exhibits take exact-hit priority over parent Bindings.
        this.meshToBindingId.set(child, exhibit.id);

        const mats = Array.isArray(child.material) ? child.material : [child.material];
        for (const mat of mats) {
          if (mat instanceof THREE.MeshStandardMaterial && mat.emissiveIntensity > 0 && mat.emissive.getHex() !== 0) {
            emissiveMaterials.add(mat);
          }
        }
      });

      const nodeBox = new THREE.Box3();
      for (const mesh of meshes) {
        nodeBox.expandByObject(mesh);
      }
      if (nodeBox.isEmpty()) {
        nodeBox.setFromObject(node);
      }
      const boxCenterWorld = nodeBox.getCenter(new THREE.Vector3());
      const anchorWorld = boxCenterWorld.clone();
      anchorWorld.y = nodeBox.isEmpty() ? 0.6 : nodeBox.max.y + 0.06;
      const localAnchor = node.worldToLocal(anchorWorld.clone());
      const centerTargetWorld = nodeBox.isEmpty() ? anchorWorld.clone() : boxCenterWorld.clone();
      const localCenter = node.worldToLocal(centerTargetWorld);

      this.exhibitRigs.set(exhibit.id, {
        exhibit,
        root: node,
        parentWall,
        localAnchor,
        localCenter,
        meshes,
        emissiveMaterials,
      });
      exhibitNodeIds.push(exhibit.id);
    }

    return { exhibitNodeIds, missingExhibitObjects };
  }

  private setupBillboardSprites(sceneRoot: THREE.Object3D): void {
    this.billboardSprites = [];
    sceneRoot.traverse((obj) => {
      if (obj.userData?.hakoniwaInternal) return;
      if (!isBillboardSpriteNode(obj)) return;

      const quad =
        obj instanceof THREE.Mesh
          ? obj
          : obj.children.find((child) => !child.userData?.hakoniwaInternal) ?? null;
      if (!quad) return;

      quad.traverse((child) => {
        if (child instanceof THREE.Mesh) {
          const mats = Array.isArray(child.material) ? child.material : [child.material];
          for (const mat of mats) {
            if (mat) mat.side = THREE.DoubleSide;
          }
        }
      });

      this.billboardSprites.push({ wrapper: obj, quad });
    });
  }

  private updateBillboardSprites(): void {
    if (this.billboardSprites.length === 0) return;
    for (const { quad } of this.billboardSprites) {
      const parent = quad.parent;
      if (parent) {
        parent.getWorldQuaternion(this.tmpParentQuat).invert().multiply(this.activeCamera.quaternion);
        quad.quaternion.copy(this.tmpParentQuat);
      } else {
        quad.quaternion.copy(this.activeCamera.quaternion);
      }
    }
  }

  updateStates(states: EntityStateMap): void {
    this.stateSeq += 1;
    this.latestStates = states;
    this.refreshLighting();

    for (const rig of this.boundRigs.values()) {
      const state = describeBindingState(rig.binding, states);
      rig.lastState = state;
      this.applyBindingStateVisuals(rig, state);
    }

    this.requestRender();
  }

  private clampHorizontalEffectTravels(): void {
    const items = Array.from(this.boundRigs.values(), (rig) => ({
      bindingId: rig.binding.id,
      effectRig: rig.effectRig,
    }));
    clampHorizontalEffectTravelsHelper(items, this.pickableMeshes, this.meshToBindingId, this.raycaster);
  }

  private applyBindingStateVisuals(rig: BoundNodeRig, state: BindingState): void {
    if (state.kind === 'light') {
      const { lightFactor, emissiveFactor } = computeLightDimmingFactors(state.on, state.brightnessPercent);
      const resolvedColor =
        state.rgbColor !== null
          ? haRgbToLinearColor(state.rgbColor)
          : state.colorTempKelvin !== null
            ? new THREE.Color(kelvinToHex(state.colorTempKelvin))
            : null;

      const roomRig = rig.binding.room ? this.roomRigs.get(rig.binding.room) : undefined;
      const roomBoost =
        roomRig && roomRig.config.illuminance_entity
          ? THREE.MathUtils.lerp(1.42, 1.0, roomRig.targetDaylightFactor)
          : 1.0;
      const effectiveBoost = Math.min(1.95, this.lastLightingPlan.indoorLightBoost * roomBoost);

      for (const lightRef of rig.lights) {
        lightRef.light.color.copy(resolvedColor ?? lightRef.baseColor);
        lightRef.targetIntensity = state.on
          ? lightRef.baseIntensity * lightFactor * effectiveBoost
          : 0;
      }

      for (const em of rig.emissives) {
        em.material.emissive.copy(resolvedColor ?? em.baseEmissive);
        em.targetIntensity = state.on
          ? Math.max(1.25, em.baseIntensity * 1.45) * emissiveFactor
          : 0;
      }
      return;
    }

    if (state.kind === 'binary_sensor' && (state.deviceClass === 'door' || state.deviceClass === 'opening')) {
      rig.doorTargetProgress = state.on ? 1 : 0;
      return;
    }

    if (state.kind === 'climate') {
      const colorHex =
        state.hvacAction === 'heating'
          ? 0xff8744
          : state.hvacAction === 'cooling'
            ? 0x4bd8ff
            : state.hvacAction === 'drying'
              ? 0x9a96ff
              : 0x5ce8a8;
      for (const em of rig.indicatorEmissives) {
        em.material.emissive.setHex(colorHex);
        em.targetIntensity = state.on ? (state.active ? 3.6 : 2.0) : 0;
      }
      if (rig.louverMesh) {
        rig.louverTargetX = state.on ? rig.louverRestX + 0.56 : rig.louverRestX;
      }
      if (rig.effectRig) {
        rig.effectRig.active = state.on;
        rig.effectRig.group.visible = state.on;
        rig.effectRig.maxOpacity = state.active ? 0.74 : 0.48;
        rig.effectRig.speed = state.active ? 0.92 : 0.58;
        for (const el of rig.effectRig.elements) {
          el.material.color.setHex(colorHex);
        }
      }
      return;
    }

    if (state.kind === 'fan' || state.kind === 'humidifier') {
      const level = state.kind === 'fan' ? Math.max(0.35, (state.percentage ?? 100) / 100) : 1;
      const isDehumidifier =
        state.kind === 'humidifier' &&
        (state.deviceClass === 'dehumidifier' ||
          /dehumidifier|抽湿|除湿/i.test(`${rig.binding.entity} ${rig.binding.name}`));
      const colorHex =
        state.kind === 'humidifier' ? (isDehumidifier ? 0xffc65c : 0x6cd8ff) : 0x5ef2ad;
      for (const em of rig.indicatorEmissives) {
        em.material.emissive.setHex(colorHex);
        em.targetIntensity = state.on ? Math.max(3.0, em.baseIntensity * 1.9) * level : 0;
      }
      if (rig.rotorNode) {
        rig.rotorTargetSpeed = state.on ? 7.0 + level * 15.0 : 0;
      }
      rig.oscillating = state.kind === 'fan' && state.on && state.oscillating === true;
      if (rig.effectRig) {
        rig.effectRig.active = state.on;
        rig.effectRig.group.visible = state.on;
        rig.effectRig.maxOpacity =
          rig.effectRig.kind === 'fan_breeze' ? 0.46 + level * 0.24 : 0.54 + level * 0.16;
        rig.effectRig.speed = rig.effectRig.kind === 'fan_breeze' ? 0.78 + level * 0.85 : 0.58 + level * 0.48;
        if (state.kind === 'humidifier') {
          for (const el of rig.effectRig.elements) {
            el.material.color.setHex(isDehumidifier ? 0xffc65c : 0x6cd8ff);
          }
        }
      }
      return;
    }

    if (state.kind === 'switch' || state.kind === 'media_player') {
      const isPlaying =
        state.kind === 'media_player' &&
        (state.playbackState === 'playing' || state.playbackState === 'buffering');
      // Sync optional companion_light (e.g. fragrance diffuser ambient ring) onto indicator LEDs.
      const companionEntityId = rig.binding.companion_light;
      const companionState = companionEntityId
        ? describeBindingState(
            {
              id: `${rig.binding.id}:light`,
              object: rig.binding.object,
              entity: companionEntityId,
              name: rig.binding.name,
            },
            this.latestStates,
          )
        : null;

      if (companionState && companionState.kind === 'light') {
        const compBrightness = companionState.on ? (companionState.brightnessPercent ?? 100) / 100 : 0;
        const compColor =
          companionState.rgbColor !== null
            ? haRgbToLinearColor(companionState.rgbColor)
            : companionState.colorTempKelvin !== null
              ? new THREE.Color(kelvinToHex(companionState.colorTempKelvin))
              : null;
        for (const em of rig.indicatorEmissives) {
          em.material.emissive.copy(compColor ?? em.baseEmissive);
          em.targetIntensity = companionState.on
            ? Math.max(1.5, em.baseIntensity * 1.8) * Math.max(0.5, compBrightness)
            : 0;
        }
      } else {
        for (const em of rig.indicatorEmissives) {
          if (em.isScreenLike) {
            em.material.color.copy(state.on ? em.baseColor : SCREEN_OFF_COLOR);
          }
          em.material.emissive.copy(em.baseEmissive);
          em.targetIntensity = state.on ? Math.max(1.35, em.baseIntensity * 2.8) : 0;
        }
      }

      if (rig.rotorNode && state.kind === 'switch') {
        const loadFactor = selectFanLoadFactor(state.telemetry);
        rig.rotorTargetSpeed = state.on ? 6.5 + loadFactor * 10.5 : 0;
      }

      if (rig.effectRig) {
        if (rig.effectRig.kind === 'music_notes') {
          rig.effectRig.active = isPlaying;
          rig.effectRig.group.visible = isPlaying;
        } else if (rig.effectRig.kind === 'scent_mist') {
          rig.effectRig.active = state.on;
          rig.effectRig.group.visible = state.on;
        }
      }
      return;
    }

    if (state.kind === 'unavailable') {
      for (const lightRef of rig.lights) {
        lightRef.targetIntensity = 0;
      }
      for (const em of rig.emissives) {
        if (em.isScreenLike) em.material.color.copy(SCREEN_OFF_COLOR);
        em.targetIntensity = 0;
      }
      if (rig.louverMesh) {
        rig.louverTargetX = rig.louverRestX;
      }
      if (rig.rotorNode) {
        rig.rotorTargetSpeed = 0;
      }
      rig.oscillating = false;
      if (rig.effectRig) {
        rig.effectRig.active = false;
        rig.effectRig.group.visible = false;
      }
    }
  }

  getViewMode(): ViewportMode {
    return this.viewMode;
  }

  getActiveRoomId(): string | null {
    return this.activeRoomId;
  }

  getLightingPlan(): SunLightingPlan {
    return this.lastLightingPlan;
  }

  setReadOnly(readOnly: boolean): void {
    this.readOnly = readOnly;
  }

  setShowMarkers(show: boolean): void {
    if (this.showMarkers === show) return;
    this.showMarkers = show;
    this.markersDirty = true;
  }

  setHoveredBinding(bindingId: string | null): void {
    this.applyHoverHighlight(bindingId);
  }

  setHoveredTarget(targetId: string | null): void {
    this.applyHoverHighlight(targetId);
  }

  /** Locks the persistent 3D architectural selection frame onto the inspected/controlled device. */
  setInspectedTarget(targetId: string | null): void {
    if (this.inspectedTargetId === targetId) return;
    this.inspectedTargetId = targetId;
    this.updateSelectionFrames();
    this.requestRender();
  }

  getTargetScreenAnchor(targetId: string): { x: number; y: number; visible: boolean } | null {
    if (this.lastWidth <= 0 || this.lastHeight <= 0) return null;
    const rig = this.boundRigs.get(targetId) ?? this.exhibitRigs.get(targetId);
    if (!rig) return null;

    this.tmpAnchor.copy(rig.localAnchor);
    rig.root.localToWorld(this.tmpAnchor);
    const clipped =
      rig.parentWall !== null && this.tmpAnchor.y > rig.parentWall.clipPlane.constant + 0.01;
    this.tmpAnchor.project(this.activeCamera);
    const x = (this.tmpAnchor.x * 0.5 + 0.5) * this.lastWidth;
    const y = (-this.tmpAnchor.y * 0.5 + 0.5) * this.lastHeight;
    const visible =
      !clipped &&
      this.tmpAnchor.z >= -1 &&
      this.tmpAnchor.z <= 1 &&
      x >= -48 &&
      x <= this.lastWidth + 48 &&
      y >= -48 &&
      y <= this.lastHeight + 48;
    return { x, y, visible };
  }

  private playEmbeddedClip(clip: THREE.AnimationClip): boolean {
    if (!this.animationMixer || this.reducedMotion) return false;
    const action = this.animationMixer.clipAction(clip);
    action.stop();
    action.reset();
    action.setLoop(THREE.LoopOnce, 1);
    action.clampWhenFinished = false;
    action.play();
    this.activeEmbeddedActions.add(action);
    this.requestRender();
    return true;
  }

  triggerInteraction(targetId: string, quotesOverride?: readonly string[]): TriggerInteractionResult {
    const bindingRig = this.boundRigs.get(targetId);
    if (bindingRig) {
      const effect = bindingRig.binding.interaction ?? 'pulse';
      const embedded = findEmbeddedInteractionClip(
        this.animationClips,
        bindingRig.binding.id,
        bindingRig.binding.object,
        effect,
      );
      if (embedded && this.playEmbeddedClip(embedded)) {
        const bubbleText =
          quotesOverride && quotesOverride.length > 0
            ? quotesOverride[Math.floor(Math.random() * quotesOverride.length)] ?? null
            : null;
        return { bubbleText, secretTriggered: false };
      }
      const result = this.interactionManager.trigger({
        id: bindingRig.binding.id,
        target: bindingRig.interactionTarget,
        effect,
        dioramaCenter: this.dioramaCenter,
        reducedMotion: this.reducedMotion,
        quotes: quotesOverride,
      });
      this.requestRender();
      return result;
    }

    const exhibitRig = this.exhibitRigs.get(targetId);
    if (exhibitRig) {
      const effect = exhibitRig.exhibit.interaction ?? 'pulse';
      const linkedObjName = exhibitRig.exhibit.linked_object;
      const linkedTarget =
        linkedObjName && this.modelGroup
          ? findSceneNodeByName(this.modelGroup, linkedObjName) ?? null
          : null;
      const embedded = findEmbeddedInteractionClip(
        this.animationClips,
        exhibitRig.exhibit.id,
        exhibitRig.exhibit.object,
        effect,
      );
      if (embedded && this.playEmbeddedClip(embedded)) {
        const quotes = quotesOverride ?? exhibitRig.exhibit.quotes;
        const bubbleText =
          quotes && quotes.length > 0
            ? quotes[Math.floor(Math.random() * quotes.length)] ?? null
            : null;
        if (linkedTarget && linkedObjName) {
          this.interactionManager.trigger({
            id: `linked:${linkedObjName}`,
            target: linkedTarget,
            effect: 'pulse',
            dioramaCenter: this.dioramaCenter,
            reducedMotion: this.reducedMotion,
          });
        }
        return { bubbleText, secretTriggered: false };
      }
      const result = this.interactionManager.trigger({
        id: exhibitRig.exhibit.id,
        target: exhibitRig.root,
        effect,
        dioramaCenter: this.dioramaCenter,
        reducedMotion: this.reducedMotion,
        quotes: quotesOverride ?? exhibitRig.exhibit.quotes,
        linkedTarget,
        linkedId: linkedObjName,
      });
      this.requestRender();
      return result;
    }

    return { bubbleText: null, secretTriggered: false };
  }

  private getActiveSafeAreaInsets(): SafeAreaInsets {
    const base = this.baseSafeAreaInsets;
    const overlay = this.overlaySafeAreaInsets;
    if (!overlay) return base;
    return {
      top: Math.max(base.top, overlay.top),
      right: Math.max(base.right, overlay.right),
      bottom: Math.max(base.bottom, overlay.bottom),
      left: Math.max(base.left, overlay.left),
    };
  }

  private getVisibleWorldHeightAtDepth(depth: number): number {
    if (this.viewMode === '2d') {
      return (this.orthoCamera.top - this.orthoCamera.bottom) / Math.max(0.1, this.orthoCamera.zoom);
    }
    return 2 * Math.max(0.5, depth) * Math.tan(THREE.MathUtils.degToRad(this.perspCamera.fov) * 0.5);
  }

  /** Updates persistent UI chrome insets (top HUD header, bottom dock) for safe-area framing. */
  setBaseSafeArea(insets: SafeAreaInsets): void {
    this.baseSafeAreaInsets = { ...insets };
  }

  /**
   * Smoothly focuses the camera on a specific Binding or Exhibit using `camera-controls`'s native
   * `getDistanceToFitBox` and `setFocalOffset` so all 8 bounding corners stay inside the
   * unobstructed safe area across widescreens, narrow desktops, iPads, and phones.
   */
  focusObject(targetId: string, animate = true): boolean {
    const bindingRig = this.boundRigs.get(targetId);
    const exhibitRig = bindingRig ? null : this.exhibitRigs.get(targetId) ?? null;
    const rig = bindingRig ?? exhibitRig;
    if (!rig || !this.modelGroup) return false;

    const shouldAnimate = animate && !this.reducedMotion;
    this.applyHoverHighlight(null);
    rig.root.updateMatrixWorld(true);
    const box = new THREE.Box3();
    for (const mesh of rig.meshes) {
      box.expandByObject(mesh);
    }
    if (box.isEmpty()) {
      box.setFromObject(rig.root);
    }
    const size = box.isEmpty() ? new THREE.Vector3(0.4, 0.4, 0.4) : box.getSize(new THREE.Vector3());
    const center = box.isEmpty()
      ? rig.root.getWorldPosition(new THREE.Vector3())
      : box.getCenter(new THREE.Vector3());

    if (this.focusedTargetId === null) {
      this.preFocusRoomId = this.activeRoomId;
    }
    this.focusedTargetId = targetId;
    this.hasCustom3DCamera = true;
    this.hasCustom2DCamera = true;

    const targetRef: InteractiveTargetRef = {
      kind: bindingRig ? 'binding' : 'exhibit',
      id: targetId,
    };
    this.callbacks.onFocusTarget?.(targetRef);

    const insets = this.getActiveSafeAreaInsets();
    const w = Math.max(1, this.lastWidth);
    const h = Math.max(1, this.lastHeight);

    if (this.viewMode === '2d') {
      const aspect = this.getViewportAspect();
      const fullHalfHeight = computeOrthoHalfHeight(
        this.modelFootprint.width,
        this.modelFootprint.depth,
        aspect,
      );
      const fit = computeSafeAreaFitParams(
        { width: Math.max(0.9, size.x * 1.4), height: Math.max(0.9, size.z * 1.4), depth: 0.5 },
        insets,
        w,
        h,
        0.74,
        0.9,
      );
      const objHalfHeight = computeOrthoHalfHeight(fit.fitWidth, fit.fitHeight, aspect, 1.0);
      const targetZoom = THREE.MathUtils.clamp(
        fullHalfHeight / Math.max(0.3, objHalfHeight),
        1.4,
        this.orthoControls.maxZoom,
      );
      const visibleH = (this.orthoCamera.top - this.orthoCamera.bottom) / targetZoom;
      const offset = computeSafeAreaFocalOffset(insets, w, h, visibleH);
      void this.orthoControls.setLookAt(center.x, 18, center.z + 0.001, center.x, 0, center.z, shouldAnimate);
      void this.orthoControls.zoomTo(targetZoom, shouldAnimate);
      void this.orthoControls.setFocalOffset(offset.x, offset.y, 0, shouldAnimate);
    } else {
      this.perspControls.getPosition(this.tmpCamPos, false);
      const targetRoomId = bindingRig ? bindingRig.binding.room : exhibitRig?.exhibit.room;
      const targetRoomRig = targetRoomId ? this.roomRigs.get(targetRoomId) ?? null : null;
      const interiorAnchor = targetRoomRig?.center ?? this.dioramaCenter;
      const nearbyWallOutwardNormals: Array<{ x: number; z: number }> = [];
      for (const wall of this.cutawayWalls) {
        if (wall.box.distanceToPoint(center) <= 1.25) {
          nearbyWallOutwardNormals.push(wall.descriptor.outwardNormal);
        }
      }
      let az = computeSmartFocusAzimuth({
        targetPos: { x: center.x, z: center.z },
        currentCamPos: { x: this.tmpCamPos.x, z: this.tmpCamPos.z },
        interiorAnchor: { x: interiorAnchor.x, z: interiorAnchor.z },
        fallbackAzimuthRad: THREE.MathUtils.degToRad(
          targetRoomRig?.config.azimuth ?? this.lastOrbitPreset.azimuthDeg,
        ),
        nearbyWallOutwardNormals,
      });
      const isElevatedSmallTarget = center.y >= 1.1 && Math.max(size.x, size.z) < 0.8;
      let pol = THREE.MathUtils.degToRad(isElevatedSmallTarget ? 54 : 44);
      const lookY = Math.max(0.15, center.y);

      // Multi-point visibility scoring across center + 4 inset bounding-box corners so close-up
      // focus automatically clears not only interior partition walls, but also foreground desks,
      // monitors, fans, or tall wardrobes standing between the camera and the target.
      const samplePoints: THREE.Vector3[] = [new THREE.Vector3(center.x, lookY, center.z)];
      const rx = size.x * 0.32;
      const ry = size.y * 0.28;
      const rz = size.z * 0.32;
      samplePoints.push(
        new THREE.Vector3(center.x - rx, Math.max(0.08, center.y + ry), center.z - rz),
        new THREE.Vector3(center.x + rx, Math.max(0.08, center.y + ry), center.z + rz),
        new THREE.Vector3(center.x - rx, Math.max(0.08, center.y), center.z + rz),
        new THREE.Vector3(center.x + rx, Math.max(0.08, center.y), center.z - rz),
      );

      const scoreAzimuthVisibility = (candAz: number, candPol: number, testDist: number): number => {
        if (this.pickableMeshes.length === 0) return samplePoints.length;
        const cx = center.x + testDist * Math.sin(candPol) * Math.sin(candAz);
        const cy = lookY + testDist * Math.cos(candPol);
        const cz = center.z + testDist * Math.sin(candPol) * Math.cos(candAz);
        const origin = new THREE.Vector3(cx, cy, cz);
        let visibleCount = 0;
        try {
          for (const pt of samplePoints) {
            const toPt = new THREE.Vector3().subVectors(pt, origin);
            const distToPt = toPt.length();
            if (distToPt < 0.08) {
              visibleCount += 1;
              continue;
            }
            this.raycaster.set(origin, toPt.divideScalar(distToPt));
            this.raycaster.near = 0.05;
            this.raycaster.far = distToPt;
            const hits = this.raycaster.intersectObjects(this.pickableMeshes, false);
            if (!isTargetOccludedByHits(hits, this.meshToBindingId, targetId, distToPt)) {
              visibleCount += 1;
            }
          }
        } finally {
          // CRITICAL: always restore full raycast range on the shared raycaster so close-up
          // focus never truncates subsequent overview/room picking (`far` staying at ~2m).
          this.raycaster.near = 0;
          this.raycaster.far = Infinity;
        }
        return visibleCount;
      };

      const computeFitDist = (candAz: number, candPol: number): number => {
        const basis = computeOrbitCameraBasis(candAz, candPol);
        const extents = projectBoxOntoCameraBasis(box, basis);
        const fit = computeSafeAreaFitParams(extents, insets, w, h, 0.72, 0.48);
        return Math.max(
          Math.max(1.55, this.perspControls.minDistance + 0.15),
          this.perspControls.getDistanceToFitBox(fit.fitWidth, fit.fitHeight, fit.fitDepth, false),
        );
      };

      const baseAz = az;
      let dist = computeFitDist(az, pol);
      let bestVisible = scoreAzimuthVisibility(az, pol, dist);
      let bestScore = bestVisible + 0.35;

      if (bestVisible < samplePoints.length) {
        const candidateAzimuths: number[] = [baseAz];
        if (targetRoomRig?.config.azimuth !== undefined) {
          candidateAzimuths.push(THREE.MathUtils.degToRad(targetRoomRig.config.azimuth));
        }
        for (const deg of [35, -35, 70, -70, 110, -110, 145, -145, 180]) {
          candidateAzimuths.push(baseAz + THREE.MathUtils.degToRad(deg));
        }
        candidateAzimuths.push(THREE.MathUtils.degToRad(this.lastOrbitPreset.azimuthDeg));

        const candidatePolars = [pol, THREE.MathUtils.degToRad(32)];
        for (const candPol of candidatePolars) {
          for (const candAz of candidateAzimuths) {
            const candDist = computeFitDist(candAz, candPol);
            const vis = scoreAzimuthVisibility(candAz, candPol, candDist);
            const angleDelta = Math.abs(Math.atan2(Math.sin(candAz - baseAz), Math.cos(candAz - baseAz)));
            const polarPenalty = candPol === pol ? 0 : 0.12;
            const score = vis + (1 - angleDelta / Math.PI) * 0.35 - polarPenalty;
            if (score > bestScore) {
              bestScore = score;
              bestVisible = vis;
              az = candAz;
              pol = candPol;
              dist = candDist;
            }
          }
          if (bestVisible >= samplePoints.length) break;
        }
      }

      this.perspControls.maxDistance = Math.max(this.perspControls.maxDistance, dist * 1.8);
      const requiredFar = Math.max(120, dist * 4);
      if (this.perspCamera.far < requiredFar) {
        this.perspCamera.far = requiredFar;
        this.perspCamera.updateProjectionMatrix();
      }
      const x = center.x + dist * Math.sin(pol) * Math.sin(az);
      const y = lookY + dist * Math.cos(pol);
      const z = center.z + dist * Math.sin(pol) * Math.cos(az);
      const offset = computeSafeAreaFocalOffset(insets, w, h, this.getVisibleWorldHeightAtDepth(dist));
      void this.perspControls.setLookAt(x, y, z, center.x, lookY, center.z, shouldAnimate);
      void this.perspControls.setFocalOffset(offset.x, offset.y, 0, shouldAnimate);
    }

    this.updateSelectionFrames();
    if (!shouldAnimate) {
      this.activeControls.update(0);
      this.updateCutaways(0, true);
      this.invalidateShadows();
      this.renderFrame();
    } else {
      this.requestRender();
    }
    return true;
  }

  /** Exits object close-up focus and restores the room or overview camera active beforehand. */
  exitFocus(animate = true): boolean {
    if (this.focusedTargetId === null) return false;
    const restoreRoomId = this.preFocusRoomId;
    this.preFocusRoomId = null;
    this.focusedTargetId = null;
    this.applyHoverHighlight(null);
    this.updateSelectionFrames();
    this.callbacks.onFocusTarget?.(null);
    return this.focusRoom(restoreRoomId, animate);
  }

  getFocusedTargetId(): string | null {
    return this.focusedTargetId;
  }

  isTargetVisibleOnScreen(targetId: string): boolean {
    if (this.lastWidth <= 0 || this.lastHeight <= 0) return false;
    const rig = this.boundRigs.get(targetId) ?? this.exhibitRigs.get(targetId);
    if (!rig) return false;
    const anchor = this.getTargetScreenAnchor(targetId);
    if (!anchor || !anchor.visible) return false;
    return !this.isRigOccludedFromCamera(targetId, rig);
  }

  private isRigOccludedFromCamera(
    targetId: string,
    rig: Pick<BoundNodeRig, 'root' | 'parentWall' | 'localCenter' | 'localAnchor'>,
  ): boolean {
    if (this.pickableMeshes.length === 0) return false;

    const testPointVisible = (localPt: THREE.Vector3): boolean => {
      this.tmpCenter.copy(localPt);
      rig.root.localToWorld(this.tmpCenter);
      if (rig.parentWall !== null && this.tmpCenter.y > rig.parentWall.clipPlane.constant + 0.01) {
        return false;
      }
      this.tmpProjectedCenter.copy(this.tmpCenter).project(this.activeCamera);
      if (this.tmpProjectedCenter.z < -1 || this.tmpProjectedCenter.z > 1) {
        return false;
      }
      this.tmpLosNdc.set(this.tmpProjectedCenter.x, this.tmpProjectedCenter.y);
      this.raycaster.near = 0;
      this.raycaster.far = Infinity;
      this.raycaster.setFromCamera(this.tmpLosNdc, this.activeCamera);
      const hits = this.raycaster.intersectObjects(this.pickableMeshes, false);
      const targetDistance = this.raycaster.ray.origin.distanceTo(this.tmpCenter);
      return !isTargetOccludedByHits(hits, this.meshToBindingId, targetId, targetDistance);
    };

    if (testPointVisible(rig.localCenter)) return false;
    if (testPointVisible(rig.localAnchor)) return false;
    return true;
  }

  /**
   * Adapts framing via `camera-controls`'s native `setFocalOffset` whenever a desktop right
   * Inspector Card or narrow mobile bottom sheet opens so the inspected target stays unobstructed.
   */
  setOverlaySafeArea(
    insets: SafeAreaInsets | null,
    targetId: string | null,
    animate = true,
  ): void {
    if (this.disposed) return;
    this.overlaySafeAreaInsets = insets ? { ...insets } : null;
    if (this.lastWidth <= 0 || this.lastHeight <= 0) return;
    const shouldAnimate = animate && !this.reducedMotion;

    if (!insets) {
      if (this.focusedTargetId) {
        this.focusObject(this.focusedTargetId, shouldAnimate);
      } else if (this.overlayOffsetApplied) {
        this.overlayOffsetApplied = false;
        const depth = this.activeControls.getPosition(this.tmpCamPos, true).distanceTo(
          this.activeControls.getTarget(this.tmpTarget, true),
        );
        const baseOffset = computeSafeAreaFocalOffset(
          this.baseSafeAreaInsets,
          this.lastWidth,
          this.lastHeight,
          this.getVisibleWorldHeightAtDepth(depth),
        );
        void this.activeControls.setFocalOffset(baseOffset.x, baseOffset.y, 0, shouldAnimate);
        this.requestRender();
      }
      return;
    }

    if (targetId && this.focusedTargetId === targetId) {
      this.focusObject(targetId, shouldAnimate);
      return;
    }

    if (!targetId) return;
    const rig = this.boundRigs.get(targetId) ?? this.exhibitRigs.get(targetId);
    if (!rig) return;

    this.tmpCenter.copy(rig.localCenter);
    rig.root.localToWorld(this.tmpCenter);
    this.tmpProjectedCenter.copy(this.tmpCenter).project(this.activeCamera);
    if (this.tmpProjectedCenter.z < -1 || this.tmpProjectedCenter.z > 1) return;

    const screenX = (this.tmpProjectedCenter.x * 0.5 + 0.5) * this.lastWidth;
    const screenY = (-this.tmpProjectedCenter.y * 0.5 + 0.5) * this.lastHeight;
    this.activeControls.getPosition(this.tmpCamPos, false);
    const visibleH = this.getVisibleWorldHeightAtDepth(this.tmpCamPos.distanceTo(this.tmpCenter));
    const delta = computeRevealOverlayOffsetDelta(
      screenX,
      screenY,
      this.getActiveSafeAreaInsets(),
      this.lastWidth,
      this.lastHeight,
      visibleH,
    );
    if (!delta) return;

    const currentOffset = this.activeControls.getFocalOffset(this.tmpTarget, true);
    const maxShift = Math.max(1.2, this.dioramaRadius * 0.85);
    this.overlayOffsetApplied = true;
    void this.activeControls.setFocalOffset(
      THREE.MathUtils.clamp(currentOffset.x + delta.x, -maxShift, maxShift),
      THREE.MathUtils.clamp(currentOffset.y + delta.y, -maxShift, maxShift),
      currentOffset.z,
      shouldAnimate,
    );
    this.requestRender();
  }

  getBindingMarkers(): ProjectedBindingMarker[] {
    if (this.boundRigs.size === 0 || this.lastWidth <= 0 || this.lastHeight <= 0) {
      this.lastDisplayedMarkers.clear();
      return [];
    }
    const raw: ScreenMarkerPoint[] = [];
    for (const rig of this.boundRigs.values()) {
      this.tmpAnchor.copy(rig.localAnchor);
      rig.root.localToWorld(this.tmpAnchor);
      const clipped =
        rig.parentWall !== null && this.tmpAnchor.y > rig.parentWall.clipPlane.constant + 0.01;
      this.tmpAnchor.project(this.activeCamera);
      const x = (this.tmpAnchor.x * 0.5 + 0.5) * this.lastWidth;
      const y = (-this.tmpAnchor.y * 0.5 + 0.5) * this.lastHeight;
      const inBounds =
        !clipped &&
        this.tmpAnchor.z >= -1 &&
        this.tmpAnchor.z <= 1 &&
        x >= -48 &&
        x <= this.lastWidth + 48 &&
        y >= -48 &&
        y <= this.lastHeight + 48;
      const visible = inBounds && !this.isRigOccludedFromCamera(rig.binding.id, rig);
      raw.push({ id: rig.binding.id, x, y, visible });
    }
    this.lastDisplayedMarkers = declutterMarkerPositions(raw, this.lastWidth, this.lastHeight);
    return raw.map((item) => {
      const placed = this.lastDisplayedMarkers.get(item.id) ?? item;
      return {
        bindingId: item.id,
        x: placed.x,
        y: placed.y,
        visible: placed.visible,
      };
    });
  }

  setViewMode(mode: ViewportMode, animate = true): void {
    if (this.viewMode === mode) return;
    this.viewMode = mode;
    this.syncControlsEnabled();
    this.updateOrthographicFrustum();
    this.applyLightingPlan(this.lastLightingPlan);
    this.invalidateShadows();
    this.callbacks.onViewModeChange?.(mode);

    const shouldAnimate = animate && !this.reducedMotion;
    const activeRoom = this.activeRoomId ? this.roomRigs.get(this.activeRoomId) ?? null : null;

    if (this.focusedTargetId) {
      this.focusObject(this.focusedTargetId, mode === '3d' ? shouldAnimate : false);
      return;
    }

    if (mode === '2d') {
      if (!this.hasCustom2DCamera) {
        // Snap orthographic camera height to y=18 immediately when entering 2D mode so near-plane
        // never slices through elevated sprites or wall caps mid-transition.
        this.positionOrthographicCameraForRoom(activeRoom, false);
      }
      this.orthoControls.update(0);
      this.updateCutaways(0, true);
      this.invalidateShadows();
      this.renderFrame();
      return;
    } else {
      if (!this.hasCustom3DCamera) {
        this.positionPerspectiveCameraForRoom(activeRoom, shouldAnimate);
      }
      if (!shouldAnimate || this.hasCustom3DCamera) {
        this.perspControls.update(0);
        this.updateCutaways(0, true);
        this.invalidateShadows();
        this.renderFrame();
        return;
      }
    }
    this.requestRender();
  }

  /**
   * Smoothly frames a configured Room in the current Viewport Mode (3D or 2D), or returns to the
   * full Diorama overview when `roomId` is `null`.
   */
  focusRoom(roomId: string | null, animate = true): boolean {
    const shouldAnimate = animate && !this.reducedMotion;
    let roomRig: RoomRig | null = null;
    if (roomId !== null) {
      roomRig = this.roomRigs.get(roomId) ?? null;
      if (!roomRig) return false;
    }

    this.activeRoomId = roomId;
    this.focusedTargetId = null;
    this.overlayOffsetApplied = false;
    this.hasCustom3DCamera = false;
    this.hasCustom2DCamera = false;
    this.applyHoverHighlight(null);
    this.refreshRoomIlluminanceTargets();
    this.callbacks.onRoomChange?.(roomId);
    this.callbacks.onFocusTarget?.(null);

    if (this.viewMode === '2d') {
      this.positionOrthographicCameraForRoom(roomRig, shouldAnimate);
    } else {
      this.positionPerspectiveCameraForRoom(roomRig, shouldAnimate);
    }

    if (!shouldAnimate) {
      this.activeControls.update(0);
      this.updateCutaways(0, true);
      this.updateSmoothDeviceVisuals(0, true);
      this.invalidateShadows();
      this.renderFrame();
    } else {
      this.requestRender();
    }
    return true;
  }

  /**
   * Keyboard-accessible camera orbit (3D) or pan (2D) step.
   */
  nudgeView(dx: number, dy: number): void {
    if (!this.modelGroup) return;
    const shouldAnimate = !this.reducedMotion;
    if (this.viewMode === '2d') {
      const step = Math.max(0.35, this.dioramaRadius * 0.16) / Math.max(0.5, this.orthoCamera.zoom);
      void this.orthoControls.truck(dx * step, dy * step, shouldAnimate);
      this.hasCustom2DCamera = true;
    } else {
      void this.perspControls.rotate(
        dx * THREE.MathUtils.degToRad(16),
        dy * THREE.MathUtils.degToRad(12),
        shouldAnimate,
      );
      this.hasCustom3DCamera = true;
    }
    if (!shouldAnimate) {
      this.activeControls.update(0);
      this.updateCutaways(0, true);
      this.invalidateShadows();
      this.renderFrame();
    } else {
      this.requestRender();
    }
  }

  /**
   * Keyboard-accessible zoom step for both 3D perspective and 2D orthographic modes.
   */
  zoomView(direction: 'in' | 'out'): void {
    if (!this.modelGroup) return;
    const shouldAnimate = !this.reducedMotion;
    if (this.viewMode === '2d') {
      void this.orthoControls.zoom(direction === 'in' ? 0.3 : -0.3, shouldAnimate);
      this.hasCustom2DCamera = true;
    } else {
      void this.perspControls.dolly(direction === 'in' ? 0.75 : -0.75, shouldAnimate);
      this.hasCustom3DCamera = true;
    }
    if (!shouldAnimate) {
      this.activeControls.update(0);
      this.updateCutaways(0, true);
      this.invalidateShadows();
      this.renderFrame();
    } else {
      this.requestRender();
    }
  }

  setThemeMode(themeMode: 'auto' | 'day' | 'night'): void {
    this.themeMode = themeMode;
    this.sunOverride = undefined;
    this.refreshLighting();
    this.updateStates(this.latestStates);
  }

  setSunOverride(override: SunOverride | undefined): void {
    this.sunOverride = override;
    this.refreshLighting();
    this.updateStates(this.latestStates);
  }

  /**
   * Positions the 3D camera at an exact spherical orbit angle (degrees) around the diorama center.
   * Azimuth 0 = South (+Z), 90 = East (+X), 180 = North (-Z), -90 = West (-X).
   * Polar 0 = straight down (+Y), 90 = horizon.
   */
  setOrbitPose(azimuthDeg: number, polarDeg: number, distanceScale = DEFAULT_DISTANCE_SCALE, animate = true): void {
    const shouldAnimate = animate && !this.reducedMotion;
    if (this.viewMode !== '3d') {
      this.viewMode = '3d';
      this.syncControlsEnabled();
      this.callbacks.onViewModeChange?.('3d');
    }
    this.activeRoomId = null;
    this.focusedTargetId = null;
    this.refreshRoomIlluminanceTargets();
    this.callbacks.onRoomChange?.(null);
    this.callbacks.onFocusTarget?.(null);
    this.lastOrbitPreset = { azimuthDeg, polarDeg, distanceScale };
    this.hasCustom3DCamera = false;
    this.positionPerspectiveCamera(
      this.dioramaCenter,
      this.dioramaRadius,
      this.dioramaBox,
      azimuthDeg,
      polarDeg,
      distanceScale,
      0.86,
      shouldAnimate,
    );
    if (!shouldAnimate) {
      this.perspControls.update(0);
      this.updateCutaways(0, true);
      this.updateSmoothDeviceVisuals(0, true);
      this.invalidateShadows();
      this.renderFrame();
    } else {
      this.requestRender();
    }
  }

  private getViewportAspect(): number {
    return Math.max(0.2, this.lastWidth / Math.max(1, this.lastHeight));
  }

  private positionPerspectiveCameraForRoom(roomRig: RoomRig | null, animate: boolean): void {
    if (roomRig) {
      const explicitScale =
        roomRig.config.distance_scale !== undefined
          ? THREE.MathUtils.clamp(roomRig.config.distance_scale / 2.65, 0.72, 1.35)
          : DEFAULT_ROOM_DISTANCE_SCALE;
      // Ensure room focus crosses the cutaway threshold (>= 34 deg) so camera-facing exterior
      // walls drop smoothly and desktop/floor objects near front walls stay fully visible & pickable.
      const roomPolar = Math.max(roomRig.config.polar ?? DEFAULT_ROOM_POLAR_DEG, 34);
      this.positionPerspectiveCamera(
        roomRig.center,
        roomRig.radius,
        roomRig.box,
        roomRig.config.azimuth ?? this.lastOrbitPreset.azimuthDeg,
        roomPolar,
        explicitScale,
        0.92,
        animate,
      );
      return;
    }
    this.positionPerspectiveCamera(
      this.dioramaCenter,
      this.dioramaRadius,
      this.dioramaBox,
      this.lastOrbitPreset.azimuthDeg,
      this.lastOrbitPreset.polarDeg,
      this.lastOrbitPreset.distanceScale,
      0.88,
      animate,
    );
  }

  private positionOrthographicCameraForRoom(roomRig: RoomRig | null, animate: boolean): void {
    const w = Math.max(1, this.lastWidth);
    const h = Math.max(1, this.lastHeight);
    if (!roomRig) {
      const visibleH = this.orthoCamera.top - this.orthoCamera.bottom;
      const offset = computeSafeAreaFocalOffset(this.baseSafeAreaInsets, w, h, visibleH);
      void this.orthoControls.setLookAt(
        this.dioramaCenter.x,
        18,
        this.dioramaCenter.z + 0.001,
        this.dioramaCenter.x,
        0,
        this.dioramaCenter.z,
        animate,
      );
      void this.orthoControls.zoomTo(1, animate);
      void this.orthoControls.setFocalOffset(offset.x, offset.y, 0, animate);
      return;
    }

    const aspect = this.getViewportAspect();
    const fullHalfHeight = computeOrthoHalfHeight(
      this.modelFootprint.width,
      this.modelFootprint.depth,
      aspect,
    );
    const fit = computeSafeAreaFitParams(
      { width: roomRig.width, height: roomRig.depth, depth: 0.5 },
      this.baseSafeAreaInsets,
      w,
      h,
      0.84,
      1.0,
    );
    const roomHalfHeight = computeOrthoHalfHeight(fit.fitWidth, fit.fitHeight, aspect, 1.0);
    const targetZoom = THREE.MathUtils.clamp(
      fullHalfHeight / Math.max(0.25, roomHalfHeight),
      1,
      this.orthoControls.maxZoom,
    );
    const visibleH = (this.orthoCamera.top - this.orthoCamera.bottom) / targetZoom;
    const offset = computeSafeAreaFocalOffset(this.baseSafeAreaInsets, w, h, visibleH);
    void this.orthoControls.setLookAt(
      roomRig.center.x,
      18,
      roomRig.center.z + 0.001,
      roomRig.center.x,
      0,
      roomRig.center.z,
      animate,
    );
    void this.orthoControls.zoomTo(targetZoom, animate);
    void this.orthoControls.setFocalOffset(offset.x, offset.y, 0, animate);
  }

  private positionPerspectiveCamera(
    targetCenter: THREE.Vector3,
    targetRadius: number,
    targetBox: THREE.Box3,
    azimuthDeg: number,
    polarDeg: number,
    distanceScale: number,
    safeFillRatio: number,
    animate: boolean,
  ): void {
    const az = THREE.MathUtils.degToRad(azimuthDeg);
    const pol = THREE.MathUtils.degToRad(THREE.MathUtils.clamp(polarDeg, 8, 82));
    const basis = computeOrbitCameraBasis(az, pol);
    const extents = projectBoxOntoCameraBasis(targetBox, basis);
    const fit = computeSafeAreaFitParams(
      extents,
      this.baseSafeAreaInsets,
      Math.max(1, this.lastWidth),
      Math.max(1, this.lastHeight),
      safeFillRatio,
      0.9,
    );
    const safeFitDist = this.perspControls.getDistanceToFitBox(fit.fitWidth, fit.fitHeight, fit.fitDepth, false);
    // Use tight safe-area framing directly so Overview fills the stage cleanly and Room tabs
    // genuinely zoom into each room; honor explicit distance multipliers when supplied.
    const distMultiplier =
      distanceScale > 1.8
        ? computePerspectiveFitDistance(targetRadius, this.perspCamera.fov, this.getViewportAspect(), distanceScale) /
          Math.max(0.5, safeFitDist)
        : Math.max(0.65, distanceScale);
    const dist = Math.max(this.perspControls.minDistance + 0.5, safeFitDist * distMultiplier);

    this.perspControls.maxDistance = Math.max(28, dist * 2.2);
    const requiredFar = Math.max(120, dist * 4);
    if (this.perspCamera.far < requiredFar) {
      this.perspCamera.far = requiredFar;
      this.perspCamera.updateProjectionMatrix();
    }
    const x = targetCenter.x + dist * Math.sin(pol) * Math.sin(az);
    const y = targetCenter.y + dist * Math.cos(pol);
    const z = targetCenter.z + dist * Math.sin(pol) * Math.cos(az);
    const offset = computeSafeAreaFocalOffset(
      this.baseSafeAreaInsets,
      Math.max(1, this.lastWidth),
      Math.max(1, this.lastHeight),
      this.getVisibleWorldHeightAtDepth(dist),
    );
    void this.perspControls.setLookAt(x, y, z, targetCenter.x, targetCenter.y, targetCenter.z, animate);
    void this.perspControls.setFocalOffset(offset.x, offset.y, 0, animate);
  }

  resetView(animate = true): void {
    this.lastOrbitPreset = {
      azimuthDeg: DEFAULT_AZIMUTH_DEG,
      polarDeg: DEFAULT_POLAR_DEG,
      distanceScale: DEFAULT_DISTANCE_SCALE,
    };
    this.focusRoom(null, animate);
  }

  private refreshLighting(): void {
    const sunEntityId = this.dioramaConfig?.environment?.sun_entity;
    const sunEntity = sunEntityId ? this.latestStates[sunEntityId] : undefined;
    const northAngle = this.dioramaConfig?.north_angle ?? 0;
    const plan = computeSunLighting(sunEntity, northAngle, this.themeMode, this.sunOverride);
    this.lastLightingPlan = plan;
    this.refreshRoomIlluminanceTargets();
    this.applyLightingPlan(plan);
  }

  private updateStudioBackdrop(centerHex: number, edgeHex: number, fallbackHex: number): void {
    const key = `${centerHex}:${edgeHex}`;
    if (key === this.lastBackdropKey && this.scene.background) return;
    this.lastBackdropKey = key;

    if (typeof document === 'undefined') {
      this.scene.background = new THREE.Color(fallbackHex);
      return;
    }
    if (!this.backdropCanvas) {
      this.backdropCanvas = document.createElement('canvas');
      this.backdropCanvas.width = 256;
      this.backdropCanvas.height = 256;
    }
    const ctx = this.backdropCanvas.getContext('2d');
    if (!ctx) {
      this.scene.background = new THREE.Color(fallbackHex);
      return;
    }
    const centerCss = `#${centerHex.toString(16).padStart(6, '0')}`;
    const edgeCss = `#${edgeHex.toString(16).padStart(6, '0')}`;
    const grad = ctx.createRadialGradient(128, 128, 20, 128, 128, 168);
    grad.addColorStop(0, centerCss);
    grad.addColorStop(1, edgeCss);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 256, 256);

    if (!this.backdropTexture) {
      this.backdropTexture = new THREE.CanvasTexture(this.backdropCanvas);
      this.backdropTexture.colorSpace = THREE.SRGBColorSpace;
    } else {
      this.backdropTexture.needsUpdate = true;
    }
    this.scene.background = this.backdropTexture;
  }

  private createPlinthContactTexture(): THREE.CanvasTexture | null {
    if (typeof document === 'undefined') return null;
    const canvas = document.createElement('canvas');
    canvas.width = 128;
    canvas.height = 128;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.clearRect(0, 0, 128, 128);
    // Soft blurred rounded-rect contact drop shadow strictly beneath the diorama plinth
    // (avoids stretched directional void shadows while gently grounding the miniature in 3D).
    ctx.save();
    ctx.filter = 'blur(8px)';
    ctx.fillStyle = 'rgba(8, 7, 6, 0.72)';
    ctx.beginPath();
    ctx.roundRect(18, 18, 92, 92, 12);
    ctx.fill();
    ctx.restore();
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  private applyLightingPlan(plan: SunLightingPlan): void {
    const is2D = this.viewMode === '2d';
    this.updateStudioBackdrop(plan.backdropCenterColor, plan.backdropEdgeColor, plan.backgroundColor);
    this.scene.environmentIntensity = plan.envIntensity;

    const sunDist = this.dioramaRadius * 3.4;
    this.sunLight.position.set(
      this.dioramaCenter.x + plan.direction[0] * sunDist,
      this.dioramaCenter.y + plan.direction[1] * sunDist,
      this.dioramaCenter.z + plan.direction[2] * sunDist,
    );
    this.sunLight.target.position.copy(this.dioramaCenter);
    this.sunLight.color.setHex(plan.sunColor);
    this.sunLight.intensity = is2D ? plan.sunIntensity * 0.45 : plan.sunIntensity;
    // Keep `sunLight.castShadow = true` permanently and modulate shadow visibility via the uniform
    // `shadow.intensity` instead, avoiding a full WebGL shader-program recompile (`NUM_DIR_LIGHT_SHADOWS`
    // 1 -> 0 across every PBR material) on the first 3D -> 2D transition.
    this.sunLight.shadow.intensity = computeSunShadowIntensity(this.viewMode);

    const sunMoved =
      !Number.isFinite(this.lastShadowSunPos.x) ||
      this.sunLight.position.distanceToSquared(this.lastShadowSunPos) > 0.0025;
    if (sunMoved || (!is2D && this.shadowDirtyFor3D)) {
      this.lastShadowSunPos.copy(this.sunLight.position);
      this.invalidateShadows();
    }

    this.fillLight.position.set(
      this.dioramaCenter.x - plan.direction[0] * sunDist * 0.75,
      this.dioramaCenter.y + this.dioramaRadius * 2.2,
      this.dioramaCenter.z - plan.direction[2] * sunDist * 0.75,
    );
    this.fillLight.target.position.copy(this.dioramaCenter);
    this.fillLight.color.setHex(plan.fillColor);
    this.fillLight.intensity = is2D ? plan.fillIntensity * 0.8 : plan.fillIntensity;

    this.hemiLight.color.setHex(plan.hemiSkyColor);
    this.hemiLight.groundColor.setHex(plan.hemiGroundColor);
    this.applyFocusedDaylightScale();

    this.plinthShadowPlane.visible = !is2D;
    const shadowMat = this.plinthShadowPlane.material as THREE.MeshBasicMaterial;
    shadowMat.opacity = plan.phase === 'day' ? 0.34 : plan.phase === 'golden' ? 0.38 : 0.46;

    this.callbacks.onLightingChange?.(plan);
  }

  private updateCutaways(dtSec: number, immediate: boolean): { animating: boolean; changed: boolean } {
    if (this.cutawayWalls.length === 0) return { animating: false, changed: false };

    this.activeControls.getPosition(this.tmpCamPos, false);
    this.activeControls.getTarget(this.tmpTarget, false);

    const prevMap: Record<string, boolean> = {};
    for (const wall of this.cutawayWalls) {
      prevMap[wall.descriptor.id] = !wall.targetOpen;
    }

    const evalRes = evaluateCutawayStates(
      this.cutawayWalls.map((w) => w.descriptor),
      this.tmpCamPos,
      this.tmpTarget,
      this.viewMode,
      prevMap,
      this.cutawayActive,
    );
    this.cutawayActive = evalRes.cutawayActive;

    let animating = false;
    let changed = false;
    for (const wall of this.cutawayWalls) {
      const shouldCut = evalRes.cutById[wall.descriptor.id] ?? false;
      wall.targetOpen = !shouldCut;
      const targetOpenness = wall.targetOpen ? 1 : 0;
      const prevOpenness = wall.openness;

      if (immediate) {
        wall.openness = targetOpenness;
      } else if (wall.openness !== targetOpenness) {
        wall.openness = stepWallOpenness(wall.openness, targetOpenness, dtSec);
        if (wall.openness !== targetOpenness) {
          animating = true;
        }
      }

      if (wall.openness !== prevOpenness) {
        changed = true;
      }

      const isFullyOpen = wall.openness >= 0.998;
      const cutY = isFullyOpen
        ? wall.descriptor.fullHeight + 0.08
        : THREE.MathUtils.lerp(wall.descriptor.cutawayHeight, wall.descriptor.fullHeight, wall.openness);

      wall.clipPlane.constant = cutY;
      wall.capPlaneMesh.position.y = cutY;
      wall.capPlaneMesh.visible = !isFullyOpen;
      for (const sm of wall.stencilMeshes) {
        sm.visible = !isFullyOpen;
      }
    }

    if (changed) {
      this.invalidateShadows();
    }
    return { animating, changed };
  }

  private updateDoorAnimations(
    dtSec: number,
    immediate: boolean,
  ): { animating: boolean; changed: boolean } {
    let animating = false;
    let changed = false;
    for (const rig of this.boundRigs.values()) {
      if (rig.doorCurrentProgress === rig.doorTargetProgress) continue;
      if (immediate) {
        rig.doorCurrentProgress = rig.doorTargetProgress;
      } else {
        rig.doorCurrentProgress = stepWallOpenness(
          rig.doorCurrentProgress,
          rig.doorTargetProgress,
          dtSec,
          DOOR_SMOOTH_TIME_SEC,
        );
        if (rig.doorCurrentProgress !== rig.doorTargetProgress) {
          animating = true;
        }
      }
      rig.root.rotation.y = rig.doorRestY + rig.doorOpenAngleRad * rig.doorCurrentProgress;
      changed = true;
    }
    if (changed) {
      this.invalidateShadows();
    }
    return { animating, changed };
  }

  private updateSmoothDeviceVisuals(
    dtSec: number,
    immediate: boolean,
  ): { transientAnimating: boolean; ambientAnimating: boolean; changed: boolean } {
    let transientAnimating = false;
    let ambientAnimating = false;
    let changed = false;
    for (const rig of this.boundRigs.values()) {
      for (const lightRef of rig.lights) {
        if (Math.abs(lightRef.currentIntensity - lightRef.targetIntensity) > 0.005) {
          changed = true;
          if (immediate) {
            lightRef.currentIntensity = lightRef.targetIntensity;
          } else {
            lightRef.currentIntensity = stepWallOpenness(
              lightRef.currentIntensity,
              lightRef.targetIntensity,
              dtSec,
              0.09,
            );
            if (Math.abs(lightRef.currentIntensity - lightRef.targetIntensity) > 0.005) {
              transientAnimating = true;
            } else {
              lightRef.currentIntensity = lightRef.targetIntensity;
            }
          }
        }
        // Keep every PointLight permanently visible=true and modulate intensity only so Three.js
        // never triggers synchronous NUM_POINT_LIGHTS GLSL shader recompilation on light toggles.
        lightRef.light.intensity = lightRef.currentIntensity;
      }

      for (const em of rig.emissives) {
        if (Math.abs(em.currentIntensity - em.targetIntensity) > 0.005) {
          changed = true;
          if (immediate) {
            em.currentIntensity = em.targetIntensity;
          } else {
            em.currentIntensity = stepWallOpenness(em.currentIntensity, em.targetIntensity, dtSec, 0.09);
            if (Math.abs(em.currentIntensity - em.targetIntensity) > 0.005) {
              transientAnimating = true;
            } else {
              em.currentIntensity = em.targetIntensity;
            }
          }
        }
        em.material.emissiveIntensity = em.currentIntensity;
      }

      if (rig.louverMesh && Math.abs(rig.louverCurrentX - rig.louverTargetX) > 0.002) {
        changed = true;
        if (immediate) {
          rig.louverCurrentX = rig.louverTargetX;
        } else {
          rig.louverCurrentX = stepWallOpenness(rig.louverCurrentX, rig.louverTargetX, dtSec, 0.1);
          if (Math.abs(rig.louverCurrentX - rig.louverTargetX) > 0.002) {
            transientAnimating = true;
          } else {
            rig.louverCurrentX = rig.louverTargetX;
          }
        }
        rig.louverMesh.rotation.x = rig.louverCurrentX;
      }

      if (rig.rotorNode) {
        if (Math.abs(rig.rotorSpeed - rig.rotorTargetSpeed) > 0.05) {
          changed = true;
          if (immediate) {
            rig.rotorSpeed = rig.rotorTargetSpeed;
          } else {
            rig.rotorSpeed = stepWallOpenness(rig.rotorSpeed, rig.rotorTargetSpeed, dtSec, 0.22);
            if (Math.abs(rig.rotorSpeed - rig.rotorTargetSpeed) > 0.05) {
              transientAnimating = true;
            } else {
              rig.rotorSpeed = rig.rotorTargetSpeed;
            }
          }
        }
        if (rig.rotorSpeed > 0.05 && !this.reducedMotion) {
          rig.rotorNode.rotation.z -= dtSec * rig.rotorSpeed;
          ambientAnimating = true;
          changed = true;
        }
      }

      if (rig.binding.entity.startsWith('fan.') && rig.rotorNode) {
        if (rig.oscillating && !this.reducedMotion) {
          rig.oscPhase += dtSec * 0.72;
          rig.root.rotation.y = rig.fanRestY + Math.sin(rig.oscPhase) * 0.45;
          ambientAnimating = true;
          changed = true;
        } else if (Math.abs(rig.root.rotation.y - rig.fanRestY) > 0.002) {
          changed = true;
          rig.root.rotation.y = immediate
            ? rig.fanRestY
            : stepWallOpenness(rig.root.rotation.y, rig.fanRestY, dtSec, 0.22);
          if (Math.abs(rig.root.rotation.y - rig.fanRestY) > 0.002) {
            transientAnimating = true;
          } else {
            rig.root.rotation.y = rig.fanRestY;
          }
        }
      }
    }
    for (const roomRig of this.roomRigs.values()) {
      if (!roomRig.config.illuminance_entity) continue;
      if (Math.abs(roomRig.currentDaylightFactor - roomRig.targetDaylightFactor) > 0.002) {
        changed = true;
        if (immediate) {
          roomRig.currentDaylightFactor = roomRig.targetDaylightFactor;
        } else {
          roomRig.currentDaylightFactor = stepWallOpenness(
            roomRig.currentDaylightFactor,
            roomRig.targetDaylightFactor,
            dtSec,
            0.22,
          );
          if (Math.abs(roomRig.currentDaylightFactor - roomRig.targetDaylightFactor) > 0.002) {
            transientAnimating = true;
          } else {
            roomRig.currentDaylightFactor = roomRig.targetDaylightFactor;
          }
        }
        this.applyRoomDaylightVisual(roomRig);
      }
    }

    if (Math.abs(this.focusedDaylightScaleCurrent - this.focusedDaylightScaleTarget) > 0.002) {
      changed = true;
      if (immediate) {
        this.focusedDaylightScaleCurrent = this.focusedDaylightScaleTarget;
      } else {
        this.focusedDaylightScaleCurrent = stepWallOpenness(
          this.focusedDaylightScaleCurrent,
          this.focusedDaylightScaleTarget,
          dtSec,
          0.22,
        );
        if (Math.abs(this.focusedDaylightScaleCurrent - this.focusedDaylightScaleTarget) > 0.002) {
          transientAnimating = true;
        } else {
          this.focusedDaylightScaleCurrent = this.focusedDaylightScaleTarget;
        }
      }
      this.applyFocusedDaylightScale();
    }

    return { transientAnimating, ambientAnimating, changed };
  }

  private updateOrthographicFrustum(): void {
    const aspect = Math.max(0.2, this.lastWidth / Math.max(1, this.lastHeight));
    const h = computeOrthoHalfHeight(this.modelFootprint.width, this.modelFootprint.depth, aspect);
    this.orthoCamera.left = -h * aspect;
    this.orthoCamera.right = h * aspect;
    this.orthoCamera.top = h;
    this.orthoCamera.bottom = -h;
    this.orthoCamera.updateProjectionMatrix();
  }

  /**
   * Synchronous zero-flicker resize handler: ignores no-op notifications, updates projection
   * matrices and DPR, and renders immediately inside the same ResizeObserver frame.
   */
  private handleResize(): void {
    if (this.disposed) return;
    const width = Math.floor(this.container.clientWidth);
    const height = Math.floor(this.container.clientHeight);
    if (width <= 0 || height <= 0) return;

    const dpr = Math.min(window.devicePixelRatio || 1, MAX_DPR);
    if (width === this.lastWidth && height === this.lastHeight && dpr === this.lastDpr) {
      return;
    }

    this.lastWidth = width;
    this.lastHeight = height;
    this.lastDpr = dpr;

    const effectiveDpr =
      this.isCoarsePointer && this.interacting ? Math.min(dpr, TOUCH_INTERACTION_DPR) : dpr;
    this.renderer.setPixelRatio(effectiveDpr);
    this.renderer.setSize(width, height, false);

    this.perspCamera.aspect = width / height;
    this.perspCamera.updateProjectionMatrix();
    this.updateOrthographicFrustum();

    if (this.modelGroup) {
      const activeRoom = this.activeRoomId ? this.roomRigs.get(this.activeRoomId) ?? null : null;
      const fitDist = computePerspectiveFitDistance(
        activeRoom?.radius ?? this.dioramaRadius,
        this.perspCamera.fov,
        this.getViewportAspect(),
        activeRoom?.config.distance_scale ?? this.lastOrbitPreset.distanceScale,
      );
      this.perspControls.maxDistance = Math.max(28, fitDist * 2.2);
      if (this.viewMode === '3d' && !this.hasCustom3DCamera) {
        this.positionPerspectiveCameraForRoom(activeRoom, false);
      } else if (this.viewMode === '2d' && !this.hasCustom2DCamera) {
        this.positionOrthographicCameraForRoom(activeRoom, false);
      }
    }

    this.activeControls.update(0);
    this.markersDirty = true;
    if (this.isViewportVisible()) {
      this.renderFrame(true);
    } else {
      this.needsRender = true;
    }
  }

  private requestRender(): void {
    if (this.disposed) return;
    this.needsRender = true;
    if (this.inTick || !this.isViewportVisible()) return;
    if (this.ambientTimerId !== null) {
      window.clearTimeout(this.ambientTimerId);
      this.ambientTimerId = null;
      if (!this.rafId) {
        this.rafId = requestAnimationFrame(this.tick);
      }
      return;
    }
    if (!this.rafId) {
      this.lastFrameTimeMs = performance.now();
      this.rafId = requestAnimationFrame(this.tick);
    }
  }

  private scheduleAmbientFrame(): void {
    if (this.disposed || !this.isViewportVisible()) return;
    if (this.rafId || this.ambientTimerId !== null) return;
    this.ambientTimerId = window.setTimeout(() => {
      this.ambientTimerId = null;
      if (this.disposed || !this.isViewportVisible() || this.rafId) return;
      this.rafId = requestAnimationFrame(this.tick);
    }, AMBIENT_FRAME_INTERVAL_MS);
  }

  private tick = (nowMs: number): void => {
    this.rafId = 0;
    if (this.disposed || !this.isViewportVisible()) return;

    const dtSec = Math.min(0.1, Math.max(0, (nowMs - this.lastFrameTimeMs) / 1000));
    this.lastFrameTimeMs = nowMs;

    this.inTick = true;
    let controlsUpdated = false;
    let cutaways = { animating: false, changed: false };
    let doors = { animating: false, changed: false };
    let visuals = { transientAnimating: false, ambientAnimating: false, changed: false };
    let effectsAnimating = false;
    let interactionsAnimating = false;
    let interactionsChanged = false;
    let embeddedAnimating = false;
    try {
      controlsUpdated = this.activeControls.update(dtSec);
      cutaways = this.updateCutaways(dtSec, this.reducedMotion);
      doors = this.updateDoorAnimations(dtSec, this.reducedMotion);
      visuals = this.updateSmoothDeviceVisuals(dtSec, this.reducedMotion);
      effectsAnimating = this.updateDeviceEffects(dtSec);
      if (this.animationMixer && this.activeEmbeddedActions.size > 0) {
        this.animationMixer.update(dtSec);
        embeddedAnimating = this.activeEmbeddedActions.size > 0;
        this.invalidateShadows();
      }
      interactionsAnimating =
        this.interactionManager.update(dtSec, this.activeCamera, this.reducedMotion) || embeddedAnimating;
      interactionsChanged = interactionsAnimating || this.prevInteractionsActive;
      this.prevInteractionsActive = interactionsAnimating;

      if (controlsUpdated || cutaways.changed || doors.changed || interactionsChanged) {
        this.markersDirty = true;
      }

      const shouldRender =
        this.needsRender ||
        controlsUpdated ||
        cutaways.changed ||
        cutaways.animating ||
        doors.changed ||
        doors.animating ||
        visuals.changed ||
        visuals.transientAnimating ||
        visuals.ambientAnimating ||
        effectsAnimating ||
        interactionsChanged;

      if (shouldRender) {
        this.needsRender = false;
        this.renderFrame(this.markersDirty);
      }
    } finally {
      this.inTick = false;
    }

    const activeAnimating =
      controlsUpdated ||
      cutaways.animating ||
      doors.animating ||
      visuals.transientAnimating ||
      interactionsAnimating;
    const ambientAnimating = visuals.ambientAnimating || effectsAnimating;
    const nextMode = decideNextFrameSchedule({
      visible: this.isViewportVisible(),
      needsRender: this.needsRender,
      activeAnimating,
      ambientAnimating,
    });

    if (nextMode === 'immediate') {
      this.rafId = requestAnimationFrame(this.tick);
    } else if (nextMode === 'ambient') {
      this.scheduleAmbientFrame();
    }
  };

  private updateDeviceEffects(dtSec: number): boolean {
    if (!this.reducedMotion) {
      this.effectClockSec += dtSec;
    }
    const effectRigs: Array<DeviceEffectRig | null> = [];
    for (const rig of this.boundRigs.values()) {
      effectRigs.push(rig.effectRig);
    }
    return stepDeviceEffects(
      effectRigs,
      this.effectClockSec,
      this.activeCamera,
      this.reducedMotion,
      this.tmpParentQuat,
    );
  }

  private applyTrackpadPinchScale(scaleFactor: number): void {
    if (!this.modelGroup || !Number.isFinite(scaleFactor) || scaleFactor <= 0 || scaleFactor === 1) {
      return;
    }
    const smooth = !this.reducedMotion;
    if (this.viewMode === '2d') {
      // Use incremental `zoom()` so 60–120Hz trackpad pinch events accumulate on `_zoomEnd`
      // instead of overwriting against the lagging current `orthoCamera.zoom`.
      const deltaZoom = this.orthoCamera.zoom * (scaleFactor - 1);
      void this.orthoControls.zoom(deltaZoom, smooth);
      this.hasCustom2DCamera = true;
    } else {
      // Use incremental `dolly()` so 60–120Hz trackpad pinch events accumulate on `_sphericalEnd.radius`
      // instead of overwriting against the lagging current `perspControls.distance`.
      const deltaDistance = this.perspControls.distance * (1 - 1 / scaleFactor);
      void this.perspControls.dolly(deltaDistance, smooth);
      this.hasCustom3DCamera = true;
    }
    this.markersDirty = true;
    this.requestRender();
  }

  private onPinchWheelCapture = (ev: WheelEvent): void => {
    if (!ev.ctrlKey) return;
    ev.preventDefault();
    ev.stopImmediatePropagation();
    if (this.webkitPinchActive) return;
    const scaleFactor = computeTrackpadPinchScale(ev.deltaY);
    this.applyTrackpadPinchScale(scaleFactor);
  };

  private onWebkitGestureStart = (ev: Event & { scale?: number }): void => {
    ev.preventDefault();
    this.webkitPinchActive = true;
    this.lastWebkitGestureScale =
      typeof ev.scale === 'number' && Number.isFinite(ev.scale) && ev.scale > 0 ? ev.scale : 1;
  };

  private onWebkitGestureChange = (ev: Event & { scale?: number }): void => {
    ev.preventDefault();
    const scale = typeof ev.scale === 'number' && Number.isFinite(ev.scale) && ev.scale > 0 ? ev.scale : 1;
    if (!this.webkitPinchActive) {
      this.webkitPinchActive = true;
      this.lastWebkitGestureScale = scale;
      return;
    }
    const ratio = THREE.MathUtils.clamp(scale / Math.max(0.01, this.lastWebkitGestureScale), 0.5, 2.0);
    this.lastWebkitGestureScale = scale;
    this.applyTrackpadPinchScale(ratio);
  };

  private onWebkitGestureEnd = (ev: Event): void => {
    ev.preventDefault();
    this.webkitPinchActive = false;
    this.lastWebkitGestureScale = 1;
  };

  private renderFrame(updateMarkers = true): void {
    if (this.disposed || this.lastWidth <= 0 || this.lastHeight <= 0) return;
    this.updateBillboardSprites();
    this.renderer.render(this.scene, this.activeCamera);
    if (updateMarkers) {
      this.markersDirty = false;
      if (this.callbacks.onFrameRendered) {
        this.callbacks.onFrameRendered(this.getBindingMarkers());
      }
    }
  }

  private pickBindingAtEvent(ev: PointerEvent): string | null {
    return this.pickBindingAtClientPos(ev.clientX, ev.clientY, ev.pointerType);
  }

  private pickBindingAtClientPos(
    clientX: number,
    clientY: number,
    pointerType: string,
  ): string | null {
    if ((this.boundRigs.size === 0 && this.exhibitRigs.size === 0) || this.pickableMeshes.length === 0) {
      return null;
    }
    const rect = this.renderer.domElement.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;

    const pointerX = clientX - rect.left;
    const pointerY = clientY - rect.top;

    // Always raycast visible 3D meshes FIRST with full near/far range so clicking or tapping any
    // visible Exhibit or Device directly returns that exact hit — zero cross-object hijacking.
    this.pointerNdc.x = (pointerX / rect.width) * 2 - 1;
    this.pointerNdc.y = -(pointerY / rect.height) * 2 + 1;

    this.raycaster.near = 0;
    this.raycaster.far = Infinity;
    this.raycaster.setFromCamera(this.pointerNdc, this.activeCamera);
    const hits = this.raycaster.intersectObjects(this.pickableMeshes, false);
    const exactMatch = resolvePickedBinding(hits, this.meshToBindingId);
    if (exactMatch) {
      return exactMatch;
    }

    // Measure distance to the first solid non-clipped mesh hit at the pointer (e.g. an exterior
    // wall) so empty-space forgiveness NEVER reaches through a closer solid wall to grab a target.
    let firstSolidHitDist = Infinity;
    for (const hit of hits) {
      if (!isObjectVisibleInHierarchy(hit.object)) continue;
      const mesh = hit.object as THREE.Mesh;
      const mat = Array.isArray(mesh.material)
        ? (mesh.material[hit.face?.materialIndex ?? 0] ?? mesh.material[0])
        : mesh.material;
      if (mat?.clippingPlanes && mat.clippingPlanes.length > 0) {
        if (mat.clippingPlanes.some((plane) => plane.distanceToPoint(hit.point) < -0.005)) continue;
      }
      const isOpaque = !mat || !mat.transparent || mat.opacity >= 0.95;
      if (isOpaque) {
        firstSolidHitDist = hit.distance;
        break;
      }
    }

    // On touch / visible-marker mode: when the ray missed interactive 3D meshes, allow a tight hit
    // strictly on a visible unoccluded device dot core (10px).
    const isTouch = pointerType === 'touch';
    if (
      (isTouch || this.isCoarsePointer || this.showMarkers) &&
      this.lastDisplayedMarkers.size > 0
    ) {
      const closestDot = resolveClosestMarkerHit(
        pointerX,
        pointerY,
        this.lastDisplayedMarkers.values(),
        '',
        TOUCH_MARKER_FALLBACK_RADIUS_PX,
      );
      const dotRig = closestDot ? this.boundRigs.get(closestDot) : undefined;
      if (closestDot && dotRig && !this.isRigOccludedFromCamera(closestDot, dotRig)) {
        return closestDot;
      }
    }

    // Tight empty-space forgiveness strictly for slender meshes (e.g. thin desk lamps / light bars)
    // when the pointer barely missed into background space — never crossing a closer solid wall.
    const assistRadiusPx = isTouch
      ? EMPTY_SPACE_ASSIST_RADIUS_TOUCH_PX
      : EMPTY_SPACE_ASSIST_RADIUS_FINE_PX;
    let bestId: string | null = null;
    let bestDistPx = assistRadiusPx;

    const considerAssist = (
      id: string,
      rig: Pick<BoundNodeRig, 'root' | 'parentWall' | 'localCenter' | 'localAnchor'>,
    ): void => {
      this.tmpCenter.copy(rig.localCenter);
      rig.root.localToWorld(this.tmpCenter);
      if (rig.parentWall !== null && this.tmpCenter.y > rig.parentWall.clipPlane.constant + 0.01) {
        return;
      }
      this.tmpProjectedCenter.copy(this.tmpCenter).project(this.activeCamera);
      if (this.tmpProjectedCenter.z < -1 || this.tmpProjectedCenter.z > 1) return;
      const sx = (this.tmpProjectedCenter.x * 0.5 + 0.5) * rect.width;
      const sy = (-this.tmpProjectedCenter.y * 0.5 + 0.5) * rect.height;
      const distPx = Math.hypot(sx - pointerX, sy - pointerY);
      if (distPx > bestDistPx) return;
      const targetCamDist = this.activeCamera.position.distanceTo(this.tmpCenter);
      if (targetCamDist > firstSolidHitDist + 0.15) return;
      if (this.isRigOccludedFromCamera(id, rig)) return;
      bestDistPx = distPx;
      bestId = id;
    };

    for (const rig of this.boundRigs.values()) {
      considerAssist(rig.binding.id, rig);
    }
    for (const rig of this.exhibitRigs.values()) {
      considerAssist(rig.exhibit.id, rig);
    }
    return bestId;
  }

  private setRigVisualFeedback(targetId: string, mode: 'none' | 'hover' | 'press'): void {
    // 3D corner-bracket wireframe (`hoverFrame`) provides clean spatial hover feedback without
    // washing out white/pastel PBR furniture surfaces; only apply subtle emissive feedback on press.
    const bindingRig = this.boundRigs.get(targetId);
    if (bindingRig) {
      for (const mesh of bindingRig.meshes) {
        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        for (const mat of mats) {
          if (
            mat instanceof THREE.MeshStandardMaterial &&
            !bindingRig.emissives.some((e) => e.material === mat)
          ) {
            if (mode === 'press') {
              mat.emissive.copy(PRESS_EMISSIVE);
              mat.emissiveIntensity = 0.24;
            } else {
              mat.emissive.setHex(0x000000);
              mat.emissiveIntensity = 0;
            }
          }
        }
      }
      return;
    }

    const exhibitRig = this.exhibitRigs.get(targetId);
    if (exhibitRig) {
      for (const mesh of exhibitRig.meshes) {
        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        for (const mat of mats) {
          if (mat instanceof THREE.MeshStandardMaterial && !exhibitRig.emissiveMaterials.has(mat)) {
            if (mode === 'press') {
              mat.emissive.copy(PRESS_EMISSIVE);
              mat.emissiveIntensity = 0.2;
            } else {
              mat.emissive.setHex(0x000000);
              mat.emissiveIntensity = 0;
            }
          }
        }
      }
    }
  }

  private positionSelectionFrame(
    frame: SelectionFrameRig,
    targetId: string | null,
    isPressed: boolean,
  ): void {
    if (!targetId) {
      frame.group.visible = false;
      return;
    }
    const bindingRig = this.boundRigs.get(targetId);
    const exhibitRig = bindingRig ? null : this.exhibitRigs.get(targetId) ?? null;
    const rig = bindingRig ?? exhibitRig;
    if (!rig) {
      frame.group.visible = false;
      return;
    }

    rig.root.updateMatrixWorld(true);
    this.tmpFrameBox.makeEmpty();
    for (const mesh of rig.meshes) {
      if (mesh.userData?.hakoniwaInternal || CONTACT_AO_MESH_RE.test(mesh.name)) continue;
      this.tmpFrameBox.expandByObject(mesh);
    }
    if (this.tmpFrameBox.isEmpty()) {
      this.tmpFrameBox.setFromObject(rig.root);
    }
    const accentHex = isPressed ? 0xffa64d : bindingRig ? 0xe86b35 : 0x56b39a;
    positionSelectionFrameOnBox(frame, this.tmpFrameBox, accentHex, this.tmpFrameCenter, this.tmpFrameSize);
  }

  private updateSelectionFrames(): void {
    // Keep 3D corner-bracket wireframe for inspected & hovered items in overview/room views,
    // while suppressing the hover wireframe on the currently close-up-focused object so stray
    // 1px lines never cut across the close-up portrait background.
    this.positionSelectionFrame(
      this.inspectedFrame,
      this.inspectedTargetId && this.inspectedTargetId !== this.focusedTargetId
        ? this.inspectedTargetId
        : null,
      false,
    );
    const hoverOrPressId = this.pressedTargetId ?? this.hoveredBindingId;
    const showHoverFrame =
      hoverOrPressId !== null &&
      hoverOrPressId !== this.inspectedTargetId &&
      hoverOrPressId !== this.focusedTargetId;
    this.positionSelectionFrame(
      this.hoverFrame,
      showHoverFrame ? hoverOrPressId : null,
      Boolean(this.pressedTargetId && this.pressedTargetId === hoverOrPressId),
    );
  }

  private setPressedFeedback(nextId: string | null): void {
    if (this.pressedTargetId === nextId) return;
    const prevId = this.pressedTargetId;
    this.pressedTargetId = nextId;
    if (prevId) {
      this.setRigVisualFeedback(prevId, this.hoveredBindingId === prevId ? 'hover' : 'none');
    }
    if (nextId) {
      this.setRigVisualFeedback(nextId, 'press');
    }
    this.updateSelectionFrames();
    this.requestRender();
  }

  private applyHoverHighlight(nextId: string | null): void {
    if (this.hoveredBindingId === nextId) return;

    if (this.hoveredBindingId) {
      this.setRigVisualFeedback(
        this.hoveredBindingId,
        this.pressedTargetId === this.hoveredBindingId ? 'press' : 'none',
      );
    }

    this.hoveredBindingId = nextId;
    this.renderer.domElement.style.cursor = nextId ? 'pointer' : 'grab';

    if (nextId) {
      this.setRigVisualFeedback(
        nextId,
        this.pressedTargetId === nextId ? 'press' : 'hover',
      );
    }

    this.updateSelectionFrames();
    const nextIsBinding = nextId !== null && this.boundRigs.has(nextId);
    const nextIsExhibit = nextId !== null && this.exhibitRigs.has(nextId);
    this.callbacks.onHoverBinding?.(nextIsBinding ? nextId : null);
    this.callbacks.onHoverTarget?.(
      nextIsBinding
        ? { kind: 'binding', id: nextId }
        : nextIsExhibit
          ? { kind: 'exhibit', id: nextId }
          : null,
    );
    this.requestRender();
  }

  private clearLongPress(): void {
    if (this.longPressTimer !== null) {
      window.clearTimeout(this.longPressTimer);
      this.longPressTimer = null;
    }
  }

  private invokeInspectBinding(bindingId: string, state: BindingState): void {
    if (this.callbacks.onInspectBinding) {
      this.callbacks.onInspectBinding(bindingId, state);
    } else {
      this.callbacks.onLongPressBinding?.(bindingId, state);
    }
  }

  private executeSingleTapTarget(targetId: string | null): void {
    if (!targetId) {
      this.callbacks.onEmptyCanvasTap?.();
      return;
    }

    const bindingRig = this.boundRigs.get(targetId);
    if (bindingRig) {
      if (this.readOnly || bindingRig.binding.tap_action === 'animate') {
        this.triggerInteraction(bindingRig.binding.id);
      }
      this.callbacks.onSelectBinding?.(bindingRig.binding.id, bindingRig.lastState);
      return;
    }

    const exhibitRig = this.exhibitRigs.get(targetId);
    if (exhibitRig) {
      const result = this.triggerInteraction(exhibitRig.exhibit.id);
      this.callbacks.onSelectExhibit?.(exhibitRig.exhibit.id, result);
    }
  }

  private onPointerMove = (ev: PointerEvent): void => {
    if (this.rightDownPos && (ev.buttons & 2) !== 0) {
      if (Math.hypot(ev.clientX - this.rightDownPos.x, ev.clientY - this.rightDownPos.y) > POINTER_DRAG_THRESHOLD_PX) {
        this.suppressNextContextMenu = true;
      }
    }
    if (this.activePointerGesture && this.activePointerGesture.pointerId === ev.pointerId) {
      if (updatePointerGestureMove(this.activePointerGesture, ev.clientX, ev.clientY)) {
        this.clearLongPress();
        this.setPressedFeedback(null);
      }
    }
    if (ev.pointerType === 'touch') {
      return;
    }
    this.lastFinePointerPos = { x: ev.clientX, y: ev.clientY };
    if (ev.buttons !== 0) {
      this.applyHoverHighlight(null);
      return;
    }
    const now = performance.now();
    if (now - this.lastHoverPickMs < HOVER_PICK_THROTTLE_MS) return;
    this.lastHoverPickMs = now;
    this.applyHoverHighlight(this.pickBindingAtEvent(ev));
  };

  private onPointerDown = (ev: PointerEvent): void => {
    if (ev.button === 2) {
      this.rightDownPos = { x: ev.clientX, y: ev.clientY };
      this.suppressNextContextMenu = false;
      return;
    }
    this.activePointerIds.add(ev.pointerId);
    // Cancel pending tap or long-press permanently when a second finger joins (pinch/two-finger pan).
    if (this.activePointerIds.size > 1) {
      this.clearLongPress();
      this.setPressedFeedback(null);
      cancelPointerGesture(this.activePointerGesture);
      this.activePointerGesture = null;
      this.beginTouchInteraction();
      return;
    }
    if (!ev.isPrimary || ev.button !== 0) return;
    this.clearLongPress();

    // Always fresh-pick at pointerdown coordinates (never reuse stale throttled hoveredBindingId).
    const immediateTarget = this.pickBindingAtEvent(ev);
    const gesture = beginPointerGesture(
      ev.pointerId,
      ev.clientX,
      ev.clientY,
      ev.pointerType,
      immediateTarget,
    );
    this.activePointerGesture = gesture;

    if (immediateTarget) {
      this.setPressedFeedback(immediateTarget);
    }

    // Defer long-press handling until the hold threshold elapses. Long-pressing an IoT Binding
    // opens its Inspector Sheet; long-pressing an Exhibit consumes the gesture cleanly without
    // opening an Inspector or firing a surprise single-tap on release.
    if (immediateTarget) {
      this.longPressTimer = window.setTimeout(() => {
        this.longPressTimer = null;
        if (
          this.disposed ||
          this.activePointerGesture !== gesture ||
          gesture.exceededDrag ||
          gesture.canceled ||
          this.activePointerIds.size > 1
        ) {
          return;
        }
        const rig = this.boundRigs.get(immediateTarget);
        if (rig && (this.callbacks.onInspectBinding || this.callbacks.onLongPressBinding)) {
          consumePointerGestureLongPress(gesture);
          this.setPressedFeedback(null);
          this.invokeInspectBinding(immediateTarget, rig.lastState);
        } else if (this.exhibitRigs.has(immediateTarget)) {
          consumePointerGestureLongPress(gesture);
          this.setPressedFeedback(null);
          this.callbacks.onInspectExhibit?.(immediateTarget);
        }
      }, LONG_PRESS_MS);
    }
  };

  /**
   * Routes a pointer tap from an overlaid DOM marker straight into the 0ms single-tap handler.
   */
  handlePointerTapOnTarget(targetId: string, _clientX?: number, _clientY?: number): void {
    if (this.disposed) return;
    this.executeSingleTapTarget(targetId);
  }

  private onPointerUp = (ev: PointerEvent): void => {
    this.activePointerIds.delete(ev.pointerId);
    this.scheduleTouchInteractionSettle();
    const gesture = this.activePointerGesture;
    if (!ev.isPrimary || ev.button !== 0 || !gesture || ev.pointerId !== gesture.pointerId) return;
    this.clearLongPress();
    this.setPressedFeedback(null);
    this.activePointerGesture = null;

    if (gesture.canceled || gesture.longPressConsumed || gesture.exceededDrag) {
      return;
    }

    const upTarget = this.pickBindingAtEvent(ev);
    const result = finishPointerGesture(gesture, ev.clientX, ev.clientY, upTarget);
    if (!result.isTap) return;

    this.executeSingleTapTarget(result.targetId);
  };

  private onPointerCancel = (ev: PointerEvent): void => {
    this.activePointerIds.delete(ev.pointerId);
    this.clearLongPress();
    this.setPressedFeedback(null);
    cancelPointerGesture(this.activePointerGesture);
    this.activePointerGesture = null;
    this.scheduleTouchInteractionSettle();
  };

  private onPointerLeave = (ev: PointerEvent): void => {
    this.lastFinePointerPos = null;
    this.activePointerIds.delete(ev.pointerId);
    this.clearLongPress();
    this.setPressedFeedback(null);
    cancelPointerGesture(this.activePointerGesture);
    this.activePointerGesture = null;
    this.applyHoverHighlight(null);
    this.scheduleTouchInteractionSettle();
  };

  private onWindowPointerEnd = (ev: PointerEvent): void => {
    if (ev.button === 2) {
      this.rightDownPos = null;
    }
    if (this.activePointerIds.delete(ev.pointerId)) {
      if (this.activePointerGesture && this.activePointerGesture.pointerId === ev.pointerId) {
        this.clearLongPress();
        this.setPressedFeedback(null);
        cancelPointerGesture(this.activePointerGesture);
        this.activePointerGesture = null;
      }
      this.scheduleTouchInteractionSettle();
    }
  };

  private onContextMenu = (ev: MouseEvent): void => {
    ev.preventDefault();
    const dragged = this.suppressNextContextMenu;
    this.suppressNextContextMenu = false;
    this.rightDownPos = null;
    if (dragged) return;
    const hitTargetId = this.pickBindingAtClientPos(ev.clientX, ev.clientY, 'mouse');
    if (!hitTargetId) return;
    const rig = this.boundRigs.get(hitTargetId);
    if (rig) {
      if (!this.callbacks.onInspectBinding && !this.callbacks.onLongPressBinding) return;
      this.setPressedFeedback(null);
      this.applyHoverHighlight(null);
      this.invokeInspectBinding(hitTargetId, rig.lastState);
      return;
    }
    if (this.exhibitRigs.has(hitTargetId) && this.callbacks.onInspectExhibit) {
      this.setPressedFeedback(null);
      this.applyHoverHighlight(null);
      this.callbacks.onInspectExhibit(hitTargetId);
    }
  };

  private clearLoadedModel(): void {
    this.interactionManager.clearAll();
    if (this.animationMixer) {
      this.animationMixer.removeEventListener('finished', this.onAnimationFinished);
      this.animationMixer.stopAllAction();
      this.animationMixer.uncacheRoot(this.animationMixer.getRoot());
      this.animationMixer = null;
    }
    this.animationClips = [];
    this.activeEmbeddedActions.clear();
    this.prevInteractionsActive = false;
    this.markersDirty = true;
    this.perspControls.setBoundary();
    this.orthoControls.setBoundary();
    this.activePointerGesture = null;
    this.pressedTargetId = null;
    this.inspectedTargetId = null;
    this.hoverFrame.group.visible = false;
    this.inspectedFrame.group.visible = false;
    for (const wall of this.cutawayWalls) {
      this.scene.remove(wall.capPlaneMesh);
    }
    this.cutawayWalls = [];
    this.roomRigs.clear();
    this.focusedDaylightScaleCurrent = 1;
    this.focusedDaylightScaleTarget = 1;
    this.activeRoomId = null;
    this.preFocusRoomId = null;
    this.focusedTargetId = null;
    this.boundRigs.clear();
    this.exhibitRigs.clear();
    this.billboardSprites = [];
    this.meshToBindingId.clear();
    this.pickableMeshes = [];
    this.lastShadowSunPos.set(Number.NaN, Number.NaN, Number.NaN);
    if (this.hoveredBindingId !== null) {
      this.hoveredBindingId = null;
      this.renderer.domElement.style.cursor = 'grab';
      this.callbacks.onHoverBinding?.(null);
      this.callbacks.onHoverTarget?.(null);
    }

    disposeObjectResources(
      this.modelGroup,
      this.disposableGeometries,
      this.disposableMaterials,
      this.envRenderTarget.texture,
    );
    if (this.modelGroup) {
      this.scene.remove(this.modelGroup);
      this.modelGroup = null;
    }

    this.disposableGeometries.clear();
    this.disposableMaterials.clear();
    this.disposeEffectTextures();
  }

  private disposeEffectTextures(): void {
    this.effectTextures.airflow?.dispose();
    this.effectTextures.airflow = null;
    this.effectTextures.mistRing?.dispose();
    this.effectTextures.mistRing = null;
    this.effectTextures.musicNotes[0]?.dispose();
    this.effectTextures.musicNotes[1]?.dispose();
    this.effectTextures.musicNotes = [null, null];
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.pauseRenderLoop();
    this.clearLongPress();
    this.activePointerGesture = null;
    if (this.dprRestoreTimer !== null) {
      window.clearTimeout(this.dprRestoreTimer);
      this.dprRestoreTimer = null;
    }
    this.activePointerIds.clear();
    this.reducedMotionQuery?.removeEventListener?.('change', this.onReducedMotionChange);
    this.reducedMotionQuery = null;
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', this.onVisibilityChange);
    }
    this.intersectionObserver?.disconnect();
    this.intersectionObserver = null;
    this.resizeObserver.disconnect();
    this.renderer.domElement.removeEventListener('pointermove', this.onPointerMove);
    this.renderer.domElement.removeEventListener('pointerdown', this.onPointerDown);
    this.renderer.domElement.removeEventListener('pointerup', this.onPointerUp);
    this.renderer.domElement.removeEventListener('pointercancel', this.onPointerCancel);
    this.renderer.domElement.removeEventListener('pointerleave', this.onPointerLeave);
    this.renderer.domElement.removeEventListener('contextmenu', this.onContextMenu);
    this.container.removeEventListener('wheel', this.onPinchWheelCapture, { capture: true });
    this.container.removeEventListener('gesturestart', this.onWebkitGestureStart as EventListener);
    this.container.removeEventListener('gesturechange', this.onWebkitGestureChange as EventListener);
    this.container.removeEventListener('gestureend', this.onWebkitGestureEnd as EventListener);
    window.removeEventListener('pointerup', this.onWindowPointerEnd);
    window.removeEventListener('pointercancel', this.onWindowPointerEnd);

    this.clearLoadedModel();
    disposeSelectionFrameRig(this.hoverFrame);
    disposeSelectionFrameRig(this.inspectedFrame);
    this.interactionManager.dispose();
    this.disposeEffectTextures();
    this.plinthShadowPlane.geometry.dispose();
    (this.plinthShadowPlane.material as THREE.Material).dispose();
    this.plinthShadowTexture?.dispose();
    this.plinthShadowTexture = null;
    this.roomShadeTexture?.dispose();
    this.roomShadeTexture = null;
    this.backdropTexture?.dispose();
    this.backdropTexture = null;
    this.backdropCanvas = null;
    this.perspControls.dispose();
    this.orthoControls.dispose();
    this.envRenderTarget.dispose();
    this.pmremGenerator.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}
