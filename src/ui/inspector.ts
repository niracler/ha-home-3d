import { html, nothing, type TemplateResult } from 'lit';
import type { DeviceBindingConfig, QuickActionConfig } from '../schema/diorama.ts';
import {
  describeBindingState,
  type BindingState,
  type EntityStateMap,
} from '../state/entity-state.ts';
import {
  formatBindingStatus,
  formatFanModeLabel,
  formatHumidifierModeLabel,
  formatHvacModeLabel,
  formatPendingStatusLabel,
  formatRelativeChanged,
  formatTelemetryReadingParts,
  formatTelemetryReadingText,
} from './format.ts';
import {
  isRenderableArtworkUrl,
  resolveTurntableItems,
  type MusicAssistantPlaylist,
  type TurntableMediaItem,
} from './music-assistant.ts';

export type InspectedTarget = { kind: 'binding'; id: string };

export interface InspectorCallbacks {
  onClose: () => void;
  onFocus?: (binding: DeviceBindingConfig) => void;
  onTogglePower: (binding: DeviceBindingConfig) => void;
  onSliderInput: (
    entityId: string,
    domain: string,
    service: string,
    payload: Record<string, unknown>,
    optimisticPatch: { state?: string; attributes?: Record<string, unknown> },
    commit: boolean,
    controlGroup?: string,
  ) => void;
  onInvokeService: (
    entityId: string,
    domain: string,
    service: string,
    payload: Record<string, unknown>,
    feedbackText: string,
    optimisticPatch?: {
      state?: string;
      attributes?: Record<string, unknown>;
      reconcileAttributes?: boolean;
    },
  ) => void;
  onRunQuickAction: (binding: DeviceBindingConfig, action: QuickActionConfig) => void;
  onPlayPlaylist: (binding: DeviceBindingConfig, item: TurntableMediaItem) => void;
}

export interface InspectorRenderContext {
  target: InspectedTarget | null;
  binding: DeviceBindingConfig | null;
  pendingIntent?: 'turn_on' | 'turn_off' | 'update';
  states: EntityStateMap;
  readOnly: boolean;
  playlists: readonly MusicAssistantPlaylist[];
  playlistsLoading: boolean;
  playlistsError: string | null;
  callbacks: InspectorCallbacks;
}

export interface PillOption {
  label: string;
  active?: boolean;
  tone?: 'warm' | 'cool' | 'active';
  icon?: TemplateResult | typeof nothing;
  onClick: () => void;
}

export interface SliderFieldOptions {
  label: string;
  valueText: string;
  ariaLabel: string;
  ariaValueText: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  unit?: string;
  variant?: 'default' | 'brightness' | 'kelvin';
  compact?: boolean;
  hideLabel?: boolean;
  dimmed?: boolean;
  onChange: (nextValue: number, commit: boolean) => void;
}

const RGB_SWATCHES: ReadonlyArray<{ label: string; rgb: readonly [number, number, number]; hex: string }> = [
  { label: '暖白', rgb: [255, 224, 178], hex: '#f2dab5' },
  { label: '琥珀', rgb: [255, 168, 92], hex: '#e5a769' },
  { label: '珊瑚粉', rgb: [255, 146, 168], hex: '#e096a4' },
  { label: '冰蓝', rgb: [122, 206, 255], hex: '#8fc0e6' },
  { label: '薰衣草紫', rgb: [184, 152, 255], hex: '#b39ce0' },
];

const PLAYLIST_PALETTES: ReadonlyArray<readonly [string, string]> = [
  ['#3c4e66', '#6b86a8'],
  ['#5c4338', '#9c735a'],
  ['#3d5a4c', '#729c84'],
  ['#4e4266', '#8a76ad'],
  ['#614552', '#a8788d'],
  ['#46585c', '#7b999f'],
];

/** Feature-detects native Home Assistant custom elements so standalone previews degrade cleanly. */
export function hasHaCustomElement(tagName: string): boolean {
  return typeof customElements !== 'undefined' && Boolean(customElements.get(tagName));
}

function sliderStyle(value: number, min: number, max: number): string {
  const pct = max <= min ? 0 : Math.max(0, Math.min(100, ((value - min) / (max - min)) * 100));
  return `--control-value: ${value}; --attr-min: ${min}; --attr-max: ${max}; --_slider-pct: ${pct.toFixed(1)}%`;
}

function rgbMatches(
  current: readonly [number, number, number] | null,
  target: readonly [number, number, number],
): boolean {
  if (!current) return false;
  return (
    Math.abs(current[0] - target[0]) <= 24 &&
    Math.abs(current[1] - target[1]) <= 24 &&
    Math.abs(current[2] - target[2]) <= 24
  );
}

/**
 * Renders an icon using HA's built-in `<ha-icon>` inside Home Assistant and a crisp minimal
 * inline fallback on standalone showcase pages.
 */
export function renderControlIcon(
  mdiIcon: string,
  fallback: TemplateResult | string,
  className = 'ha-ctrl-icon',
): TemplateResult {
  if (hasHaCustomElement('ha-icon')) {
    return html`<ha-icon class=${className} .icon=${mdiIcon} aria-hidden="true"></ha-icon>`;
  }
  return html`${fallback}`;
}

