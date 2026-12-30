import * as THREE from 'three';

export interface SafeAreaInsets {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

export interface CameraBasis {
  right: THREE.Vector3;
  up: THREE.Vector3;
  forward: THREE.Vector3;
}

export interface ProjectedBoxExtents {
  width: number;
  height: number;
  depth: number;
}

export interface SafeAreaFitParams {
  fitWidth: number;
  fitHeight: number;
  fitDepth: number;
}

export const DEFAULT_SAFE_AREA_INSETS: SafeAreaInsets = {
  top: 72,
  right: 20,
  bottom: 72,
  left: 20,
};

/**
 * Computes orthonormal camera basis vectors for a spherical orbit pose around a target.
 * `forward` points from the target toward the camera; `right` and `up` span the screen plane.
 */
export function computeOrbitCameraBasis(azimuthRad: number, polarRad: number): CameraBasis {
  const sinPol = Math.sin(polarRad);
  const forward = new THREE.Vector3(
    sinPol * Math.sin(azimuthRad),
    Math.cos(polarRad),
    sinPol * Math.cos(azimuthRad),
  ).normalize();

  const worldUp = new THREE.Vector3(0, 1, 0);
  const right = new THREE.Vector3().crossVectors(worldUp, forward);
  if (right.lengthSq() < 1e-6) {
    right.set(Math.cos(azimuthRad), 0, -Math.sin(azimuthRad));
  }
  right.normalize();
  const up = new THREE.Vector3().crossVectors(forward, right).normalize();
  return { right, up, forward };
}

/**
 * Projects all 8 corners of a world-space AABB onto the camera basis so framing accurately fits
 * wide beds, slender lamps, and rotated rooms regardless of world-axis alignment.
 */
export function projectBoxOntoCameraBasis(
  box: THREE.Box3,
  basis: CameraBasis,
): ProjectedBoxExtents {
  if (box.isEmpty()) {
    return { width: 0.4, height: 0.4, depth: 0.4 };
  }
  const { min, max } = box;
  const xs = [min.x, max.x];
  const ys = [min.y, max.y];
  const zs = [min.z, max.z];
  const corner = new THREE.Vector3();

  let minR = Infinity;
  let maxR = -Infinity;
  let minU = Infinity;
  let maxU = -Infinity;
  let minF = Infinity;
  let maxF = -Infinity;

  for (const x of xs) {
    for (const y of ys) {
      for (const z of zs) {
        corner.set(x, y, z);
        const r = corner.dot(basis.right);
        const u = corner.dot(basis.up);
        const f = corner.dot(basis.forward);
        if (r < minR) minR = r;
        if (r > maxR) maxR = r;
        if (u < minU) minU = u;
        if (u > maxU) maxU = u;
        if (f < minF) minF = f;
        if (f > maxF) maxF = f;
      }
    }
  }

  return {
    width: Math.max(0.05, maxR - minR),
    height: Math.max(0.05, maxU - minU),
    depth: Math.max(0.05, maxF - minF),
  };
}

/**
 * Clamps UI chrome insets so the remaining safe rectangle always stays usable even on very compact
 * cards or narrow split-screen columns.
 */
export function normalizeSafeAreaInsets(
  insets: SafeAreaInsets,
  viewportWidth: number,
  viewportHeight: number,
): SafeAreaInsets {
  const w = Math.max(1, viewportWidth);
  const h = Math.max(1, viewportHeight);
  const maxHoriz = Math.max(0, w - Math.min(w * 0.42, 180));
  const maxVert = Math.max(0, h - Math.min(h * 0.42, 160));

  let left = Math.max(0, insets.left);
  let right = Math.max(0, insets.right);
  if (left + right > maxHoriz && left + right > 0) {
    const scale = maxHoriz / (left + right);
    left *= scale;
    right *= scale;
  }

  let top = Math.max(0, insets.top);
  let bottom = Math.max(0, insets.bottom);
  if (top + bottom > maxVert && top + bottom > 0) {
    const scale = maxVert / (top + bottom);
    top *= scale;
    bottom *= scale;
  }

  return { top, right, bottom, left };
}

/**
 * Scales projected camera-space extents into effective box dimensions for
 * `cameraControls.getDistanceToFitBox(fitWidth, fitHeight, fitDepth)` so the object occupies
 * `fillRatio` of the unobstructed safe-area rectangle rather than the full raw canvas.
 */
export function computeSafeAreaFitParams(
  extents: ProjectedBoxExtents,
  insets: SafeAreaInsets,
  viewportWidth: number,
  viewportHeight: number,
  fillRatio = 0.72,
  minExtentM = 0.45,
): SafeAreaFitParams {
  const safe = normalizeSafeAreaInsets(insets, viewportWidth, viewportHeight);
  const w = Math.max(1, viewportWidth);
  const h = Math.max(1, viewportHeight);
  const safeFracX = Math.max(0.28, (w - safe.left - safe.right) / w);
  const safeFracY = Math.max(0.28, (h - safe.top - safe.bottom) / h);
  const clampedFill = THREE.MathUtils.clamp(fillRatio, 0.3, 0.95);

  return {
    fitWidth: Math.max(extents.width, minExtentM) / (safeFracX * clampedFill),
    fitHeight: Math.max(extents.height, minExtentM) / (safeFracY * clampedFill),
    fitDepth: Math.max(extents.depth, 0.1),
  };
}

/**
 * Converts safe-area chrome asymmetry into `cameraControls.setFocalOffset(x, y, 0)` meters.
 * In `camera-controls`, `+x` shifts the camera right (moving the target left on screen) and
 * `+y` shifts the camera down (moving the target up on screen).
 */
export function computeSafeAreaFocalOffset(
  insets: SafeAreaInsets,
  viewportWidth: number,
  viewportHeight: number,
  visibleWorldHeight: number,
): { x: number; y: number } {
  const safe = normalizeSafeAreaInsets(insets, viewportWidth, viewportHeight);
  const h = Math.max(1, viewportHeight);
  const metersPerPx = visibleWorldHeight / h;
  const shiftLeftPx = (safe.right - safe.left) * 0.5;
  const shiftUpPx = (safe.bottom - safe.top) * 0.5;
  return {
    x: shiftLeftPx * metersPerPx,
    y: shiftUpPx * metersPerPx,
  };
}

/**
 * Computes the camera-controls target boundary enclosing the diorama footprint so panning or
 * two-finger pinching never drifts the orbit pivot out into empty space (Google `<model-viewer>` /
 * Apple Quick Look consumer baseline).
 */
export function computeCameraTargetBoundary(dioramaBox: THREE.Box3, padXZ = 0.2): THREE.Box3 {
  if (dioramaBox.isEmpty()) {
    return new THREE.Box3(new THREE.Vector3(-2, 0, -2), new THREE.Vector3(2, 2.4, 2));
  }
  const pad = Math.max(0, padXZ);
  const minY = Math.min(0, dioramaBox.min.y);
  const maxY = Math.max(1.2, dioramaBox.max.y);
  return new THREE.Box3(
    new THREE.Vector3(dioramaBox.min.x - pad, minY, dioramaBox.min.z - pad),
    new THREE.Vector3(dioramaBox.max.x + pad, maxY, dioramaBox.max.z + pad),
  );
}

/**
 * Preserves the viewer's current horizontal orbit heading when zooming into an off-center target
 * so clicking "拉近" glides straight in without spinning the diorama around.
 */
export function resolveFocusAzimuthRad(currentAzimuthRad: number, fallbackDeg: number): number {
  return Number.isFinite(currentAzimuthRad)
    ? currentAzimuthRad
    : THREE.MathUtils.degToRad(fallbackDeg);
}
