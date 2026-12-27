import { Home3DCard, isSafeUrl, normalizeSnapshotStates } from './index';
import { DEMO_CONFIG } from './demo-layout';
import type { HassEntity, Home3DCardConfig } from './types';

export type RawEmbedStates = Record<
  string,
  HassEntity | { state: string | number; attributes?: Record<string, unknown> } | string | number | boolean
>;

export interface MountHome3DViewerOptions {
  config?: Home3DCardConfig;
  configUrl?: string;
  snapshotUrl?: string;
  pollIntervalMs?: number;
  showDrawer?: boolean;
  themeMode?: 'auto' | 'day' | 'night';
  defaultMode?: '3d' | '2d';
  showTimeScrubber?: boolean;
  allowSandbox?: boolean;
  /** Controls non-scroll-hijacking overlay: 'auto' (active on scrollable host pages), 'always', or 'never'. */
  interactionGate?: 'auto' | 'always' | 'never';
}

/** Generic, privacy-safe demo states used by standalone embed preview when no external snapshot is supplied. */
export const DEMO_EMBED_STATES: Record<string, HassEntity> = {
  'person.demo': { entity_id: 'person.demo', state: 'home', attributes: {} },
  'sun.sun': {
    entity_id: 'sun.sun',
    state: 'above_horizon',
    attributes: { elevation: 38, azimuth: 205 },
  },
  'weather.demo_home': {
    entity_id: 'weather.demo_home',
    state: 'partlycloudy',
    attributes: { temperature: 18.5 },
  },
  'sensor.demo_living_temp': {
    entity_id: 'sensor.demo_living_temp',
    state: '22.6',
    attributes: { unit_of_measurement: '°C' },
  },
  'sensor.demo_living_humidity': {
    entity_id: 'sensor.demo_living_humidity',
    state: '51',
    attributes: { unit_of_measurement: '%' },
  },
  'sensor.demo_bedroom_temp': {
    entity_id: 'sensor.demo_bedroom_temp',
    state: '21.9',
    attributes: { unit_of_measurement: '°C' },
  },
  'sensor.demo_bedroom_humidity': {
    entity_id: 'sensor.demo_bedroom_humidity',
    state: '54',
    attributes: { unit_of_measurement: '%' },
  },
  'light.demo_bedside_lamp': {
    entity_id: 'light.demo_bedside_lamp',
    state: 'on',
    attributes: { brightness: 225 },
  },
  'light.demo_desk_lamp': {
    entity_id: 'light.demo_desk_lamp',
    state: 'on',
    attributes: { brightness: 200 },
  },
  'switch.demo_pc': { entity_id: 'switch.demo_pc', state: 'on', attributes: {} },
  'media_player.demo_tv': { entity_id: 'media_player.demo_tv', state: 'playing', attributes: {} },
  'climate.demo_bedroom_ac': {
    entity_id: 'climate.demo_bedroom_ac',
    state: 'cool',
    attributes: { temperature: 25, hvac_action: 'cooling' },
  },
  'fan.demo_purifier': {
    entity_id: 'fan.demo_purifier',
    state: 'on',
    attributes: { percentage: 45 },
  },
  'binary_sensor.demo_front_door': {
    entity_id: 'binary_sensor.demo_front_door',
    state: 'off',
    attributes: {},
  },
};

function parseBoolAttr(val: string | null): boolean | undefined {
  if (val === null) return undefined;
  const v = val.trim().toLowerCase();
  if (v === 'false' || v === '0' || v === 'no') return false;
  if (v === 'true' || v === '1' || v === 'yes' || v === '') return true;
  return undefined;
}

/**
 * Standalone Read-Only `<home-3d-viewer>` custom element designed for blogs (`<iframe>` or inline embed).
 * Permanently locks `forceReadonly = true` (immune to invalid/empty config fallbacks) and protects blog
 * scrolling with an optional click-to-interact gate!
 */
export class Home3DViewerElement extends HTMLElement {
  static observedAttributes = [
    'config-url',
    'snapshot-url',
    'poll-interval-ms',
    'poll-interval',
    'theme',
    'mode',
    'drawer',
    'show-drawer',
    'time-scrubber',
    'allow-sandbox',
    'interaction-gate',
  ];

  private readonly card: Home3DCard;
  private readonly errorOverlay: HTMLDivElement;
  private readonly gateOverlay: HTMLDivElement;
  private readonly exitGateBtn: HTMLButtonElement;
  private initialized = false;
  private activeConfig: Home3DCardConfig | null = null;
  private staticStates: unknown = null;
  private configAbort: AbortController | null = null;
  private configLoadSeq = 0;
  private pendingConfigUrl: string | null = null;
  private interruptedConfigUrl: string | null = null;
  private gateActive = false;