/** Renders a crisp semantic domain glyph (native HA MDI icon inside HA, clean 16px SVG fallback standalone). */
export function renderDomainGlyph(kind: BindingState['kind'], entityId = ''): TemplateResult {
  const id = entityId.toLowerCase();
  switch (kind) {
    case 'light':
      return renderControlIcon(
        'mdi:lightbulb-outline',
        html`<svg class="domain-icon" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7.5 14.5h5M8.2 17h3.6M10 2.8a5 5 0 0 0-3.2 8.8c.6.5 1 1.2 1.1 2h4.2c.1-.8.5-1.5 1.1-2A5 5 0 0 0 10 2.8Z"/></svg>`,
        'domain-icon ha-ctrl-icon',
      );
    case 'climate':
      return renderControlIcon(
        'mdi:snowflake',
        html`<svg class="domain-icon" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10 2.5v15M3.5 6.25l13 7.5M16.5 6.25l-13 7.5M8 4.2 10 6l2-1.8M8 15.8 10 14l2 1.8"/></svg>`,
        'domain-icon ha-ctrl-icon',
      );
    case 'fan':
      return renderControlIcon(
        /purifier|air/.test(id) ? 'mdi:air-purifier' : 'mdi:fan',
        html`<svg class="domain-icon" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 7.5h9.5a2 2 0 1 0-2-2M3 10.5h12.5a2 2 0 1 1-2 2M3 13.5h6.5a1.8 1.8 0 1 1-1.8 1.8"/></svg>`,
        'domain-icon ha-ctrl-icon',
      );
    case 'humidifier':
      return renderControlIcon(
        'mdi:water-percent',
        html`<svg class="domain-icon" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10 3s5 5.6 5 9a5 5 0 1 1-10 0c0-3.4 5-9 5-9Z"/></svg>`,
        'domain-icon ha-ctrl-icon',
      );
    case 'media_player':
      return renderControlIcon(
        'mdi:music-note',
        html`<svg class="domain-icon" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 14.5V5.2l7-1.4v9.2"/><circle cx="6.2" cy="14.5" r="2"/><circle cx="13.2" cy="13" r="2"/></svg>`,
        'domain-icon ha-ctrl-icon',
      );
    case 'vacuum':
      return renderControlIcon(
        'mdi:robot-vacuum',
        html`<svg class="domain-icon" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="10" cy="10" r="6.8"/><circle cx="10" cy="8.5" r="1.4"/><path d="M7.5 13h5"/></svg>`,
        'domain-icon ha-ctrl-icon',
      );
    case 'cover':
      return renderControlIcon(
        'mdi:blinds-horizontal',
        html`<svg class="domain-icon" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3.5 4.5h13M4.5 8h11M4.5 11.5h11M4.5 15h11"/></svg>`,
        'domain-icon ha-ctrl-icon',
      );
    case 'binary_sensor':
      return renderControlIcon(
        'mdi:door-closed',
        html`<svg class="domain-icon" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="5" y="3" width="10" height="14" rx="1.2"/><circle cx="12.5" cy="10" r="0.9" fill="currentColor" stroke="none"/></svg>`,
        'domain-icon ha-ctrl-icon',
      );
    case 'switch':
      return renderControlIcon(
        'mdi:power-socket-eu',
        html`<svg class="domain-icon" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 3.5v3M12 3.5v3M6.2 6.5h7.6v3.3a3.8 3.8 0 0 1-7.6 0V6.5ZM10 13.6v3"/></svg>`,
        'domain-icon ha-ctrl-icon',
      );
    default:
      return renderControlIcon(
        'mdi:gauge',
        html`<svg class="domain-icon" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="10" cy="10" r="6.5"/><path d="M10 10l3-3"/></svg>`,
        'domain-icon ha-ctrl-icon',
      );
  }
}

function renderHvacModeIcon(mode: string): TemplateResult | typeof nothing {
  const m = mode.trim().toLowerCase();
  if (m === 'auto' || m === 'heat_cool') {
    return html`<svg class="mode-icon" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12.5 6.8A4.8 4.8 0 0 0 4.2 5M3.5 9.2a4.8 4.8 0 0 0 8.3 1.8M4 2.8V5h2.2M12 13.2V11H9.8"/></svg>`;
  }
  if (m === 'cool') {
    return html`<svg class="mode-icon" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" aria-hidden="true"><path d="M8 2v12M2.8 5l10.4 6M13.2 5 2.8 11"/></svg>`;
  }
  if (m === 'heat') {
    return html`<svg class="mode-icon" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" aria-hidden="true"><circle cx="8" cy="8" r="2.7"/><path d="M8 2v1.6M8 12.4V14M2 8h1.6M12.4 8H14M3.8 3.8l1.1 1.1M11.1 11.1l1.1 1.1M12.2 3.8l-1.1 1.1M4.9 11.1l-1.1 1.1"/></svg>`;
  }
  if (m === 'dry') {
    return html`<svg class="mode-icon" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 2.4s4 4.3 4 7a4 4 0 1 1-8 0c0-2.7 4-7 4-7Z"/></svg>`;
  }
  if (m === 'fan_only') {
    return html`<svg class="mode-icon" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" aria-hidden="true"><path d="M2.5 6.2h7.2a1.6 1.6 0 1 0-1.6-1.6M2.5 9.2h9.8a1.6 1.6 0 1 1-1.6 1.6"/></svg>`;
  }
  return nothing;
}

export function renderPowerGlyph(): TemplateResult {
  return renderControlIcon(
    'mdi:power',
    html`
      <svg class="power-icon" viewBox="0 0 16 16" aria-hidden="true">
        <path
          d="M8 2.2v4.6M5.1 4.2a4.8 4.8 0 1 0 5.8 0"
          fill="none"
          stroke="currentColor"
          stroke-width="1.65"
          stroke-linecap="round"
        />
      </svg>
    `,
    'power-icon ha-ctrl-icon',
  );
}

/**
 * Minimalist geometric 4-corner frame glyph echoing the 3D corner-bracket wireframe motif
 * (one-shot focus glide button in the Inspector header).
 */
export function renderFocusZoomGlyph(): TemplateResult {
  return html`
    <svg class="power-icon" viewBox="0 0 16 16" aria-hidden="true">
      <path
        d="M2.5 6V3.5a1 1 0 0 1 1-1H6M10 2.5h2.5a1 1 0 0 1 1 1V6M13.5 10v2.5a1 1 0 0 1-1 1H10M6 13.5H3.5a1 1 0 0 1-1-1V10"
        fill="none"
        stroke="currentColor"
        stroke-width="1.5"
        stroke-linecap="round"
        stroke-linejoin="round"
      />
    </svg>
  `;
}

/**
 * Renders a range control backed by Home Assistant's native `<ha-control-slider>` for primary bars
 * when running inside HA, and a sleek native `<input type="range">` for slim spectrum controls
 * (color temperature) and standalone pages.
 */
