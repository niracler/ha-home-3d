import type {
  DeviceConfig,
  DoorPosterConfig,
  FurnitureConfig,
  FurnitureKind,
  HassEntity,
  Home3DCardConfig,
  HomeAssistant,
  PixelSpriteConfig,
  SelectedItemRef,
} from './types';
import { DEMO_CONFIG } from './demo-layout';
import { DollhouseEngine, type InteractiveRef, type NavKey } from './scene/engine';
import type { MuseumDeviceVisualState, MuseumSpecimen } from './scene/museum-viewer';
import {
  HudController,
  type MuseumDeviceLiveState,
  type MuseumOpenMode,
  type PopoverPayload,
  type TooltipPayload,
} from './ui/hud';
import { EditorController } from './ui/editor';
import { CARD_STYLES } from './ui/styles';
import {
  formatUniqueSubtitle,
  isRedundantBrand,
  MUSEUM_CANONICAL_CATEGORIES,
  normalizeMuseumCategory,
  pickUniqueComment,
  type MuseumCanonicalCategory,
} from './state/copy-dedupe';
import {
  describeDeviceState,
  parseFiniteNumber,
  resolveDeviceAction,
  type ResolvedDeviceAction,
} from './state/entity-state';

export {
  formatUniqueSubtitle,
  MUSEUM_CANONICAL_CATEGORIES,
  normalizeMuseumCategory,
  pickUniqueComment,
  type MuseumCanonicalCategory,
};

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
  console_switch: 'Switch 主机底座',
  keyboard: '机械键盘',
  mouse: '人体工学鼠标',
  power_bank: '磁吸充电宝',
  charger: '氮化镓充电器',
  scale: '智能体脂秤',
  box: '收纳方体',
};

const COLLECTIBLE_KINDS = new Set<FurnitureKind>([
  'dakimakura',
  'blahaj',
  'plush',
  'wall_poster',
  'console_xbox',
  'console_switch',
  'display_cabinet',
  'keyboard',
  'mouse',
  'power_bank',
  'charger',
]);

const NOTABLE_MUSEUM_DEVICE_KINDS = new Set<DeviceConfig['kind']>([
  'pc',
  'raspberry_pi',
  'donut_lamp',
  'desk_lamp',
  'monitor_bar',
  'speaker',
  'tv',
  'vacuum',
]);

function resolveDoorPosterId(wallId: string, offset: number, poster: DoorPosterConfig): string {
  return poster.id ?? `door_poster_${wallId}_${Math.round(offset * 100)}`;
}

const SWITCH_DOMAINS = new Set(['light', 'switch', 'fan', 'humidifier']);

function resolveRoomNameForPoint(
  cfg: Home3DCardConfig | null | undefined,
  roomId?: string,
  x?: number,
  z?: number,
): string | undefined {
  if (!cfg) return undefined;
  if (roomId) {
    const match = cfg.rooms.find((r) => r.id === roomId);
    if (match) return match.name;
  }
  if (typeof x === 'number' && typeof z === 'number') {
    // Pass 1: exact room bounds first so boundary items never mis-assign by array order
    for (const r of cfg.rooms) {
      const boxes = [r.bounds, ...(r.extra_bounds ?? [])];
      for (const b of boxes) {
        if (x >= b.x && x <= b.x + b.width && z >= b.z && z <= b.z + b.depth) {
          return r.name;
        }
      }
    }
    // Pass 2: small 0.12m wall-flush tolerance fallback
    for (const r of cfg.rooms) {
      const boxes = [r.bounds, ...(r.extra_bounds ?? [])];
      for (const b of boxes) {
        if (
          x >= b.x - 0.12 &&
          x <= b.x + b.width + 0.12 &&
          z >= b.z - 0.12 &&
          z <= b.z + b.depth + 0.12
        ) {
          return r.name;
        }
      }
    }
  }
  return undefined;
}

function findDoorPosterById(
  cfg: Home3DCardConfig,
  posterId: string,
): { id: string; poster: DoorPosterConfig; wallId: string; room?: string } | null {
  for (const wall of cfg.walls) {
    const dx = wall.x2 - wall.x1;
    const dz = wall.z2 - wall.z1;
    const len = Math.hypot(dx, dz) || 1;
    for (const op of wall.openings ?? []) {
      if (!op.poster) continue;
      const id = resolveDoorPosterId(wall.id, op.offset, op.poster);
      if (id === posterId) {
        const t = Math.max(0, Math.min(1, op.offset / len));
        const px = wall.x1 + dx * t;
        const pz = wall.z1 + dz * t;
        return {
          id,
          poster: op.poster,
          wallId: wall.id,
          room: resolveRoomNameForPoint(cfg, undefined, px, pz),
        };
      }
    }
  }
  return null;
}

function inferFurnitureMuseumCategory(kind: FurnitureKind): MuseumCanonicalCategory {
  if (
    kind === 'wall_poster' ||
    kind === 'blahaj' ||
    kind === 'dakimakura' ||
    kind === 'plush' ||
    kind === 'display_cabinet'
  ) {
    return '藏品';
  }
  if (
    kind === 'keyboard' ||
    kind === 'mouse' ||
    kind === 'console_xbox' ||
    kind === 'console_switch' ||
    kind === 'power_bank' ||
    kind === 'charger'
  ) {
    return '数码';
  }
  if (kind === 'fridge' || kind === 'washer' || kind === 'kitchen_counter') {
    return '家电';
  }
  return '家居';
}

function inferDeviceMuseumCategory(kind: DeviceConfig['kind']): MuseumCanonicalCategory {
  if (
    kind === 'pc' ||
    kind === 'raspberry_pi' ||
    kind === 'tv' ||
    kind === 'media_box' ||
    kind === 'speaker'
  ) {
    return '数码';
  }
  return '家电';
}

function isMuseumEligibleFurniture(f: FurnitureConfig): boolean {
  return Boolean(f.museum || COLLECTIBLE_KINDS.has(f.kind));
}

function isMuseumEligibleDevice(d: DeviceConfig): boolean {
  return Boolean(d.museum || NOTABLE_MUSEUM_DEVICE_KINDS.has(d.kind));
}

interface ItemBasePresentation {
  ref: InteractiveRef;
  title: string;
  room?: string;
  note?: string;
  brand?: string;
  model?: string;
  url?: string;
}

/** Single authoritative presentation extractor shared across State 1 (Hover), State 2 (Click), and State 3 (3D). */
function resolveBasePresentation(
  cfg: Home3DCardConfig,
  ref: InteractiveRef,
): ItemBasePresentation | null {
  if (ref.category === 'furniture') {
    const f = cfg.furniture.find((i) => i.id === ref.id);
    if (!f) return null;
    const title = f.name || FURNITURE_SHORT_LABELS[f.kind] || '家具';
    return {
      ref,
      title,
      room: resolveRoomNameForPoint(cfg, f.room, f.x, f.z),
      note: pickUniqueComment(title, f.museum?.comment, f.note),
      brand: f.museum?.brand,
      model: f.museum?.model,
      url: f.museum?.url ?? f.url,
    };
  }
  if (ref.category === 'device') {
    const d = cfg.devices.find((i) => i.id === ref.id);
    if (!d) return null;
    return {
      ref,
      title: d.name,
      room: resolveRoomNameForPoint(cfg, d.room, d.x, d.z),
      note: pickUniqueComment(d.name, d.museum?.comment, d.note),
      brand: d.museum?.brand,
      model: d.museum?.model,
      url: d.museum?.url ?? d.url,
    };
  }
  if (ref.category === 'door_poster') {
    const found = findDoorPosterById(cfg, ref.id);
    if (!found) return null;
    const title = found.poster.name || '门挂画';
    return {
      ref,
      title,
      room: found.room,
      note: pickUniqueComment(title, found.poster.museum?.comment, found.poster.note),
      brand: found.poster.museum?.brand,
      model: found.poster.museum?.model,
      url: found.poster.museum?.url,
    };
  }
  const sp = (cfg.sprites ?? []).find((s) => s.id === ref.id);
  if (!sp) return null;
  return {
    ref,
    title: sp.name,
    room: resolveRoomNameForPoint(cfg, undefined, sp.x, sp.z),
    note: pickUniqueComment(sp.name, undefined, sp.note),
  };
}

function buildSpecimenFromSprite(sp: PixelSpriteConfig, cfg?: Home3DCardConfig | null): MuseumSpecimen {
  return {
    id: sp.id,
    key: `sprite:${sp.id}`,
    ref: { category: 'sprite', id: sp.id },
    kind: 'sprite',
    title: sp.name,
    category: '藏品',
    room: resolveRoomNameForPoint(cfg, undefined, sp.x, sp.z),
    comment: pickUniqueComment(sp.name, undefined, sp.note),
    spriteConfig: sp,
  };
}

function buildSpecimenFromFurniture(f: FurnitureConfig, cfg?: Home3DCardConfig | null): MuseumSpecimen {
  const kindLabel = FURNITURE_SHORT_LABELS[f.kind] ?? '家具';
  const title = f.name || kindLabel;
  return {
    id: f.id,
    key: `furniture:${f.id}`,
    ref: { category: 'furniture', id: f.id },
    kind: 'furniture',
    title,
    category: normalizeMuseumCategory(f.museum?.category, inferFurnitureMuseumCategory(f.kind)),
    room: resolveRoomNameForPoint(cfg, f.room, f.x, f.z),
    brand: f.museum?.brand,
    model: f.museum?.model,
    price: f.museum?.price,
    acquired: f.museum?.acquired,
    comment: pickUniqueComment(title, f.museum?.comment, f.note),
    specs: f.specs,
    url: f.museum?.url ?? f.url,
    featured: f.museum?.featured,
    museum: f.museum,
    furnitureConfig: f,
  };
}

function buildSpecimenFromDevice(d: DeviceConfig, cfg?: Home3DCardConfig | null): MuseumSpecimen {
  return {
    id: d.id,
    key: `device:${d.id}`,
    ref: { category: 'device', id: d.id },
    kind: 'device',
    title: d.name,
    category: normalizeMuseumCategory(d.museum?.category, inferDeviceMuseumCategory(d.kind)),
    room: resolveRoomNameForPoint(cfg, d.room, d.x, d.z),
    brand: d.museum?.brand,
    model: d.museum?.model,
    price: d.museum?.price,
    acquired: d.museum?.acquired,
    comment: pickUniqueComment(d.name, d.museum?.comment, d.note),
    specs: d.specs,
    url: d.museum?.url ?? d.url,
    featured: d.museum?.featured,
    museum: d.museum,
    deviceConfig: d,
  };
}