  constructor() {
    super();
    const shadow = this.attachShadow({ mode: 'open' });
    const style = document.createElement('style');
    style.textContent = `
      :host {
        display: block;
        width: 100%;
        height: 100%;
        min-height: 360px;
        position: relative;
        overflow: hidden;
        font-family: -apple-system, BlinkMacSystemFont, "SF Pro Text", "PingFang SC", "Segoe UI", sans-serif;
      }
      home-3d-card {
        display: block;
        width: 100%;
        height: 100%;
        min-height: inherit;
      }
      .viewer-overlay {
        position: absolute;
        inset: 0;
        z-index: 30;
        display: none;
        align-items: center;
        justify-content: center;
        padding: 20px;
        background: rgba(243, 242, 238, 0.72);
        backdrop-filter: blur(8px);
        -webkit-backdrop-filter: blur(8px);
      }
      .viewer-overlay.show {
        display: flex;
      }
      .viewer-card {
        max-width: 340px;
        background: rgba(252, 250, 246, 0.96);
        color: #221f1c;
        border: 1px solid rgba(34, 31, 28, 0.14);
        border-radius: 16px;
        padding: 16px 18px;
        box-shadow: 0 12px 34px rgba(24, 20, 16, 0.16);
        text-align: center;
      }
      .viewer-card h2 {
        margin: 0 0 6px;
        font-size: 15px;
      }
      .viewer-card p {
        margin: 0 0 12px;
        font-size: 12.5px;
        line-height: 1.5;
        color: rgba(34, 31, 28, 0.72);
      }
      .viewer-actions {
        display: flex;
        gap: 8px;
        justify-content: center;
      }
      .v-btn {
        appearance: none;
        border: 1px solid rgba(34, 31, 28, 0.16);
        background: #fff;
        color: #221f1c;
        min-height: 44px;
        padding: 8px 14px;
        border-radius: 10px;
        font-size: 13px;
        font-weight: 600;
        cursor: pointer;
      }
      .v-btn.primary {
        background: #b54d22;
        border-color: #b54d22;
        color: #fff;
      }
      .gate-overlay {
        position: absolute;
        inset: 0;
        z-index: 26;
        display: none;
        align-items: flex-end;
        justify-content: center;
        padding-bottom: 74px;
        pointer-events: auto;
        touch-action: pan-y;
        background: linear-gradient(180deg, transparent 58%, rgba(24, 20, 16, 0.12) 100%);
      }
      .gate-overlay.show {
        display: flex;
      }
      .gate-btn {
        appearance: none;
        border: 1px solid rgba(34, 31, 28, 0.16);
        background: rgba(252, 250, 246, 0.94);
        color: #221f1c;
        min-height: 44px;
        padding: 9px 18px;
        border-radius: 999px;
        font-size: 13px;
        font-weight: 650;
        box-shadow: 0 8px 26px rgba(24, 20, 16, 0.18);
        cursor: pointer;
      }
      .exit-gate-btn {
        position: absolute;
        top: 16px;
        left: 50%;
        transform: translateX(-50%);
        z-index: 26;
        display: none;
        appearance: none;
        border: 1px solid rgba(34, 31, 28, 0.18);
        background: rgba(252, 250, 246, 0.92);
        color: #221f1c;
        min-height: 44px;
        padding: 8px 14px;
        border-radius: 999px;
        font-size: 12.5px;
        font-weight: 600;
        box-shadow: 0 6px 20px rgba(24, 20, 16, 0.15);
        cursor: pointer;
      }
      .exit-gate-btn.show {
        display: inline-flex;
        align-items: center;
      }
    `;

    this.card = document.createElement('home-3d-card') as Home3DCard;
    // P0-8: Immutable instance-level readonly lock — cannot be bypassed by empty/invalid configs!
    this.card.setForceReadonly(true);

    this.errorOverlay = document.createElement('div');
    this.errorOverlay.className = 'viewer-overlay';
    this.errorOverlay.setAttribute('role', 'alert');

    this.gateOverlay = document.createElement('div');
    this.gateOverlay.className = 'gate-overlay';
    const activateBtn = document.createElement('button');
    activateBtn.type = 'button';
    activateBtn.className = 'gate-btn';
    activateBtn.textContent = '点击开始 3D 交互';
    activateBtn.addEventListener('click', () => this.unlockInteraction());
    this.gateOverlay.appendChild(activateBtn);

    this.exitGateBtn = document.createElement('button');
    this.exitGateBtn.type = 'button';
    this.exitGateBtn.className = 'exit-gate-btn';
    this.exitGateBtn.textContent = '退出 3D 交互（恢复页面滚动）';
    this.exitGateBtn.addEventListener('click', () => this.lockInteraction());

    shadow.append(style, this.card, this.gateOverlay, this.exitGateBtn, this.errorOverlay);
  }