export function renderSliderField(opts: SliderFieldOptions): TemplateResult {
  const {
    label,
    valueText,
    ariaLabel,
    ariaValueText,
    value,
    min,
    max,
    step = 1,
    unit = '',
    variant = 'default',
    compact = false,
    hideLabel = false,
    dimmed = false,
    onChange,
  } = opts;
  const clamped = Math.max(min, Math.min(max, value));
  // Use slim native range input for the secondary color-temperature bar so its visual weight stays
  // clearly subordinate to the bold primary brightness bar (CRAP Contrast).
  const useHaSlider = variant !== 'kelvin' && hasHaCustomElement('ha-control-slider');

  const classes = [
    'slider-field',
    compact ? 'slider-compact' : '',
    hideLabel ? 'slider-bare' : '',
  ]
    .filter(Boolean)
    .join(' ');

  return html`
    <label class=${classes} data-dimmed=${dimmed ? 'true' : 'false'}>
      ${hideLabel
        ? nothing
        : html`
            <span class="slider-label-row">
              <span>${label}</span>
              <span class="slider-value">${valueText}</span>
            </span>
          `}
      ${useHaSlider
        ? html`
            <ha-control-slider
              class="hakoniwa-ha-slider"
              data-variant=${variant}
              .value=${clamped}
              .min=${min}
              .max=${max}
              .step=${step}
              .unit=${unit}
              .mode=${'start'}
              ?show-handle=${true}
              tooltip-mode="never"
              aria-label=${ariaLabel}
              aria-valuetext=${ariaValueText}
              @slider-moved=${(ev: CustomEvent<{ value?: number }>) => {
                if (typeof ev.detail?.value === 'number' && Number.isFinite(ev.detail.value)) {
                  onChange(Math.max(min, Math.min(max, ev.detail.value)), false);
                }
              }}
              @value-changed=${(ev: CustomEvent<{ value?: number }>) => {
                if (typeof ev.detail?.value === 'number' && Number.isFinite(ev.detail.value)) {
                  onChange(Math.max(min, Math.min(max, ev.detail.value)), true);
                }
              }}
            ></ha-control-slider>
          `
        : html`
            <input
              type="range"
              class="hakoniwa-slider"
              data-variant=${variant}
              data-prominence=${hideLabel ? 'hero' : 'secondary'}
              min=${String(min)}
              max=${String(max)}
              step=${String(step)}
              .value=${String(clamped)}
              style=${sliderStyle(clamped, min, max)}
              aria-label=${ariaLabel}
              aria-valuetext=${ariaValueText}
              @input=${(ev: Event) => {
                const next = Number((ev.currentTarget as HTMLInputElement).value);
                if (Number.isFinite(next)) onChange(Math.max(min, Math.min(max, next)), false);
              }}
              @change=${(ev: Event) => {
                const next = Number((ev.currentTarget as HTMLInputElement).value);
                if (Number.isFinite(next)) onChange(Math.max(min, Math.min(max, next)), true);
              }}
            />
          `}
    </label>
  `;
}

function renderHeroToggleRow(opts: {
  binding: DeviceBindingConfig;
  readout: string;
  subText?: string | null;
  on: boolean;
  tone: 'warm' | 'cool' | 'active';
  pendingIntent?: 'turn_on' | 'turn_off' | 'update';
  onToggle: () => void;
}): TemplateResult {
  const { binding, readout, subText, on, tone, pendingIntent, onToggle } = opts;
  const displayReadout = pendingIntent ? formatPendingStatusLabel(pendingIntent) : readout;
  return html`
    <div class="hero-row">
      <div class="hero-status">
        <span
          class="hero-readout"
          data-muted=${!on && !pendingIntent ? 'true' : 'false'}
          data-pending=${pendingIntent ? 'true' : 'false'}
        >
          ${displayReadout}
        </span>
        ${subText ? html`<span class="hero-sub">${subText}</span>` : nothing}
      </div>
      <button
        type="button"
        role="switch"
        class="insp-switch"
        data-tone=${tone}
        aria-checked=${on ? 'true' : 'false'}
        aria-label=${`电源，${binding.name}`}
        @click=${onToggle}
      >
        <span class="insp-switch-track" aria-hidden="true">
          <span class="insp-switch-thumb"></span>
        </span>
      </button>
    </div>
  `;
}

function renderPillRail(
  ariaLabel: string,
  options: readonly PillOption[],
  prefixLabel?: string,
  leadingChip?: TemplateResult | typeof nothing,
): TemplateResult | typeof nothing {
  if (options.length === 0 && !leadingChip) return nothing;
  const scrollable = options.length > 5;
  return html`
    <div class="spec-row">
      ${prefixLabel ? html`<span class="rail-label" aria-hidden="true">${prefixLabel}</span>` : nothing}
      <div class="seg-bar" data-scrollable=${scrollable ? 'true' : 'false'} role="group" aria-label=${ariaLabel}>
        ${leadingChip ?? nothing}
        ${options.map(
          (opt) => html`
            <button
              type="button"
              class="insp-pill"
              data-tone=${opt.tone ?? 'active'}
              aria-pressed=${opt.active === undefined ? nothing : opt.active ? 'true' : 'false'}
              @click=${opt.onClick}
            >
              ${opt.icon ?? nothing}
              <span>${opt.label}</span>
            </button>
          `,
        )}
      </div>
    </div>
  `;
}

function renderRgbSwatches(
  ariaLabel: string,
  currentRgb: readonly [number, number, number] | null,
  onPick: (swatch: (typeof RGB_SWATCHES)[number]) => void,
  prefixLabel?: string,
): TemplateResult {
  const row = html`
    <div class="swatch-row" role="group" aria-label=${ariaLabel}>
      ${RGB_SWATCHES.map(
        (swatch) => html`
          <button
            type="button"
            class="rgb-swatch"
            aria-label=${swatch.label}
            aria-pressed=${rgbMatches(currentRgb, swatch.rgb) ? 'true' : 'false'}
            style=${`--_swatch: ${swatch.hex}`}
            @click=${() => onPick(swatch)}
          ></button>
        `,
      )}
    </div>
  `;
  if (!prefixLabel) return row;
  return html`
    <div class="swatch-inline">
      <span class="rail-label" aria-hidden="true">${prefixLabel}</span>
      ${row}
    </div>
  `;
}

export interface SliderServiceCommand {
  domain: string;
  service: string;
  payload: Record<string, unknown>;
  optimisticPatch: { state?: string; attributes?: Record<string, unknown> };
  controlGroup?: string;
}

/**
 * Resolves a light brightness slider change (0–100%).
 * Moving to 0% explicitly turns an active light off (and is a no-op if already off) instead of
 * clamping to 1% and unexpectedly illuminating the fixture.
 */
export function resolveLightBrightnessSliderCommand(
  entityId: string,
  currentOn: boolean,
  pct: number,
): SliderServiceCommand | null {
  const targetPct = Math.max(0, Math.min(100, Math.round(pct)));
  if (targetPct === 0) {
    if (!currentOn) return null;
    return {
      domain: 'light',
      service: 'turn_off',
      payload: { entity_id: entityId },
      optimisticPatch: { state: 'off' },
      controlGroup: 'brightness',
    };
  }
  return {
    domain: 'light',
    service: 'turn_on',
    payload: { entity_id: entityId, brightness_pct: targetPct },
    optimisticPatch: { state: 'on', attributes: { brightness: Math.round((targetPct / 100) * 255) } },
    controlGroup: 'brightness',
  };
}

