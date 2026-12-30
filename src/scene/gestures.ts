export const POINTER_DRAG_THRESHOLD_PX = 6;

export interface PointerGestureState {
  pointerId: number;
  startX: number;
  startY: number;
  pointerType: string;
  downTargetId: string | null;
  exceededDrag: boolean;
  canceled: boolean;
  longPressConsumed: boolean;
}

export function beginPointerGesture(
  pointerId: number,
  startX: number,
  startY: number,
  pointerType: string,
  downTargetId: string | null,
): PointerGestureState {
  return {
    pointerId,
    startX,
    startY,
    pointerType,
    downTargetId,
    exceededDrag: false,
    canceled: false,
    longPressConsumed: false,
  };
}

/**
 * Records pointer motion and permanently latches `exceededDrag = true` once travel exceeds
 * `maxPx`, preventing round-trip drags (e.g. `0 -> 60 -> 0`) from ever triggering a tap.
 */
export function updatePointerGestureMove(
  gesture: PointerGestureState | null,
  clientX: number,
  clientY: number,
  maxPx = POINTER_DRAG_THRESHOLD_PX,
): boolean {
  if (!gesture) return false;
  if (gesture.exceededDrag) return true;
  if (Math.hypot(clientX - gesture.startX, clientY - gesture.startY) > maxPx) {
    gesture.exceededDrag = true;
    return true;
  }
  return false;
}

export function cancelPointerGesture(gesture: PointerGestureState | null): void {
  if (gesture) {
    gesture.canceled = true;
  }
}

export function consumePointerGestureLongPress(gesture: PointerGestureState | null): void {
  if (gesture) {
    gesture.longPressConsumed = true;
  }
}

export function finishPointerGesture(
  gesture: PointerGestureState | null,
  endX: number,
  endY: number,
  upTargetId: string | null,
  maxPx = POINTER_DRAG_THRESHOLD_PX,
): { isTap: boolean; targetId: string | null } {
  if (!gesture || gesture.canceled || gesture.longPressConsumed || gesture.exceededDrag) {
    return { isTap: false, targetId: null };
  }
  if (Math.hypot(endX - gesture.startX, endY - gesture.startY) > maxPx) {
    gesture.exceededDrag = true;
    return { isTap: false, targetId: null };
  }
  if (gesture.downTargetId !== upTargetId) {
    return { isTap: false, targetId: null };
  }
  return { isTap: true, targetId: upTargetId };
}

export interface ScreenMarkerPoint {
  id: string;
  x: number;
  y: number;
  visible: boolean;
}

/**
 * Gently separates projected touch markers that sit too close together on screen (e.g. a wall AC
 * above a desk outlet on a narrow phone viewport) while capping displacement so every dot stays
 * anchored visually to its 3D device.
 */
export function declutterMarkerPositions(
  markers: readonly ScreenMarkerPoint[],
  stageWidth: number,
  stageHeight: number,
  minSeparationPx = 28,
  maxOffsetPx = 16,
): Map<string, ScreenMarkerPoint> {
  const result = new Map<string, ScreenMarkerPoint>();
  const active: Array<{
    id: string;
    origX: number;
    origY: number;
    x: number;
    y: number;
  }> = [];

  for (const m of markers) {
    if (!m.visible) {
      result.set(m.id, { ...m });
      continue;
    }
    active.push({ id: m.id, origX: m.x, origY: m.y, x: m.x, y: m.y });
  }

  for (let pass = 0; pass < 4; pass++) {
    let moved = false;
    for (let i = 0; i < active.length; i++) {
      for (let j = i + 1; j < active.length; j++) {
        const a = active[i]!;
        const b = active[j]!;
        let dx = b.x - a.x;
        let dy = b.y - a.y;
        let dist = Math.hypot(dx, dy);
        if (dist >= minSeparationPx) continue;
        moved = true;
        if (dist < 0.01) {
          // Deterministic vertical split when two anchors project onto the exact same pixel.
          dx = 0;
          dy = 1;
          dist = 1;
        }
        const push = (minSeparationPx - dist) * 0.5;
        const nx = dx / dist;
        const ny = dy / dist;
        a.x -= nx * push;
        a.y -= ny * push;
        b.x += nx * push;
        b.y += ny * push;
      }
    }

    for (const item of active) {
      const offX = item.x - item.origX;
      const offY = item.y - item.origY;
      const offDist = Math.hypot(offX, offY);
      if (offDist > maxOffsetPx) {
        const scale = maxOffsetPx / offDist;
        item.x = item.origX + offX * scale;
        item.y = item.origY + offY * scale;
      }
      if (stageWidth > 48 && stageHeight > 48) {
        item.x = Math.max(22, Math.min(stageWidth - 22, item.x));
        item.y = Math.max(22, Math.min(stageHeight - 22, item.y));
      }
    }
    if (!moved) break;
  }

  for (const item of active) {
    result.set(item.id, { id: item.id, x: item.x, y: item.y, visible: true });
  }
  return result;
}

/**
 * Resolves overlapping 44x44 touch marker hitboxes by choosing the visible marker whose center is
 * strictly closest to the pointer coordinates, falling back to `fallbackId` if outside radius.
 */
export function resolveClosestMarkerHit(
  pointerX: number,
  pointerY: number,
  markers: Iterable<ScreenMarkerPoint>,
  fallbackId: string,
  maxRadiusPx = 28,
): string {
  let bestId: string | null = null;
  let bestDist = maxRadiusPx;
  for (const m of markers) {
    if (!m.visible) continue;
    const dist = Math.hypot(m.x - pointerX, m.y - pointerY);
    if (dist <= bestDist) {
      bestDist = dist;
      bestId = m.id;
    }
  }
  return bestId ?? fallbackId;
}
