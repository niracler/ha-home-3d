import type { DeviceBindingConfig } from '../schema/diorama.ts';
import { getEntityDomain } from '../state/entity-state.ts';

export const SINGLE_TAP_DISAMBIGUATION_MS = 260;
export const DOUBLE_TAP_MAX_INTERVAL_MS = 260;
export const DOUBLE_TAP_MAX_DISTANCE_PX = 8;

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