/**
 * Resolves a fan speed slider change (0–100%).
 * Preserves 0% so Home Assistant stops the fan with a matching off-state optimistic patch, and
 * avoids turning on an already-off fan when interacting with the 0% endpoint.
 */
export function resolveFanPercentageSliderCommand(
  entityId: string,
  currentOn: boolean,
  pct: number,
): SliderServiceCommand | null {
  const targetPct = Math.max(0, Math.min(100, Math.round(pct)));
  if (targetPct === 0) {
    if (!currentOn) return null;
    return {
      domain: 'fan',
      service: 'set_percentage',
      payload: { entity_id: entityId, percentage: 0 },
      optimisticPatch: { state: 'off' },
    };
  }
  return {
    domain: 'fan',
    service: 'set_percentage',
    payload: { entity_id: entityId, percentage: targetPct },
    optimisticPatch: { state: 'on', attributes: { percentage: targetPct } },
  };
}

function renderLightControls(
  binding: DeviceBindingConfig,
  state: Extract<BindingState, { kind: 'light' }>,
  pendingIntent: 'turn_on' | 'turn_off' | 'update' | undefined,
  cb: InspectorCallbacks,
): TemplateResult {
  const brightness = state.on ? (state.brightnessPercent ?? 100) : 0;
  const kelvin = state.colorTempKelvin ?? Math.round((state.minColorTempKelvin + state.maxColorTempKelvin) / 2);
  const heroReadout = state.on ? (state.supportsBrightness ? `${brightness}%` : '已开启') : '已关';
  const kelvinText = state.on
    ? `${kelvin} K`
    : state.colorTempKelvin !== null
      ? `上次 ${state.colorTempKelvin} K`
      : '—';

  return html`
    <div class="inspector-controls">
      <div class="insp-group insp-hero">
        ${renderHeroToggleRow({
          binding,
          readout: heroReadout,
          on: state.on,
          tone: 'warm',
          pendingIntent,
          onToggle: () => cb.onTogglePower(binding),
        })}
        ${state.supportsBrightness
          ? renderSliderField({
              label: '亮度',
              valueText: state.on ? `${brightness}%` : '已关',
              ariaLabel: `${binding.name}亮度`,
              ariaValueText: `${brightness}%`,
              value: brightness,
              min: 0,
              max: 100,
              step: 1,
              unit: '%',
              variant: 'brightness',
              hideLabel: true,
              dimmed: !state.on,
              onChange: (pct, commit) => {
                const cmd = resolveLightBrightnessSliderCommand(binding.entity, state.on, pct);
                if (!cmd) return;
                cb.onSliderInput(
                  binding.entity,
                  cmd.domain,
                  cmd.service,
                  cmd.payload,
                  cmd.optimisticPatch,
                  commit,
                  cmd.controlGroup,
                );
              },
            })
          : nothing}
      </div>

      ${state.supportsColorTemp || state.supportsRgb
        ? html`
            <div class="insp-group insp-secondary">
              ${state.supportsColorTemp
                ? renderSliderField({
                    label: '色温',
                    valueText: kelvinText,
                    ariaLabel: `${binding.name}色温`,
                    ariaValueText: state.on ? `${kelvin} 开尔文` : '已关',
                    value: kelvin,
                    min: state.minColorTempKelvin,
                    max: state.maxColorTempKelvin,
                    step: 50,
                    unit: ' K',
                    variant: 'kelvin',
                    compact: true,
                    dimmed: !state.on,
                    onChange: (nextK, commit) => {
                      const rounded = Math.round(nextK);
                      cb.onSliderInput(
                        binding.entity,
                        'light',
                        'turn_on',
                        { entity_id: binding.entity, color_temp_kelvin: rounded },
                        { state: 'on', attributes: { color_temp_kelvin: rounded, rgb_color: null } },
                        commit,
                      );
                    },
                  })
                : nothing}

              ${state.supportsRgb
                ? renderRgbSwatches(
                    '氛围色预设',
                    state.rgbColor,
                    (swatch) =>
                      cb.onInvokeService(
                        binding.entity,
                        'light',
                        'turn_on',
                        { entity_id: binding.entity, rgb_color: [...swatch.rgb] },
                        `${binding.name} ${swatch.label}`,
                        { state: 'on', attributes: { rgb_color: [...swatch.rgb] } },
                      ),
                    '氛围',
                  )
                : nothing}
            </div>
          `
        : nothing}
    </div>
  `;
}

