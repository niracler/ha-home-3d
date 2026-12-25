import type {
  DeviceConfig,
  FurnitureConfig,
  FurnitureKind,
  HassEntity,
  Home3DCardConfig,
  HomeAssistant,
  SelectedItemRef,
} from './types';
import { DEMO_CONFIG } from './demo-layout';
import { DollhouseEngine, type InteractiveRef } from './scene/engine';
import { HudController, type PopoverPayload, type TooltipPayload } from './ui/hud';
import { EditorController } from './ui/editor';
import { CARD_STYLES } from './ui/styles';
import {
  describeDeviceState,
  resolveDeviceAction,
} from './state/entity-state';

const DRAFT_STORAGE_PREFIX = 'ha_home_3d_draft_v2:';

const FURNITURE_SHORT_LABELS: Record<FurnitureKind, string> = {
  pillow: '抱枕',
  dakimakura: '等身抱枕',
  blahaj: '宜家大鲨鱼 BLÅHAJ',
  plush: '玩偶',
  bed: '床',
  sofa: '沙发',
  coffee_table: '茶几',
  desk: '书桌',
  chair: '椅子',
  tv_console: '电视柜',
  wardrobe: '衣柜',
  open_wardrobe: '开放式衣架',
  display_cabinet: '手办展示柜',
  shoe_rack: '鞋架',
  shelf: '置物架',
  nightstand: '床头柜',
  rug: '地毯',
  plant: '绿植',
  storage_corner: '收纳角',
  towel_rack: '挂毛巾',
  vacuum_dock: '扫地机基站',
  fridge: '冰箱',
  washer: '洗衣机',
  drying_rack: '晾衣架',
  toilet: '马桶',
  vanity: '洗手台',
  shower: '淋浴间',
  kitchen_counter: '料理台',
  curtain: '窗帘',
  wall_poster: '墙面挂画',
  console_xbox: 'Xbox 主机',
  scale: '智能体脂秤',
  box: '收纳方体',
};

const COLLECTIBLE_KINDS = new Set<FurnitureKind>([
  'dakimakura',
  'blahaj',
  'plush',
  'wall_poster',
  'console_xbox',
  'display_cabinet',
]);

interface DraftEnvelope {
  version: 2;
  baseFingerprint: string;
  savedAt: number;
  config: Home3DCardConfig;
}

interface HistoryEntry {
  config: Home3DCardConfig;
  selected: SelectedItemRef | null;
}

function cloneConfig(cfg: Home3DCardConfig): Home3DCardConfig {
  return JSON.parse(JSON.stringify(cfg)) as Home3DCardConfig;
}

function stripUndefinedDeep<T>(val: T): T {
  return JSON.parse(JSON.stringify(val)) as T;
}

function canonicalStringify(val: unknown): string {
  if (val === null || typeof val !== 'object') {
    return JSON.stringify(val);
  }
  if (Array.isArray(val)) {
    return `[${val.map((v) => canonicalStringify(v)).join(',')}]`;
  }
  const keys = Object.keys(val as Record<string, unknown>)
    .filter((k) => (val as Record<string, unknown>)[k] !== undefined)
    .sort();
  return `{${keys
    .map((k) => `${JSON.stringify(k)}:${canonicalStringify((val as Record<string, unknown>)[k])}`)
    .join(',')}}`;
}

/** Deterministic FNV-1a 64-bit-ish hex fingerprint of card layout config for conflict & undo detection. */
export function configFingerprint(cfg: Partial<Home3DCardConfig> | Record<string, unknown>): string {
  const rec = cfg as Record<string, unknown>;
  const normalized = {
    layout_id: rec.layout_id,
    title: rec.title,
    subtitle: rec.subtitle,
    default_mode: rec.default_mode,
    theme_mode: rec.theme_mode,
    north_angle: rec.north_angle,
    show_time_scrubber: rec.show_time_scrubber,
    show_drawer: rec.show_drawer,
    weather_entity: rec.weather_entity,
    sun_entity: rec.sun_entity,
    person_entity: rec.person_entity,
    lunar_entity: rec.lunar_entity,
    alerts: rec.alerts ?? [],
    quick_actions: rec.quick_actions ?? [],
    remote_sections: rec.remote_sections ?? [],
    machines: rec.machines ?? [],
    trace_underlay: rec.trace_underlay,
    rooms: rec.rooms ?? [],
    walls: rec.walls ?? [],
    furniture: rec.furniture ?? [],
    sprites: rec.sprites ?? [],
    devices: rec.devices ?? [],
  };
  const str = canonicalStringify(normalized);
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < str.length; i++) {
    const c = str.charCodeAt(i);
    h1 ^= c;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= c + i;
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  return `${(h1 >>> 0).toString(16).padStart(8, '0')}${(h2 >>> 0).toString(16).padStart(8, '0')}`;
}

/** Unified URL validator allowing only relative paths or http(s) URLs. */
export function isSafeUrl(raw: string | undefined | null): boolean {
  if (!raw) return false;
  const trimmed = raw.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) return true;
  if (trimmed.startsWith('./') || trimmed.startsWith('../')) return true;
  try {
    const base = typeof window !== 'undefined' ? window.location.href : 'https://example.invalid/';
    const u = new URL(trimmed, base);
    return u.protocol === 'https:' || u.protocol === 'http:';
  } catch {
    return false;
  }
}

/**
 * Normalizes a sanitized JSON snapshot (from `snapshot_url` or inline static states)
 * into a standard Home Assistant `states` dictionary without requiring any HA auth.
 */
export function normalizeSnapshotStates(
  payload: unknown,
  options?: { sunEntity?: string; weatherEntity?: string },
): Record<string, HassEntity> {
  const out: Record<string, HassEntity> = {};
  if (!payload || typeof payload !== 'object') return out;
  const obj = payload as Record<string, unknown>;

  const sunKey = options?.sunEntity ?? 'sun.sun';
  if (obj.sun && typeof obj.sun === 'object') {
    const s = obj.sun as Record<string, unknown>;
    const elev = typeof s.elevation === 'number' ? s.elevation : Number(s.elevation);
    const az = typeof s.azimuth === 'number' ? s.azimuth : Number(s.azimuth);
    const state =
      typeof s.state === 'string'
        ? s.state
        : Number.isFinite(elev) && elev <= 0
          ? 'below_horizon'
          : 'above_horizon';
    out[sunKey] = {
      entity_id: sunKey,
      state,
      attributes: {
        ...(Number.isFinite(elev) ? { elevation: elev } : {}),
        ...(Number.isFinite(az) ? { azimuth: az } : {}),
      },
    };
  }

  const weatherKey = options?.weatherEntity ?? 'weather.home';
  if (obj.weather && typeof obj.weather === 'object') {
    const w = obj.weather as Record<string, unknown>;
    const attrs: Record<string, unknown> =
      w.attributes && typeof w.attributes === 'object'
        ? { ...(w.attributes as Record<string, unknown>) }
        : {};
    if (w.temperature !== undefined) {
      const tNum = Number(w.temperature);
      if (Number.isFinite(tNum)) attrs.temperature = tNum;
    }
    out[weatherKey] = {
      entity_id: weatherKey,
      state: typeof w.state === 'string' ? w.state : 'cloudy',
      attributes: attrs,
    };
  }

  const sourceMap =
    obj.states && typeof obj.states === 'object' && !Array.isArray(obj.states)
      ? (obj.states as Record<string, unknown>)
      : obj;

  const reservedMeta = new Set([
    'updated_at',
    'timestamp',
    'version',
    'sun',
    'weather',
    'states',
    'config',
  ]);

  for (const [key, raw] of Object.entries(sourceMap)) {
    if (sourceMap === obj && reservedMeta.has(key)) continue;
    if (raw === null || raw === undefined) continue;

    if (typeof raw === 'string' || typeof raw === 'number' || typeof raw === 'boolean') {
      out[key] = {
        entity_id: key,
        state: String(raw),
        attributes: {},
      };
      continue;
    }

    if (typeof raw === 'object' && !Array.isArray(raw)) {
      const rec = raw as Record<string, unknown>;
      if (rec.state !== undefined) {
        out[key] = {
          entity_id: typeof rec.entity_id === 'string' ? rec.entity_id : key,
          state: String(rec.state),
          attributes:
            rec.attributes && typeof rec.attributes === 'object'
              ? { ...(rec.attributes as Record<string, unknown>) }
              : {},
          ...(typeof rec.last_changed === 'string' ? { last_changed: rec.last_changed } : {}),
          ...(typeof rec.last_updated === 'string' ? { last_updated: rec.last_updated } : {}),
        };
      }
    }
  }

  return out;
}

