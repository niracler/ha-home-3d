import { html, nothing, type TemplateResult } from 'lit';
import type {
  DeviceBindingConfig,
  QuickActionConfig,
} from '../schema/diorama.ts';
import {
  describeBindingState,
  type BindingState,
  type EntityStateMap,
} from '../state/entity-state.ts';
import {
  formatBindingStatus,
  formatHumidifierModeLabel,
  formatHvacModeLabel,
  formatPendingStatusLabel,
  formatRelativeChanged,
} from './format.ts';
import { isRenderableArtworkUrl, type MusicAssistantPlaylist } from './music-assistant.ts';

export type InspectedTarget = { kind: 'binding'; id: string };

export interface InspectorCallbacks {
  onClose: () => void;
  onTogglePower: (binding: DeviceBindingConfig) => void;
  onSliderInput: (
    entityId: string,
    domain: string,
    service: string,
    payload: Record<string, unknown>,
    optimisticPatch: { state?: string; attributes?: Record<string, unknown> },
    commit: boolean,
  ) => void;
  onInvokeService: (
    entityId: string,
    domain: string,
    service: string,
    payload: Record<string, unknown>,
    feedbackText: string,
    optimisticPatch?: { state?: string; attributes?: Record<string, unknown> },
  ) => void;
  onRunQuickAction: (binding: DeviceBindingConfig, action: QuickActionConfig) => void;
  onPlayPlaylist: (binding: DeviceBindingConfig, playlist: MusicAssistantPlaylist) => void;
}

export interface InspectorRenderContext {
  target: InspectedTarget | null;
  binding: DeviceBindingConfig | null;
  roomName?: string | null;
  pendingIntent?: 'turn_on' | 'turn_off' | 'update';
  states: EntityStateMap;
  readOnly: boolean;
  playlists: readonly MusicAssistantPlaylist[];
  playlistsLoading: boolean;
  playlistsError: string | null;
  callbacks: InspectorCallbacks;
}

const RGB_SWATCHES: ReadonlyArray<{ label: string; rgb: readonly [number, number, number]; hex: string }> = [
  { label: '暖白', rgb: [255, 224, 178], hex: '#ffe0b2' },
  { label: '琥珀', rgb: [255, 168, 92], hex: '#ffa85c' },
  { label: '珊瑚粉', rgb: [255, 146, 168], hex: '#ff92a8' },
  { label: '冰蓝', rgb: [122, 206, 255], hex: '#7aceff' },
  { label: '薰衣草紫', rgb: [184, 152, 255], hex: '#b898ff' },
];

const PLAYLIST_PALETTES: ReadonlyArray<readonly [string, string]> = [
  ['#3c4e66', '#6b86a8'],
  ['#5c4338', '#9c735a'],
  ['#3d5a4c', '#729c84'],
  ['#4e4266', '#8a76ad'],
  ['#614552', '#a8788d'],
  ['#46585c', '#7b999f'],
];

function computeSliderPct(value: number, min: number, max: number): number {
  if (max <= min) return 0;
  return Math.max(0, Math.min(100, ((value - min) / (max - min)) * 100));
}