function renderClimateControls(
  binding: DeviceBindingConfig,
  state: Extract<BindingState, { kind: 'climate' }>,
  pendingIntent: 'turn_on' | 'turn_off' | 'update' | undefined,
  cb: InspectorCallbacks,
): TemplateResult {
  const targetVal = state.targetTemperature?.value ?? 25;
  const tempUnit = state.targetTemperature?.unit ?? state.currentTemperature?.unit ?? '°C';
  const step = Math.max(0.5, state.tempStep || 1);
  const modes = state.hvacModes.filter((m) => m !== 'off');
  const currentTempText = state.currentTemperature
    ? `室温 ${state.currentTemperature.value} ${state.currentTemperature.unit}`
    : null;
  const modeStatusText = state.on ? formatHvacModeLabel(state.hvacAction) : '已关';

  const adjustTemp = (delta: number) => {
    const next = Math.max(state.minTemp, Math.min(state.maxTemp, Math.round((targetVal + delta) * 10) / 10));
    cb.onInvokeService(
      binding.entity,
      'climate',
      'set_temperature',
      { entity_id: binding.entity, temperature: next },
      `${binding.name} 设定 ${next} ${tempUnit}`,
      { attributes: { temperature: next } },
    );
  };

  const displayTemp = pendingIntent
    ? formatPendingStatusLabel(pendingIntent)
    : `${targetVal} ${tempUnit}`;
  const subParts = [
    state.on ? modeStatusText : '已关',
    currentTempText,
  ].filter(Boolean);

  return html`
    <div class="inspector-controls">
      <div class="insp-group insp-hero">
        <div
          class="climate-hero-row"
          data-muted=${state.on ? 'false' : 'true'}
          role="group"
          aria-label="目标温度与开关"
        >
          <div class="climate-readout-block">
            <span class="climate-target-value">${displayTemp}</span>
            <span class="climate-current-sub">${subParts.join('  ')}</span>
          </div>
          <div class="climate-hero-controls">
            <button
              type="button"
              class="stepper-btn"
              aria-label="降低温度"
              ?disabled=${targetVal <= state.minTemp}
              @click=${() => adjustTemp(-step)}
            >
              ${renderControlIcon('mdi:minus', '−')}
            </button>
            <button
              type="button"
              class="stepper-btn"
              aria-label="升高温度"
              ?disabled=${targetVal >= state.maxTemp}
              @click=${() => adjustTemp(step)}
            >
              ${renderControlIcon('mdi:plus', '+')}
            </button>
            <button
              type="button"
              role="switch"
              class="insp-switch"
              data-tone=${state.hvacAction === 'heating' ? 'warm' : 'cool'}
              aria-checked=${state.on ? 'true' : 'false'}
              aria-label=${`电源，${binding.name}`}
              @click=${() => cb.onTogglePower(binding)}
            >
              <span class="insp-switch-track" aria-hidden="true">
                <span class="insp-switch-thumb"></span>
              </span>
            </button>
          </div>
        </div>
      </div>

      ${modes.length > 0 || state.fanModes.length > 0
        ? html`
            <div class="insp-group insp-secondary">
              ${renderPillRail(
                '运行模式',
                modes.map((mode) => ({
                  label: formatHvacModeLabel(mode),
                  active: state.on && state.hvacMode === mode,
                  tone:
                    mode === 'heat'
                      ? 'warm'
                      : mode === 'cool' || mode === 'dry'
                        ? 'cool'
                        : 'active',
                  icon: renderHvacModeIcon(mode),
                  onClick: () =>
                    cb.onInvokeService(
                      binding.entity,
                      'climate',
                      'set_hvac_mode',
                      { entity_id: binding.entity, hvac_mode: mode },
                      `${binding.name} ${formatHvacModeLabel(mode)}`,
                      { state: mode },
                    ),
                })),
              )}

              ${renderPillRail(
                '风速档位',
                state.fanModes.map((fanMode) => ({
                  label: formatFanModeLabel(fanMode),
                  active: state.fanMode === fanMode,
                  tone: state.hvacAction === 'heating' ? 'warm' : 'cool',
                  onClick: () =>
                    cb.onInvokeService(
                      binding.entity,
                      'climate',
                      'set_fan_mode',
                      { entity_id: binding.entity, fan_mode: fanMode },
                      `${binding.name} 风速 ${formatFanModeLabel(fanMode)}`,
                      { attributes: { fan_mode: fanMode } },
                    ),
                })),
                '风速',
              )}
            </div>
          `
        : nothing}
    </div>
  `;
}

function renderTelemetryChips(state: BindingState): TemplateResult | typeof nothing {
  const cells = state.telemetry
    .map((reading) => formatTelemetryReadingParts(reading))
    .filter((item): item is NonNullable<typeof item> => Boolean(item));
  if (cells.length === 0) return nothing;
  return html`
    <div class="telemetry-strip" aria-label="环境读数">
      ${cells.map(
        (cell) => html`
          <div class="telemetry-cell">
            <span class="telemetry-cell-label">${cell.label}</span>
            <span class="telemetry-cell-value">${cell.value}</span>
          </div>
        `,
      )}
    </div>
  `;
}

function renderFanControls(
  binding: DeviceBindingConfig,
  state: Extract<BindingState, { kind: 'fan' }>,
  pendingIntent: 'turn_on' | 'turn_off' | 'update' | undefined,
  cb: InspectorCallbacks,
): TemplateResult {
  const pct = state.on ? (state.percentage ?? 50) : 0;
  const modeOptions: PillOption[] = state.presetModes.map((preset) => ({
    label: formatFanModeLabel(preset),
    active: state.presetMode === preset,
    onClick: () =>
      cb.onInvokeService(
        binding.entity,
        'fan',
        'set_preset_mode',
        { entity_id: binding.entity, preset_mode: preset },
        `${binding.name} ${formatFanModeLabel(preset)}`,
        { state: 'on', attributes: { preset_mode: preset } },
      ),
  }));
  if (state.supportsOscillate) {
    modeOptions.push({
      label: '摇头',
      active: Boolean(state.oscillating),
      onClick: () => {
        const nextOsc = !state.oscillating;
        cb.onInvokeService(
          binding.entity,
          'fan',
          'oscillate',
          { entity_id: binding.entity, oscillating: nextOsc },
          `${binding.name} ${nextOsc ? '开启摇头' : '关闭摇头'}`,
          { attributes: { oscillating: nextOsc } },
        );
      },
    });
  }

  return html`
    <div class="inspector-controls">
      <div class="insp-group insp-hero">
        ${renderHeroToggleRow({
          binding,
          readout: state.on ? `${pct}%` : '已关',
          on: state.on,
          tone: 'active',
          pendingIntent,
          onToggle: () => cb.onTogglePower(binding),
        })}
        ${renderTelemetryChips(state)}
        ${renderSliderField({
          label: '风速',
          valueText: state.on ? `${pct}%` : '已关',
          ariaLabel: `${binding.name}风速`,
          ariaValueText: `${pct}%`,
          value: pct,
          min: 0,
          max: 100,
          step: 1,
          unit: '%',
          hideLabel: true,
          dimmed: !state.on,
          onChange: (nextPct, commit) => {
            const cmd = resolveFanPercentageSliderCommand(binding.entity, state.on, nextPct);
            if (!cmd) return;
            cb.onSliderInput(
              binding.entity,
              cmd.domain,
              cmd.service,
              cmd.payload,
              cmd.optimisticPatch,
              commit,
              cmd.controlGroup,
            );
          },
        })}
      </div>
      ${modeOptions.length > 0
        ? html`<div class="insp-group insp-secondary">${renderPillRail('送风模式', modeOptions, '模式')}</div>`
        : nothing}
    </div>
  `;
}