export interface LovelaceCardHolder {
  container: Record<string, unknown>[] | Record<string, unknown>;
  key: number | string;
  card: Record<string, unknown>;
  viewIndex: number;
  viewPath?: string;
}

function collectHome3DCardsInView(
  node: unknown,
  viewIndex: number,
  viewPath: string | undefined,
  out: LovelaceCardHolder[],
): void {
  if (!node || typeof node !== 'object') return;
  if (Array.isArray(node)) {
    for (let i = 0; i < node.length; i++) {
      const item = node[i];
      if (item && typeof item === 'object' && !Array.isArray(item)) {
        const rec = item as Record<string, unknown>;
        if (rec.type === 'custom:home-3d-card') {
          out.push({ container: node as Record<string, unknown>[], key: i, card: rec, viewIndex, viewPath });
        }
        if (Array.isArray(rec.cards)) collectHome3DCardsInView(rec.cards, viewIndex, viewPath, out);
        if (rec.card && typeof rec.card === 'object') {
          const inner = rec.card as Record<string, unknown>;
          if (inner.type === 'custom:home-3d-card') {
            out.push({ container: rec, key: 'card', card: inner, viewIndex, viewPath });
          } else {
            collectHome3DCardsInView(inner, viewIndex, viewPath, out);
          }
        }
      }
    }
    return;
  }

  const rec = node as Record<string, unknown>;
  if (Array.isArray(rec.cards)) collectHome3DCardsInView(rec.cards, viewIndex, viewPath, out);
  if (rec.card && typeof rec.card === 'object' && !Array.isArray(rec.card)) {
    const inner = rec.card as Record<string, unknown>;
    if (inner.type === 'custom:home-3d-card') {
      out.push({ container: rec, key: 'card', card: inner, viewIndex, viewPath });
    } else {
      collectHome3DCardsInView(inner, viewIndex, viewPath, out);
    }
  }
  if (Array.isArray(rec.sections)) {
    for (const sec of rec.sections) {
      if (sec && typeof sec === 'object') {
        collectHome3DCardsInView((sec as Record<string, unknown>).cards, viewIndex, viewPath, out);
      }
    }
  }
}

export function parseLovelaceRoute(pathname: string): { urlPath?: string; viewSlug?: string } {
  const segs = pathname.split('/').filter(Boolean);
  if (segs.length === 0 || segs[0] === 'lovelace') {
    return { urlPath: undefined, viewSlug: segs[1] };
  }
  return { urlPath: segs[0], viewSlug: segs[1] };
}

/**
 * P0-1: Strictly resolves the target card ONLY within the active Lovelace view.
 * NEVER falls back to overwriting a card in another view!
 */
export function resolveStrictTargetCard(
  dashboard: Record<string, unknown>,
  pathname: string,
  baseConfig: Pick<Home3DCardConfig, 'layout_id' | 'title' | 'rooms'>,
): { ok: true; holder: LovelaceCardHolder } | { ok: false; reason: string } {
  if (!dashboard || !Array.isArray(dashboard.views) || dashboard.views.length === 0) {
    return { ok: false, reason: '未能读取当前 HA 仪表盘视图结构，请改用「复制 YAML」' };
  }

  const { viewSlug } = parseLovelaceRoute(pathname);
  const views = dashboard.views as Array<Record<string, unknown>>;

  let activeViewIndex = -1;
  if (viewSlug === undefined) {
    activeViewIndex = 0;
  } else {
    activeViewIndex = views.findIndex((v) => typeof v.path === 'string' && v.path === viewSlug);
    if (activeViewIndex === -1 && /^\d+$/.test(viewSlug)) {
      const idx = Number(viewSlug);
      if (idx >= 0 && idx < views.length) {
        activeViewIndex = idx;
      }
    }
  }

  if (activeViewIndex < 0 || activeViewIndex >= views.length) {
    return { ok: false, reason: `未找到当前视图 (${viewSlug ?? '0'})，已中止保存以防误覆盖其他视图` };
  }

  const activeView = views[activeViewIndex];
  const viewPath = typeof activeView.path === 'string' ? activeView.path : undefined;
  const candidates: LovelaceCardHolder[] = [];
  collectHome3DCardsInView(activeView, activeViewIndex, viewPath, candidates);

  if (candidates.length === 0) {
    return { ok: false, reason: '当前视图中未找到 home-3d-card，已拒绝跨视图保存' };
  }

  if (baseConfig.layout_id) {
    const byId = candidates.filter((c) => c.card.layout_id === baseConfig.layout_id);
    if (byId.length === 1) return { ok: true, holder: byId[0] };
    if (byId.length === 0) {
      return { ok: false, reason: `当前视图中未找到 layout_id="${baseConfig.layout_id}" 的卡片，已取消保存` };
    }
    return { ok: false, reason: `当前视图存在多张重复 layout_id="${baseConfig.layout_id}" 的卡片，已取消保存` };
  }

  const byTitle = candidates.filter((c) => c.card.title === baseConfig.title);
  if (byTitle.length === 1) {
    return { ok: true, holder: byTitle[0] };
  }
  if (byTitle.length > 1) {
    const baseRoomIds = new Set((baseConfig.rooms ?? []).map((r) => r.id));
    const exactRoomMatches = byTitle.filter((c) => {
      if (!Array.isArray(c.card.rooms)) return false;
      const ids = (c.card.rooms as Array<{ id?: string }>).map((r) => r.id).filter(Boolean) as string[];
      return ids.length === baseRoomIds.size && ids.every((id) => baseRoomIds.has(id));
    });
    if (exactRoomMatches.length === 1) {
      return { ok: true, holder: exactRoomMatches[0] };
    }
    return { ok: false, reason: '当前视图存在多张同名 3D 卡片，请为卡片配置唯一的 layout_id 后再保存' };
  }

  if (candidates.length === 1) {
    return { ok: true, holder: candidates[0] };
  }

  return { ok: false, reason: '无法在当前视图中唯一定位目标卡片，请设置 layout_id 或使用「复制 YAML」' };
}

interface OptimisticOverride {
  state: string;
  attributes?: Record<string, unknown>;
  targetState: string;
  timer: number;
}

const OPTIMISTIC_TIMEOUT_MS = 6000;

export class Home3DCard extends HTMLElement {
  private readonly shadow: ShadowRoot;
  private readonly rootEl: HTMLDivElement;
  private readonly stageEl: HTMLDivElement;

  private engine: DollhouseEngine | null = null;
  private hud: HudController | null = null;
  private editor: EditorController | null = null;

  /** Immutable instance-level readonly lock (cannot be bypassed by empty/invalid config fallback!) */
  private forceReadonly = false;
  private interactiveEnabled = true;

  private baseConfig: Home3DCardConfig | null = null;
  private baseFingerprint = '';
  private workingConfig: Home3DCardConfig | null = null;
  private editRevision = 0;
  private undoStack: HistoryEntry[] = [];
  private redoStack: HistoryEntry[] = [];
  private _hass: HomeAssistant | undefined;
  private liveHaConnected = false;
  private staticStates: Record<string, HassEntity> = {};
  private snapshotStates: Record<string, HassEntity> = {};
  private lastSnapshotSuccessAt = 0;
  private snapshotTimer: number | null = null;
  private snapshotStaleTimer: number | null = null;
  private snapshotAbort: AbortController | null = null;
  private editMode = false;
  private pendingConflictingDraft: DraftEnvelope | null = null;
  private activePopover: { ref: InteractiveRef; x: number; y: number } | null = null;
  private readonly inFlightEntities = new Set<string>();

