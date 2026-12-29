import type { DeviceBindingConfig } from '../schema/diorama.ts';
import { getEntityDomain } from '../state/entity-state.ts';

export const SINGLE_TAP_DISAMBIGUATION_MS = 260;
export const DOUBLE_TAP_MAX_INTERVAL_MS = 260;
export const DOUBLE_TAP_MAX_DISTANCE_PX = 8;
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

export interface TapDisambiguatorHooks {
  onSingleTap: (targetId: string | null) => void;
  onDoubleTap: (targetId: string | null) => void;
  setTimer?: (fn: () => void, ms: number) => number;
  clearTimer?: (id: number) => void;
}

/**
 * Strictly mutually-exclusive single-tap vs double-tap recognizer:
 * - At the 260ms boundary, whichever fires first clears `lastTapRecord` / pending timer so a
 *   single gesture pair can NEVER trigger both a hardware toggle and a camera focus zoom.
 */
export class TapDisambiguator {
  private lastTapRecord: TapRecord | null = null;
  private pendingTimer: number | null = null;
  private pendingTargetId: string | null = null;
  private readonly onSingleTap: (targetId: string | null) => void;
  private readonly onDoubleTap: (targetId: string | null) => void;
  private readonly setTimerFn: (fn: () => void, ms: number) => number;
  private readonly clearTimerFn: (id: number) => void;

  constructor(hooks: TapDisambiguatorHooks) {
    this.onSingleTap = hooks.onSingleTap;
    this.onDoubleTap = hooks.onDoubleTap;
    this.setTimerFn = hooks.setTimer ?? ((fn, ms) => window.setTimeout(fn, ms));
    this.clearTimerFn = hooks.clearTimer ?? ((id) => window.clearTimeout(id));
  }

  reset(): void {
    this.clearPending();
    this.lastTapRecord = null;
  }

  clearPending(): void {
    if (this.pendingTimer !== null) {
      this.clearTimerFn(this.pendingTimer);
      this.pendingTimer = null;
    }
    this.pendingTargetId = null;
  }

  private flushPending(): void {
    if (this.pendingTimer === null) return;
    const queuedId = this.pendingTargetId;
    this.clearPending();
    this.lastTapRecord = null;
    this.onSingleTap(queuedId);
  }

  handleTap(
    tap: TapRecord,
    options: { shouldDelaySingleTap: boolean; bypassDoubleTap?: boolean },
  ): void {
    if (!options.bypassDoubleTap && isDoubleTapMatch(this.lastTapRecord, tap)) {
      this.clearPending();
      this.lastTapRecord = null;
      this.onDoubleTap(tap.targetId);
      return;
    }

    this.flushPending();
    this.lastTapRecord = tap;

    if (options.shouldDelaySingleTap) {
      this.pendingTargetId = tap.targetId;
      this.pendingTimer = this.setTimerFn(() => {
        const queuedId = this.pendingTargetId;
        this.pendingTimer = null;
        this.pendingTargetId = null;
        // Clear lastTapRecord the instant single-tap commits so a boundary second tap can never
        // ALSO fire double-tap after hardware was already toggled.
        this.lastTapRecord = null;
        this.onSingleTap(queuedId);
      }, SINGLE_TAP_DISAMBIGUATION_MS);
    } else {
      this.onSingleTap(tap.targetId);
    }
  }
}

export interface TapRecord {
  x: number;
  y: number;
  timeMs: number;
  targetId: string | null;
}

export interface ScreenMarkerPoint {
  id: string;
  x: number;
  y: number;
  visible: boolean;
}

const READ_ONLY_DOMAINS = new Set(['sensor', 'binary_sensor']);

/**
 * Determines whether a single tap should wait for the 260ms double-tap disambiguation
 * window before executing. Direct-power IoT bindings wait so normal-speed double-tap camera focus
 * never toggles hardware twice by mistake; read-only cards, Exhibits, and `animate` / read-only
 * bindings respond immediately with 0ms latency.
 */
export function shouldDelaySingleTapForDisambiguation(
  binding: DeviceBindingConfig | null,
  readOnly: boolean,
): boolean {
  if (readOnly || !binding) return false;
  if (binding.tap_action === 'call-service') {
    return true;
  }
  if (binding.tap_action === 'animate' || binding.tap_action === 'more-info') {
    return false;
  }
  const domain = getEntityDomain(binding.entity);
  if (READ_ONLY_DOMAINS.has(domain)) {
    return false;
  }
  return true;
}

/**
 * Checks whether a new tap qualifies as a double-tap against the previous tap record.
 */
export function isDoubleTapMatch(prev: TapRecord | null, next: TapRecord): boolean {
  if (!prev) return false;
  if (prev.targetId !== next.targetId) return false;
  const elapsed = next.timeMs - prev.timeMs;
  if (elapsed < 0 || elapsed > DOUBLE_TAP_MAX_INTERVAL_MS) return false;
  const dist = Math.hypot(next.x - prev.x, next.y - prev.y);
  return dist <= DOUBLE_TAP_MAX_DISTANCE_PX;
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
