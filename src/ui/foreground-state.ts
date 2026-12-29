import type { DeviceBindingConfig, ExhibitConfig, QuickActionConfig } from '../schema/diorama.ts';
import type { ViewportMode } from '../scene/cutaway-math.ts';
import type { InteractiveTargetRef } from '../scene/engine.ts';
import {
  describeBindingState,
  getEntityDomain,
  isEntityAvailable,
  type BindingAction,
  type BindingState,
  type EntityStateMap,
} from '../state/entity-state.ts';
import { formatBindingStatus } from './format.ts';
import type { InspectedTarget } from './inspector.ts';

export type ForegroundOverlay =
  | { kind: 'none' }
  | { kind: 'bubble'; targetId: string; title?: string; text: string; token: number }
  | { kind: 'inspector'; target: InspectedTarget }
  | { kind: 'drawer' }
  | { kind: 'view_menu' };

export type CanvasTapInput =
  | { kind: 'empty' }
  | { kind: 'binding'; id: string }
  | { kind: 'exhibit'; id: string };

export type CanvasTapOutcome =
  | { type: 'noop' }
  | { type: 'dismiss' }
  | { type: 'switch_inspector'; bindingId: string }
  | { type: 'activate_binding'; bindingId: string }
  | { type: 'activate_exhibit'; exhibitId: string };

export type EscapeKeyOutcome =
  | 'native_dialog'
  | 'dismiss_foreground'
  | 'clear_hover'
  | 'exit_focus'
  | 'noop';

export type PendingIntent = 'turn_on' | 'turn_off' | 'update';

export function canShowHoverTag(foreground: ForegroundOverlay): boolean {
  return foreground.kind === 'none';
}

/**
 * Resolves a canvas click against the mutually exclusive foreground overlay:
 * - Open drawer: first click outside only closes the drawer (never toggles hardware beneath).
 * - Open inspector: clicking blank closes it; clicking another IoT binding switches inspector
 *   without toggling power; clicking an exhibit replaces the inspector with the exhibit bubble.
 * - Open bubble: clicking blank dismisses immediately; clicking another target replaces it.
 */
export function resolveCanvasTapOutcome(
  foreground: ForegroundOverlay,
  tap: CanvasTapInput,
): CanvasTapOutcome {
  if (foreground.kind === 'drawer' || foreground.kind === 'view_menu') {
    return { type: 'dismiss' };
  }

  if (foreground.kind === 'inspector') {
    if (tap.kind === 'empty') return { type: 'dismiss' };
    if (tap.kind === 'binding') return { type: 'switch_inspector', bindingId: tap.id };
    return { type: 'activate_exhibit', exhibitId: tap.id };
  }

  if (foreground.kind === 'bubble') {
    if (tap.kind === 'empty') return { type: 'dismiss' };
    if (tap.kind === 'exhibit') return { type: 'activate_exhibit', exhibitId: tap.id };
    return { type: 'activate_binding', bindingId: tap.id };
  }

  if (tap.kind === 'empty') return { type: 'noop' };
  if (tap.kind === 'exhibit') return { type: 'activate_exhibit', exhibitId: tap.id };
  return { type: 'activate_binding', bindingId: tap.id };
}

/**
 * Layered Esc unwind order: native modal dialog -> foreground overlay -> hover cue -> close-up focus.
 */
export function resolveEscapeKeyOutcome(ctx: {
  hasConfirmDialog: boolean;
  foreground: ForegroundOverlay;
  hasHover: boolean;
  hasFocusedTarget: boolean;
}): EscapeKeyOutcome {
  if (ctx.hasConfirmDialog) return 'native_dialog';
  if (ctx.foreground.kind !== 'none') return 'dismiss_foreground';
  if (ctx.hasHover) return 'clear_hover';
  if (ctx.hasFocusedTarget) return 'exit_focus';
  return 'noop';
}

/**
 * Applies ADR-0003 availability, explicit power intent, and confirmation policy to quick actions
 * so configured quick actions (including `switch.toggle`) never bypass switch confirmation or
 * fire against missing/offline entities.
 */
export function resolveQuickAction(
  binding: DeviceBindingConfig,
  qa: QuickActionConfig,
  states: EntityStateMap,
): BindingAction {
  const targetEntityId = qa.entity_id ?? binding.entity;
  const entity = states[targetEntityId];
  if (!entity) {
    return { kind: 'disabled', reason: 'missing' };
  }
  if (!isEntityAvailable(entity)) {
    return { kind: 'disabled', reason: 'unavailable' };
  }

  const [rawDomain, rawService] = qa.service.split('.');
  if (!rawDomain || !rawService) {
    return { kind: 'disabled', reason: 'unavailable' };
  }

  const targetDomain = getEntityDomain(targetEntityId);
  let service = rawService;
  let intent: 'turn_on' | 'turn_off' | 'custom' = 'custom';

  if (rawDomain === 'switch' || targetDomain === 'switch') {
    if (rawService === 'toggle') {
      const currentlyOn = String(entity.state ?? '').trim().toLowerCase() === 'on';
      service = currentlyOn ? 'turn_off' : 'turn_on';
      intent = currentlyOn ? 'turn_off' : 'turn_on';
    } else if (rawService === 'turn_on' || rawService === 'turn_off') {
      intent = rawService;
    }
  } else if (rawService === 'turn_on' || rawService === 'turn_off') {
    intent = rawService;
  }

  const isSwitchPower =
    (rawDomain === 'switch' || targetDomain === 'switch') &&
    (intent === 'turn_on' || intent === 'turn_off');
  const confirm = isSwitchPower ? binding.confirm_control !== false : binding.confirm_control === true;

  return {
    kind: 'call-service',
    domain: rawDomain,
    service,
    target: { entity_id: targetEntityId },
    ...(qa.service_data ? { serviceData: qa.service_data } : {}),
    intent,
    confirm,
  };
}