  // Strict watched-entity filtering & gesture-deferred HUD coalescing
  private sceneEntities = new Set<string>();
  private hudEntities = new Set<string>();
  private prevWatchedStates = new Map<string, HassEntity | undefined>();
  private pendingHudFlush = false;

  // 0ms Optimistic UI overrides (auto-cleared on confirmation or rolled back after 6000ms/error)
  private readonly optimisticOverrides = new Map<string, OptimisticOverride>();

  constructor() {
    super();
    this.shadow = this.attachShadow({ mode: 'open' });

    const styleEl = document.createElement('style');
    styleEl.textContent = CARD_STYLES;

    this.rootEl = document.createElement('div');
    this.rootEl.className = 'root';

    this.stageEl = document.createElement('div');
    this.stageEl.className = 'stage';
    this.rootEl.appendChild(this.stageEl);

    this.shadow.append(styleEl, this.rootEl);
  }

  /** Permanently locks this instance to read-only mode (used by `<home-3d-viewer>`). */
  setForceReadonly(locked: boolean): void {
    if (locked) {
      this.forceReadonly = true;
      if (this.workingConfig) {
        this.workingConfig.readonly = true;
      }
      if (this.editMode) {
        this.setEditMode(false);
      }
      this.engine?.setReadOnly(true);
      if (this.workingConfig) {
        this.hud?.setConfig(this.workingConfig);
      }
    }
  }

  setInteractive(enabled: boolean): void {
    this.interactiveEnabled = enabled;
    this.engine?.setInteractive(enabled);
  }

  private isReadOnly(): boolean {
    return (
      this.forceReadonly ||
      this.hasAttribute('readonly') ||
      Boolean(this.workingConfig?.readonly)
    );
  }

  setConfig(config: Partial<Home3DCardConfig>): void {
    const requestedReadOnly =
      this.forceReadonly || this.hasAttribute('readonly') || Boolean(config?.readonly);

    const hasValidRooms = Boolean(config && Array.isArray(config.rooms) && config.rooms.length > 0);
    const merged: Home3DCardConfig = hasValidRooms
      ? {
          title: config.title ?? '我的家',
          rooms: config.rooms!,
          walls: config.walls ?? [],
          furniture: config.furniture ?? [],
          devices: config.devices ?? [],
          sprites: config.sprites ?? [],
          ...config,
          ...(requestedReadOnly ? { readonly: true } : {}),
        }
      : {
          ...cloneConfig(DEMO_CONFIG),
          ...(requestedReadOnly ? { readonly: true } : {}),
          ...(config?.show_drawer !== undefined ? { show_drawer: config.show_drawer } : {}),
          ...(config?.show_time_scrubber !== undefined ? { show_time_scrubber: config.show_time_scrubber } : {}),
          ...(config?.default_mode ? { default_mode: config.default_mode } : {}),
          ...(config?.theme_mode ? { theme_mode: config.theme_mode } : {}),
        };

    const prevKey = this.baseConfig ? this.draftKeyFor(this.baseConfig) : null;
    const nextKey = this.draftKeyFor(merged);
    if (prevKey !== nextKey) {
      this.undoStack = [];
      this.redoStack = [];
      this.snapshotStates = {};
      this.lastSnapshotSuccessAt = 0;
    }

    this.baseConfig = cloneConfig(merged);
    this.baseFingerprint = configFingerprint(merged);
    this.editRevision = 0;

    // P0-3 & P0-8: Never load local drafts in readonly mode; detect stale baseFingerprint mismatch!
    const draftEnv = requestedReadOnly ? null : this.loadDraftEnvelope(merged);
    let appliedDraft = false;
    let conflictingDraft: DraftEnvelope | null = null;

    if (draftEnv) {
      if (draftEnv.baseFingerprint === this.baseFingerprint) {
        if (configFingerprint(draftEnv.config) !== this.baseFingerprint) {
          this.workingConfig = cloneConfig(draftEnv.config);
          appliedDraft = true;
        } else {
          this.clearDraftFor(merged);
          this.workingConfig = cloneConfig(merged);
        }
      } else {
        // Server config changed since draft was created: load fresh HA config and prompt user!
        this.workingConfig = cloneConfig(merged);
        conflictingDraft = draftEnv;
      }
    } else {
      this.workingConfig = cloneConfig(merged);
    }

    if (requestedReadOnly) {
      this.workingConfig.readonly = true;
    }

    if (this.workingConfig.height) {
      this.style.height = this.workingConfig.height;
    }

    if (this.isReadOnly() && this.editMode) {
      this.setEditMode(false);
    }

    this.rebuildWatchedEntitySets(this.workingConfig);
    this.pendingConflictingDraft = conflictingDraft;

    if (this.engine && this.hud && this.editor) {
      this.applyWorkingConfig(false);
      this.syncDraftUi(appliedDraft);
      this.syncHistoryUi();
      this.presentDraftConflictIfAny(this.pendingConflictingDraft);
      this.syncReadOnlyStatesIfNeeded();
      this.configureSnapshotPolling();
    }
  }

  private rebuildWatchedEntitySets(cfg: Home3DCardConfig | null): void {
    this.sceneEntities.clear();
    this.hudEntities.clear();
    this.prevWatchedStates.clear();
    if (!cfg) return;

    const addScene = (id: string | undefined) => {
      if (!id) return;
      this.sceneEntities.add(id);
      this.hudEntities.add(id);
    };
    const addHud = (id: string | undefined) => {
      if (!id) return;
      this.hudEntities.add(id);
    };

    addScene(cfg.sun_entity ?? 'sun.sun');
    addScene(cfg.trace_underlay?.camera_entity);
    for (const w of cfg.walls) {
      for (const op of w.openings ?? []) {
        addScene(op.entity);
      }
    }
    for (const d of cfg.devices) {
      addScene(d.entity);
      for (const linked of d.linked_entities ?? []) {
        addScene(linked);
      }
      // Also honor optional aux_entities if present in user configs
      const aux = (d as unknown as { aux_entities?: string[] }).aux_entities;
      if (Array.isArray(aux)) {
        for (const a of aux) addScene(a);
      }
    }

    addHud(cfg.weather_entity);
    addHud(cfg.person_entity);
    addHud(cfg.lunar_entity);
    for (const r of cfg.rooms) {
      addHud(r.temperature_entity);
      addHud(r.humidity_entity);
      addHud(r.pm25_entity);
    }
    for (const a of cfg.alerts ?? []) {
      addHud(a.entity);
    }
    for (const sec of cfg.remote_sections ?? []) {
      for (const item of sec.entities) {
        addHud(item.entity);
      }
    }
    for (const m of cfg.machines ?? []) {
      addHud(m.state_entity);
      addHud(m.detail_entity);
      addHud(m.switch_entity);
    }
  }

  private getEffectiveHass(): HomeAssistant | undefined {
    if (!this._hass) return undefined;
    if (this.optimisticOverrides.size === 0) return this._hass;
    const states: Record<string, HassEntity> = { ...this._hass.states };
    for (const [entityId, ov] of this.optimisticOverrides.entries()) {
      const base = states[entityId];
      states[entityId] = {
        entity_id: entityId,
        state: ov.state,
        attributes: {
          ...(base?.attributes ?? {}),
          ...(ov.attributes ?? {}),
        },
        ...(base?.last_changed ? { last_changed: base.last_changed } : {}),
        ...(base?.last_updated ? { last_updated: base.last_updated } : {}),
      };
    }
    return {
      ...this._hass,
      states,
    };
  }

  private clearAllOptimisticOverrides(): void {
    for (const ov of this.optimisticOverrides.values()) {
      clearTimeout(ov.timer);
    }
    this.optimisticOverrides.clear();
  }