function renderHumidifierControls(
  binding: DeviceBindingConfig,
  state: Extract<BindingState, { kind: 'humidifier' }>,
  pendingIntent: 'turn_on' | 'turn_off' | 'update' | undefined,
  cb: InspectorCallbacks,
): TemplateResult {
  const targetH = state.targetHumidity ?? Math.round((state.minHumidity + state.maxHumidity) / 2);
  const subParts: string[] = [];
  if (state.currentHumidity !== null) {
    subParts.push(`当前 ${state.currentHumidity}%`);
  }
  if (!state.on) {
    subParts.push(`目标 ${targetH}%`);
  }

  return html`
    <div class="inspector-controls">
      <div class="insp-group insp-hero">
        ${renderHeroToggleRow({
          binding,
          readout: state.on ? `${targetH}%` : '已关',
          subText: subParts.length > 0 ? subParts.join('  ') : null,
          on: state.on,
          tone: 'cool',
          pendingIntent,
          onToggle: () => cb.onTogglePower(binding),
        })}
        ${renderTelemetryChips(state)}
        ${renderSliderField({
          label: '目标湿度',
          valueText: `${targetH}%`,
          ariaLabel: `${binding.name}目标湿度`,
          ariaValueText: `目标湿度 ${targetH}%`,
          value: targetH,
          min: state.minHumidity,
          max: state.maxHumidity,
          step: 1,
          unit: '%',
          hideLabel: true,
          dimmed: !state.on,
          onChange: (nextH, commit) =>
            cb.onSliderInput(
              binding.entity,
              'humidifier',
              'set_humidity',
              { entity_id: binding.entity, humidity: Math.round(nextH) },
              { state: 'on', attributes: { humidity: Math.round(nextH) } },
              commit,
            ),
        })}
      </div>
      ${state.availableModes.length > 0
        ? html`
            <div class="insp-group insp-secondary">
              ${renderPillRail(
                '运行模式',
                state.availableModes.map((mode) => ({
                  label: formatHumidifierModeLabel(mode),
                  active: state.on && state.mode === mode,
                  onClick: () =>
                    cb.onInvokeService(
                      binding.entity,
                      'humidifier',
                      'set_mode',
                      { entity_id: binding.entity, mode },
                      `${binding.name} ${formatHumidifierModeLabel(mode)}`,
                      { state: 'on', attributes: { mode } },
                    ),
                })),
                '模式',
              )}
            </div>
          `
        : nothing}
    </div>
  `;
}

function renderSwitchControls(
  binding: DeviceBindingConfig,
  state: Extract<BindingState, { kind: 'switch' }>,
  states: EntityStateMap,
  pendingIntent: 'turn_on' | 'turn_off' | 'update' | undefined,
  detailText: string | null | undefined,
  cb: InspectorCallbacks,
): TemplateResult {
  const companionEntityId = binding.companion_light;
  const companionState = companionEntityId
    ? describeBindingState(
        { id: `${binding.id}:light`, object: binding.object, entity: companionEntityId, name: `${binding.name}氛围灯` },
        states,
      )
    : null;

  const powerReading = state.telemetry.find(
    (r) => r.availability === 'available' && r.value !== null && /^(?:w|kw)$/i.test(r.unit ?? ''),
  );
  const powerText = powerReading ? formatTelemetryReadingText(powerReading, false) : null;
  const heroReadout = state.on ? (powerText ?? '已开启') : '已关';
  const heroSub = state.on ? (powerText ? '已开启' : detailText ?? null) : powerText ?? detailText ?? null;

  return html`
    <div class="inspector-controls">
      <div class="insp-group insp-hero">
        ${renderHeroToggleRow({
          binding,
          readout: heroReadout,
          subText: heroSub,
          on: state.on,
          tone: 'active',
          pendingIntent,
          onToggle: () => cb.onTogglePower(binding),
        })}
      </div>
      ${companionState?.kind === 'light' && companionEntityId
        ? html`
            <div class="insp-group insp-secondary">
              <div class="inspector-row">
                <button
                  type="button"
                  class="insp-action-btn"
                  aria-pressed=${companionState.on ? 'true' : 'false'}
                  @click=${() =>
                    cb.onInvokeService(
                      companionEntityId,
                      'light',
                      companionState.on ? 'turn_off' : 'turn_on',
                      { entity_id: companionEntityId },
                      `${binding.name}氛围灯 ${companionState.on ? '已关' : '已开'}`,
                      { state: companionState.on ? 'off' : 'on' },
                    )}
                >
                  氛围灯 ${companionState.on ? '开' : '关'}
                </button>
              </div>
              ${companionState.supportsRgb
                ? renderRgbSwatches('氛围灯色彩', companionState.rgbColor, (swatch) =>
                    cb.onInvokeService(
                      companionEntityId,
                      'light',
                      'turn_on',
                      { entity_id: companionEntityId, rgb_color: [...swatch.rgb] },
                      `${binding.name}氛围灯 ${swatch.label}`,
                      { state: 'on', attributes: { rgb_color: [...swatch.rgb] } },
                    ),
                  )
                : nothing}
            </div>
          `
        : nothing}
    </div>
  `;
}

function renderCoverControls(
  binding: DeviceBindingConfig,
  state: Extract<BindingState, { kind: 'cover' }>,
  cb: InspectorCallbacks,
): TemplateResult {
  const formatted = formatBindingStatus(state);
  return html`
    <div class="inspector-controls">
      <div class="insp-group insp-hero">
        <div class="hero-status">
          <span class="hero-readout" data-muted=${!formatted.active ? 'true' : 'false'}>
            ${formatted.label}
          </span>
        </div>
        ${renderPillRail('窗帘控制', [
          {
            label: '打开',
            active: state.coverState === 'open' || state.coverState === 'opening',
            onClick: () =>
              cb.onInvokeService(
                binding.entity,
                'cover',
                'open_cover',
                { entity_id: binding.entity },
                `${binding.name} 正在打开`,
                { state: 'opening' },
              ),
          },
          {
            label: '停止',
            onClick: () =>
              cb.onInvokeService(binding.entity, 'cover', 'stop_cover', { entity_id: binding.entity }, `${binding.name} 已停止`),
          },
          {
            label: '关闭',
            active: state.coverState === 'closed' || state.coverState === 'closing',
            onClick: () =>
              cb.onInvokeService(
                binding.entity,
                'cover',
                'close_cover',
                { entity_id: binding.entity },
                `${binding.name} 正在关闭`,
                { state: 'closing' },
              ),
          },
        ])}
        ${state.position !== null
          ? renderSliderField({
              label: '开合度',
              valueText: `${state.position}%`,
              ariaLabel: `${binding.name}开合度`,
              ariaValueText: `开合度 ${state.position}%`,
              value: state.position,
              min: 0,
              max: 100,
              step: 1,
              unit: '%',
              onChange: (nextPos, commit) => {
                const rounded = Math.round(nextPos);
                cb.onSliderInput(
                  binding.entity,
                  'cover',
                  'set_cover_position',
                  { entity_id: binding.entity, position: rounded },
                  { state: rounded > 0 ? 'open' : 'closed', attributes: { current_position: rounded } },
                  commit,
                );
              },
            })
          : nothing}
      </div>
    </div>
  `;
}