  connectedCallback(): void {
    if (this.initialized) {
      if (this.interruptedConfigUrl) {
        const resumeUrl = this.interruptedConfigUrl;
        this.interruptedConfigUrl = null;
        void this.loadFromConfigUrl(resumeUrl);
      }
      return;
    }
    this.initialized = true;
    this.syncInteractionGate();
    void this.bootstrap();
  }

  disconnectedCallback(): void {
    if (this.configAbort) {
      if (this.pendingConfigUrl) {
        this.interruptedConfigUrl = this.pendingConfigUrl;
      }
      this.cancelPendingConfigLoad();
      if (!this.activeConfig) {
        this.initialized = false;
      }
    }
  }

  attributeChangedCallback(name: string, oldVal: string | null, newVal: string | null): void {
    if (!this.initialized || oldVal === newVal) return;
    if (name === 'config-url') {
      if (!this.isConnected) {
        this.cancelPendingConfigLoad();
        this.interruptedConfigUrl = newVal;
        return;
      }
      this.interruptedConfigUrl = null;
      void this.loadFromConfigUrl(newVal);
      return;
    }
    if (name === 'interaction-gate') {
      this.syncInteractionGate();
      return;
    }
    if (this.activeConfig) {
      this.applyReadOnlyConfig(this.activeConfig);
    }
  }

  private shouldUseInteractionGate(): boolean {
    const mode = (this.getAttribute('interaction-gate') ?? 'auto').toLowerCase();
    if (mode === 'always') return true;
    if (mode === 'never') return false;
    // In 'auto' mode, protect vertical scrolling when embedded inline inside a scrollable article page
    const docScrollable =
      document.documentElement.scrollHeight > window.innerHeight + 60 ||
      document.body.scrollHeight > window.innerHeight + 60;
    return docScrollable;
  }

  private syncInteractionGate(): void {
    if (this.shouldUseInteractionGate()) {
      this.lockInteraction();
    } else {
      this.gateActive = false;
      this.gateOverlay.classList.remove('show');
      this.exitGateBtn.classList.remove('show');
      this.card.setInteractive(true);
    }
  }

  private lockInteraction(): void {
    this.gateActive = true;
    this.card.setInteractive(false);
    this.gateOverlay.classList.add('show');
    this.exitGateBtn.classList.remove('show');
  }

  private unlockInteraction(): void {
    this.gateActive = false;
    this.card.setInteractive(true);
    this.gateOverlay.classList.remove('show');
    if (this.shouldUseInteractionGate()) {
      this.exitGateBtn.classList.add('show');
    }
  }

  private cancelPendingConfigLoad(): void {
    this.configLoadSeq++;
    this.pendingConfigUrl = null;
    if (this.configAbort) {
      this.configAbort.abort();
      this.configAbort = null;
    }
  }

  setConfig(config: Home3DCardConfig, states?: RawEmbedStates | Record<string, unknown>): void {
    this.interruptedConfigUrl = null;
    this.cancelPendingConfigLoad();
    this.hideError();
    this.activeConfig = config;
    if (states) {
      this.staticStates = states;
    }
    this.applyReadOnlyConfig(config);
    if (this.staticStates) {
      this.card.setStaticStates(this.staticStates);
    }
  }

  setStates(states: RawEmbedStates | Record<string, unknown>): void {
    this.staticStates = states;
    this.card.setStaticStates(states);
  }