function sliderStyle(value: number, min: number, max: number): string {
  const pct = computeSliderPct(value, min, max);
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

function renderNoteBlock(note: string | undefined): TemplateResult | typeof nothing {
  if (!note) return nothing;
  return html`<p class="inspector-note">${note}</p>`;
}

function renderPowerButton(
  binding: DeviceBindingConfig,
  on: boolean,
  tone: 'warm' | 'cool' | 'active',
  onClick: () => void,
): TemplateResult {
  return html`
    <button
      type="button"
      class="insp-power-btn"
      data-tone=${on ? tone : 'idle'}
      aria-pressed=${on ? 'true' : 'false'}
      aria-label=${`电源，${binding.name}`}
      @click=${onClick}
    >
      <svg class="power-icon" viewBox="0 0 16 16" aria-hidden="true">
        <path
          d="M8 2.2v4.6M5.1 4.2a4.8 4.8 0 1 0 5.8 0"
          fill="none"
          stroke="currentColor"
          stroke-width="1.65"
          stroke-linecap="round"
        />
      </svg>
      <span>电源</span>
    </button>
  `;
}

function renderLightControls(
  binding: DeviceBindingConfig,
  state: Extract<BindingState, { kind: 'light' }>,
  cb: InspectorCallbacks,
): TemplateResult {
  const brightness = state.on ? (state.brightnessPercent ?? 100) : 0;
  const kelvin = state.colorTempKelvin ?? Math.round((state.minColorTempKelvin + state.maxColorTempKelvin) / 2);

  const handleBrightness = (ev: Event, commit: boolean) => {
    const input = ev.currentTarget as HTMLInputElement;
    const pct = Math.max(1, Math.min(100, Number(input.value) || 1));
    cb.onSliderInput(
      binding.entity,
      'light',
      'turn_on',
      { entity_id: binding.entity, brightness_pct: pct },
      { state: 'on', attributes: { brightness: Math.round((pct / 100) * 255) } },
      commit,
    );
  };

  const handleColorTemp = (ev: Event, commit: boolean) => {
    const input = ev.currentTarget as HTMLInputElement;
    const nextK = Math.max(state.minColorTempKelvin, Math.min(state.maxColorTempKelvin, Number(input.value) || 3000));
    cb.onSliderInput(
      binding.entity,
      'light',
      'turn_on',
      { entity_id: binding.entity, color_temp_kelvin: nextK },
      { state: 'on', attributes: { color_temp_kelvin: nextK, rgb_color: null } },
      commit,
    );
  };

  return html`
    <div class="inspector-controls">
      <div class="inspector-row">
        ${renderPowerButton(binding, state.on, 'warm', () => cb.onTogglePower(binding))}

        ${state.supportsBrightness
          ? html`
              <label class="slider-field">
                <span class="slider-label-row">
                  <span>亮度</span>
                  <span class="slider-value">${state.on ? `${brightness}%` : '已关'}</span>
                </span>
                <input
                  type="range"
                  class="hakoniwa-slider"
                  data-variant="brightness"
                  min="1"
                  max="100"
                  step="1"
                  .value=${String(Math.max(1, brightness))}
                  style=${sliderStyle(Math.max(1, brightness), 1, 100)}
                  aria-label=${`${binding.name}亮度`}
                  aria-valuetext=${`${brightness}%`}
                  @input=${(ev: Event) => handleBrightness(ev, false)}
                  @change=${(ev: Event) => handleBrightness(ev, true)}
                />
              </label>
            `
          : nothing}
      </div>

      ${state.supportsColorTemp
        ? html`
            <label class="slider-field">
              <span class="slider-label-row">
                <span>色温</span>
                <span class="slider-value">${state.on ? `${kelvin} K` : '关'}</span>
              </span>
              <input
                type="range"
                class="hakoniwa-slider"
                data-variant="kelvin"
                min=${String(state.minColorTempKelvin)}
                max=${String(state.maxColorTempKelvin)}
                step="50"
                .value=${String(kelvin)}
                style=${sliderStyle(kelvin, state.minColorTempKelvin, state.maxColorTempKelvin)}
                aria-label=${`${binding.name}色温`}
                aria-valuetext=${state.on ? `${kelvin} 开尔文` : '已关'}
                @input=${(ev: Event) => handleColorTemp(ev, false)}
                @change=${(ev: Event) => handleColorTemp(ev, true)}
              />
            </label>
          `
        : nothing}

      ${state.supportsRgb
        ? html`
            <div class="swatch-row" role="group" aria-label="氛围色预设">
              ${RGB_SWATCHES.map(
                (swatch) => html`
                  <button
                    type="button"
                    class="rgb-swatch"
                    aria-label=${swatch.label}
                    aria-pressed=${rgbMatches(state.rgbColor, swatch.rgb) ? 'true' : 'false'}
                    style=${`--_swatch: ${swatch.hex}`}
                    @click=${() =>
                      cb.onInvokeService(
                        binding.entity,
                        'light',
                        'turn_on',
                        { entity_id: binding.entity, rgb_color: [...swatch.rgb] },
                        `${binding.name} · ${swatch.label}`,
                        { state: 'on', attributes: { rgb_color: [...swatch.rgb] } },
                      )}
                  ></button>
                `,
              )}
            </div>
          `
        : nothing}
    </div>
  `;
}

function renderClimateControls(
  binding: DeviceBindingConfig,
  state: Extract<BindingState, { kind: 'climate' }>,
  cb: InspectorCallbacks,
): TemplateResult {
  const targetVal = state.targetTemperature?.value ?? 25;
  const tempUnit = state.targetTemperature?.unit ?? state.currentTemperature?.unit ?? '°C';
  const step = Math.max(0.5, state.tempStep || 1);
  const modes = state.hvacModes.filter((m) => m !== 'off');

  const adjustTemp = (delta: number) => {
    const next = Math.max(state.minTemp, Math.min(state.maxTemp, Math.round((targetVal + delta) * 10) / 10));
    cb.onInvokeService(
      binding.entity,
      'climate',
      'set_temperature',
      { entity_id: binding.entity, temperature: next },
      `${binding.name} · 设定 ${next} ${tempUnit}`,
      { attributes: { temperature: next } },
    );
  };

  return html`
    <div class="inspector-controls">
      <div class="inspector-row">
        ${renderPowerButton(
          binding,
          state.on,
          state.hvacAction === 'heating' ? 'warm' : 'cool',
          () => cb.onTogglePower(binding),
        )}

        <div class="temp-stepper" role="group" aria-label="目标温度">
          <button
            type="button"
            class="stepper-btn"
            aria-label="降低温度"
            ?disabled=${targetVal <= state.minTemp}
            @click=${() => adjustTemp(-step)}
          >
            −
          </button>
          <span class="stepper-value">${targetVal} ${tempUnit}</span>
          <button
            type="button"
            class="stepper-btn"
            aria-label="升高温度"
            ?disabled=${targetVal >= state.maxTemp}
            @click=${() => adjustTemp(step)}
          >
            +
          </button>
        </div>
      </div>

      ${modes.length > 0
        ? html`
            <div class="pill-rail" role="group" aria-label="运行模式">
              ${modes.map(
                (mode) => html`
                  <button
                    type="button"
                    class="insp-pill"
                    aria-pressed=${state.on && state.hvacMode === mode ? 'true' : 'false'}
                    @click=${() =>
                      cb.onInvokeService(
                        binding.entity,
                        'climate',
                        'set_hvac_mode',
                        { entity_id: binding.entity, hvac_mode: mode },
                        `${binding.name} · ${formatHvacModeLabel(mode)}`,
                        { state: mode },
                      )}
                  >
                    ${formatHvacModeLabel(mode)}
                  </button>
                `,
              )}
            </div>
          `
        : nothing}

      ${state.fanModes.length > 0
        ? html`
            <div class="pill-rail" role="group" aria-label="风速档位">
              <span class="rail-label" aria-hidden="true">风速</span>
              ${state.fanModes.map(
                (fanMode) => html`
                  <button
                    type="button"
                    class="insp-pill"
                    aria-pressed=${state.fanMode === fanMode ? 'true' : 'false'}
                    @click=${() =>
                      cb.onInvokeService(
                        binding.entity,
                        'climate',
                        'set_fan_mode',
                        { entity_id: binding.entity, fan_mode: fanMode },
                        `${binding.name} · 风速 ${fanMode}`,
                        { attributes: { fan_mode: fanMode } },
                      )}
                  >
                    ${fanMode}
                  </button>
                `,
              )}
            </div>
          `
        : nothing}
    </div>
  `;
}

function renderFanControls(
  binding: DeviceBindingConfig,
  state: Extract<BindingState, { kind: 'fan' }>,
  cb: InspectorCallbacks,
): TemplateResult {
  const pct = state.on ? (state.percentage ?? 50) : 0;

  const handleSpeed = (ev: Event, commit: boolean) => {
    const input = ev.currentTarget as HTMLInputElement;
    const nextPct = Math.max(1, Math.min(100, Number(input.value) || 1));
    cb.onSliderInput(
      binding.entity,
      'fan',
      'set_percentage',
      { entity_id: binding.entity, percentage: nextPct },
      { state: 'on', attributes: { percentage: nextPct } },
      commit,
    );
  };

  return html`
    <div class="inspector-controls">
      <div class="inspector-row">
        ${renderPowerButton(binding, state.on, 'active', () => cb.onTogglePower(binding))}

        <label class="slider-field">
          <span class="slider-label-row">
            <span>风速</span>
            <span class="slider-value">${state.on ? `${pct}%` : '已关'}</span>
          </span>
          <input
            type="range"
            class="hakoniwa-slider"
            min="1"
            max="100"
            step="1"
            .value=${String(Math.max(1, pct))}
            style=${sliderStyle(Math.max(1, pct), 1, 100)}
            aria-label=${`${binding.name}风速`}
            aria-valuetext=${`${pct}%`}
            @input=${(ev: Event) => handleSpeed(ev, false)}
            @change=${(ev: Event) => handleSpeed(ev, true)}
          />
        </label>
      </div>

      ${state.presetModes.length > 0 || state.supportsOscillate
        ? html`
            <div class="pill-rail" role="group" aria-label="送风模式">
              ${state.presetModes.map(
                (preset) => html`
                  <button
                    type="button"
                    class="insp-pill"
                    aria-pressed=${state.presetMode === preset ? 'true' : 'false'}
                    @click=${() =>
                      cb.onInvokeService(
                        binding.entity,
                        'fan',
                        'set_preset_mode',
                        { entity_id: binding.entity, preset_mode: preset },
                        `${binding.name} · ${preset}`,
                        { state: 'on', attributes: { preset_mode: preset } },
                      )}
                  >
                    ${preset}
                  </button>
                `,
              )}
              ${state.supportsOscillate
                ? html`
                    <button
                      type="button"
                      class="insp-pill"
                      aria-pressed=${state.oscillating ? 'true' : 'false'}
                      @click=${() => {
                        const nextOsc = !state.oscillating;
                        cb.onInvokeService(
                          binding.entity,
                          'fan',
                          'oscillate',
                          { entity_id: binding.entity, oscillating: nextOsc },
                          `${binding.name} · ${nextOsc ? '开启摇头' : '关闭摇头'}`,
                          { attributes: { oscillating: nextOsc } },
                        );
                      }}
                    >
                      摇头
                    </button>
                  `
                : nothing}
            </div>
          `
        : nothing}
    </div>
  `;
}

function renderHumidifierControls(
  binding: DeviceBindingConfig,
  state: Extract<BindingState, { kind: 'humidifier' }>,
  cb: InspectorCallbacks,
): TemplateResult {
  const targetH = state.targetHumidity ?? Math.round((state.minHumidity + state.maxHumidity) / 2);

  const handleHumidity = (ev: Event, commit: boolean) => {
    const input = ev.currentTarget as HTMLInputElement;
    const nextH = Math.max(state.minHumidity, Math.min(state.maxHumidity, Number(input.value) || 50));
    cb.onSliderInput(
      binding.entity,
      'humidifier',
      'set_humidity',
      { entity_id: binding.entity, humidity: nextH },
      { state: 'on', attributes: { humidity: nextH } },
      commit,
    );
  };

  return html`
    <div class="inspector-controls">
      <div class="inspector-row">
        ${renderPowerButton(binding, state.on, 'cool', () => cb.onTogglePower(binding))}

        <label class="slider-field">
          <span class="slider-label-row">
            <span>目标湿度</span>
            <span class="slider-value">
              ${targetH}%${state.currentHumidity !== null ? ` · 当前 ${state.currentHumidity}%` : ''}
            </span>
          </span>
          <input
            type="range"
            class="hakoniwa-slider"
            min=${String(state.minHumidity)}
            max=${String(state.maxHumidity)}
            step="1"
            .value=${String(targetH)}
            style=${sliderStyle(targetH, state.minHumidity, state.maxHumidity)}
            aria-label=${`${binding.name}目标湿度`}
            aria-valuetext=${`目标湿度 ${targetH}%`}
            @input=${(ev: Event) => handleHumidity(ev, false)}
            @change=${(ev: Event) => handleHumidity(ev, true)}
          />
        </label>
      </div>

      ${state.availableModes.length > 0
        ? html`
            <div class="pill-rail" role="group" aria-label="运行模式">
              ${state.availableModes.map(
                (mode) => html`
                  <button
                    type="button"
                    class="insp-pill"
                    aria-pressed=${state.mode === mode ? 'true' : 'false'}
                    @click=${() =>
                      cb.onInvokeService(
                        binding.entity,
                        'humidifier',
                        'set_mode',
                        { entity_id: binding.entity, mode },
                        `${binding.name} · ${formatHumidifierModeLabel(mode)}`,
                        { state: 'on', attributes: { mode } },
                      )}
                  >
                    ${formatHumidifierModeLabel(mode)}
                  </button>
                `,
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
  cb: InspectorCallbacks,
): TemplateResult {
  const companionEntityId = binding.companion_light;
  const companionBinding: DeviceBindingConfig | null = companionEntityId
    ? { id: `${binding.id}:light`, object: binding.object, entity: companionEntityId, name: `${binding.name}氛围灯` }
    : null;
  const companionState = companionBinding ? describeBindingState(companionBinding, states) : null;

  return html`
    <div class="inspector-controls">
      <div class="inspector-row">
        ${renderPowerButton(binding, state.on, 'active', () => cb.onTogglePower(binding))}

        ${companionState && companionState.kind === 'light' && companionEntityId
          ? html`
              <button
                type="button"
                class="insp-pill"
                aria-pressed=${companionState.on ? 'true' : 'false'}
                @click=${() =>
                  cb.onInvokeService(
                    companionEntityId,
                    'light',
                    companionState.on ? 'turn_off' : 'turn_on',
                    { entity_id: companionEntityId },
                    `${binding.name}氛围灯 · ${companionState.on ? '已关' : '已开'}`,
                    { state: companionState.on ? 'off' : 'on' },
                  )}
              >
                氛围灯 · ${companionState.on ? '开' : '关'}
              </button>
            `
          : nothing}
      </div>

      ${companionState && companionState.kind === 'light' && companionState.supportsRgb && companionEntityId
        ? html`
            <div class="swatch-row" role="group" aria-label="氛围灯色彩">
              ${RGB_SWATCHES.map(
                (swatch) => html`
                  <button
                    type="button"
                    class="rgb-swatch"
                    aria-label=${swatch.label}
                    aria-pressed=${rgbMatches(companionState.rgbColor, swatch.rgb) ? 'true' : 'false'}
                    style=${`--_swatch: ${swatch.hex}`}
                    @click=${() =>
                      cb.onInvokeService(
                        companionEntityId,
                        'light',
                        'turn_on',
                        { entity_id: companionEntityId, rgb_color: [...swatch.rgb] },
                        `${binding.name}氛围灯 · ${swatch.label}`,
                        { state: 'on', attributes: { rgb_color: [...swatch.rgb] } },
                      )}
                  ></button>
                `,
              )}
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
  const position = state.position;
  const handlePosition = (ev: Event, commit: boolean) => {
    const input = ev.currentTarget as HTMLInputElement;
    const nextPos = Math.max(0, Math.min(100, Number(input.value) || 0));
    cb.onSliderInput(
      binding.entity,
      'cover',
      'set_cover_position',
      { entity_id: binding.entity, position: nextPos },
      { state: nextPos > 0 ? 'open' : 'closed', attributes: { current_position: nextPos } },
      commit,
    );
  };

  return html`
    <div class="inspector-controls">
      <div class="pill-rail" role="group" aria-label="窗帘控制">
        <button
          type="button"
          class="insp-pill"
          aria-pressed=${state.coverState === 'open' || state.coverState === 'opening' ? 'true' : 'false'}
          @click=${() =>
            cb.onInvokeService(
              binding.entity,
              'cover',
              'open_cover',
              { entity_id: binding.entity },
              `${binding.name} · 正在打开`,
              { state: 'opening' },
            )}
        >
          打开
        </button>
        <button
          type="button"
          class="insp-pill"
          @click=${() =>
            cb.onInvokeService(
              binding.entity,
              'cover',
              'stop_cover',
              { entity_id: binding.entity },
              `${binding.name} · 已停止`,
            )}
        >
          停止
        </button>
        <button
          type="button"
          class="insp-pill"
          aria-pressed=${state.coverState === 'closed' || state.coverState === 'closing' ? 'true' : 'false'}
          @click=${() =>
            cb.onInvokeService(
              binding.entity,
              'cover',
              'close_cover',
              { entity_id: binding.entity },
              `${binding.name} · 正在关闭`,
              { state: 'closing' },
            )}
        >
          关闭
        </button>
      </div>

      ${position !== null
        ? html`
            <label class="slider-field">
              <span class="slider-label-row">
                <span>开合度</span>
                <span class="slider-value">${position}%</span>
              </span>
              <input
                type="range"
                class="hakoniwa-slider"
                min="0"
                max="100"
                step="1"
                .value=${String(position)}
                style=${sliderStyle(position, 0, 100)}
                aria-label=${`${binding.name}开合度`}
                aria-valuetext=${`开合度 ${position}%`}
                @input=${(ev: Event) => handlePosition(ev, false)}
                @change=${(ev: Event) => handlePosition(ev, true)}
              />
            </label>
          `
        : nothing}
    </div>
  `;
}

function renderVacuumControls(
  binding: DeviceBindingConfig,
  state: Extract<BindingState, { kind: 'vacuum' }>,
  cb: InspectorCallbacks,
): TemplateResult {
  const actions = binding.quick_actions ?? [
    { label: '开始清扫', service: 'vacuum.start', entity_id: binding.entity },
    { label: '返回基站', service: 'vacuum.return_to_base', entity_id: binding.entity },
  ];

  return html`
    <div class="inspector-controls">
      <div class="pill-rail" role="group" aria-label="清扫快捷指令">
        ${state.batteryPercent !== null
          ? html`<span class="telemetry-chip">电量 ${state.batteryPercent}%</span>`
          : nothing}
        ${actions.map(
          (qa) => html`
            <button
              type="button"
              class="insp-pill"
              @click=${() => cb.onRunQuickAction(binding, qa)}
            >
              ${qa.label}
            </button>
          `,
        )}
      </div>
    </div>
  `;
}

function renderMediaControls(
  binding: DeviceBindingConfig,
  state: Extract<BindingState, { kind: 'media_player' }>,
  states: EntityStateMap,
  playlists: readonly MusicAssistantPlaylist[],
  playlistsLoading: boolean,
  playlistsError: string | null,
  cb: InspectorCallbacks,
): TemplateResult {
  const maConfig = binding.music_assistant;
  if (maConfig) {
    const maEntityId = maConfig.player_entity;
    const maBinding: DeviceBindingConfig | null = maEntityId
      ? { id: `${binding.id}:ma`, object: binding.object, entity: maEntityId, name: binding.name }
      : null;
    const maState = maBinding ? describeBindingState(maBinding, states) : null;
    const useMaPlayer =
      maState?.kind === 'media_player' &&
      (maState.playbackState === 'playing' ||
        maState.playbackState === 'paused' ||
        state.playbackState === 'off' ||
        state.playbackState === 'standby' ||
        state.playbackState === 'idle');
    const activePlayerState = useMaPlayer && maState?.kind === 'media_player' ? maState : state;
    const activeEntityId = useMaPlayer && maEntityId ? maEntityId : binding.entity;
    const isPlaying =
      activePlayerState.playbackState === 'playing' || activePlayerState.playbackState === 'buffering';
    const volume = activePlayerState.volumePercent ?? 45;
    const safeEntityPicture = isRenderableArtworkUrl(activePlayerState.entityPicture)
      ? activePlayerState.entityPicture
      : null;

    const handleVolume = (ev: Event, commit: boolean) => {
      const input = ev.currentTarget as HTMLInputElement;
      const pct = Math.max(0, Math.min(100, Number(input.value) || 0));
      cb.onSliderInput(
        activeEntityId,
        'media_player',
        'volume_set',
        { entity_id: activeEntityId, volume_level: Number((pct / 100).toFixed(2)) },
        { attributes: { volume_level: pct / 100 } },
        commit,
      );
    };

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
            <div class="turntable-title">
              ${activePlayerState.mediaTitle ?? '待机 · 点下方封面播放'}
            </div>
            <div class="turntable-artist">
              ${activePlayerState.mediaArtist ?? 'Music Assistant'}
            </div>
          </div>

          <div class="transport-group" role="group" aria-label="播放控制">
            <button
              type="button"
              class="transport-btn"
              aria-label="上一首"
              @click=${() =>
                cb.onInvokeService(
                  activeEntityId,
                  'media_player',
                  'media_previous_track',
                  { entity_id: activeEntityId },
                  `${binding.name} · 上一首`,
                )}
            >
              ⏮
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
                  `${binding.name} · ${isPlaying ? '已暂停' : '开始播放'}`,
                  { state: isPlaying ? 'paused' : 'playing' },
                )}
            >
              ${isPlaying ? '⏸' : '▶'}
            </button>
            <button
              type="button"
              class="transport-btn"
              aria-label="下一首"
              @click=${() =>
                cb.onInvokeService(
                  activeEntityId,
                  'media_player',
                  'media_next_track',
                  { entity_id: activeEntityId },
                  `${binding.name} · 下一首`,
                )}
            >
              ⏭
            </button>
          </div>
        </div>

        <label class="slider-field slider-compact">
          <span class="slider-label-row">
            <span>音量</span>
            <span class="slider-value">${volume}%</span>
          </span>
          <input
            type="range"
            class="hakoniwa-slider"
            min="0"
            max="100"
            step="2"
            .value=${String(volume)}
            style=${sliderStyle(volume, 0, 100)}
            aria-label=${`${binding.name}音量`}
            aria-valuetext=${`音量 ${volume}%`}
            @input=${(ev: Event) => handleVolume(ev, false)}
            @change=${(ev: Event) => handleVolume(ev, true)}
          />
        </label>

        ${playlistsLoading
          ? html`<div class="playlist-status">正在加载歌单…</div>`
          : playlistsError
            ? html`<div class="playlist-status">${playlistsError}</div>`
            : playlists.length > 0
              ? html`
                  <div class="cover-wall" role="list" aria-label="Music Assistant 歌单">
                    ${playlists.map((pl, idx) => {
                      const [c1, c2] = PLAYLIST_PALETTES[idx % PLAYLIST_PALETTES.length]!;
                      return html`
                        <button
                          type="button"
                          class="cover-tile"
                          role="listitem"
                          title=${pl.name}
                          @click=${() => cb.onPlayPlaylist(binding, pl)}
                        >
                          <span
                            class="cover-art"
                            style=${`--_cover-a: ${c1}; --_cover-b: ${c2}`}
                          >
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
              : nothing}
      </div>
    `;
  }

  const isPlaying = state.playbackState === 'playing' || state.playbackState === 'buffering';
  return html`
    <div class="inspector-controls">
      <div class="inspector-row">
        ${renderPowerButton(binding, state.on, 'active', () =>
          cb.onInvokeService(
            binding.entity,
            'media_player',
            state.on ? 'turn_off' : 'turn_on',
            { entity_id: binding.entity },
            `${binding.name} · ${state.on ? '已休眠' : '已唤醒'}`,
            { state: state.on ? 'standby' : 'idle' },
          ),
        )}

        <button
          type="button"
          class="insp-pill"
          @click=${() =>
            cb.onInvokeService(
              binding.entity,
              'media_player',
              'media_play_pause',
              { entity_id: binding.entity },
              `${binding.name} · ${isPlaying ? '暂停' : '播放'}`,
              { state: isPlaying ? 'paused' : 'playing' },
            )}
        >
          ${isPlaying ? '⏸ 暂停' : '▶ 播放 / 暂停'}
        </button>

        ${state.source ? html`<span class="telemetry-chip">${state.source}</span>` : nothing}
      </div>

      ${state.sourceList.length > 0
        ? html`
            <div class="pill-rail" role="group" aria-label="切换应用">
              ${state.sourceList.slice(0, 12).map(
                (src) => html`
                  <button
                    type="button"
                    class="insp-pill"
                    aria-pressed=${state.source === src ? 'true' : 'false'}
                    @click=${() =>
                      cb.onInvokeService(
                        binding.entity,
                        'media_player',
                        'select_source',
                        { entity_id: binding.entity, source: src },
                        `${binding.name} · 切换至 ${src}`,
                        { state: 'idle', attributes: { source: src } },
                      )}
                  >
                    ${src}
                  </button>
                `,
              )}
            </div>
          `
        : nothing}
    </div>
  `;
}

/**
 * Renders the minimalist `heyanpo.com`-aligned Inspector Sheet for IoT Device Bindings:
 * title + live status + close button, compact domain controls, and soft breathing personal note
 * with zero redundant subtitles, category pills, focus crosshair, or HA more-info clutter.
 */
export function renderInspectorSheet(ctx: InspectorRenderContext): TemplateResult {
  const {
    target,
    binding,
    roomName,
    pendingIntent,
    states,
    readOnly,
    playlists,
    playlistsLoading,
    playlistsError,
    callbacks,
  } = ctx;
  const open = Boolean(target && binding);

  if (!open || !target || !binding) {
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
  let headerState = state;
  if (
    state.kind === 'media_player' &&
    binding.music_assistant?.player_entity &&
    (state.playbackState === 'off' || state.playbackState === 'standby' || state.playbackState === 'idle')
  ) {
    const maPlayerState = describeBindingState(
      { id: `${binding.id}:ma`, object: binding.object, entity: binding.music_assistant.player_entity, name: binding.name },
      states,
    );
    if (maPlayerState.kind === 'media_player' && maPlayerState.availability === 'available') {
      headerState = maPlayerState;
    }
  }
  const formatted = formatBindingStatus(headerState);
  const rawEntity = states[binding.entity];
  const relativeChanged = formatRelativeChanged(rawEntity?.last_changed);

  let controls: TemplateResult | typeof nothing = nothing;
  if (!readOnly && state.availability === 'available') {
    switch (state.kind) {
      case 'light':
        controls = renderLightControls(binding, state, callbacks);
        break;
      case 'climate':
        controls = renderClimateControls(binding, state, callbacks);
        break;
      case 'fan':
        controls = renderFanControls(binding, state, callbacks);
        break;
      case 'humidifier':
        controls = renderHumidifierControls(binding, state, callbacks);
        break;
      case 'switch':
        controls = renderSwitchControls(binding, state, states, callbacks);
        break;
      case 'vacuum':
        controls = renderVacuumControls(binding, state, callbacks);
        break;
      case 'cover':
        controls = renderCoverControls(binding, state, callbacks);
        break;
      case 'media_player':
        controls = renderMediaControls(
          binding,
          state,
          states,
          playlists,
          playlistsLoading,
          playlistsError,
          callbacks,
        );
        break;
      case 'sensor':
      case 'binary_sensor':
      case 'generic':
        controls = html`
          <div class="inspector-row">
            <span class="telemetry-chip">${formatted.label}</span>
            ${formatted.detail ? html`<span class="telemetry-chip">${formatted.detail}</span>` : nothing}
            ${relativeChanged ? html`<span class="telemetry-chip">${relativeChanged}</span>` : nothing}
          </div>
        `;
        break;
      default:
        break;
    }
  } else if (formatted.detail) {
    controls = html`<div class="inspector-row"><span class="telemetry-chip">${formatted.detail}</span></div>`;
  }

  const showSharedQuickActions =
    !readOnly &&
    state.kind !== 'vacuum' &&
    Boolean(binding.quick_actions && binding.quick_actions.length > 0);

  return html`
    <section
      class="inspector-sheet"
      part="inspector"
      role="region"
      aria-labelledby="hakoniwa-inspector-title"
      data-open="true"
    >
      <div class="inspector-header">
        <div class="inspector-title-row">
          <span class="status-dot" data-tone=${formatted.tone} aria-hidden="true"></span>
          ${roomName ? html`<span class="inspector-room-tag">${roomName}</span>` : nothing}
          <h3 id="hakoniwa-inspector-title" class="inspector-title">${binding.name}</h3>
          <span class="inspector-state-pill" data-pending=${pendingIntent ? 'true' : 'false'}>
            ${pendingIntent ? formatPendingStatusLabel(pendingIntent) : formatted.label}
          </span>
          ${!pendingIntent && formatted.detail && state.kind !== 'sensor' && state.kind !== 'binary_sensor'
            ? html`<span class="inspector-detail-inline">${formatted.detail}</span>`
            : nothing}
        </div>
        <button
          type="button"
          class="inspector-icon-btn"
          aria-label="关闭控制条"
          @click=${callbacks.onClose}
        >
          ×
        </button>
      </div>

      <div class="inspector-body">
        ${controls}
        ${showSharedQuickActions && binding.quick_actions
          ? html`
              <div class="pill-rail" role="group" aria-label="快捷指令">
                ${binding.quick_actions.map(
                  (qa) => html`
                    <button
                      type="button"
                      class="insp-pill"
                      @click=${() => callbacks.onRunQuickAction(binding, qa)}
                    >
                      ${qa.label}
                    </button>
                  `,
                )}
              </div>
            `
          : nothing}
        ${renderNoteBlock(binding.note)}
      </div>
    </section>
  `;
}