function renderVacuumControls(
  binding: DeviceBindingConfig,
  state: Extract<BindingState, { kind: 'vacuum' }>,
  cb: InspectorCallbacks,
): TemplateResult {
  const formatted = formatBindingStatus(state);
  const actions = binding.quick_actions ?? [
    { label: '开始清扫', service: 'vacuum.start', entity_id: binding.entity },
    { label: '返回基站', service: 'vacuum.return_to_base', entity_id: binding.entity },
  ];
  return html`
    <div class="inspector-controls">
      <div class="insp-group insp-hero">
        <div class="hero-status">
          <span class="hero-readout" data-muted=${!formatted.active ? 'true' : 'false'}>
            ${formatted.label}
          </span>
          ${state.batteryPercent !== null
            ? html`<span class="hero-sub">电量 ${state.batteryPercent}%</span>`
            : nothing}
        </div>
        <div class="vacuum-actions" role="group" aria-label="清扫快捷指令">
          ${actions.map(
            (qa, idx) => html`
              <button
                type="button"
                class=${idx === 0 ? 'insp-btn-primary' : 'insp-action-btn'}
                @click=${() => cb.onRunQuickAction(binding, qa)}
              >
                ${qa.label}
              </button>
            `,
          )}
        </div>
      </div>
    </div>
  `;
}

function renderMediaControls(
  binding: DeviceBindingConfig,
  state: Extract<BindingState, { kind: 'media_player' }>,
  playlists: readonly MusicAssistantPlaylist[],
  playlistsLoading: boolean,
  playlistsError: string | null,
  cb: InspectorCallbacks,
): TemplateResult {
  const activeEntityId = state.entityId;
  const isPlaying = state.playbackState === 'playing' || state.playbackState === 'buffering';

  const hasTurntable = Boolean(
    binding.music_assistant || (binding.media_presets && binding.media_presets.length > 0),
  );

  if (hasTurntable) {
    const volume = state.volumePercent ?? 45;
    const safeEntityPicture = isRenderableArtworkUrl(state.entityPicture) ? state.entityPicture : null;
    const mediaItems = resolveTurntableItems(
      binding.media_presets,
      binding.music_assistant ? playlists : [],
    );
    const defaultArtist = binding.music_assistant ? 'Music Assistant' : binding.name;
    const coverWallLabel =
      binding.music_assistant && !binding.media_presets?.length
        ? 'Music Assistant 歌单'
        : `${binding.name} 专辑与歌单`;

    return html`
      <div class="inspector-controls turntable-panel">
        <div class="turntable-bar">
          <div class="sleeve-unit" aria-hidden="true">
            <div class="sleeve-vinyl" data-playing=${isPlaying ? 'true' : 'false'}>
              <span class="sleeve-vinyl-label"></span>
              <span class="sleeve-vinyl-spindle"></span>
            </div>
            <div class="sleeve-jacket">
              ${safeEntityPicture
                ? html`
                    <img
                      src=${safeEntityPicture}
                      alt=""
                      @error=${(ev: Event) => {
                        (ev.currentTarget as HTMLImageElement).hidden = true;
                      }}
                    />
                  `
                : html`<span class="sleeve-jacket-glyph">♪</span>`}
            </div>
          </div>

          <div class="turntable-track">
            <div class="turntable-title">${state.mediaTitle ?? '待机，点下方封面播放'}</div>
            <div class="turntable-artist">${state.mediaArtist ?? defaultArtist}</div>
          </div>

          <div class="transport-group" role="group" aria-label="播放控制">
            <button
              type="button"
              class="transport-btn"
              aria-label="上一首"
              @click=${() =>
                cb.onInvokeService(activeEntityId, 'media_player', 'media_previous_track', { entity_id: activeEntityId }, `${binding.name} 上一首`)}
            >
              ${renderControlIcon('mdi:skip-previous', '⏮')}
            </button>
            <button
              type="button"
              class="transport-btn transport-primary"
              aria-label=${isPlaying ? '暂停' : '播放'}
              @click=${() =>
                cb.onInvokeService(
                  activeEntityId,
                  'media_player',
                  'media_play_pause',
                  { entity_id: activeEntityId },
                  `${binding.name} ${isPlaying ? '已暂停' : '开始播放'}`,
                  { state: isPlaying ? 'paused' : 'playing' },
                )}
            >
              ${renderControlIcon(isPlaying ? 'mdi:pause' : 'mdi:play', isPlaying ? '⏸' : '▶')}
            </button>
            <button
              type="button"
              class="transport-btn"
              aria-label="下一首"
              @click=${() =>
                cb.onInvokeService(activeEntityId, 'media_player', 'media_next_track', { entity_id: activeEntityId }, `${binding.name} 下一首`)}
            >
              ${renderControlIcon('mdi:skip-next', '⏭')}
            </button>
          </div>
        </div>

        ${renderSliderField({
          label: '音量',
          valueText: `${volume}%`,
          ariaLabel: `${binding.name}音量`,
          ariaValueText: `音量 ${volume}%`,
          value: volume,
          min: 0,
          max: 100,
          step: 2,
          unit: '%',
          compact: true,
          onChange: (pct, commit) =>
            cb.onSliderInput(
              activeEntityId,
              'media_player',
              'volume_set',
              { entity_id: activeEntityId, volume_level: Number((pct / 100).toFixed(2)) },
              { attributes: { volume_level: pct / 100 } },
              commit,
            ),
        })}

        ${mediaItems.length > 0
          ? html`
              <div class="cover-wall" role="list" aria-label=${coverWallLabel}>
                ${mediaItems.map((pl, idx) => {
                  const [c1, c2] = PLAYLIST_PALETTES[idx % PLAYLIST_PALETTES.length]!;
                  return html`
                    <button
                      type="button"
                      class="cover-tile"
                      role="listitem"
                      title=${pl.name}
                      @click=${() => cb.onPlayPlaylist(binding, pl)}
                    >
                      <span class="cover-art" style=${`--_cover-a: ${c1}; --_cover-b: ${c2}`}>
                        ${pl.imageUrl
                          ? html`
                              <img
                                src=${pl.imageUrl}
                                alt=""
                                loading="lazy"
                                @error=${(ev: Event) => {
                                  (ev.currentTarget as HTMLImageElement).hidden = true;
                                }}
                              />
                            `
                          : nothing}
                        <span class="cover-monogram" aria-hidden="true">${pl.name.slice(0, 2)}</span>
                      </span>
                      <span class="cover-name">${pl.name}</span>
                    </button>
                  `;
                })}
              </div>
            `
          : binding.music_assistant && playlistsLoading
            ? html`<div class="playlist-status">正在加载歌单…</div>`
            : binding.music_assistant && playlistsError
              ? html`<div class="playlist-status">${playlistsError}</div>`
              : nothing}
      </div>
    `;
  }

  const formattedMedia = formatBindingStatus(state);
  return html`
    <div class="inspector-controls">
      <div class="insp-group insp-hero">
        ${renderHeroToggleRow({
          binding,
          readout: formattedMedia.label,
          subText: state.mediaTitle ?? state.source ?? null,
          on: state.on,
          tone: 'active',
          onToggle: () =>
            cb.onInvokeService(
              binding.entity,
              'media_player',
              state.on ? 'turn_off' : 'turn_on',
              { entity_id: binding.entity },
              `${binding.name} ${state.on ? '已休眠' : '已唤醒'}`,
              { state: state.on ? 'standby' : 'idle' },
            ),
        })}
      </div>
      <div class="insp-group insp-secondary">
        <div class="inspector-row">
          <button
            type="button"
            class="insp-action-btn"
            @click=${() =>
              cb.onInvokeService(
                binding.entity,
                'media_player',
                'media_play_pause',
                { entity_id: binding.entity },
                `${binding.name} ${isPlaying ? '暂停' : '播放'}`,
                { state: isPlaying ? 'paused' : 'playing' },
              )}
          >
            ${isPlaying ? '暂停' : '播放 / 暂停'}
          </button>
        </div>
        ${renderPillRail(
          '切换应用',
          state.sourceList.slice(0, 12).map((src) => ({
            label: src,
            active: state.source === src,
            onClick: () =>
            cb.onInvokeService(
              binding.entity,
              'media_player',
              'select_source',
              { entity_id: binding.entity, source: src },
              `${binding.name} 切换至 ${src}`,
              { state: 'idle', attributes: { source: src } },
            ),
        })),
      )}
    </div>
  `;
}