function buildSpecimenFromDoorPoster(
  id: string,
  poster: DoorPosterConfig,
  room?: string,
): MuseumSpecimen {
  const title = poster.name || '门挂画';
  return {
    id,
    key: `door_poster:${id}`,
    ref: { category: 'door_poster', id },
    kind: 'door_poster',
    title,
    category: normalizeMuseumCategory(poster.museum?.category, '藏品'),
    room,
    brand: poster.museum?.brand,
    model: poster.museum?.model,
    price: poster.museum?.price,
    acquired: poster.museum?.acquired,
    comment: pickUniqueComment(title, poster.museum?.comment, poster.note),
    url: poster.museum?.url,
    featured: poster.museum?.featured,
    museum: poster.museum,
    doorPosterConfig: poster,
  };
}

export function collectMuseumSpecimens(cfg: Home3DCardConfig): MuseumSpecimen[] {
  const list: MuseumSpecimen[] = [];
  const seen = new Set<string>();
  const pushUnique = (s: MuseumSpecimen) => {
    if (seen.has(s.key)) return;
    seen.add(s.key);
    list.push(s);
  };

  for (const f of cfg.furniture ?? []) {
    if (isMuseumEligibleFurniture(f)) {
      pushUnique(buildSpecimenFromFurniture(f, cfg));
    }
  }
  for (const d of cfg.devices ?? []) {
    if (isMuseumEligibleDevice(d)) {
      pushUnique(buildSpecimenFromDevice(d, cfg));
    }
  }
  for (const wall of cfg.walls ?? []) {
    const dx = wall.x2 - wall.x1;
    const dz = wall.z2 - wall.z1;
    const len = Math.hypot(dx, dz) || 1;
    for (const op of wall.openings ?? []) {
      if (!op.poster) continue;
      const id = resolveDoorPosterId(wall.id, op.offset, op.poster);
      const t = Math.max(0, Math.min(1, op.offset / len));
      const room = resolveRoomNameForPoint(cfg, undefined, wall.x1 + dx * t, wall.z1 + dz * t);
      pushUnique(buildSpecimenFromDoorPoster(id, op.poster, room));
    }
  }

  return list.sort((a, b) => {
    const rank = (s: MuseumSpecimen) => (s.featured ? 0 : s.museum ? 1 : 2);
    return rank(a) - rank(b);
  });
}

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
  const normalized: Record<string, unknown> = {};
  for (const [key, val] of Object.entries(rec)) {
    if (key === 'type' || val === undefined) continue;
    normalized[key] = val;
  }
  for (const arrKey of [
    'presets',
    'alerts',
    'quick_actions',
    'remote_sections',
    'machines',
    'rooms',
    'walls',
    'furniture',
    'sprites',
    'devices',
  ]) {
    if (normalized[arrKey] === undefined) {
      normalized[arrKey] = [];
    }
  }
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
  baseConfig: Partial<Pick<Home3DCardConfig, 'layout_id' | 'title' | 'rooms'>>,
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
  /** Latest desired UI state shown immediately (0ms) */
  state: string;
  attributes?: Record<string, unknown>;
  /** Target state of the single currently in-flight command awaiting HA confirmation */
  inFlightTarget: string;
  /** Canonical signature of the in-flight service call (domain/service/data/target) */
  inFlightActionKey: string;
  inFlightServiceSettled: boolean;
  /** True when the visual optimistic overlay timed out while the command lock remains held */
  visualExpired: boolean;
  /** Latest desired target state (coalesces rapid clicks while inFlightTarget is awaiting confirmation) */
  desiredTarget: string;
  /** Queued follow-up action dispatched automatically once inFlightTarget confirms if desiredTarget differs */
  pendingAction: Extract<ResolvedDeviceAction, { kind: 'service' }> | null;
  pendingDev: DeviceConfig;
  pendingIsInlineSwitch: boolean;
  timer: number;
}

const OPTIMISTIC_TIMEOUT_MS = 6000;

export class Home3DCard extends HTMLElement {
  private static readonly activeInstances = new Set<Home3DCard>();
  private static activeShortcutOwner: Home3DCard | null = null;

  private readonly shadow: ShadowRoot;
  private readonly rootEl: HTMLDivElement;
  private readonly stageEl: HTMLDivElement;

  private engine: DollhouseEngine | null = null;
  private hud: HudController | null = null;
  private static readonly dashboardSaveQueues = new Map<string, Promise<void>>();

  private static async runSerializedDashboardSave<T>(
    dashboardKey: string,
    fn: () => Promise<T>,
  ): Promise<T> {
    const prev = Home3DCard.dashboardSaveQueues.get(dashboardKey) ?? Promise.resolve();
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const tail = prev
      .catch(() => {})
      .then(() => gate);
    Home3DCard.dashboardSaveQueues.set(dashboardKey, tail);
    await prev.catch(() => {});
    try {
      return await fn();
    } finally {
      release();
      if (Home3DCard.dashboardSaveQueues.get(dashboardKey) === tail) {
        Home3DCard.dashboardSaveQueues.delete(dashboardKey);
      }
    }
  }

  private editor: EditorController | null = null;

  /** Immutable instance-level readonly lock (cannot be bypassed by empty/invalid config fallback!) */
  private forceReadonly = false;
  private interactiveEnabled = true;

  private baseConfig: Home3DCardConfig | null = null;
  private baseFingerprint = '';
  /** Identity and fingerprint of the raw HA-stored card config (preserved even under DEMO_CONFIG fallback) */
  private storedCardIdentity: Partial<Pick<Home3DCardConfig, 'layout_id' | 'title' | 'rooms'>> = {
    rooms: [],
  };
  private storedBaseFingerprint = '';
  private workingConfig: Home3DCardConfig | null = null;
  private editRevision = 0;
  private undoStack: HistoryEntry[] = [];
  private redoStack: HistoryEntry[] = [];
  private _hass: HomeAssistant | undefined;
  private liveHaConnected = false;
  private staticStates: Record<string, HassEntity> = {};
  private snapshotStates: Record<string, HassEntity> = {};
  private lastSnapshotSuccessAt = 0;
  private snapshotPollingStartedAt = 0;
  private snapshotTimer: number | null = null;
  private snapshotStaleTimer: number | null = null;
  private snapshotAbort: AbortController | null = null;
  private editMode = false;
  private pendingConflictingDraft: DraftEnvelope | null = null;
  private activePopover: { ref: InteractiveRef; x: number; y: number } | null = null;
  private museumReturnRef: InteractiveRef | null = null;
  private readonly inFlightEntities = new Set<string>();
  private readonly entityServiceQueues = new Map<string, Promise<void>>();
  private cmdSeqCounter = 0;
  private readonly latestEntityCmdSeq = new Map<string, number>();

  // Strict watched-entity filtering & gesture-deferred HUD coalescing
  private sceneEntities = new Set<string>();
  private hudEntities = new Set<string>();
  private prevWatchedStates = new Map<string, HassEntity | undefined>();
  private pendingHudFlush = false;

  // 0ms Optimistic UI overrides (auto-cleared on confirmation or rolled back after 6000ms/error)
  private readonly optimisticOverrides = new Map<string, OptimisticOverride>();

  // Local-only visitor sandbox overrides in readonly blog embeds (ZERO HA service calls!)
  private sandboxMode = false;
  private readonly sandboxOverrides = new Map<
    string,
    { state: string; attributes?: Record<string, unknown> }
  >();
  private readonly spriteQuoteIndex = new Map<string, number>();

