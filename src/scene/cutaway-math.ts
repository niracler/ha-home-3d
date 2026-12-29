import { MathUtils } from 'three';

export type ViewportMode = '3d' | '2d';

export interface Vec2XZ {
  x: number;
  z: number;
}

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface CutawayWallDescriptor {
  id: string;
  outwardNormal: Vec2XZ;
  fullHeight: number;
  cutawayHeight: number;
}

export const DEFAULT_CUTAWAY_HEIGHT = 0.22;
/** Polar angle (radians from +Y vertical axis) hysteresis: high bird's-eye overview keeps all walls standing. */
export const OVERVIEW_POLAR_ENTER = 0.56;
export const OVERVIEW_POLAR_EXIT = 0.44;
/** Dot-product hysteresis against wall outward normal to avoid chatter on 45-degree diagonals. */
export const WALL_FACING_ENTER = 0.22;
export const WALL_FACING_EXIT = 0.08;

/**
 * Infers the horizontal outward normal (in Three.js XZ plane) for a named exterior wall.
 * Priority: explicit glTF `extras` normal -> canonical `_north/_south/_east/_west` suffix -> radial vector from diorama center.
 */
export function inferWallOutwardNormal(
  wallName: string,
  wallCenter: Vec2XZ,
  dioramaCenter: Vec2XZ,
  explicitNormal?: readonly [number, number] | readonly [number, number, number],
): Vec2XZ {
  if (explicitNormal && explicitNormal.length >= 2) {
    const nx = explicitNormal[0];
    const nz = explicitNormal.length === 3 ? explicitNormal[2] : explicitNormal[1];
    const len = Math.hypot(nx, nz);
    if (len > 1e-5) {
      return { x: nx / len, z: nz / len };
    }
  }

  const lower = wallName.toLowerCase();
  if (/(?:^|_)north(?:$|_)/.test(lower)) return { x: 0, z: -1 };
  if (/(?:^|_)south(?:$|_)/.test(lower)) return { x: 0, z: 1 };
  if (/(?:^|_)east(?:$|_)/.test(lower)) return { x: 1, z: 0 };
  if (/(?:^|_)west(?:$|_)/.test(lower)) return { x: -1, z: 0 };

  const dx = wallCenter.x - dioramaCenter.x;
  const dz = wallCenter.z - dioramaCenter.z;
  const len = Math.hypot(dx, dz);
  if (len <= 1e-5) {
    return { x: 0, z: 1 };
  }
  return { x: dx / len, z: dz / len };
}

/**
 * Computes whether each exterior wall should be cut down (`true`) or stand full height (`false`),
 * using hysteresis on both camera polar angle and facing dot product.
 */
export function evaluateCutawayStates(
  walls: readonly CutawayWallDescriptor[],
  cameraPos: Vec3,
  targetPos: Vec3,
  viewMode: ViewportMode,
  previousCutMap: Readonly<Record<string, boolean>>,
  wasCutawayActive: boolean,
): { cutawayActive: boolean; cutById: Record<string, boolean> } {
  const cutById: Record<string, boolean> = {};
  if (viewMode === '2d') {
    for (const wall of walls) {
      cutById[wall.id] = false;
    }
    return { cutawayActive: false, cutById };
  }

  const dx = cameraPos.x - targetPos.x;
  const dy = cameraPos.y - targetPos.y;
  const dz = cameraPos.z - targetPos.z;
  const horizDist = Math.hypot(dx, dz);
  const totalDist = Math.hypot(horizDist, dy);
  const polar = totalDist > 1e-5 ? Math.acos(Math.max(-1, Math.min(1, dy / totalDist))) : 0;

  const cutawayActive = wasCutawayActive ? polar >= OVERVIEW_POLAR_EXIT : polar >= OVERVIEW_POLAR_ENTER;

  if (!cutawayActive || horizDist <= 1e-5) {
    for (const wall of walls) {
      cutById[wall.id] = false;
    }
    return { cutawayActive: false, cutById };
  }

  const camDirX = dx / horizDist;
  const camDirZ = dz / horizDist;

  for (const wall of walls) {
    const dot = wall.outwardNormal.x * camDirX + wall.outwardNormal.z * camDirZ;
    const prev = previousCutMap[wall.id] ?? false;
    cutById[wall.id] = prev ? dot >= WALL_FACING_EXIT : dot >= WALL_FACING_ENTER;
  }

  return { cutawayActive, cutById };
}

/**
 * Crisp frame-rate-independent exponential smoothing (`0 = fully cut`, `1 = full wall height`),
 * delegated to Three.js's built-in `MathUtils.damp`.
 * Default `responseTimeSec = 0.045` settles ~95% in ~135 ms for snappy architectural feel.
 */
export function stepWallOpenness(
  current: number,
  target: number,
  dtSec: number,
  responseTimeSec = 0.045,
): number {
  if (dtSec <= 0) return current;
  const next = MathUtils.damp(current, target, 1 / responseTimeSec, dtSec);
  return Math.abs(target - next) < 0.002 ? target : next;
}

/**
 * Computes the orthographic camera half-height that fits both model width and depth
 * inside a viewport of `viewportAspect = width / height` with uniform padding.
 */
export function computeOrthoHalfHeight(
  modelWidth: number,
  modelDepth: number,
  viewportAspect: number,
  padding = 1.28,
): number {
  const safeAspect = Math.max(0.2, viewportAspect);
  const halfDepth = Math.max(0.5, modelDepth * 0.5);
  const halfHeightForWidth = Math.max(0.5, modelWidth * 0.5) / safeAspect;
  return Math.max(halfDepth, halfHeightForWidth) * padding;
}

/**
 * Computes an aspect-aware perspective camera distance so the Diorama's horizontal span
 * stays framed inside narrow/portrait viewports while preserving `radius * distanceScale` on widescreens.
 */
export function computePerspectiveFitDistance(
  radius: number,
  fovDeg: number,
  viewportAspect: number,
  distanceScale = 3.15,
  horizontalPadding = 1.12,
): number {
  const safeRadius = Math.max(0.5, radius);
  const safeAspect = Math.max(0.2, viewportAspect);
  const halfVerticalRad = ((fovDeg * Math.PI) / 180) * 0.5;
  const tanHalfHorizontal = Math.tan(halfVerticalRad) * safeAspect;
  const minHorizontalDist = (safeRadius * horizontalPadding) / Math.max(1e-4, tanHalfHorizontal);
  return Math.max(safeRadius * distanceScale, minHorizontalDist);
}