  private showError(message: string, retryUrl?: string): void {
    this.errorOverlay.innerHTML = '';
    const card = document.createElement('div');
    card.className = 'viewer-card';
    const h2 = document.createElement('h2');
    h2.textContent = '3D 户型加载失败';
    const p = document.createElement('p');
    p.textContent = message;
    const actions = document.createElement('div');
    actions.className = 'viewer-actions';

    if (retryUrl) {
      const retryBtn = document.createElement('button');
      retryBtn.type = 'button';
      retryBtn.className = 'v-btn primary';
      retryBtn.textContent = '重试加载';
      retryBtn.addEventListener('click', () => void this.loadFromConfigUrl(retryUrl));
      actions.appendChild(retryBtn);
    }

    const demoBtn = document.createElement('button');
    demoBtn.type = 'button';
    demoBtn.className = 'v-btn';
    demoBtn.textContent = '查看演示户型';
    demoBtn.addEventListener('click', () => {
      this.hideError();
      this.activeConfig = { ...DEMO_CONFIG, title: `${DEMO_CONFIG.title}（演示）`, show_time_scrubber: true };
      this.staticStates = DEMO_EMBED_STATES;
      this.applyReadOnlyConfig(this.activeConfig);
      this.card.setStaticStates(DEMO_EMBED_STATES);
    });
    actions.appendChild(demoBtn);

    card.append(h2, p, actions);
    this.errorOverlay.appendChild(card);
    this.errorOverlay.classList.add('show');
  }

  private hideError(): void {
    this.errorOverlay.classList.remove('show');
    this.errorOverlay.innerHTML = '';
  }

  private async loadFromConfigUrl(configUrl: string | null): Promise<void> {
    this.cancelPendingConfigLoad();
    const loadSeq = this.configLoadSeq;
    if (!configUrl) return;
    if (!isSafeUrl(configUrl)) {
      this.showError('配置文件地址协议不受支持，仅允许相对路径或 HTTP(S) 链接。');
      return;
    }

    this.hideError();
    const controller = new AbortController();
    this.configAbort = controller;
    this.pendingConfigUrl = configUrl;

    try {
      const res = await fetch(configUrl, {
        cache: 'no-cache',
        credentials: 'omit',
        signal: controller.signal,
      });
      if (loadSeq !== this.configLoadSeq) return;
      if (!res.ok) {
        this.showError(`无法加载户型配置（HTTP ${res.status}），请检查网络或配置路径。`, configUrl);
        return;
      }
      const parsed = (await res.json()) as Record<string, unknown>;
      if (loadSeq !== this.configLoadSeq) return;
      const cfg =
        parsed.config && typeof parsed.config === 'object'
          ? (parsed.config as Home3DCardConfig)
          : (parsed as unknown as Home3DCardConfig);
      if (!cfg || !Array.isArray(cfg.rooms) || cfg.rooms.length === 0) {
        this.showError('配置文件缺少有效的 rooms 户型定义。', configUrl);
        return;
      }
      this.applyParsedBundle(parsed);
    } catch (err) {
      if (loadSeq !== this.configLoadSeq) return;
      if ((err as { name?: string })?.name === 'AbortError') return;
      this.showError('网络请求失败，无法读取 3D 户型配置文件。', configUrl);
    } finally {
      if (this.configAbort === controller) {
        this.configAbort = null;
        this.pendingConfigUrl = null;
      }
    }
  }

  private async bootstrap(): Promise<void> {
    const inlineScript = this.querySelector<HTMLScriptElement>('script[type="application/json"]');
    if (inlineScript?.textContent?.trim()) {
      try {
        const parsed = JSON.parse(inlineScript.textContent) as Record<string, unknown>;
        this.applyParsedBundle(parsed);
        return;
      } catch {
        this.showError('内联 JSON 配置格式无效，请检查脚本语法。');
        return;
      }
    }

    const configUrl = this.getAttribute('config-url');
    if (configUrl) {
      await this.loadFromConfigUrl(configUrl);
      return;
    }

    if (this.activeConfig) {
      this.applyReadOnlyConfig(this.activeConfig);
      if (this.staticStates) this.card.setStaticStates(this.staticStates);
      return;
    }

    const defaultConfig: Home3DCardConfig = { ...DEMO_CONFIG, show_time_scrubber: true };
    this.activeConfig = defaultConfig;
    const initialStates = this.staticStates ?? DEMO_EMBED_STATES;
    this.staticStates = initialStates;
    this.applyReadOnlyConfig(defaultConfig);
    this.card.setStaticStates(initialStates);
  }

  private applyParsedBundle(parsed: Record<string, unknown>): void {
    this.hideError();
    const cfg =
      parsed.config && typeof parsed.config === 'object'
        ? (parsed.config as Home3DCardConfig)
        : (parsed as unknown as Home3DCardConfig);
    const embeddedStates = parsed.states ?? parsed.initial_states ?? null;
    this.activeConfig = cfg;
    if (embeddedStates) {
      this.staticStates = embeddedStates;
    }
    this.applyReadOnlyConfig(cfg);
    if (this.staticStates) {
      this.card.setStaticStates(this.staticStates);
    }
  }