  private clearOptimisticOverride(entityId: string): void {
    const existing = this.optimisticOverrides.get(entityId);
    if (!existing) return;
    clearTimeout(existing.timer);
    this.optimisticOverrides.delete(entityId);
  }

  private pushEffectiveHass(updateScene: boolean, updateHud: boolean): void {
    const eff = this.getEffectiveHass();
    if (!eff) return;
    if (updateScene) {
      this.engine?.setHass(eff);
    }
    if (updateHud) {
      if (this.engine?.isInteracting()) {
        this.pendingHudFlush = true;
      } else {
        this.pendingHudFlush = false;
        this.hud?.setHass(eff);
        this.refreshActivePopover();
      }
    }
  }

  private presentDraftConflictIfAny(draft: DraftEnvelope | null): void {
    if (!draft || !this.hud || this.isReadOnly()) {
      this.pendingConflictingDraft = null;
      this.hud?.setDraftConflict(null);
      return;
    }
    this.hud.setDraftConflict(
      '检测到本机有基于旧版 HA 布局的未同步草稿，当前已优先显示 HA 最新配置。',
      () => {
        this.pendingConflictingDraft = null;
        this.workingConfig = cloneConfig(draft.config);
        this.editRevision++;
        this.applyWorkingConfig(true);
        this.syncWorkingToDraft();
        this.hud?.showToast('已恢复本机草稿，确认后请点击「保存到 HA 仪表盘」');
      },
      () => {
        this.pendingConflictingDraft = null;
        this.clearDraft();
        this.syncDraftUi(false);
        this.hud?.showToast('已丢弃过期草稿，继续使用 HA 最新布局');
      },
    );
  }

  /** Sets fallback/embedded static states (used by `<home-3d-viewer>` and read-only embeds). */
  setStaticStates(rawStates: unknown): void {
    this.staticStates = normalizeSnapshotStates(rawStates, {
      sunEntity: this.workingConfig?.sun_entity,
      weatherEntity: this.workingConfig?.weather_entity,
    });
    this.syncReadOnlyStatesIfNeeded();
  }

  set hass(hass: HomeAssistant) {
    const wasConnected = this.liveHaConnected;
    this._hass = hass;
    this.liveHaConnected = Boolean(hass?.callWS);
    if (this.liveHaConnected !== wasConnected) {
      this.editor?.setCanSaveToHA(!this.isReadOnly() && this.liveHaConnected);
    }
    if (this.liveHaConnected) {
      this.stopSnapshotPolling();
      this.hud?.setSnapshotStale(false);
    }

    // Reconcile optimistic overrides silently when real HA state reaches targetState
    let overrideCleared = false;
    if (this.optimisticOverrides.size > 0 && hass?.states) {
      for (const [entityId, ov] of Array.from(this.optimisticOverrides.entries())) {
        const realState = hass.states[entityId]?.state;
        if (realState !== undefined && String(realState).toLowerCase() === ov.targetState.toLowerCase()) {
          this.clearOptimisticOverride(entityId);
          overrideCleared = true;
        }
      }
    }

    // If workingConfig isn't ready yet, hold onto hass until connectedCallback/setConfig runs
    if (this.hudEntities.size === 0) {
      return;
    }

    // Strict watched-entity diffing: ignore the ~1,300+ unrelated HA entities!
    const states = hass?.states ?? {};
    let sceneChanged = false;
    let hudChanged = false;

    for (const id of this.hudEntities) {
      const nextEntity = states[id];
      const prevEntity = this.prevWatchedStates.get(id);
      if (nextEntity !== prevEntity) {
        this.prevWatchedStates.set(id, nextEntity);
        hudChanged = true;
        if (this.sceneEntities.has(id)) {
          sceneChanged = true;
        }
      }
    }

    if (!sceneChanged && !hudChanged && !overrideCleared) {
      return;
    }

    this.pushEffectiveHass(sceneChanged || overrideCleared, hudChanged || overrideCleared);
  }

  get hass(): HomeAssistant | undefined {
    return this._hass;
  }

  getCardSize(): number {
    return 10;
  }

  getGridOptions() {
    return {
      columns: 'full',
      rows: 10,
      min_columns: 6,
      min_rows: 6,
    };
  }

