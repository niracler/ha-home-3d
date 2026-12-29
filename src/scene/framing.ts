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
 * Computes the minimum screen-plane `focalOffset` delta needed to nudge an already-framed point
 * out from under an opened overlay (desktop right Inspector Card or narrow mobile bottom sheet)
 * without re-zooming the camera.
 */
export function computeRevealOverlayOffsetDelta(
  screenX: number,
  screenY: number,
  insets: SafeAreaInsets,
  viewportWidth: number,
  viewportHeight: number,
  visibleWorldHeight: number,
  marginPx = 28,
): { x: number; y: number } | null {
  const safe = normalizeSafeAreaInsets(insets, viewportWidth, viewportHeight);
  const safeLeft = safe.left + marginPx;
  const safeRight = viewportWidth - safe.right - marginPx;
  const safeTop = safe.top + marginPx;
  const safeBottom = viewportHeight - safe.bottom - marginPx;

  let shiftLeftPx = 0;
  if (safeRight > safeLeft + 24) {
    if (screenX > safeRight) {
      const targetX = safeLeft + (safeRight - safeLeft) * 0.58;
      shiftLeftPx = screenX - targetX;
    } else if (screenX < safeLeft) {
      const targetX = safeLeft + (safeRight - safeLeft) * 0.42;
      shiftLeftPx = screenX - targetX;
    }
  }

  let shiftUpPx = 0;
  if (safeBottom > safeTop + 24) {
    if (screenY > safeBottom) {
      const targetY = safeTop + (safeBottom - safeTop) * 0.56;
      shiftUpPx = screenY - targetY;
    } else if (screenY < safeTop) {
      const targetY = safeTop + (safeBottom - safeTop) * 0.44;
      shiftUpPx = screenY - targetY;
    }
  }

  if (Math.abs(shiftLeftPx) <= 4 && Math.abs(shiftUpPx) <= 4) {
    return null;
  }

  const metersPerPx = visibleWorldHeight / Math.max(1, viewportHeight);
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

export interface SmartFocusAzimuthInput {
  targetPos: { x: number; z: number };
  currentCamPos: { x: number; z: number };
  interiorAnchor: { x: number; z: number };
  fallbackAzimuthRad: number;
  nearbyWallOutwardNormals?: ReadonlyArray<{ x: number; z: number }>;
}

/**
 * Chooses a close-up camera azimuth that respects the user's current viewing side when already
 * facing the object from inside the room, while automatically pivoting inward whenever the current
 * vantage point sits behind an adjacent exterior wall or desk back.
 */
export function computeSmartFocusAzimuth(input: SmartFocusAzimuthInput): number {
  const curDx = input.currentCamPos.x - input.targetPos.x;
  const curDz = input.currentCamPos.z - input.targetPos.z;
  const curLen = Math.hypot(curDx, curDz);
  const currentAz = curLen > 1e-4 ? Math.atan2(curDx, curDz) : input.fallbackAzimuthRad;

  const curDirX = Math.sin(currentAz);
  const curDirZ = Math.cos(currentAz);

  const inDx = input.interiorAnchor.x - input.targetPos.x;
  const inDz = input.interiorAnchor.z - input.targetPos.z;
  const inLen = Math.hypot(inDx, inDz);

  const normals = input.nearbyWallOutwardNormals ?? [];
  let blockedByNearbyWall = false;
  let wallInwardX = 0;
  let wallInwardZ = 0;

  for (const n of normals) {
    const nLen = Math.hypot(n.x, n.z);
    if (nLen < 1e-4) continue;
    const nx = n.x / nLen;
    const nz = n.z / nLen;
    wallInwardX -= nx;
    wallInwardZ -= nz;
    if (curDirX * nx + curDirZ * nz > 0.3) {
      blockedByNearbyWall = true;
    }
  }

  if (blockedByNearbyWall) {
    if (inLen > 0.25) {
      return Math.atan2(inDx, inDz);
    }
    if (Math.hypot(wallInwardX, wallInwardZ) > 1e-4) {
      return Math.atan2(wallInwardX, wallInwardZ);
    }
  }

  if (inLen > 0.35) {
    const inDirX = inDx / inLen;
    const inDirZ = inDz / inLen;
    // If the camera is strongly behind the target relative to the room/diorama center, swing
    // around to face the object from the interior side.
    if (curDirX * inDirX + curDirZ * inDirZ < -0.15) {
      return Math.atan2(inDirX, inDirZ);
    }
  }

  return currentAz;
}