  private applyReadOnlyConfig(cfg: Home3DCardConfig): void {
    const snapshotAttr = this.getAttribute('snapshot-url');
    const pollAttr = this.getAttribute('poll-interval-ms') ?? this.getAttribute('poll-interval');
    const themeAttr = this.getAttribute('theme');
    const modeAttr = this.getAttribute('mode');
    const drawerAttr = parseBoolAttr(this.getAttribute('drawer') ?? this.getAttribute('show-drawer'));
    const scrubberAttr = parseBoolAttr(this.getAttribute('time-scrubber'));
    const sandboxAttr = parseBoolAttr(this.getAttribute('allow-sandbox'));

    const validatedConfigSnapshot =
      cfg.snapshot_url && isSafeUrl(cfg.snapshot_url) ? cfg.snapshot_url : undefined;
    const finalSnapshotUrl =
      snapshotAttr && isSafeUrl(snapshotAttr) ? snapshotAttr : validatedConfigSnapshot;

    const safeConfig: Home3DCardConfig = {
      ...cfg,
      readonly: true,
      snapshot_url: finalSnapshotUrl,
      ...(pollAttr && !Number.isNaN(Number(pollAttr)) ? { poll_interval_ms: Number(pollAttr) } : {}),
      ...(themeAttr === 'auto' || themeAttr === 'day' || themeAttr === 'night'
        ? { theme_mode: themeAttr }
        : {}),
      ...(modeAttr === '3d' || modeAttr === '2d' ? { default_mode: modeAttr } : {}),
      ...(drawerAttr !== undefined ? { show_drawer: drawerAttr } : {}),
      ...(scrubberAttr !== undefined ? { show_time_scrubber: scrubberAttr } : {}),
      ...(sandboxAttr !== undefined ? { allow_sandbox: sandboxAttr } : {}),
    };

    this.card.setForceReadonly(true);
    this.card.setConfig(safeConfig);
    this.card.setInteractive(!this.gateActive);
  }
}

if (!customElements.get('home-3d-viewer')) {
  customElements.define('home-3d-viewer', Home3DViewerElement);
}

/**
 * Convenience helper for mounting a strictly read-only `<home-3d-viewer>` inside any blog container.
 */
export function mountHome3DViewer(
  target: HTMLElement | string,
  configOrOptions: Home3DCardConfig | MountHome3DViewerOptions,
  states?: RawEmbedStates | Record<string, unknown>,
): Home3DViewerElement {
  const host = typeof target === 'string' ? document.querySelector<HTMLElement>(target) : target;
  if (!host) {
    throw new Error(`mountHome3DViewer: container not found (${String(target)})`);
  }

  const viewer = document.createElement('home-3d-viewer') as Home3DViewerElement;
  const isConfig = 'rooms' in configOrOptions && Array.isArray(configOrOptions.rooms);

  if (isConfig) {
    const cfg = configOrOptions as Home3DCardConfig;
    viewer.setConfig({ ...cfg, readonly: true }, states);
  } else {
    const opts = configOrOptions as MountHome3DViewerOptions;
    if (opts.configUrl) viewer.setAttribute('config-url', opts.configUrl);
    if (opts.snapshotUrl) viewer.setAttribute('snapshot-url', opts.snapshotUrl);
    if (opts.pollIntervalMs !== undefined) viewer.setAttribute('poll-interval-ms', String(opts.pollIntervalMs));
    if (opts.showDrawer !== undefined) viewer.setAttribute('drawer', String(opts.showDrawer));
    if (opts.themeMode) viewer.setAttribute('theme', opts.themeMode);
    if (opts.defaultMode) viewer.setAttribute('mode', opts.defaultMode);
    if (opts.showTimeScrubber !== undefined) viewer.setAttribute('time-scrubber', String(opts.showTimeScrubber));
    if (opts.allowSandbox !== undefined) viewer.setAttribute('allow-sandbox', String(opts.allowSandbox));
    if (opts.interactionGate) viewer.setAttribute('interaction-gate', opts.interactionGate);
    if (opts.config) {
      viewer.setConfig({ ...opts.config, readonly: true }, states);
    } else if (states) {
      viewer.setStates(states);
    }
  }

  host.innerHTML = '';
  host.appendChild(viewer);
  return viewer;
}

export { normalizeSnapshotStates, DEMO_CONFIG };

declare global {
  interface Window {
    mountHome3DViewer?: typeof mountHome3DViewer;
  }
}

window.mountHome3DViewer = mountHome3DViewer;