  connectedCallback(): void {
    if (this.engine) {
      this.configureSnapshotPolling();
      return;
    }

    this.hud = new HudController(this.rootEl, {
      onSelectRoom: (roomId) => {
        this.dismissPopover();
        this.hud?.setTooltip(null);
        this.hud?.setActiveRoom(roomId);
        this.engine?.focusRoom(roomId, true);
      },
      onToggleViewMode: (mode) => {
        this.dismissPopover();
        this.hud?.setTooltip(null);
        this.engine?.setViewMode(mode, true);
      },
      onRotateView: () => {
        this.dismissPopover();
        this.hud?.setTooltip(null);
        this.engine?.rotateOrbitQuarter();
      },
      onScrubHour: (hour) => {
        this.engine?.setManualHour(hour);
      },
      onToggleRain: () => {
        this.hud?.toggleRain();
      },
      onToggleEditMode: () => {
        if (this.isReadOnly()) return;
        this.setEditMode(!this.editMode);
      },
      onDrawerToggle: (open) => {
        this.engine?.setDrawerOpen(open);
      },
      onResetCamera: () => {
        this.dismissPopover();
        this.hud?.setActiveRoom(null);
        this.engine?.focusRoom(null, true);
      },
      onDeviceControl: (dev) => {
        void this.executeDeviceControl(dev);
      },
      onDeviceMoreInfo: (entityId) => {
        if (this.isReadOnly()) return;
        this.openMoreInfo(entityId);
      },
      onInspectDevice: (dev) => {
        if (dev.room) {
          this.hud?.setActiveRoom(dev.room);
          this.engine?.focusRoom(dev.room, true);
        }
        this.engine?.highlightItem({ category: 'device', id: dev.id });
      },
      onPopoverPrimaryAction: (deviceId) => {
        if (this.isReadOnly()) return;
        const dev = this.workingConfig?.devices.find((d) => d.id === deviceId);
        if (dev) void this.executeDeviceControl(dev);
      },
      onPopoverMoreInfo: (deviceId) => {
        if (this.isReadOnly()) return;
        const dev = this.workingConfig?.devices.find((d) => d.id === deviceId);
        this.dismissPopover();
        if (dev) this.openMoreInfo(dev.entity);
      },
      onPopoverClose: () => {
        this.activePopover = null;
        this.engine?.highlightItem(null);
      },
      onRunQuickAction: (index) => {
        void this.executeQuickAction(index);
      },
    });

    this.editor = new EditorController(this.rootEl, {
      canSaveToHA: !this.isReadOnly() && Boolean(this._hass?.callWS),
      onBeforeMutate: () => {
        this.pushUndoSnapshot();
      },
      onConfigMutated: (nextCfg, rebuild) => {
        this.workingConfig = nextCfg;
        this.editRevision++;
        this.rebuildWatchedEntitySets(nextCfg);
        if (rebuild) {
          this.engine?.setConfig(nextCfg, true);
          this.hud?.setConfig(nextCfg);
        }
        this.pushEffectiveHass(true, true);
        this.syncWorkingToDraft();
      },
      onSelect: (ref) => {
        this.engine?.setSelectedItem(ref);
      },
      onToggleTrace: (visible) => {
        this.engine?.setTraceVisible(visible);
      },
      onTraceTransformChanged: () => {
        this.editRevision++;
        this.engine?.updateTraceUnderlayTransform();
        this.syncWorkingToDraft();
      },
      onToggleSnap: (snap) => {
        this.engine?.setSnapToGrid(snap);
      },
      onToggleWallClip: (enabled) => {
        this.engine?.setPreventWallClip(enabled);
      },
      onClampPosition: (ref, fromX, fromZ, toX, toZ) => {
        return this.engine?.clampPosition(ref, fromX, fromZ, toX, toZ) ?? { x: toX, z: toZ };
      },
      onConfirm: (opts) => this.hud!.confirmAction(opts),
      getAvailableEntities: () => Object.keys(this._hass?.states ?? {}).sort(),
      onUndo: () => this.undo(),
      onRedo: () => this.redo(),
      onSaveToHA: () => this.saveToHomeAssistantDashboard(),
      onSaveDraft: () => {
        this.syncWorkingToDraft();
        this.hud?.showToast('已暂存草稿到当前浏览器');
      },
      onResetDraft: () => {
        this.clearDraft();
        if (this.baseConfig) {
          this.workingConfig = cloneConfig(this.baseConfig);
          this.undoStack = [];
          this.redoStack = [];
          this.editRevision++;
          this.applyWorkingConfig(true);
          this.syncDraftUi(false);
          this.syncHistoryUi();
          this.hud?.showToast('已恢复卡片原始配置');
        }
      },
      onClose: () => {
        this.setEditMode(false);
      },
      onToast: (msg) => {
        this.hud?.showToast(msg);
      },
    });

    this.engine = new DollhouseEngine(this.stageEl, {
      onDeviceTap: (deviceId, x, y) => {
        this.openPopoverFor({ category: 'device', id: deviceId }, x, y);
      },
      onSpriteTap: (spriteId, x, y) => {
        this.openPopoverFor({ category: 'sprite', id: spriteId }, x, y);
      },
      onFurnitureTap: (furnitureId, x, y) => {
        this.openPopoverFor({ category: 'furniture', id: furnitureId }, x, y);
      },
      onEmptyTap: () => {
        this.dismissPopover();
      },
      onCameraMove: () => {
        this.hud?.setTooltip(null);
        this.dismissPopover();
      },
      onInteractionEnd: () => {
        if (this.pendingHudFlush) {
          this.pendingHudFlush = false;
          const eff = this.getEffectiveHass();
          if (eff) {
            this.hud?.setHass(eff);
            this.refreshActivePopover();
          }
        }
      },
      onViewModeSync: (mode) => {
        this.hud?.setViewMode(mode);
      },
      onHoverItem: (hover) => {
        if (!hover) {
          this.hud?.setTooltip(null);
          return;
        }
        const tip = this.buildTooltipPayload(hover.ref, hover.x, hover.y);
        this.hud?.setTooltip(tip);
      },
      onSelectEditItem: (ref) => {
        this.editor?.setSelected(ref);
      },
      onDragMove: (ref, x, z) => {
        this.editor?.updateLivePosition(ref, x, z);
      },
      onDragCommit: (ref, fromX, fromZ, toX, toZ) => {
        if (!this.workingConfig) return;
        // Record pre-drag position into undo stack ONLY when item actually moved!
        this.setItemCoords(ref, fromX, fromZ);
        this.pushUndoSnapshot();
        this.setItemCoords(ref, toX, toZ);
        this.editor?.updateLivePosition(ref, toX, toZ);
        this.editRevision++;
        this.syncWorkingToDraft();
        this.syncHistoryUi();
      },
      onDragCancel: (ref, startX, startZ) => {
        this.setItemCoords(ref, startX, startZ);
        this.editor?.updateLivePosition(ref, startX, startZ);
      },
      onAtmosphereChange: (atmo) => {
        this.hud?.setAtmosphere(atmo);
      },
    });

    this.engine.setInteractive(this.interactiveEnabled);

    if (this.workingConfig) {
      this.applyWorkingConfig(false);
      const hasUnsynced =
        !this.isReadOnly() && configFingerprint(this.workingConfig) !== this.baseFingerprint;
      this.syncDraftUi(hasUnsynced);
      this.presentDraftConflictIfAny(this.pendingConflictingDraft);
    }
    if (this._hass) {
      this.rebuildWatchedEntitySets(this.workingConfig);
      for (const id of this.hudEntities) {
        this.prevWatchedStates.set(id, this._hass.states?.[id]);
      }
      const eff = this.getEffectiveHass()!;
      this.engine.setHass(eff);
      this.hud.setHass(eff);
      this.editor.setCanSaveToHA(!this.isReadOnly() && Boolean(this._hass.callWS));
    } else {
      this.syncReadOnlyStatesIfNeeded();
    }
    this.configureSnapshotPolling();

    window.addEventListener('keydown', this.onKeyDown);
    document.addEventListener('visibilitychange', this.onVisibilityChange);
  }

  disconnectedCallback(): void {
    window.removeEventListener('keydown', this.onKeyDown);
    document.removeEventListener('visibilitychange', this.onVisibilityChange);
    this.stopSnapshotPolling();
    this.clearAllOptimisticOverrides();
    this.pendingHudFlush = false;
    this.engine?.dispose();
    this.engine = null;
    this.hud?.dispose();
    this.hud = null;
    this.editor?.dispose();
    this.editor = null;
  }

  private setItemCoords(ref: SelectedItemRef, x: number, z: number): void {
    if (!this.workingConfig) return;
    if (ref.category === 'furniture') {
      const f = this.workingConfig.furniture.find((i) => i.id === ref.id);
      if (f) {
        f.x = x;
        f.z = z;
      }
    } else if (ref.category === 'device') {
      const d = this.workingConfig.devices.find((i) => i.id === ref.id);
      if (d) {
        d.x = x;
        d.z = z;
      }
    } else if (ref.category === 'sprite') {
      const s = (this.workingConfig.sprites ?? []).find((i) => i.id === ref.id);
      if (s) {
        s.x = x;
        s.z = z;
      }
    }
  }

  private onVisibilityChange = (): void => {
    if (!document.hidden && this.workingConfig?.snapshot_url && !this.liveHaConnected) {
      void this.fetchSnapshotOnce();
    }
  };

  private configureSnapshotPolling(): void {
    this.stopSnapshotPolling();
    const url = this.workingConfig?.snapshot_url;
    if (!url || !isSafeUrl(url) || this.liveHaConnected) return;

    void this.fetchSnapshotOnce();
    const interval = Math.max(5_000, this.workingConfig?.poll_interval_ms ?? 60_000);
    this.snapshotTimer = window.setInterval(() => {
      if (!document.hidden) {
        void this.fetchSnapshotOnce();
      }
    }, interval);

    this.snapshotStaleTimer = window.setInterval(() => {
      this.checkSnapshotStaleness();
    }, Math.min(interval, 30_000));
  }

  private checkSnapshotStaleness(): void {
    if (!this.workingConfig?.snapshot_url || this.liveHaConnected) {
      this.hud?.setSnapshotStale(false);
      return;
    }
    const interval = Math.max(5_000, this.workingConfig.poll_interval_ms ?? 60_000);
    const staleThreshold = Math.max(180_000, interval * 3);
    const isStale =
      this.lastSnapshotSuccessAt > 0 && Date.now() - this.lastSnapshotSuccessAt > staleThreshold;
    this.hud?.setSnapshotStale(isStale);
  }

  private stopSnapshotPolling(): void {
    if (this.snapshotTimer !== null) {
      clearInterval(this.snapshotTimer);
      this.snapshotTimer = null;
    }
    if (this.snapshotStaleTimer !== null) {
      clearInterval(this.snapshotStaleTimer);
      this.snapshotStaleTimer = null;
    }
    if (this.snapshotAbort) {
      this.snapshotAbort.abort();
      this.snapshotAbort = null;
    }
  }

  private async fetchSnapshotOnce(): Promise<void> {
    const url = this.workingConfig?.snapshot_url;
    if (!url || !isSafeUrl(url)) return;
    if (this.snapshotAbort) {
      this.snapshotAbort.abort();
    }
    const controller = new AbortController();
    this.snapshotAbort = controller;
    try {
      const res = await fetch(url, {
        cache: 'no-store',
        credentials: 'omit',
        signal: controller.signal,
      });
      if (!res.ok) {
        this.checkSnapshotStaleness();
        return;
      }
      const json: unknown = await res.json();
      this.snapshotStates = normalizeSnapshotStates(json, {
        sunEntity: this.workingConfig?.sun_entity,
        weatherEntity: this.workingConfig?.weather_entity,
      });
      this.lastSnapshotSuccessAt = Date.now();
      this.hud?.setSnapshotStale(false);
      this.syncReadOnlyStatesIfNeeded();
    } catch {
      this.checkSnapshotStaleness();
    }
  }

