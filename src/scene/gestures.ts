import type { DeviceBindingConfig } from '../schema/diorama.ts';
import { getEntityDomain } from '../state/entity-state.ts';

export const SINGLE_TAP_DISAMBIGUATION_MS = 180;
export const DOUBLE_TAP_MAX_INTERVAL_MS = 240;
export const DOUBLE_TAP_MAX_DISTANCE_PX = 20;

export interface TapRecord {
  x: number;
  y: number;
  timeMs: number;
  targetId: string | null;
}

const READ_ONLY_DOMAINS = new Set(['sensor', 'binary_sensor']);

/**
 * Determines whether a single tap should wait for the short 180ms double-tap disambiguation
 * window before executing. Direct-power IoT bindings wait so double-tap camera focus never
 * toggles hardware by mistake; read-only cards, Exhibits, and `animate` / read-only bindings
 * respond immediately with 0ms latency.
 */
export function shouldDelaySingleTapForDisambiguation(
  binding: DeviceBindingConfig | null,
  readOnly: boolean,
): boolean {
  if (readOnly || !binding) return false;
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