/**
 * Renders the minimalist Inspector Sheet for IoT Device Bindings using native Home Assistant
 * components (`<ha-control-slider>`, `<ha-icon>`) when available and clean standard fallbacks.
 */
export function renderInspectorSheet(ctx: InspectorRenderContext): TemplateResult {
  const {
    target,
    binding,
    pendingIntent,
    states,
    readOnly,
    playlists,
    playlistsLoading,
    playlistsError,
    callbacks,
  } = ctx;

  if (!target || !binding) {
    return html`
      <section
        class="inspector-sheet"
        part="inspector"
        data-open="false"
        ?inert=${true}
        aria-label="聚焦控制条"
      ></section>
    `;
  }

  const state = describeBindingState(binding, states);
  const formatted = formatBindingStatus(state);
  const relativeChanged = formatRelativeChanged(states[state.entityId]?.last_changed);

  let controls: TemplateResult | typeof nothing = nothing;
  if (!readOnly && state.availability === 'available') {
    switch (state.kind) {
      case 'light':
        controls = renderLightControls(binding, state, pendingIntent, callbacks);
        break;
      case 'climate':
        controls = renderClimateControls(binding, state, pendingIntent, callbacks);
        break;
      case 'fan':
        controls = renderFanControls(binding, state, pendingIntent, callbacks);
        break;
      case 'humidifier':
        controls = renderHumidifierControls(binding, state, pendingIntent, callbacks);
        break;
      case 'switch':
        controls = renderSwitchControls(binding, state, states, pendingIntent, formatted.detail, callbacks);
        break;
      case 'vacuum':
        controls = renderVacuumControls(binding, state, callbacks);
        break;
      case 'cover':
        controls = renderCoverControls(binding, state, callbacks);
        break;
      case 'media_player':
        controls = renderMediaControls(binding, state, playlists, playlistsLoading, playlistsError, callbacks);
        break;
      case 'sensor':
      case 'binary_sensor':
      case 'generic':
        controls = html`
          <div class="insp-group insp-hero">
            <div class="hero-status">
              <span class="hero-readout">${formatted.label}</span>
              ${formatted.detail || relativeChanged
                ? html`<span class="hero-sub">${[formatted.detail, relativeChanged].filter(Boolean).join('  ')}</span>`
                : nothing}
            </div>
          </div>
        `;
        break;
      default:
        break;
    }
  } else {
    controls = html`
      <div class="insp-group insp-hero">
        <div class="hero-status">
          <span class="hero-readout" data-muted=${!formatted.active ? 'true' : 'false'}>
            ${pendingIntent ? formatPendingStatusLabel(pendingIntent) : formatted.label}
          </span>
          ${formatted.detail ? html`<span class="hero-sub">${formatted.detail}</span>` : nothing}
        </div>
      </div>
    `;
  }

  const showSharedQuickActions =
    !readOnly && state.kind !== 'vacuum' && Boolean(binding.quick_actions && binding.quick_actions.length > 0);

  return html`
    <section
      class="inspector-sheet"
      part="inspector"
      role="region"
      aria-labelledby="hakoniwa-inspector-title"
      data-open="true"
    >
      <div class="inspector-header">
        <div class="inspector-title-wrap">
          <span class="domain-badge" data-tone=${formatted.active ? formatted.tone : 'idle'} aria-hidden="true">
            ${renderDomainGlyph(state.kind, binding.entity)}
          </span>
          <h3 id="hakoniwa-inspector-title" class="inspector-title">${binding.name}</h3>
        </div>
        <div class="inspector-header-actions">
          ${callbacks.onFocus
            ? html`
                <button
                  type="button"
                  class="inspector-icon-btn"
                  aria-label=${`拉近查看 ${binding.name}`}
                  title="拉近查看"
                  @click=${() => callbacks.onFocus?.(binding)}
                >
                  ${renderFocusZoomGlyph()}
                </button>
              `
            : nothing}
          <button
            type="button"
            class="inspector-icon-btn"
            aria-label="关闭控制条"
            @click=${callbacks.onClose}
          >
            ${renderControlIcon('mdi:close', '×')}
          </button>
        </div>
      </div>

      <div class="inspector-body">
        ${controls}
        ${showSharedQuickActions && binding.quick_actions
          ? html`
              <div class="insp-group insp-secondary">
                ${renderPillRail(
                  '快捷指令',
                  binding.quick_actions.map((qa) => ({
                    label: qa.label,
                    onClick: () => callbacks.onRunQuickAction(binding, qa),
                  })),
                )}
              </div>
            `
          : nothing}
        ${binding.note ? html`<p class="inspector-note">${binding.note}</p>` : nothing}
      </div>
    </section>
  `;
}