  private syncReadOnlyStatesIfNeeded(): void {
    if (this.liveHaConnected) return;
    const merged: Record<string, HassEntity> = {
      ...this.staticStates,
      ...this.snapshotStates,
    };
    if (Object.keys(merged).length === 0 && this._hass) return;

    const syntheticHass: HomeAssistant = {
      states: merged,
      async callService() {
        // Strictly read-only: no service mutations outside live Home Assistant
      },
    };
    this._hass = syntheticHass;
    for (const id of this.hudEntities) {
      this.prevWatchedStates.set(id, syntheticHass.states[id]);
    }
    this.pushEffectiveHass(true, true);
  }

  private onKeyDown = (ev: KeyboardEvent): void => {
    if (ev.key === 'Escape' && this.activePopover) {
      this.dismissPopover();
      return;
    }
    if (!this.editMode || this.isReadOnly()) return;
    if (!(ev.metaKey || ev.ctrlKey)) return;
    const key = ev.key.toLowerCase();
    const active = (this.shadow.activeElement ?? document.activeElement) as HTMLElement | null;
    if (active && (active.tagName === 'INPUT' || active.tagName === 'TEXTAREA')) return;

    if (key === 'z' && !ev.shiftKey) {
      ev.preventDefault();
      this.undo();
    } else if ((key === 'z' && ev.shiftKey) || key === 'y') {
      ev.preventDefault();
      this.redo();
    }
  };

  private pushUndoSnapshot(): void {
    if (!this.workingConfig) return;
    this.undoStack.push({
      config: cloneConfig(this.workingConfig),
      selected: this.editor?.getSelected() ? { ...this.editor.getSelected()! } : null,
    });
    if (this.undoStack.length > 50) {
      this.undoStack.shift();
    }
    this.redoStack = [];
    this.syncHistoryUi();
  }

  private undo(): void {
    if (this.undoStack.length === 0 || !this.workingConfig) {
      this.hud?.showToast('没有可撤销的操作');
      return;
    }
    this.redoStack.push({
      config: cloneConfig(this.workingConfig),
      selected: this.editor?.getSelected() ? { ...this.editor.getSelected()! } : null,
    });
    const prev = this.undoStack.pop()!;
    this.workingConfig = prev.config;
    this.editRevision++;
    this.applyWorkingConfig(true);
    this.editor?.setSelected(prev.selected);
    this.engine?.setSelectedItem(prev.selected);
    this.syncWorkingToDraft();
    this.syncHistoryUi();
    this.hud?.showToast(`已撤销（剩余 ${this.undoStack.length} 步）`);
  }

  private redo(): void {
    if (this.redoStack.length === 0 || !this.workingConfig) {
      this.hud?.showToast('没有可重做的操作');
      return;
    }
    this.undoStack.push({
      config: cloneConfig(this.workingConfig),
      selected: this.editor?.getSelected() ? { ...this.editor.getSelected()! } : null,
    });
    const next = this.redoStack.pop()!;
    this.workingConfig = next.config;
    this.editRevision++;
    this.applyWorkingConfig(true);
    this.editor?.setSelected(next.selected);
    this.engine?.setSelectedItem(next.selected);
    this.syncWorkingToDraft();
    this.syncHistoryUi();
    this.hud?.showToast('已重做');
  }

  private syncHistoryUi(): void {
    this.editor?.setHistoryState(this.undoStack.length > 0, this.redoStack.length > 0);
  }

  private syncDraftUi(hasDraft: boolean): void {
    this.hud?.setHasDraft(hasDraft);
    this.editor?.setHasUnsyncedDraft(hasDraft);
  }

  /**
   * P0-3: Auto-saves draft when dirty, automatically DELETES draft if undone back to baseline,
   * and surfaces a visible toast if `localStorage.setItem` fails!
   */
  private syncWorkingToDraft(): void {
    if (this.isReadOnly() || !this.workingConfig) return;
    const currentFp = configFingerprint(this.workingConfig);
    if (currentFp === this.baseFingerprint) {
      this.clearDraft();
      this.syncDraftUi(false);
      return;
    }
    const ok = this.saveDraftEnvelope();
    this.syncDraftUi(ok);
  }

  private setEditMode(enabled: boolean): void {
    const next = this.isReadOnly() ? false : enabled;
    this.editMode = next;
    this.dismissPopover();
    this.engine?.setEditMode(next);
    this.hud?.setEditMode(next);
    this.editor?.setOpen(next);
    if (next) {
      this.hud?.showToast('微调模式：点选物品后拖拽移动，其余区域可自由平移缩放');
    }
  }

  private applyWorkingConfig(preserveCamera: boolean): void {
    if (!this.workingConfig) return;
    this.rebuildWatchedEntitySets(this.workingConfig);
    this.engine?.setReadOnly(this.isReadOnly());
    this.engine?.setConfig(this.workingConfig, preserveCamera);
    this.hud?.setConfig(this.workingConfig);
    this.editor?.setConfig(this.workingConfig);
    this.editor?.setCanSaveToHA(!this.isReadOnly() && Boolean(this._hass?.callWS));
    if (this._hass) {
      for (const id of this.hudEntities) {
        this.prevWatchedStates.set(id, this._hass.states?.[id]);
      }
      this.pushEffectiveHass(true, true);
    }
  }

  private getRoomName(roomId?: string): string | undefined {
    if (!roomId || !this.workingConfig) return undefined;
    return this.workingConfig.rooms.find((r) => r.id === roomId)?.name;
  }

  private buildTooltipPayload(ref: InteractiveRef, x: number, y: number): TooltipPayload | null {
    if (!this.workingConfig) return null;
    const readOnly = this.isReadOnly();

    if (ref.category === 'device') {
      const dev = this.workingConfig.devices.find((d) => d.id === ref.id);
      if (!dev) return null;
      const effStates = this.getEffectiveHass()?.states;
      const st = describeDeviceState(dev, effStates);
      const room = this.getRoomName(dev.room);
      return {
        title: dev.name,
        badge: st.label,
        badgeTone: st.tone,
        note: dev.note ?? room,
        hint: readOnly ? undefined : st.available ? '轻点弹出控制卡片' : '当前离线，仅可查看状态',
        x,
        y,
      };
    }

    if (ref.category === 'sprite') {
      const sp = (this.workingConfig.sprites ?? []).find((s) => s.id === ref.id);
      if (!sp) return null;
      return {
        title: sp.name,
        badge: '小物',
        badgeTone: 'green',
        note: sp.note,
        x,
        y,
      };
    }

    const f: FurnitureConfig | undefined = this.workingConfig.furniture.find((i) => i.id === ref.id);
    if (!f) return null;
    const isCollectible = COLLECTIBLE_KINDS.has(f.kind);
    const kindLabel = FURNITURE_SHORT_LABELS[f.kind] ?? '家具';
    const room = this.getRoomName(f.room);
    return {
      title: f.name || kindLabel,
      badge: isCollectible ? '收藏' : room ?? kindLabel,
      badgeTone: isCollectible ? 'accent' : 'muted',
      note: f.note ?? (f.name && f.name !== kindLabel ? kindLabel : room),
      x,
      y,
    };
  }