  // Keyboard navigation & focus tracking
  private lastHoveredRef: InteractiveRef | null = null;
  private readonly heldPanModifiers = new Set<string>();
  private readonly heldNavCodeMap = new Map<string, NavKey>();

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
    const demoFallback = hasValidRooms ? null : cloneConfig(DEMO_CONFIG);
    if (demoFallback) {
      delete demoFallback.layout_id;
    }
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
          ...demoFallback!,
          ...(config?.layout_id !== undefined ? { layout_id: config.layout_id } : {}),
          ...(config?.title !== undefined ? { title: config.title } : {}),
          ...(requestedReadOnly ? { readonly: true } : {}),
          ...(config?.show_drawer !== undefined ? { show_drawer: config.show_drawer } : {}),
          ...(config?.show_time_scrubber !== undefined ? { show_time_scrubber: config.show_time_scrubber } : {}),
          ...(config?.default_mode ? { default_mode: config.default_mode } : {}),
          ...(config?.theme_mode ? { theme_mode: config.theme_mode } : {}),
        };

    const prevKey = this.baseConfig ? this.draftKeyFor(this.storedCardIdentity) : null;
    const nextIdentity: Partial<Pick<Home3DCardConfig, 'layout_id' | 'title' | 'rooms'>> = {
      layout_id:
        typeof config?.layout_id === 'string' && config.layout_id.trim()
          ? config.layout_id
          : undefined,
      title:
        typeof config?.title === 'string' && config.title.trim() ? config.title : undefined,
      rooms: hasValidRooms ? cloneConfig(merged).rooms : [],
    };
    const nextKey = this.draftKeyFor(nextIdentity);
    if (prevKey !== nextKey) {
      this.undoStack = [];
      this.redoStack = [];
      this.snapshotStates = {};
      this.lastSnapshotSuccessAt = 0;
    }

    this.baseConfig = cloneConfig(merged);
    this.baseFingerprint = configFingerprint(merged);
    this.storedCardIdentity = nextIdentity;
    this.storedBaseFingerprint = configFingerprint((config ?? {}) as Partial<Home3DCardConfig>);
    this.editRevision = 0;

    // P0-3 & P0-8: Never load local drafts in readonly mode or for ambiguous twin cards; detect stale baseFingerprint!
    const draftEnv =
      requestedReadOnly || this.isDraftKeyAmbiguous(nextKey)
        ? null
        : this.loadDraftEnvelope(nextIdentity);
    let appliedDraft = false;
    let conflictingDraft: DraftEnvelope | null = null;

    if (draftEnv) {
      if (draftEnv.baseFingerprint === this.baseFingerprint) {
        if (configFingerprint(draftEnv.config) !== this.baseFingerprint) {
          this.workingConfig = cloneConfig(draftEnv.config);
          appliedDraft = true;
        } else {
          this.clearDraftFor(nextIdentity);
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
    } else {
      this.style.removeProperty('height');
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
    addScene(cfg.weather_entity);
    addScene(cfg.person_entity);
    addScene(cfg.trace_underlay?.camera_entity);
    for (const w of cfg.walls) {
      for (const op of w.openings ?? []) {
        addScene(op.entity);
      }
    }
    for (const d of cfg.devices) {
      addScene(d.entity);
      addScene(d.load_entity);
      for (const linked of d.linked_entities ?? []) {
        addScene(linked);
      }
      // Also honor optional aux_entities if present in user configs
      const aux = (d as unknown as { aux_entities?: string[] }).aux_entities;
      if (Array.isArray(aux)) {
        for (const a of aux) addScene(a);
      }
    }

    addHud(cfg.lunar_entity);
    for (const r of cfg.rooms) {
      addScene(r.temperature_entity);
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
    const hasSandbox = this.isReadOnly() && this.sandboxMode && this.sandboxOverrides.size > 0;
    if (this.optimisticOverrides.size === 0 && !hasSandbox) return this._hass;
    const states: Record<string, HassEntity> = { ...this._hass.states };
    if (hasSandbox) {
      for (const [entityId, ov] of this.sandboxOverrides.entries()) {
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
    }
    for (const [entityId, ov] of this.optimisticOverrides.entries()) {
      if (ov.visualExpired) continue;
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
        if (this.pendingConflictingDraft !== draft) return;
        this.pendingConflictingDraft = null;
        this.hud?.setDraftConflict(null);
        this.workingConfig = cloneConfig(draft.config);
        this.editRevision++;
        this.applyWorkingConfig(true);
        this.syncWorkingToDraft();
        this.hud?.showToast('已恢复本机草稿，确认后请点击「保存到 HA 仪表盘」');
      },
      () => {
        if (this.pendingConflictingDraft !== draft) return;
        this.pendingConflictingDraft = null;
        this.hud?.setDraftConflict(null);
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
      this.hud?.setHaEmbedded(this.liveHaConnected);
      this.editor?.setCanSaveToHA(!this.isReadOnly() && this.liveHaConnected);
    }
    if (this.liveHaConnected) {
      this.stopSnapshotPolling();
      this.hud?.setSnapshotStale(false);
    }

    // Serialized per-entity reconciliation:
    // - Confirm ONLY against `inFlightTarget` once its service call settled
    // - If user toggled again while waiting (`desiredTarget !== inFlightTarget`), keep UI pinned to
    //   `desiredTarget` and automatically dispatch the coalesced follow-up command!
    let overrideCleared = false;
    const followUpsToDispatch: Array<{ entityId: string; ov: OptimisticOverride }> = [];
    if (this.optimisticOverrides.size > 0 && hass?.states) {
      for (const [entityId, ov] of Array.from(this.optimisticOverrides.entries())) {
        const realRaw = hass.states[entityId]?.state;
        if (realRaw === undefined) continue;
        const realLower = String(realRaw).toLowerCase();
        const inFlightLower = ov.inFlightTarget.toLowerCase();
        const desiredLower = ov.desiredTarget.toLowerCase();
        if (ov.inFlightServiceSettled && realLower === inFlightLower) {
          if (ov.pendingAction) {
            followUpsToDispatch.push({ entityId, ov });
          } else if (desiredLower === inFlightLower) {
            this.clearOptimisticOverride(entityId);
            overrideCleared = true;
          }
        }
      }
    }
    for (const { entityId, ov } of followUpsToDispatch) {
      this.promoteQueuedFollowUp(entityId, ov);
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
        this.hud?.setTooltip(null, true);
        this.hud?.showSpeechBubble(null);
        this.hud?.setActiveRoom(roomId);
        this.engine?.focusRoom(roomId, true);
      },
      onToggleViewMode: (mode) => {
        this.dismissPopover();
        this.hud?.setTooltip(null, true);
        this.hud?.showSpeechBubble(null);
        this.engine?.setViewMode(mode, true);
      },
      onRotateView: () => {
        this.dismissPopover();
        this.hud?.setTooltip(null, true);
        this.hud?.showSpeechBubble(null);
        this.engine?.rotateOrbitQuarter();
      },
      onScrubHour: (hour) => {
        this.engine?.setManualHour(hour);
      },
      onToggleRain: () => {
        this.hud?.toggleRain();
      },
      onRainOverrideChange: (override) => {
        this.engine?.setRainOverride(override);
      },
      onToggleEditMode: () => {
        if (this.isReadOnly()) return;
        this.setEditMode(!this.editMode);
      },
      onOpenMuseum: () => {
        this.museumReturnRef = null;
        this.openMuseum(undefined, 'catalog');
      },
      onGetMuseumDeviceState: (deviceId) => this.resolveMuseumDeviceLiveState(deviceId),
      onMuseumDeviceControl: (deviceId) => {
        if (this.isReadOnly() && !this.sandboxMode) return;
        const dev = this.workingConfig?.devices.find((d) => d.id === deviceId);
        if (dev) void this.executeDeviceControl(dev);
      },
      onMuseumDeviceMoreInfo: (deviceId) => {
        if (this.isReadOnly()) return;
        const dev = this.workingConfig?.devices.find((d) => d.id === deviceId);
        if (dev) {
          this.museumReturnRef = null;
          this.hud?.closeMuseumModal(false);
          this.openMoreInfo(dev.entity);
        }
      },
      onToggleHeatmap: (enabled) => {
        this.engine?.setHeatmapEnabled(enabled);
      },
      onSelectPreset: (presetId) => {
        const preset = this.workingConfig?.presets?.find((p) => p.id === presetId);
        if (!preset) return;
        this.dismissPopover();
        this.hud?.setTooltip(null);
        this.hud?.showSpeechBubble(null);
        this.hud?.setActiveRoom(preset.room ?? null);
        this.engine?.focusPreset(preset, true);
      },
      onToggleSandbox: (enabled) => {
        this.toggleSandboxMode(enabled);
      },
      onDrawerToggle: (open) => {
        this.engine?.setDrawerOpen(open);
        if (open && this.pendingHudFlush) {
          this.pendingHudFlush = false;
          const eff = this.getEffectiveHass();
          if (eff) this.hud?.setHass(eff);
        }
      },
      onResetCamera: () => {
        this.dismissPopover();
        this.hud?.showSpeechBubble(null);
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
      onPopoverPrimaryAction: (id) => {
        if (this.activePopover?.ref.category === 'sprite') {
          const sp = (this.workingConfig?.sprites ?? []).find((s) => s.id === id);
          if (sp?.quotes && sp.quotes.length > 0) {
            const idx = this.spriteQuoteIndex.get(id) ?? 0;
            const text = sp.quotes[idx % sp.quotes.length];
            this.spriteQuoteIndex.set(id, (idx + 1) % sp.quotes.length);
            const anchor = this.engine?.projectItemAnchor({ category: 'sprite', id }) ?? {
              x: this.activePopover.x,
              y: this.activePopover.y,
            };
            this.dismissPopover(false);
            this.engine?.highlightItem({ category: 'sprite', id });
            this.hud?.showSpeechBubble({ id: sp.id, speaker: sp.name, text, x: anchor.x, y: anchor.y });
          }
          return;
        }
        if (this.isReadOnly() && !this.sandboxMode) return;
        const dev = this.workingConfig?.devices.find((d) => d.id === id);
        if (dev) void this.executeDeviceControl(dev);
      },
      onPopoverMoreInfo: (deviceId) => {
        if (this.isReadOnly()) return;
        const dev = this.workingConfig?.devices.find((d) => d.id === deviceId);
        this.dismissPopover();
        if (dev) this.openMoreInfo(dev.entity);
      },
      onPopoverInspect3D: () => {
        if (!this.activePopover) return;
        const ref = this.activePopover.ref;
        this.dismissPopover(false);
        this.museumReturnRef = ref;
        this.openMuseum(ref, 'single');
      },
      onMuseumClose: () => {
        const retRef = this.museumReturnRef;
        this.museumReturnRef = null;
        if (retRef && !this.editMode) {
          const anchor = this.engine?.projectItemAnchor(retRef) ?? {
            x: Math.round((this.rootEl.clientWidth || 320) * 0.5),
            y: Math.round((this.rootEl.clientHeight || 320) * 0.45),
          };
          this.openPopoverFor(retRef, anchor.x, anchor.y, true);
        }
      },
      onLocateInRoom: (ref) => {
        this.museumReturnRef = null;
        this.hud?.closeMuseumModal();
        this.engine?.highlightItem(ref);
        this.engine?.focusItem(ref, true);
      },
      onPopoverClose: () => {
        this.activePopover = null;
        this.engine?.highlightItem(null);
        this.engine?.restorePreNudgePose();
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
        }
        // Always refresh HUD tabs/drawer labels even for metadata-only renames without rebuilding Three.js
        this.hud?.setConfig(nextCfg);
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
        this.hud?.showSpeechBubble(null);
        const ref: InteractiveRef = { category: 'device', id: deviceId };
        const anchor = this.engine?.nudgeTowardItem(ref) ?? { x, y };
        this.openPopoverFor(ref, anchor.x, anchor.y);
      },
      onSpriteTap: (spriteId, x, y) => {
        // Unified Three-in-One rule: clicking a sprite opens its State 2 card preserving its 碎碎念 verbatim,
        // with playful quotes available as an inline action inside the card!
        this.hud?.showSpeechBubble(null);
        const ref: InteractiveRef = { category: 'sprite', id: spriteId };
        const anchor = this.engine?.nudgeTowardItem(ref) ?? { x, y };
        this.openPopoverFor(ref, anchor.x, anchor.y);
      },
      onFurnitureTap: (furnitureId, x, y) => {
        this.hud?.showSpeechBubble(null);
        const f = this.workingConfig?.furniture.find((i) => i.id === furnitureId);
        if (!f) return;
        if (f.kind === 'blahaj') {
          this.engine?.triggerItemBounce(furnitureId);
        }
        // Unified Three-in-One rule: EVERY hoverable object can be clicked to expand its State 2 card!
        const ref: InteractiveRef = { category: 'furniture', id: furnitureId };
        const anchor = this.engine?.nudgeTowardItem(ref) ?? { x, y };
        this.openPopoverFor(ref, anchor.x, anchor.y);
      },
      onDoorPosterTap: (posterId, x, y) => {
        this.hud?.showSpeechBubble(null);
        const ref: InteractiveRef = { category: 'door_poster', id: posterId };
        const anchor = this.engine?.nudgeTowardItem(ref) ?? { x, y };
        this.openPopoverFor(ref, anchor.x, anchor.y);
      },
      onEmptyTap: () => {
        this.hud?.showSpeechBubble(null);
        this.dismissPopover(true);
      },
      onCameraMove: () => {
        this.hud?.setTooltip(null, true);
        this.hud?.showSpeechBubble(null);
        this.dismissPopover(false);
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
      onRoomSync: (roomId) => {
        this.hud?.setActiveRoom(roomId);
      },
      onCameraMovedChange: (moved) => {
        this.hud?.setCameraMoved(moved);
      },
      onHoverItem: (hover) => {
        if (!hover) {
          this.lastHoveredRef = null;
          this.hud?.setTooltip(null);
          return;
        }
        this.lastHoveredRef = hover.ref;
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
      this.hud.setHaEmbedded(this.liveHaConnected);
      this.rebuildWatchedEntitySets(this.workingConfig);
      for (const id of this.hudEntities) {
        this.prevWatchedStates.set(id, this._hass.states?.[id]);
      }
      const eff = this.getEffectiveHass()!;
      this.engine.setHass(eff);
      this.hud.setHass(eff);
      this.editor.setCanSaveToHA(!this.isReadOnly() && Boolean(this._hass.callWS));
    } else {
      this.hud.setHaEmbedded(false);
      this.syncReadOnlyStatesIfNeeded();
    }
    this.configureSnapshotPolling();

    Home3DCard.activeInstances.add(this);
    this.addEventListener('pointerdown', this.onCardActivate, true);
    this.addEventListener('focusin', this.onCardActivate, true);
    window.addEventListener('keydown', this.onKeyDown, true);
    window.addEventListener('keyup', this.onKeyUp, true);
    window.addEventListener('blur', this.onWindowBlur);
    window.addEventListener('resize', this.onWindowResize);
    window.addEventListener('scroll', this.onAncestorScroll, true);
    document.addEventListener('visibilitychange', this.onVisibilityChange);
  }

  disconnectedCallback(): void {
    Home3DCard.activeInstances.delete(this);
    if (Home3DCard.activeShortcutOwner === this) {
      Home3DCard.activeShortcutOwner = null;
    }
    this.removeEventListener('pointerdown', this.onCardActivate, true);
    this.removeEventListener('focusin', this.onCardActivate, true);
    window.removeEventListener('keydown', this.onKeyDown, true);
    window.removeEventListener('keyup', this.onKeyUp, true);
    window.removeEventListener('blur', this.onWindowBlur);
    window.removeEventListener('resize', this.onWindowResize);
    window.removeEventListener('scroll', this.onAncestorScroll, true);
    document.removeEventListener('visibilitychange', this.onVisibilityChange);
    this.editMode = false;
    this.activePopover = null;
    this.museumReturnRef = null;
    this.heldPanModifiers.clear();
    this.heldNavCodeMap.clear();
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

    this.snapshotPollingStartedAt = Date.now();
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
    const referenceTs =
      this.lastSnapshotSuccessAt > 0 ? this.lastSnapshotSuccessAt : this.snapshotPollingStartedAt;
    const isStale = referenceTs > 0 && Date.now() - referenceTs > staleThreshold;
    this.hud?.setSnapshotStale(isStale);
  }

  private stopSnapshotPolling(): void {
    this.snapshotPollingStartedAt = 0;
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

  private isExternalDialog(ev: KeyboardEvent): boolean {
    const path = typeof ev.composedPath === 'function' ? ev.composedPath() : [ev.target];
    for (const node of path) {
      if (!(node instanceof Element)) continue;
      const tag = node.tagName.toLowerCase();
      if (
        tag === 'ha-dialog' ||
        tag === 'ha-quick-bar' ||
        tag === 'ha-more-info-dialog' ||
        tag === 'mwc-dialog' ||
        tag === 'md-dialog'
      ) {
        return true;
      }
      if (tag === 'dialog' && !this.rootEl.contains(node)) {
        return true;
      }
    }
    return false;
  }

  private isTextInputElement(el: Element | null): boolean {
    if (!el) return false;
    const tag = el.tagName.toLowerCase();
    if (tag === 'textarea' || tag === 'select') return true;
    if (tag === 'input') {
      const type = (el.getAttribute('type') ?? 'text').toLowerCase();
      return !['checkbox', 'radio', 'button', 'submit', 'reset', 'range'].includes(type);
    }
    if (el instanceof HTMLElement && el.isContentEditable) return true;
    const role = el.getAttribute('role');
    return role === 'textbox' || role === 'combobox';
  }

  private isTextInputOrExternalDialog(ev: KeyboardEvent): boolean {
    if (this.isExternalDialog(ev)) return true;
    const path = typeof ev.composedPath === 'function' ? ev.composedPath() : [ev.target];
    for (const node of path) {
      if (node instanceof Element && this.isTextInputElement(node)) {
        return true;
      }
    }
    const active = (this.shadow.activeElement ?? document.activeElement) as Element | null;
    return this.isTextInputElement(active);
  }

  /**
   * Returns true when focus or event target is on an interactive UI control (button, tab, switch,
   * link, summary, or inside drawer/editor/popover/dock) so scene shortcuts NEVER hijack native keys.
   */
  private isInteractiveControlTarget(ev: KeyboardEvent, includePanelContainers = true): boolean {
    const checkEl = (node: Element): boolean => {
      const tag = node.tagName.toLowerCase();
      if (
        tag === 'button' ||
        tag === 'a' ||
        tag === 'summary' ||
        tag === 'input' ||
        tag === 'textarea' ||
        tag === 'select'
      ) {
        return true;
      }
      const role = node.getAttribute('role');
      if (
        role === 'button' ||
        role === 'tab' ||
        role === 'switch' ||
        role === 'slider' ||
        role === 'menuitem' ||
        role === 'option' ||
        role === 'link'
      ) {
        return true;
      }
      if (
        includePanelContainers &&
        (node.classList.contains('drawer') ||
          node.classList.contains('editor-panel') ||
          node.classList.contains('device-popover') ||
          node.classList.contains('dock'))
      ) {
        return true;
      }
      return false;
    };

    const path = typeof ev.composedPath === 'function' ? ev.composedPath() : [ev.target];
    for (const node of path) {
      if (node instanceof Element && checkEl(node)) {
        return true;
      }
    }
    const active = (this.shadow.activeElement ?? document.activeElement) as Element | null;
    if (active && active !== document.body && active !== this && active !== this.rootEl) {
      if (checkEl(active)) return true;
      if (
        includePanelContainers &&
        active.closest?.('.drawer, .editor-panel, .device-popover, .dock')
      ) {
        return true;
      }
    }
    return false;
  }

  private readonly onCardActivate = (): void => {
    Home3DCard.activeShortcutOwner = this;
  };

  private isCardVisibleForShortcuts(): boolean {
    if (document.hidden || !this.interactiveEnabled || !this.isConnected) return false;
    const rect = this.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0;
  }

  private ownsKeyboardShortcuts(ev: KeyboardEvent): boolean {
    if (!this.isCardVisibleForShortcuts()) return false;
    if (
      this.hud?.isConfirmDialogOpen() ||
      this.hud?.isShortcutsHelpOpen() ||
      this.hud?.isMuseumOpen()
    ) {
      return true;
    }
    const path = typeof ev.composedPath === 'function' ? ev.composedPath() : [];
    if (path.includes(this) || this.shadow.activeElement !== null) {
      Home3DCard.activeShortcutOwner = this;
      return true;
    }
    let visibleCount = 0;
    for (const inst of Home3DCard.activeInstances) {
      if (inst.isCardVisibleForShortcuts()) visibleCount++;
    }
    if (visibleCount <= 1) return true;
    return Home3DCard.activeShortcutOwner === this;
  }

  private mapToNavKey(ev: KeyboardEvent): NavKey | null {
    switch (ev.key) {
      case 'ArrowUp':
        return 'w';
      case 'ArrowDown':
        return 's';
      case 'ArrowLeft':
        return 'a';
      case 'ArrowRight':
        return 'd';
      default: {
        const lower = ev.key.toLowerCase();
        if (lower === 'w' || lower === 'a' || lower === 's' || lower === 'd' || lower === 'q' || lower === 'e') {
          return lower;
        }
        return null;
      }
    }
  }

  private onWindowBlur = (): void => {
    this.heldPanModifiers.clear();
    this.heldNavCodeMap.clear();
    this.engine?.setPanModifierActive(false);
    this.engine?.clearHeldNavKeys();
  };

  private onWindowResize = (): void => {
    if (!this.activePopover || !this.engine) return;
    const anchor = this.engine.projectItemAnchor(this.activePopover.ref);
    if (anchor) {
      this.activePopover.x = anchor.x;
      this.activePopover.y = anchor.y;
      this.refreshActivePopover();
    }
  };

  private onAncestorScroll = (ev: Event): void => {
    if (!this.activePopover) return;
    const path = typeof ev.composedPath === 'function' ? ev.composedPath() : [];
    if (path.includes(this.rootEl)) return;

    const rect = this.getBoundingClientRect();
    const vh = window.innerHeight || document.documentElement.clientHeight;
    const vw = window.innerWidth || document.documentElement.clientWidth;
    if (rect.bottom <= 48 || rect.top >= vh - 48 || rect.right <= 48 || rect.left >= vw - 48) {
      this.dismissPopover(false);
      return;
    }
    this.refreshActivePopover();
  };

  private onKeyUp = (ev: KeyboardEvent): void => {
    if (ev.code === 'Space' || ev.key === ' ') {
      this.heldPanModifiers.delete('Space');
      this.engine?.setPanModifierActive(this.heldPanModifiers.size > 0);
    } else if (ev.key === 'Shift') {
      this.heldPanModifiers.delete('Shift');
      this.engine?.setPanModifierActive(this.heldPanModifiers.size > 0);
    }

    const tracked = this.heldNavCodeMap.get(ev.code) ?? this.mapToNavKey(ev);
    if (tracked) {
      this.heldNavCodeMap.delete(ev.code);
      // Keep nav key held only if another physical key mapped to the same direction is still pressed
      const stillHeld = Array.from(this.heldNavCodeMap.values()).includes(tracked);
      if (!stillHeld) {
        this.engine?.setNavKeyHeld(tracked, false);
      }
    }
  };

  private onKeyDown = (ev: KeyboardEvent): void => {
    if (ev.defaultPrevented || !this.ownsKeyboardShortcuts(ev)) return;

    // 1. Preserve Cmd/Ctrl+Z & Cmd/Ctrl+Shift+Z / Ctrl+Y undo/redo in edit mode
    if (ev.metaKey || ev.ctrlKey) {
      if (!this.editMode || this.isReadOnly()) return;
      if (this.isTextInputOrExternalDialog(ev)) return;
      const key = ev.key.toLowerCase();
      if (key === 'z' && !ev.shiftKey) {
        ev.preventDefault();
        ev.stopPropagation();
        this.undo();
      } else if ((key === 'z' && ev.shiftKey) || key === 'y') {
        ev.preventDefault();
        ev.stopPropagation();
        this.redo();
      }
      return;
    }

    if (ev.altKey) return;

    // Native confirm / shortcuts <dialog> handles its own keyboard & Escape natively
    if (this.hud?.isConfirmDialogOpen() || this.hud?.isShortcutsHelpOpen()) {
      return;
    }

    // 1.5. Museum native <dialog>: Escape closes cleanly to State 2; ArrowLeft/ArrowRight work immediately in catalog!
    if (this.hud?.isMuseumOpen()) {
      if (ev.key === 'Escape') {
        ev.preventDefault();
        ev.stopPropagation();
        this.hud.closeMuseumModal(true);
        return;
      }
      if (this.isTextInputOrExternalDialog(ev)) return;
      if (this.hud.getMuseumMode() === 'catalog' && ev.key === 'ArrowLeft') {
        ev.preventDefault();
        ev.stopPropagation();
        this.hud.stepMuseumSpecimen(-1);
        return;
      }
      if (this.hud.getMuseumMode() === 'catalog' && ev.key === 'ArrowRight') {
        ev.preventDefault();
        ev.stopPropagation();
        this.hud.stepMuseumSpecimen(1);
        return;
      }
      if (this.isInteractiveControlTarget(ev, false)) return;
      if (ev.code === 'Space' || ev.key === ' ') {
        ev.preventDefault();
        ev.stopPropagation();
        this.hud.toggleMuseumAutoRotate();
      }
      return;
    }

    if (this.isExternalDialog(ev)) return;

    // 2. Escape strictly closes ONLY the topmost open layer (even when focus is on an inline switch inside popover!)
    if (ev.key === 'Escape') {
      if (this.activePopover) {
        ev.preventDefault();
        ev.stopPropagation();
        this.dismissPopover(true);
        this.hud?.showSpeechBubble(null);
        return;
      }
      if (this.hud?.isTooltipVisible()) {
        ev.preventDefault();
        ev.stopPropagation();
        this.hud.setTooltip(null, true);
        return;
      }
      if (this.hud?.isDrawerOpen()) {
        ev.preventDefault();
        ev.stopPropagation();
        this.hud.closeDrawer();
        return;
      }
      if (this.editMode) {
        ev.preventDefault();
        ev.stopPropagation();
        this.setEditMode(false);
      }
      return;
    }

    if (this.isTextInputOrExternalDialog(ev)) return;

    // Never hijack Space, Arrows, WASD, or single-char shortcuts from buttons, tabs, switches, or open panels!
    if (this.isInteractiveControlTarget(ev, true)) return;

    // 3. `?` toggles shortcut & gesture cheat-sheet
    if (ev.key === '?' || (ev.shiftKey && ev.code === 'Slash')) {
      ev.preventDefault();
      ev.stopPropagation();
      this.hud?.toggleShortcutsHelp();
      return;
    }

    // 4. Momentary Pan Modifier (Space or Shift + Left-drag)
    if (ev.code === 'Space' || ev.key === ' ') {
      ev.preventDefault();
      ev.stopPropagation();
      this.heldPanModifiers.add('Space');
      this.engine?.setPanModifierActive(true);
      return;
    }
    if (ev.key === 'Shift') {
      this.heldPanModifiers.add('Shift');
      this.engine?.setPanModifierActive(true);
      return;
    }

    // Do not run scene nav shortcuts while the cheat-sheet overlay is open
    if (this.hud?.isShortcutsHelpOpen()) return;

    // 5. Continuous floor-plane pan (W/A/S/D, Arrow keys) & 3D orbit (Q/E)
    const navKey = this.mapToNavKey(ev);
    if (navKey) {
      ev.preventDefault();
      ev.stopPropagation();
      this.heldNavCodeMap.set(ev.code || navKey, navKey);
      this.engine?.setNavKeyHeld(navKey, true);
      return;
    }

    // 6. Discrete zoom (+/-)
    if (ev.key === '+' || ev.key === '=' || ev.code === 'NumpadAdd') {
      ev.preventDefault();
      ev.stopPropagation();
      this.engine?.zoomByKeyboard(1);
      return;
    }
    if (ev.key === '-' || ev.key === '_' || ev.code === 'NumpadSubtract') {
      ev.preventDefault();
      ev.stopPropagation();
      this.engine?.zoomByKeyboard(-1);
      return;
    }

    const lower = ev.key.toLowerCase();

    // 7. Reset overview (R / 0)
    if (lower === 'r' || ev.key === '0') {
      ev.preventDefault();
      ev.stopPropagation();
      this.dismissPopover();
      this.hud?.showSpeechBubble(null);
      this.hud?.setActiveRoom(null);
      this.engine?.focusRoom(null, true);
      return;
    }

    // 8. Jump to room 1..9
    if (/^[1-9]$/.test(ev.key) && this.workingConfig) {
      const idx = Number(ev.key) - 1;
      const room = this.workingConfig.rooms[idx];
      if (room) {
        ev.preventDefault();
        ev.stopPropagation();
        this.dismissPopover();
        this.hud?.showSpeechBubble(null);
        this.hud?.setActiveRoom(room.id);
        this.engine?.focusRoom(room.id, true);
      }
      return;
    }

    // 9. Toggle 3D <-> 2D (V)
    if (lower === 'v') {
      ev.preventDefault();
      ev.stopPropagation();
      this.dismissPopover();
      this.hud?.setTooltip(null);
      this.hud?.showSpeechBubble(null);
      const nextMode = this.engine?.getViewMode() === '2d' ? '3d' : '2d';
      this.engine?.setViewMode(nextMode, true);
      return;
    }

    // 10. Focus active / hovered / selected item (F), or reset overview if none
    if (lower === 'f') {
      ev.preventDefault();
      ev.stopPropagation();
      const sel = this.editor?.getSelected();
      const selInteractive: InteractiveRef | null =
        sel && (sel.category === 'furniture' || sel.category === 'device' || sel.category === 'sprite')
          ? sel
          : null;
      const targetRef = this.activePopover?.ref ?? this.lastHoveredRef ?? selInteractive;
      if (targetRef) {
        this.engine?.focusItem(targetRef, true);
      } else {
        this.hud?.setActiveRoom(null);
        this.engine?.focusRoom(null, true);
      }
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
    if (this.pendingConflictingDraft) {
      this.pendingConflictingDraft = null;
      this.hud?.setDraftConflict(null);
    }
    const currentFp = configFingerprint(this.workingConfig);
    if (currentFp === this.baseFingerprint) {
      this.clearDraft();
      this.syncDraftUi(false);
      return;
    }
    this.saveDraftEnvelope();
    // Keep unsaved indicator strictly tied to dirty config state even if localStorage persistence is unavailable
    this.syncDraftUi(true);
  }

  private setEditMode(enabled: boolean): void {
    const next = this.isReadOnly() ? false : enabled;
    this.editMode = next;
    this.museumReturnRef = null;
    this.dismissPopover(false);
    this.engine?.setEditMode(next);
    this.hud?.setEditMode(next);
    this.editor?.setOpen(next);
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

  private getRoomName(roomId?: string, x?: number, z?: number): string | undefined {
    return resolveRoomNameForPoint(this.workingConfig, roomId, x, z);
  }

  /** Single authoritative switch-eligibility check shared by State 2 and State 3. */
  private canUseInlineSwitch(dev: DeviceConfig, action: ResolvedDeviceAction): boolean {
    if (this.isReadOnly() && !this.sandboxMode) return false;
    const domain = dev.entity.split('.')[0];
    if (!SWITCH_DOMAINS.has(domain)) return false;
    if (dev.tap_action === 'more-info' || dev.tap_action === 'call-service') return false;
    return action.kind === 'service' || action.kind === 'disabled' || this.sandboxMode;
  }

  private buildMuseumVisualState(
    dev: DeviceConfig,
    st: ReturnType<typeof describeDeviceState>,
    effStates: Record<string, HassEntity> | undefined,
  ): MuseumDeviceVisualState {
    const entity = effStates?.[dev.entity];
    const attrs = entity?.attributes ?? {};
    const briRaw = parseFiniteNumber(attrs.brightness);
    const brightness = briRaw !== null ? Math.max(0.15, Math.min(1, briRaw / 255)) : undefined;
    let colorHex: string | undefined;
    if (Array.isArray(attrs.rgb_color) && attrs.rgb_color.length === 3) {
      const [r, g, b] = attrs.rgb_color as number[];
      if ([r, g, b].every((n) => typeof n === 'number' && Number.isFinite(n))) {
        const hex = (n: number) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0');
        colorHex = `#${hex(r)}${hex(g)}${hex(b)}`;
      }
    }
    const spinning = Boolean(st.isActive && (dev.kind === 'fan' || dev.kind === 'air_purifier'));
    return {
      isOn: st.isOn,
      available: st.available,
      brightness,
      colorHex,
      spinning,
    };
  }

  private resolveMuseumDeviceLiveState(deviceId: string): MuseumDeviceLiveState | null {
    if (!this.workingConfig) return null;
    const dev = this.workingConfig.devices.find((d) => d.id === deviceId);
    if (!dev) return null;
    const readOnly = this.isReadOnly();
    const effStates = this.getEffectiveHass()?.states;
    const st = describeDeviceState(dev, effStates);
    const action = resolveDeviceAction(dev, effStates);
    const isOptimistic = this.optimisticOverrides.has(dev.entity);
    const isBusy = !isOptimistic && this.inFlightEntities.has(dev.entity);
    const canSwitch = this.canUseInlineSwitch(dev, action);

    let compactState = '';
    if (isBusy) compactState = '执行中…';
    else if (canSwitch) {
      if (st.label !== '开启' && st.label !== '关闭') {
        compactState = st.label.replace(/^开启\s*·\s*/, '');
      }
    } else {
      compactState = st.label;
    }

    return {
      isOn: st.isOn,
      available: st.available,
      stateLabel: compactState || undefined,
      stateTone: st.tone,
      canSwitch,
      switchDisabled: !st.available || (!this.sandboxMode && action.kind === 'disabled') || isBusy,
      busy: isBusy,
      showMoreInfo: !readOnly,
      room: this.getRoomName(dev.room, dev.x, dev.z),
      visual: this.buildMuseumVisualState(dev, st, effStates),
    };
  }

  private buildSpecimenForRef(ref: InteractiveRef): MuseumSpecimen | null {
    if (!this.workingConfig) return null;
    if (ref.category === 'furniture') {
      const f = this.workingConfig.furniture.find((i) => i.id === ref.id);
      return f ? buildSpecimenFromFurniture(f, this.workingConfig) : null;
    }
    if (ref.category === 'device') {
      const d = this.workingConfig.devices.find((i) => i.id === ref.id);
      return d ? buildSpecimenFromDevice(d, this.workingConfig) : null;
    }
    if (ref.category === 'door_poster') {
      const found = findDoorPosterById(this.workingConfig, ref.id);
      return found ? buildSpecimenFromDoorPoster(found.id, found.poster, found.room) : null;
    }
    if (ref.category === 'sprite') {
      const sp = (this.workingConfig.sprites ?? []).find((s) => s.id === ref.id);
      return sp ? buildSpecimenFromSprite(sp, this.workingConfig) : null;
    }
    return null;
  }

  private openMuseum(initialRef?: InteractiveRef, mode: MuseumOpenMode = 'catalog'): void {
    if (!this.workingConfig || !this.hud) return;
    this.dismissPopover(false);
    this.hud.setTooltip(null, true);
    this.hud.showSpeechBubble(null);
    this.hud.setShortcutsHelpOpen(false);
    this.heldPanModifiers.clear();
    this.heldNavCodeMap.clear();
    this.engine?.setPanModifierActive(false);
    this.engine?.clearHeldNavKeys();

    const specimens = collectMuseumSpecimens(this.workingConfig);
    let initialKey: string | undefined;

    if (initialRef) {
      const targetKey = `${initialRef.category}:${initialRef.id}`;
      const existing = specimens.find((s) => s.key === targetKey);
      if (existing) {
        initialKey = existing.key;
      } else {
        const direct = this.buildSpecimenForRef(initialRef);
        if (direct) {
          specimens.unshift(direct);
          initialKey = direct.key;
        } else if (mode === 'single') {
          this.hud.showToast('未找到该物品对应的 3D 模型');
          return;
        }
      }
    }

    if (specimens.length === 0) {
      this.hud.showToast('当前户型暂无可展示的博物志藏品');
      return;
    }

    this.hud.openMuseumModal(specimens, initialKey, mode);
  }

  private buildTooltipPayload(ref: InteractiveRef, x: number, y: number): TooltipPayload | null {
    if (!this.workingConfig) return null;
    const base = resolveBasePresentation(this.workingConfig, ref);
    if (!base) return null;

    if (ref.category === 'device') {
      const dev = this.workingConfig.devices.find((d) => d.id === ref.id);
      if (!dev) return null;
      const effStates = this.getEffectiveHass()?.states;
      const st = describeDeviceState(dev, effStates);
      return {
        title: base.title,
        badge: st.label,
        badgeTone: st.tone,
        note: base.note,
        interactive: true,
        x,
        y,
      };
    }

    return {
      title: base.title,
      note: base.note,
      interactive: true,
      x,
      y,
    };
  }

  private buildPopoverPayload(ref: InteractiveRef, x: number, y: number): PopoverPayload | null {
    if (!this.workingConfig) return null;
    const base = resolveBasePresentation(this.workingConfig, ref);
    if (!base) return null;
    const readOnly = this.isReadOnly();
    const compactRoom = base.room && !isRedundantBrand(base.title, base.room) ? base.room : undefined;

    if (ref.category === 'device') {
      const dev = this.workingConfig.devices.find((d) => d.id === ref.id);
      if (!dev) return null;
      const effStates = this.getEffectiveHass()?.states;
      const st = describeDeviceState(dev, effStates);
      const action = resolveDeviceAction(dev, effStates);
      const isOptimistic = this.optimisticOverrides.has(dev.entity);
      const isBusy = !isOptimistic && this.inFlightEntities.has(dev.entity);
      const domain = dev.entity.split('.')[0];
      const canControl = !readOnly || this.sandboxMode;
      const canSwitch = this.canUseInlineSwitch(dev, action);

      let primaryActionLabel: string | undefined;
      let primaryDisabled = false;
      if (!canSwitch && canControl) {
        if (action.kind === 'service') {
          primaryActionLabel = isBusy ? action.pendingLabel : action.label;
          primaryDisabled = isBusy;
        } else if (action.kind === 'disabled' && !this.sandboxMode) {
          primaryActionLabel = '设备离线';
          primaryDisabled = true;
        } else if (this.sandboxMode && ['climate', 'media_player', 'vacuum'].includes(domain)) {
          primaryActionLabel = st.isOn ? '关闭（试玩）' : '开启（试玩）';
        }
      }

      let displayState: string | undefined = isBusy ? '执行中…' : st.label;
      if (canSwitch && !isBusy) {
        if (st.label === '开启' || st.label === '关闭') displayState = undefined;
        else displayState = st.label.replace(/^开启\s*·\s*/, '');
      }

      return {
        id: dev.id,
        category: 'device',
        title: base.title,
        stateLabel: displayState,
        stateTone: st.tone,
        subtitle: compactRoom,
        note: base.note,
        url: base.url,
        canSwitch,
        switchChecked: st.isOn,
        switchDisabled: !st.available || (!this.sandboxMode && action.kind === 'disabled') || isBusy,
        primaryActionLabel,
        primaryDisabled,
        primaryBusy: isBusy,
        showMoreInfo: !readOnly,
        // Every hoverable 3D device (including sensors & door sensors) supports single-item 3D inspection!
        canInspect3D: true,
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
        title: base.title,
        subtitle: compactRoom,
        note: base.note,
        primaryActionLabel: sp.quotes && sp.quotes.length > 0 ? '听它说' : undefined,
        canInspect3D: true,
        x,
        y,
      };
    }

    const compactMeta =
      compactRoom ??
      (base.brand && !isRedundantBrand(base.title, base.brand) ? base.brand : undefined);
    return {
      id: ref.id,
      category: ref.category,
      title: base.title,
      subtitle: compactMeta,
      note: base.note,
      url: base.url,
      canInspect3D: true,
      x,
      y,
    };
  }

  private openPopoverFor(
    ref: InteractiveRef,
    x: number,
    y: number,
    focusInspectTrigger = false,
  ): void {
    const payload = this.buildPopoverPayload(ref, x, y);
    if (!payload) return;
    this.activePopover = { ref, x, y };
    this.engine?.highlightItem(ref);
    this.hud?.setPopover(payload, focusInspectTrigger);
  }

  private refreshActivePopover(): void {
    this.hud?.refreshMuseumDeviceState();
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

  private dismissPopover(restoreCamera = false): void {
    if (!this.activePopover) {
      if (restoreCamera) this.engine?.restorePreNudgePose();
      return;
    }
    this.activePopover = null;
    this.engine?.highlightItem(null);
    this.hud?.setPopover(null);
    if (restoreCamera) {
      this.engine?.restorePreNudgePose();
    }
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

    const frozenPathname = window.location.pathname;
    const frozenSnapshot = cloneConfig(this.workingConfig);
    const frozenRevision = this.editRevision;
    const frozenDraftKey = this.draftKey();
    const frozenIdentity: Partial<Pick<Home3DCardConfig, 'layout_id' | 'title' | 'rooms'>> = {
      layout_id: this.storedCardIdentity.layout_id,
      title: this.storedCardIdentity.title,
      rooms: this.storedCardIdentity.rooms
        ? (JSON.parse(JSON.stringify(this.storedCardIdentity.rooms)) as Home3DCardConfig['rooms'])
        : [],
    };
    const initialExpectedStoredFp = this.storedBaseFingerprint;
    const { urlPath } = parseLovelaceRoute(frozenPathname);
    const dashboardKey = urlPath ?? '';

    return Home3DCard.runSerializedDashboardSave(dashboardKey, async () => {
      if (!this._hass?.callWS) {
        this.hud?.showToast('当前环境无 HA WebSocket 连接，请使用「复制 YAML」');
        return false;
      }
      if (window.location.pathname !== frozenPathname) {
        this.hud?.showToast('视图已切换，已取消保存以防误覆盖，本机草稿已保留');
        return false;
      }

      const expectedStoredFp =
        this.draftKey() === frozenDraftKey ? this.storedBaseFingerprint : initialExpectedStoredFp;

      try {
        const dashboard = await this._hass.callWS<Record<string, unknown>>({
          type: 'lovelace/config',
          ...(urlPath ? { url_path: urlPath } : {}),
          force: true,
        });

        if (window.location.pathname !== frozenPathname) {
          this.hud?.showToast('视图已切换，已取消保存以防误覆盖，本机草稿已保留');
          return false;
        }

        const resolved = resolveStrictTargetCard(dashboard, frozenPathname, frozenIdentity);
        if (!resolved.ok) {
          this.hud?.showToast(resolved.reason);
          return false;
        }

        const target = resolved.holder;
        const remoteFp = configFingerprint(target.card);
        if (remoteFp !== expectedStoredFp && this.hud) {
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
          if (window.location.pathname !== frozenPathname) {
            this.hud.showToast('视图已切换，已取消保存以防误覆盖，本机草稿已保留');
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

        // P0-2: Update baseConfig ONLY if this card instance is still showing the same card!
        const stillSameCard = Boolean(this.baseConfig && this.draftKey() === frozenDraftKey);
        if (!stillSameCard) {
          try {
            localStorage.removeItem(frozenDraftKey);
          } catch {
            // Ignore unavailable storage
          }
          return true;
        }

        this.baseConfig = cloneConfig(frozenSnapshot);
        this.baseFingerprint = configFingerprint(frozenSnapshot);
        this.storedCardIdentity = {
          layout_id: frozenSnapshot.layout_id,
          title: frozenSnapshot.title,
          rooms: cloneConfig(frozenSnapshot).rooms,
        };
        this.storedBaseFingerprint = configFingerprint(nextCard);

        // Remove pre-save draft key in case storedCardIdentity changed (e.g. minimal card saved first rooms)
        if (frozenDraftKey !== this.draftKey()) {
          try {
            localStorage.removeItem(frozenDraftKey);
          } catch {
            // Ignore unavailable storage
          }
        }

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
    });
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
      if (service === 'set_hvac_mode') {
        const mode =
          typeof serviceData?.hvac_mode === 'string' && serviceData.hvac_mode.trim()
            ? serviceData.hvac_mode.trim().toLowerCase()
            : null;
        if (!mode) return null;
        const hvacAction =
          mode === 'off'
            ? 'off'
            : mode === 'heat'
              ? 'heating'
              : mode === 'dry'
                ? 'drying'
                : mode === 'fan_only'
                  ? 'fan'
                  : 'cooling';
        return { state: mode, targetState: mode, attributes: { hvac_action: hvacAction } };
      }
      return null;
    }
    if (domain === 'media_player') {
      if (service === 'media_play') return { state: 'playing', targetState: 'playing' };
      if (service === 'media_pause') return { state: 'paused', targetState: 'paused' };
      if (service === 'turn_off') return { state: 'off', targetState: 'off' };
      if (service === 'turn_on') return { state: 'on', targetState: 'on' };
    }
    return null;
  }

  private toggleSandboxMode(enabled: boolean): void {
    if (!this.isReadOnly() || this.workingConfig?.allow_sandbox === false) return;
    this.sandboxMode = enabled;
    if (!enabled) {
      this.sandboxOverrides.clear();
      this.engine?.setManualHour(null);
      this.engine?.setRainOverride(null);
      this.hud?.resetRainOverride();
    }
    this.hud?.setSandboxMode(enabled);
    this.pushEffectiveHass(true, true);
    this.hud?.showToast(
      enabled
        ? '已开启本地试玩：可点击灯光或拖动时间轴，不影响真实设备'
        : '已退出试玩，恢复实时状态',
    );
  }

  /** Local-only visitor toggle in readonly sandbox mode — NEVER calls hass.callService! */
  private executeSandboxToggle(dev: DeviceConfig): void {
    const effStates = this.getEffectiveHass()?.states;
    const summary = describeDeviceState(dev, effStates);
    const domain = dev.entity.split('.')[0];
    let nextState = summary.isOn ? 'off' : 'on';
    let nextAttrs: Record<string, unknown> | undefined;
    let actionLabel = summary.isOn ? '关闭' : '开启';

    if (domain === 'climate') {
      if (summary.isOn) {
        nextState = 'off';
        nextAttrs = { hvac_action: 'off' };
        actionLabel = '关闭';
      } else {
        nextState = 'cool';
        nextAttrs = { hvac_action: 'cooling', temperature: 25 };
        actionLabel = '制冷';
      }
    } else if (domain === 'media_player') {
      const playing = String(effStates?.[dev.entity]?.state ?? '').toLowerCase() === 'playing';
      nextState = playing ? 'paused' : 'playing';
      actionLabel = playing ? '暂停' : '播放';
    } else if (domain === 'vacuum') {
      const cleaning = String(effStates?.[dev.entity]?.state ?? '').toLowerCase() === 'cleaning';
      nextState = cleaning ? 'docked' : 'cleaning';
      actionLabel = cleaning ? '回充' : '清扫';
    }

    this.sandboxOverrides.set(dev.entity, { state: nextState, attributes: nextAttrs });
    const eff = this.getEffectiveHass();
    if (eff) {
      this.engine?.setHass(eff);
      this.hud?.setHass(eff);
      this.refreshActivePopover();
    }
    this.hud?.showToast(`${dev.name} · 本地试玩已${actionLabel}`);
  }

  private reportDeviceFeedback(message: string, isError: boolean): void {
    if (this.hud?.isMuseumOpen()) {
      this.hud.showMuseumFeedback(isError ? message : null);
      if (!isError) return;
    }
    this.hud?.showToast(message);
  }

  private armOptimisticTimeout(entityId: string, ov: OptimisticOverride): void {
    clearTimeout(ov.timer);
    ov.timer = window.setTimeout(() => {
      if (this.optimisticOverrides.get(entityId) !== ov) return;
      if (ov.inFlightServiceSettled) {
        if (ov.pendingAction) {
          this.promoteQueuedFollowUp(entityId, ov);
          return;
        }
        const currentReal = String(this._hass?.states?.[entityId]?.state ?? '').toLowerCase();
        this.clearOptimisticOverride(entityId);
        const eff = this.getEffectiveHass();
        if (eff) {
          this.engine?.setHass(eff);
          this.hud?.setHass(eff);
          this.refreshActivePopover();
        }
        if (currentReal !== ov.desiredTarget.toLowerCase()) {
          this.reportDeviceFeedback(`${ov.pendingDev.name} 未同步成功，已恢复实际状态`, true);
        }
        return;
      }

      // Service call is still unresolved in flight: roll back ONLY the visual prediction while
      // keeping the per-entity serialization lock and any coalesced follow-up intent intact.
      ov.visualExpired = true;
      ov.timer = 0;
      const currentReal = String(this._hass?.states?.[entityId]?.state ?? '').toLowerCase();
      const eff = this.getEffectiveHass();
      if (eff) {
        this.engine?.setHass(eff);
        this.hud?.setHass(eff);
        this.refreshActivePopover();
      }
      if (currentReal !== ov.desiredTarget.toLowerCase()) {
        this.reportDeviceFeedback(`${ov.pendingDev.name} 响应较慢，已暂恢复实际状态`, true);
      }
    }, OPTIMISTIC_TIMEOUT_MS);
  }

  private static canonicalizeValue(value: unknown): unknown {
    if (Array.isArray(value)) {
      return value.map((item) => Home3DCard.canonicalizeValue(item));
    }
    if (value && typeof value === 'object') {
      const sorted: Record<string, unknown> = {};
      for (const key of Object.keys(value as Record<string, unknown>).sort()) {
        const v = (value as Record<string, unknown>)[key];
        if (v !== undefined) {
          sorted[key] = Home3DCard.canonicalizeValue(v);
        }
      }
      return sorted;
    }
    return value;
  }

  private static actionSignature(
    action: Extract<ResolvedDeviceAction, { kind: 'service' }>,
  ): string {
    return JSON.stringify([
      action.domain,
      action.service,
      Home3DCard.canonicalizeValue(action.serviceData ?? {}),
      Home3DCard.canonicalizeValue(action.target ?? {}),
    ]);
  }

  private promoteQueuedFollowUp(entityId: string, ov: OptimisticOverride): void {
    const nextAction = ov.pendingAction;
    if (!nextAction) return;
    ov.pendingAction = null;
    ov.visualExpired = false;
    ov.inFlightTarget = ov.desiredTarget;
    ov.inFlightActionKey = Home3DCard.actionSignature(nextAction);
    ov.inFlightServiceSettled = false;
    this.armOptimisticTimeout(entityId, ov);
    void this.dispatchOptimisticService(entityId, ov, nextAction);
  }

  private supersedeOptimisticEntities(entityIds: string[]): void {
    let clearedAny = false;
    for (const eid of entityIds) {
      this.latestEntityCmdSeq.set(eid, ++this.cmdSeqCounter);
      if (this.optimisticOverrides.has(eid)) {
        this.clearOptimisticOverride(eid);
        clearedAny = true;
      }
    }
    if (clearedAny) {
      const eff = this.getEffectiveHass();
      if (eff) {
        this.engine?.setHass(eff);
        this.hud?.setHass(eff);
        this.refreshActivePopover();
      }
    }
  }

  private static extractEntityIds(raw: unknown): string[] {
    if (Array.isArray(raw)) {
      return raw.filter((e): e is string => typeof e === 'string' && e.length > 0);
    }
    return typeof raw === 'string' && raw.length > 0 ? [raw] : [];
  }

  /** Serializes HA service calls per entity across device controls and quick actions so newer intents never race older calls. */
  private runSerializedOnEntities(
    entityIds: string[],
    task: () => Promise<void>,
  ): Promise<void> {
    const unique = Array.from(new Set(entityIds.filter(Boolean)));
    const prevs = unique
      .map((id) => this.entityServiceQueues.get(id))
      .filter((p): p is Promise<void> => Boolean(p));
    const run = (async () => {
      if (prevs.length > 0) {
        await Promise.allSettled(prevs);
      }
      await task();
    })();
    const settled = run.then(
      () => undefined,
      () => undefined,
    );
    for (const id of unique) {
      this.entityServiceQueues.set(id, settled);
    }
    void settled.then(() => {
      for (const id of unique) {
        if (this.entityServiceQueues.get(id) === settled) {
          this.entityServiceQueues.delete(id);
        }
      }
    });
    return run;
  }

  private async dispatchOptimisticService(
    entityId: string,
    ov: OptimisticOverride,
    action: Extract<ResolvedDeviceAction, { kind: 'service' }>,
  ): Promise<void> {
    if (!this._hass) return;
    const cmdSeq = ++this.cmdSeqCounter;
    this.latestEntityCmdSeq.set(entityId, cmdSeq);

    try {
      await this.runSerializedOnEntities([entityId], async () => {
        if (!this._hass) return;
        await this._hass.callService(
          action.domain,
          action.service,
          action.serviceData ?? {},
          action.target ?? {},
        );
      });
      if (this.optimisticOverrides.get(entityId) !== ov) return;
      if (this.latestEntityCmdSeq.get(entityId) !== cmdSeq) return;

      ov.inFlightServiceSettled = true;
      const realLower = String(this._hass.states?.[entityId]?.state ?? '').toLowerCase();
      const inFlightLower = ov.inFlightTarget.toLowerCase();
      const desiredLower = ov.desiredTarget.toLowerCase();

      if (ov.pendingAction) {
        if (realLower === inFlightLower || ov.visualExpired) {
          this.promoteQueuedFollowUp(entityId, ov);
          return;
        }
      } else if (realLower === inFlightLower && desiredLower === inFlightLower) {
        this.clearOptimisticOverride(entityId);
      } else if (ov.visualExpired) {
        this.clearOptimisticOverride(entityId);
      }

      if (!ov.visualExpired && !ov.pendingIsInlineSwitch && !ov.pendingAction && desiredLower === inFlightLower) {
        this.reportDeviceFeedback(`${ov.pendingDev.name} · 已${action.label}`, false);
      }
    } catch (err) {
      if (this.optimisticOverrides.get(entityId) !== ov) return;
      if (this.latestEntityCmdSeq.get(entityId) !== cmdSeq) return;
      ov.inFlightServiceSettled = true;
      if (ov.pendingAction) {
        this.promoteQueuedFollowUp(entityId, ov);
        return;
      }
      const wasVisualExpired = ov.visualExpired;
      const realLower = String(this._hass.states?.[entityId]?.state ?? '').toLowerCase();
      const desiredLower = ov.desiredTarget.toLowerCase();
      this.clearOptimisticOverride(entityId);
      const eff = this.getEffectiveHass();
      if (eff) {
        this.engine?.setHass(eff);
        this.hud?.setHass(eff);
        this.refreshActivePopover();
      }
      // If user already toggled back to the real HA state (without parameter changes), no rollback error is needed
      const hasServiceData = Boolean(
        action.serviceData && Object.keys(action.serviceData).length > 0,
      );
      if (!wasVisualExpired && (realLower !== desiredLower || hasServiceData)) {
        const msg =
          err && typeof err === 'object' && 'message' in err && typeof (err as { message: unknown }).message === 'string'
            ? (err as { message: string }).message
            : '服务调用失败';
        this.reportDeviceFeedback(`${ov.pendingDev.name} 未同步成功，已恢复实际状态（${msg}）`, true);
      }
    }
  }

  /**
   * P0-4 & P0-5 + v0.21.0 Serialized Per-Entity Coalescing Optimistic UI:
   * - Explicit `turn_on`/`turn_off` (never blind `toggle`), offline blocking, native `<dialog>` confirm on high-risk switch/pc
   * - Strictly ONE in-flight command per entity; rapid clicks coalesce into `desiredTarget` + `pendingAction`
   *   so delayed HA echoes (100ms, 1950ms, 3000ms) NEVER flip UI back against the user's latest intent!
   * - Routes errors directly into `[data-museum-feedback]` when top-layer `<dialog>` is open
   */
  private async executeDeviceControl(dev: DeviceConfig): Promise<void> {
    if (this.isReadOnly()) {
      if (this.sandboxMode) {
        this.executeSandboxToggle(dev);
      }
      return;
    }
    if (!this._hass) return;

    const effStates = this.getEffectiveHass()?.states;
    const action = resolveDeviceAction(dev, effStates);
    if (action.kind === 'disabled') {
      this.reportDeviceFeedback(action.reason, true);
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

    this.hud?.showMuseumFeedback(null);
    const isInlineSwitch = this.canUseInlineSwitch(dev, action);
    const prediction = this.computeOptimisticPrediction(action.domain, action.service, action.serviceData);

    if (prediction) {
      const actionKey = Home3DCard.actionSignature(action);
      const existing = this.optimisticOverrides.get(dev.entity);
      if (existing) {
        // Coalesce latest user intent WITHOUT launching a concurrent competing command!
        const wasVisualExpired = existing.visualExpired;
        existing.state = prediction.state;
        existing.attributes = prediction.attributes;
        existing.desiredTarget = prediction.targetState;
        existing.pendingDev = dev;
        existing.pendingIsInlineSwitch = isInlineSwitch;
        existing.visualExpired = false;
        existing.pendingAction =
          !wasVisualExpired &&
          prediction.targetState.toLowerCase() === existing.inFlightTarget.toLowerCase() &&
          actionKey === existing.inFlightActionKey
            ? null
            : action;
        this.armOptimisticTimeout(dev.entity, existing);

        const eff = this.getEffectiveHass();
        if (eff) {
          this.engine?.setHass(eff);
          this.hud?.setHass(eff);
          this.refreshActivePopover();
        }
        return;
      }

      const ov: OptimisticOverride = {
        state: prediction.state,
        attributes: prediction.attributes,
        inFlightTarget: prediction.targetState,
        inFlightActionKey: actionKey,
        inFlightServiceSettled: false,
        visualExpired: false,
        desiredTarget: prediction.targetState,
        pendingAction: null,
        pendingDev: dev,
        pendingIsInlineSwitch: isInlineSwitch,
        timer: 0,
      };
      this.optimisticOverrides.set(dev.entity, ov);
      this.armOptimisticTimeout(dev.entity, ov);

      // Instant 0ms reflection in 3D scene, drawer, popover, and Museum 3D postcard!
      const eff = this.getEffectiveHass();
      if (eff) {
        this.engine?.setHass(eff);
        this.hud?.setHass(eff);
        this.refreshActivePopover();
      }

      await this.dispatchOptimisticService(dev.entity, ov, action);
      return;
    }

    const targetEntities = Array.from(
      new Set([
        dev.entity,
        ...Home3DCard.extractEntityIds(action.target?.entity_id),
        ...Home3DCard.extractEntityIds(action.serviceData?.entity_id),
      ]),
    );
    if (targetEntities.some((eid) => this.inFlightEntities.has(eid))) return;

    // Supersede any queued/older optimistic override on targeted entities before enqueuing non-predicted commands
    this.supersedeOptimisticEntities(targetEntities);

    for (const eid of targetEntities) this.inFlightEntities.add(eid);
    this.hud?.setBusyEntities(this.inFlightEntities);
    this.refreshActivePopover();

    try {
      await this.runSerializedOnEntities(targetEntities, async () => {
        if (!this._hass) return;
        await this._hass.callService(
          action.domain,
          action.service,
          action.serviceData ?? {},
          action.target ?? {},
        );
      });
      if (!isInlineSwitch) {
        this.reportDeviceFeedback(`${dev.name} · 已${action.label}`, false);
      }
    } catch (err) {
      const msg =
        err && typeof err === 'object' && 'message' in err && typeof (err as { message: unknown }).message === 'string'
          ? (err as { message: string }).message
          : '服务调用失败';
      this.reportDeviceFeedback(`${dev.name} 未同步成功，已恢复实际状态（${msg}）`, true);
    } finally {
      for (const eid of targetEntities) this.inFlightEntities.delete(eid);
      this.hud?.setBusyEntities(this.inFlightEntities);
      this.refreshActivePopover();
    }
  }

  private async executeQuickAction(index: number): Promise<void> {
    if (this.isReadOnly() || !this._hass || !this.workingConfig?.quick_actions) return;
    const qa = this.workingConfig.quick_actions[index];
    if (!qa) return;
    const [domain, service] = qa.service.split('.');
    if (!domain || !service) return;

    const targetEntities = Array.from(
      new Set([
        ...Home3DCard.extractEntityIds(qa.target?.entity_id),
        ...Home3DCard.extractEntityIds(qa.data?.entity_id),
      ]),
    );
    const lockKeys = targetEntities.length > 0 ? targetEntities : [qa.service];
    if (lockKeys.some((k) => this.inFlightEntities.has(k))) return;

    if (qa.confirm && this.hud) {
      const ok = await this.hud.confirmAction({
        title: `执行快捷指令「${qa.label}」？`,
        message: `将调用 ${qa.service}。`,
        confirmLabel: '确认执行',
      });
      if (!ok) return;
      if (lockKeys.some((k) => this.inFlightEntities.has(k))) return;
    }

    // Supersede any queued/older optimistic override on targeted entities and serialize behind in-flight calls
    this.supersedeOptimisticEntities(targetEntities);

    for (const k of lockKeys) this.inFlightEntities.add(k);
    this.hud?.setBusyEntities(this.inFlightEntities);
    try {
      await this.runSerializedOnEntities(lockKeys, async () => {
        if (!this._hass) return;
        await this._hass.callService(domain, service, qa.data ?? {}, qa.target ?? {});
      });
      this.hud?.showToast(`已执行：${qa.label}`);
    } catch (err) {
      const msg =
        err && typeof err === 'object' && 'message' in err && typeof (err as { message: unknown }).message === 'string'
          ? (err as { message: string }).message
          : '指令执行失败';
      this.hud?.showToast(`${qa.label} 失败：${msg}`);
    } finally {
      for (const k of lockKeys) this.inFlightEntities.delete(k);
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

  private draftKeyFor(
    cfg: Partial<Pick<Home3DCardConfig, 'layout_id' | 'title' | 'rooms'>>,
  ): string {
    const route = typeof window !== 'undefined' ? window.location.pathname : '/';
    if (cfg.layout_id) {
      return `${DRAFT_STORAGE_PREFIX}${route}:id:${cfg.layout_id}`;
    }
    const titlePart = cfg.title || 'default';
    const roomSig =
      Array.isArray(cfg.rooms) && cfg.rooms.length > 0
        ? [...cfg.rooms]
            .map((r) => r.id)
            .sort()
            .join(',')
        : 'empty';
    return `${DRAFT_STORAGE_PREFIX}${route}:title:${titlePart}:rooms:${roomSig}`;
  }

  private draftKey(): string {
    return this.draftKeyFor(this.storedCardIdentity);
  }

  /** Returns true when another connected card on this route shares the exact same draft storage key. */
  private isDraftKeyAmbiguous(candidateKey = this.draftKey()): boolean {
    for (const inst of Home3DCard.activeInstances) {
      if (inst !== this && inst.isConnected && inst.baseConfig && inst.draftKey() === candidateKey) {
        return true;
      }
    }
    return false;
  }

  private loadDraftEnvelope(
    cfg: Partial<Pick<Home3DCardConfig, 'layout_id' | 'title' | 'rooms'>>,
  ): DraftEnvelope | null {
    const key = this.draftKeyFor(cfg);
    if (this.isDraftKeyAmbiguous(key)) return null;
    try {
      const raw = localStorage.getItem(key);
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
    if (this.isDraftKeyAmbiguous()) return false;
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

  private clearDraftFor(
    cfg: Partial<Pick<Home3DCardConfig, 'layout_id' | 'title' | 'rooms'>>,
  ): void {
    const key = this.draftKeyFor(cfg);
    if (this.isDraftKeyAmbiguous(key)) return;
    try {
      localStorage.removeItem(key);
    } catch {
      // Ignore unavailable storage
    }
  }

  private clearDraft(): void {
    if (this.isDraftKeyAmbiguous()) return;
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