const DIRECT_TOGGLE_DOMAINS = new Set(['light', 'climate', 'fan', 'humidifier', 'switch', 'cover']);

export function isDrawerControllablePowerBinding(
  binding: DeviceBindingConfig,
  state: BindingState,
  readOnly: boolean,
): boolean {
  if (readOnly || state.availability !== 'available') return false;
  const domain = getEntityDomain(binding.entity);
  return DIRECT_TOGGLE_DOMAINS.has(domain);
}

/**
 * Formats a concise single-line primary hover cue (name + current state + action hint) without
 * duplicating personal stories that belong in click bubbles or the Inspector Sheet.
 */
export function formatHoverCue(
  target: InteractiveTargetRef,
  item: { binding?: DeviceBindingConfig; exhibit?: ExhibitConfig },
  states: EntityStateMap,
  readOnly: boolean,
  pendingIntent?: PendingIntent,
  showInspectHint = false,
): { title: string; cue: string; tone: ReturnType<typeof formatBindingStatus>['tone'] } | null {
  if (target.kind === 'exhibit' && item.exhibit) {
    return {
      title: item.exhibit.name,
      cue: showInspectHint ? '戳一下 · 右键拉近' : '戳一下',
      tone: 'idle',
    };
  }

  if (target.kind === 'binding' && item.binding) {
    const binding = item.binding;
    const state = describeBindingState(binding, states);
    const formatted = formatBindingStatus(state);
    if (pendingIntent) {
      const pendingText =
        pendingIntent === 'turn_on' ? '正在开启' : pendingIntent === 'turn_off' ? '正在关闭' : '同步中';
      return { title: binding.name, cue: pendingText, tone: formatted.tone };
    }
    if (state.availability !== 'available') {
      return { title: binding.name, cue: formatted.label, tone: formatted.tone };
    }
    if (readOnly) {
      return { title: binding.name, cue: `${formatted.label} · 点击查看`, tone: formatted.tone };
    }
    const domain = getEntityDomain(binding.entity);
    const inspectSuffix =
      showInspectHint && domain !== 'sensor' && domain !== 'binary_sensor' ? ' · 右键调节' : '';
    if (binding.tap_action === 'animate') {
      return { title: binding.name, cue: `${formatted.label} · 点击互动${inspectSuffix}`, tone: formatted.tone };
    }
    if (binding.tap_action === 'more-info') {
      return { title: binding.name, cue: `${formatted.label} · 点击查看`, tone: formatted.tone };
    }
    if (domain === 'sensor' || domain === 'binary_sensor') {
      return { title: binding.name, cue: formatted.label, tone: formatted.tone };
    }
    if (binding.tap_action === 'call-service') {
      return { title: binding.name, cue: `${formatted.label} · 点击执行`, tone: formatted.tone };
    }
    if (DIRECT_TOGGLE_DOMAINS.has(domain)) {
      const isOn = 'on' in state ? state.on : false;
      const actionCue =
        domain === 'switch' && binding.confirm_control !== false
          ? isOn
            ? '点击确认关闭'
            : '点击确认开启'
          : isOn
            ? '点击关闭'
            : '点击开启';
      return {
        title: binding.name,
        cue: `${formatted.label} · ${actionCue}${inspectSuffix}`,
        tone: formatted.tone,
      };
    }
    return { title: binding.name, cue: `${formatted.label}${inspectSuffix}`, tone: formatted.tone };
  }

  return null;
}

/**
 * Formats a concise, mode-aware gesture guide shared between the dismissible first-visit hint pill
 * and the persistent legend inside the View Controls popover.
 */
export function formatGestureHintText(options: {
  isTouch: boolean;
  readOnly: boolean;
  viewMode: ViewportMode;
}): string {
  const { isTouch, readOnly, viewMode } = options;
  if (viewMode === '2d') {
    if (isTouch) {
      return readOnly
        ? '单指平移 · 双指缩放 · 轻点互动'
        : '单指平移 · 双指缩放 · 轻点开关 · 长按调节';
    }
    return readOnly
      ? '拖动平移 · 滚轮缩放 · 点击互动'
      : '拖动平移 · 滚轮缩放 · 单击开关 / 右键调节';
  }
  if (isTouch) {
    return readOnly
      ? '单指旋转 · 双指缩放平移 · 轻点互动'
      : '单指旋转 · 双指缩放平移 · 轻点开关 · 长按调节';
  }
  return readOnly
    ? '拖动旋转 · 滚轮缩放 · 右键平移 · 点击互动'
    : '拖动旋转 · 滚轮缩放 · 右键平移 · 单击开关 / 右键调节';
}