  private buildPopoverPayload(ref: InteractiveRef, x: number, y: number): PopoverPayload | null {
    if (!this.workingConfig) return null;
    const readOnly = this.isReadOnly();

    if (ref.category === 'device') {
      const dev = this.workingConfig.devices.find((d) => d.id === ref.id);
      if (!dev) return null;
      const effStates = this.getEffectiveHass()?.states;
      const st = describeDeviceState(dev, effStates);
      const action = resolveDeviceAction(dev, effStates);
      const room = this.getRoomName(dev.room);
      const isOptimistic = this.optimisticOverrides.has(dev.entity);
      const isBusy = !isOptimistic && this.inFlightEntities.has(dev.entity);

      let primaryActionLabel: string | undefined;
      let primaryActionActive = false;
      let primaryDisabled = false;

      if (!readOnly) {
        if (action.kind === 'service') {
          primaryActionLabel = isBusy ? action.pendingLabel : action.label;
          primaryActionActive = action.isTurnOn;
          primaryDisabled = isBusy;
        } else if (action.kind === 'disabled') {
          primaryActionLabel = '设备离线';
          primaryDisabled = true;
        }
      }

      return {
        id: dev.id,
        category: 'device',
        title: dev.name,
        stateLabel: isBusy ? '执行中…' : st.label,
        stateTone: st.tone,
        subtitle: room ?? '智能设备',
        note: dev.note,
        primaryActionLabel,
        primaryActionActive,
        primaryDisabled,
        primaryBusy: isBusy,
        showMoreInfo: !readOnly,
        x,
        y,
      };
    }

    if (ref.category === 'sprite') {
      const sp = (this.workingConfig.sprites ?? []).find((s) => s.id === ref.id);
      if (!sp) return null;
      return {
        id: sp.id,
        category: 'sprite',
        title: sp.name,
        stateLabel: '像素小物',
        stateTone: 'green',
        note: sp.note,
        x,
        y,
      };
    }

    const f = this.workingConfig.furniture.find((i) => i.id === ref.id);
    if (!f) return null;
    const isCollectible = COLLECTIBLE_KINDS.has(f.kind);
    const kindLabel = FURNITURE_SHORT_LABELS[f.kind] ?? '家具';
    const room = this.getRoomName(f.room);
    return {
      id: f.id,
      category: 'furniture',
      title: f.name || kindLabel,
      stateLabel: isCollectible ? '收藏' : kindLabel,
      stateTone: isCollectible ? 'accent' : 'muted',
      subtitle: room,
      note: f.note,
      x,
      y,
    };
  }

  private openPopoverFor(ref: InteractiveRef, x: number, y: number): void {
    const payload = this.buildPopoverPayload(ref, x, y);
    if (!payload) return;
    this.activePopover = { ref, x, y };
    this.engine?.highlightItem(ref);
    this.hud?.setPopover(payload);
  }

  private refreshActivePopover(): void {
    if (!this.activePopover) return;
    const payload = this.buildPopoverPayload(
      this.activePopover.ref,
      this.activePopover.x,
      this.activePopover.y,
    );
    if (payload) {
      this.hud?.setPopover(payload);
    }
  }

  private dismissPopover(): void {
    if (!this.activePopover) return;
    this.activePopover = null;
    this.engine?.highlightItem(null);
    this.hud?.setPopover(null);
  }

  /**
   * P0-1 & P0-2: Strict current-view save with frozen snapshot, monotonic revision check,
   * and remote fingerprint conflict detection before writing!
   */
  private async saveToHomeAssistantDashboard(): Promise<boolean> {
    if (this.isReadOnly() || !this.workingConfig || !this.baseConfig) return false;
    if (!this._hass?.callWS) {
      this.hud?.showToast('当前环境无 HA WebSocket 连接，请使用「复制 YAML」');
      return false;
    }

    const frozenSnapshot = cloneConfig(this.workingConfig);
    const frozenRevision = this.editRevision;
    const expectedBaseFp = this.baseFingerprint;
    const { urlPath } = parseLovelaceRoute(window.location.pathname);

    try {
      const dashboard = await this._hass.callWS<Record<string, unknown>>({
        type: 'lovelace/config',
        ...(urlPath ? { url_path: urlPath } : {}),
        force: true,
      });

      const resolved = resolveStrictTargetCard(dashboard, window.location.pathname, this.baseConfig);
      if (!resolved.ok) {
        this.hud?.showToast(resolved.reason);
        return false;
      }

      const target = resolved.holder;
      const remoteFp = configFingerprint(target.card);
      if (remoteFp !== expectedBaseFp && this.hud) {
        const overwrite = await this.hud.confirmAction({
          title: '检测到 HA 端配置已更新',
          message:
            '其他设备在你编辑期间修改了这张卡片。直接保存会覆盖远端变更，是否仍用当前本机布局覆盖？',
          confirmLabel: '仍要覆盖保存',
          cancelLabel: '取消并保留草稿',
          danger: true,
        });
        if (!overwrite) {
          this.hud.showToast('已取消保存，本机草稿已保留');
          return false;
        }
      }

      const cleanSnapshot = stripUndefinedDeep(frozenSnapshot);
      const nextCard: Record<string, unknown> = {
        ...target.card,
        ...cleanSnapshot,
        type: 'custom:home-3d-card',
      };

      if (Array.isArray(target.container) && typeof target.key === 'number') {
        target.container[target.key] = nextCard;
      } else if (!Array.isArray(target.container) && typeof target.key === 'string') {
        target.container[target.key] = nextCard;
      }

      await this._hass.callWS({
        type: 'lovelace/config/save',
        ...(urlPath ? { url_path: urlPath } : {}),
        config: dashboard,
      });

      // P0-2: Update baseConfig ONLY to the exact frozen snapshot that was saved!
      this.baseConfig = cloneConfig(frozenSnapshot);
      this.baseFingerprint = configFingerprint(frozenSnapshot);

      // Only clear draft if no newer edits happened while the save request was in flight!
      if (this.editRevision === frozenRevision) {
        this.clearDraft();
        this.syncDraftUi(false);
        this.hud?.showToast('已保存到 HA 仪表盘，Mac / iPad 刷新即同步');
      } else {
        this.syncWorkingToDraft();
        this.hud?.showToast('已保存此前改动；保存期间的新修改保留为未同步草稿');
      }
      return true;
    } catch (err) {
      const msg =
        err && typeof err === 'object' && 'message' in err && typeof (err as { message: unknown }).message === 'string'
          ? (err as { message: string }).message
          : '保存失败';
      this.hud?.showToast(`保存到 HA 失败（${msg}），本机草稿已保留`);
      return false;
    }
  }

  /**
   * Computes an optimistic target state + attributes for 0ms UI/3D feedback before HA WebSocket echoes back.
   */
  private computeOptimisticPrediction(
    domain: string,
    service: string,
    serviceData?: Record<string, unknown>,
  ): { state: string; targetState: string; attributes?: Record<string, unknown> } | null {
    if (domain === 'light' || domain === 'switch' || domain === 'fan' || domain === 'humidifier') {
      if (service === 'turn_on') return { state: 'on', targetState: 'on' };
      if (service === 'turn_off') return { state: 'off', targetState: 'off' };
    }
    if (domain === 'climate') {
      if (service === 'turn_off') {
        return { state: 'off', targetState: 'off', attributes: { hvac_action: 'off' } };
      }
      if (service === 'turn_on' || service === 'set_hvac_mode') {
        const mode =
          typeof serviceData?.hvac_mode === 'string' && serviceData.hvac_mode
            ? serviceData.hvac_mode
            : 'cool';
        const hvacAction =
          mode === 'off' ? 'off' : mode === 'heat' ? 'heating' : mode === 'dry' ? 'drying' : 'cooling';
        return { state: mode, targetState: mode, attributes: { hvac_action: hvacAction } };
      }
    }
    if (domain === 'media_player') {
      if (service === 'media_play') return { state: 'playing', targetState: 'playing' };
      if (service === 'media_pause') return { state: 'paused', targetState: 'paused' };
      if (service === 'turn_off') return { state: 'off', targetState: 'off' };
      if (service === 'turn_on') return { state: 'on', targetState: 'on' };
    }
    return null;
  }

