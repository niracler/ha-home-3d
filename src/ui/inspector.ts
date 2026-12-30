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
  const tray = html`
    <div class="seg-tray" data-scrollable=${scrollable ? 'true' : 'false'} role="group" aria-label=${ariaLabel}>
      ${leadingChip ?? nothing}
      ${options.map(
        (opt) => html`
          <button
            type="button"
            class="insp-pill"
            aria-pressed=${opt.active === undefined ? nothing : opt.active ? 'true' : 'false'}
            @click=${opt.onClick}
          >
            ${opt.label}
          </button>
        `,
      )}
    </div>
  `;
  if (!prefixLabel) return tray;
  return html`
    <div class="rail-field">
      <span class="rail-label" aria-hidden="true">${prefixLabel}</span>
      ${tray}
    </div>
  `;
}

function renderRgbSwatches(
  ariaLabel: string,
  currentRgb: readonly [number, number, number] | null,
  onPick: (swatch: (typeof RGB_SWATCHES)[number]) => void,
): TemplateResult {
  return html`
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
                ? renderRgbSwatches('氛围色预设', state.rgbColor, (swatch) =>
                    cb.onInvokeService(
                      binding.entity,
                      'light',
                      'turn_on',
                      { entity_id: binding.entity, rgb_color: [...swatch.rgb] },
                      `${binding.name} ${swatch.label}`,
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

  return html`
    <div class="inspector-controls">
      <div class="insp-group insp-hero">
        ${renderHeroToggleRow({
          binding,
          readout: modeStatusText,
          subText: state.on && state.fanMode ? `风速 ${formatFanModeLabel(state.fanMode)}` : null,
          on: state.on,
          tone: state.hvacAction === 'heating' ? 'warm' : 'cool',
          pendingIntent,
          onToggle: () => cb.onTogglePower(binding),
        })}
        <div
          class="climate-stepper-hero"
          data-muted=${state.on ? 'false' : 'true'}
          role="group"
          aria-label="目标温度"
        >
          <button
            type="button"
            class="stepper-btn"
            aria-label="降低温度"
            ?disabled=${targetVal <= state.minTemp}
            @click=${() => adjustTemp(-step)}
          >
            ${renderControlIcon('mdi:minus', '−')}
          </button>
          <div class="climate-stepper-center">
            <span class="climate-target-value">${targetVal} ${tempUnit}</span>
            ${currentTempText ? html`<span class="climate-current-sub">${currentTempText}</span>` : nothing}
          </div>
          <button
            type="button"
            class="stepper-btn"
            aria-label="升高温度"
            ?disabled=${targetVal >= state.maxTemp}
            @click=${() => adjustTemp(step)}
          >
            ${renderControlIcon('mdi:plus', '+')}
          </button>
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
        ? html`<div class="insp-group insp-secondary">${renderPillRail('送风模式', modeOptions)}</div>`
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
          <div class="vinyl-disc" data-playing=${isPlaying ? 'true' : 'false'} aria-hidden="true">
            <span class="vinyl-label"></span>
            ${safeEntityPicture
              ? html`
                  <img
                    class="vinyl-art"
                    src=${safeEntityPicture}
                    alt=""
                    @error=${(ev: Event) => {
                      (ev.currentTarget as HTMLImageElement).hidden = true;
                    }}
                  />
                `
              : nothing}
            <span class="vinyl-spindle"></span>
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
        <h3 id="hakoniwa-inspector-title" class="inspector-title">${binding.name}</h3>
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