  /**
   * P0-4 & P0-5 + v0.9.0 0ms Optimistic UI:
   * - Explicit `turn_on`/`turn_off` (never blind `toggle`), offline blocking, native `<dialog>` confirm on high-risk switch/pc
   * - Instant 0ms optimistic update on 3D lighting, drawer switch, and popover (no blocking `执行中…` freeze!)
   * - Auto-clears when HA confirms targetState; rolls back with toast on error or 6000ms timeout
   */
  private async executeDeviceControl(dev: DeviceConfig): Promise<void> {
    if (this.isReadOnly() || !this._hass) return;

    const effStates = this.getEffectiveHass()?.states;
    const action = resolveDeviceAction(dev, effStates);
    if (action.kind === 'disabled') {
      this.hud?.showToast(action.reason);
      return;
    }
    if (action.kind === 'more-info') {
      this.openMoreInfo(dev.entity);
      return;
    }

    if (action.confirm && this.hud) {
      const accepted = await this.hud.confirmAction({
        title: action.confirmTitle ?? `确认${action.label}「${dev.name}」？`,
        message: action.confirmMessage ?? `将对 ${dev.entity} 发送 ${action.domain}.${action.service} 指令。`,
        confirmLabel: `确认${action.label}`,
        danger: !action.isTurnOn,
      });
      if (!accepted) return;
    }

    const prediction = this.computeOptimisticPrediction(action.domain, action.service, action.serviceData);
    let overrideEntry: OptimisticOverride | null = null;

    if (prediction) {
      this.clearOptimisticOverride(dev.entity);
      const timer = window.setTimeout(() => {
        if (this.optimisticOverrides.get(dev.entity) !== overrideEntry) return;
        this.optimisticOverrides.delete(dev.entity);
        const eff = this.getEffectiveHass();
        if (eff) {
          this.engine?.setHass(eff);
          this.hud?.setHass(eff);
          this.refreshActivePopover();
        }
        this.hud?.showToast(`${dev.name} 未同步成功，已恢复实际状态`);
      }, OPTIMISTIC_TIMEOUT_MS);

      overrideEntry = {
        state: prediction.state,
        attributes: prediction.attributes,
        targetState: prediction.targetState,
        timer,
      };
      this.optimisticOverrides.set(dev.entity, overrideEntry);

      // Instant 0ms reflection in 3D scene, drawer, and popover!
      const eff = this.getEffectiveHass();
      if (eff) {
        this.engine?.setHass(eff);
        this.hud?.setHass(eff);
        this.refreshActivePopover();
      }
    } else {
      if (this.inFlightEntities.has(dev.entity)) return;
      this.inFlightEntities.add(dev.entity);
      this.hud?.setBusyEntities(this.inFlightEntities);
      this.refreshActivePopover();
    }

    try {
      await this._hass.callService(
        action.domain,
        action.service,
        action.serviceData ?? {},
        action.target ?? {},
      );
      // If real HA already updated to targetState during await, clear override silently
      if (
        overrideEntry &&
        this.optimisticOverrides.get(dev.entity) === overrideEntry &&
        String(this._hass.states?.[dev.entity]?.state ?? '').toLowerCase() ===
          overrideEntry.targetState.toLowerCase()
      ) {
        this.clearOptimisticOverride(dev.entity);
      }
      this.hud?.showToast(`${dev.name} · 已${action.label}`);
    } catch (err) {
      if (overrideEntry && this.optimisticOverrides.get(dev.entity) === overrideEntry) {
        this.clearOptimisticOverride(dev.entity);
        const eff = this.getEffectiveHass();
        if (eff) {
          this.engine?.setHass(eff);
          this.hud?.setHass(eff);
          this.refreshActivePopover();
        }
      }
      const msg =
        err && typeof err === 'object' && 'message' in err && typeof (err as { message: unknown }).message === 'string'
          ? (err as { message: string }).message
          : '服务调用失败';
      this.hud?.showToast(`${dev.name} 未同步成功，已恢复实际状态（${msg}）`);
    } finally {
      if (!prediction) {
        this.inFlightEntities.delete(dev.entity);
        this.hud?.setBusyEntities(this.inFlightEntities);
        this.refreshActivePopover();
      }
    }
  }

  private async executeQuickAction(index: number): Promise<void> {
    if (this.isReadOnly() || !this._hass || !this.workingConfig?.quick_actions) return;
    const qa = this.workingConfig.quick_actions[index];
    if (!qa) return;
    const [domain, service] = qa.service.split('.');
    if (!domain || !service) return;

    const lockKey = typeof qa.target?.entity_id === 'string' ? qa.target.entity_id : qa.service;
    if (this.inFlightEntities.has(lockKey)) return;

    if (qa.confirm && this.hud) {
      const ok = await this.hud.confirmAction({
        title: `执行快捷指令「${qa.label}」？`,
        message: `将调用 ${qa.service}。`,
        confirmLabel: '确认执行',
      });
      if (!ok) return;
    }

    this.inFlightEntities.add(lockKey);
    this.hud?.setBusyEntities(this.inFlightEntities);
    try {
      await this._hass.callService(domain, service, qa.data ?? {}, qa.target ?? {});
      this.hud?.showToast(`已执行：${qa.label}`);
    } catch (err) {
      const msg =
        err && typeof err === 'object' && 'message' in err && typeof (err as { message: unknown }).message === 'string'
          ? (err as { message: string }).message
          : '指令执行失败';
      this.hud?.showToast(`${qa.label} 失败：${msg}`);
    } finally {
      this.inFlightEntities.delete(lockKey);
      this.hud?.setBusyEntities(this.inFlightEntities);
    }
  }

  private openMoreInfo(entityId: string): void {
    if (this.isReadOnly()) return;
    this.dispatchEvent(
      new CustomEvent('hass-more-info', {
        bubbles: true,
        composed: true,
        detail: { entityId },
      }),
    );
  }

  private draftKeyFor(cfg: Pick<Home3DCardConfig, 'layout_id' | 'title'>): string {
    const route = typeof window !== 'undefined' ? window.location.pathname : '/';
    const cardId = cfg.layout_id || cfg.title || 'default';
    return `${DRAFT_STORAGE_PREFIX}${route}:${cardId}`;
  }

  private draftKey(): string {
    return this.draftKeyFor(this.baseConfig ?? { title: 'default' });
  }

  private loadDraftEnvelope(cfg: Pick<Home3DCardConfig, 'layout_id' | 'title'>): DraftEnvelope | null {
    try {
      const raw = localStorage.getItem(this.draftKeyFor(cfg));
      if (!raw) return null;
      const parsed = JSON.parse(raw) as DraftEnvelope;
      if (parsed && parsed.version === 2 && parsed.config && typeof parsed.baseFingerprint === 'string') {
        return parsed;
      }
      return null;
    } catch {
      return null;
    }
  }

  private saveDraftEnvelope(): boolean {
    if (!this.workingConfig || this.isReadOnly()) return false;
    const envelope: DraftEnvelope = {
      version: 2,
      baseFingerprint: this.baseFingerprint,
      savedAt: Date.now(),
      config: this.workingConfig,
    };
    try {
      localStorage.setItem(this.draftKey(), JSON.stringify(envelope));
      return true;
    } catch {
      this.hud?.showToast('本机存储空间不足，自动暂存草稿失败，请及时保存到 HA 或复制 YAML');
      return false;
    }
  }

  private clearDraftFor(cfg: Pick<Home3DCardConfig, 'layout_id' | 'title'>): void {
    try {
      localStorage.removeItem(this.draftKeyFor(cfg));
    } catch {
      // Ignore unavailable storage
    }
  }

  private clearDraft(): void {
    try {
      localStorage.removeItem(this.draftKey());
    } catch {
      // Ignore unavailable storage
    }
  }
}

if (!customElements.get('home-3d-card')) {
  customElements.define('home-3d-card', Home3DCard);
}

declare global {
  interface Window {
    customCards?: Array<{
      type: string;
      name: string;
      description: string;
      preview?: boolean;
    }>;
  }
}

window.customCards = window.customCards ?? [];
if (!window.customCards.some((c) => c.type === 'home-3d-card')) {
  window.customCards.push({
    type: 'home-3d-card',
    name: 'Home 3D Dollhouse Card',
    description: 'Interactive 3D/2D dollhouse floorplan card with live lighting & built-in layout editor.',
    preview: true,
  });
}
