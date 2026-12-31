import type { DeviceBindingConfig, EnvironmentConfig, ExhibitConfig, RoomConfig } from '../schema/diorama.ts';
import {
  describeBindingState,
  isEntityAvailable,
  normalizeTemperatureToCelsius,
  parseNumericValue,
  type BindingAction,
  type BindingState,
  type EntityStateMap,
  type EntityStateSnapshot,
  type TelemetryReading,
} from '../state/entity-state.ts';
import { computeSunLighting, parseRoomIlluminance, type SunLightingPlan } from '../scene/lighting.ts';
import type { DioramaLoadProgress } from '../scene/engine.ts';

export type IndicatorTone = 'active' | 'warm' | 'cool' | 'idle' | 'alert' | 'offline';

export interface FormattedLoadProgress {
  label: string;
  percent: number | null;
}

export interface FormattedBindingStatus {
  label: string;
  detail: string | null;
  tone: IndicatorTone;
  active: boolean;
}

export interface EnvironmentSummary {
  weatherLabel: string | null;
  temperatureText: string | null;
  humidityText: string | null;
  presenceText: string | null;
  compactLine: string | null;
}

export interface LiveBindingOverview {
  activeCount: number;
  offlineCount: number;
  totalCount: number;
  summaryText: string;
}

export interface RoomBindingGroup {
  roomId: string | null;
  roomName: string;
  illuminanceLabel?: string | null;
  bindings: DeviceBindingConfig[];
}

export interface ExhibitCategoryItem {
  exhibit: ExhibitConfig;
  roomName: string | null;
}

export interface ExhibitCategoryGroup {
  category: string;
  items: ExhibitCategoryItem[];
}

export function groupExhibitsByCategory(
  exhibits: readonly ExhibitConfig[],
  rooms: readonly RoomConfig[],
): ExhibitCategoryGroup[] {
  if (exhibits.length === 0) return [];
  const roomNameById = new Map(rooms.map((r) => [r.id, r.name]));
  const byCategory = new Map<string, ExhibitCategoryItem[]>();
  for (const exhibit of exhibits) {
    const category = exhibit.category?.trim() || '空间展品';
    let list = byCategory.get(category);
    if (!list) {
      list = [];
      byCategory.set(category, list);
    }
    list.push({
      exhibit,
      roomName: exhibit.room ? roomNameById.get(exhibit.room) ?? null : null,
    });
  }
  return Array.from(byCategory.entries(), ([category, items]) => ({ category, items }));
}

export function formatRoomIlluminance(
  room: RoomConfig,
  states?: EntityStateMap,
): string | null {
  if (!room.illuminance_entity || !states) return null;
  return parseRoomIlluminance(states[room.illuminance_entity])?.label ?? null;
}

export function groupBindingsByRoom(
  rooms: readonly RoomConfig[],
  bindings: readonly DeviceBindingConfig[],
  states?: EntityStateMap,
): RoomBindingGroup[] {
  if (bindings.length === 0) return [];
  if (rooms.length === 0 || !bindings.some((b) => b.room !== undefined)) {
    return [{ roomId: null, roomName: '设备', bindings: [...bindings] }];
  }

  const matchedRoomIds = new Set(rooms.map((r) => r.id));
  const groups: RoomBindingGroup[] = [];
  for (const room of rooms) {
    const matched = bindings.filter((b) => b.room === room.id);
    if (matched.length > 0) {
      const illuminanceLabel = formatRoomIlluminance(room, states);
      groups.push({
        roomId: room.id,
        roomName: room.name,
        ...(illuminanceLabel ? { illuminanceLabel } : {}),
        bindings: matched,
      });
    }
  }
  const unassigned = bindings.filter(
    (b) => b.room === undefined || !matchedRoomIds.has(b.room),
  );
  if (unassigned.length > 0) {
    groups.push({ roomId: null, roomName: '其他设备', bindings: unassigned });
  }
  return groups;
}

const WEATHER_ZH: Record<string, string> = {
  sunny: '晴',
  'clear-night': '晴夜',
  partlycloudy: '多云',
  cloudy: '阴',
  rainy: '小雨',
  pouring: '大雨',
  snowy: '雪',
  'snowy-rainy': '雨夹雪',
  fog: '雾',
  windy: '大风',
  'windy-variant': '大风',
  lightning: '雷电',
  'lightning-rainy': '雷阵雨',
  hail: '冰雹',
  exceptional: '异常天气',
};

const HVAC_ZH: Record<string, string> = {
  auto: '自动',
  heating: '制热',
  heat: '制热',
  cooling: '制冷',
  cool: '制冷',
  drying: '除湿',
  dry: '除湿',
  fan: '送风',
  fan_only: '送风',
  heat_cool: '冷暖',
  idle: '待机',
  off: '关闭',
};

const FAN_MODE_ZH: Record<string, string> = {
  auto: '自动',
  low: '低速',
  medium: '中速',
  mid: '中速',
  high: '高速',
  quiet: '静音',
  silent: '静音',
  sleep: '睡眠',
  strong: '强力',
  turbo: '强力',
  breeze: '自然风',
  natural: '自然风',
  straight: '直吹风',
  focus: '直吹',
  diffuse: '柔风',
  favorite: '最爱',
  smart: '智能',
  normal: '标准',
};

const HUMIDIFIER_MODE_ZH: Record<string, string> = {
  sleep: '睡眠',
  normal: '标准',
  auto: '自动',
  smart: '智能',
  boost: '强力',
  strong: '强力',
  comfort: '舒适',
  eco: '节能',
  away: '离家',
  home: '在家',
  dry: '除湿',
  dry_clothes: '干衣',
  clothes_drying: '干衣',
  constant: '恒湿',
  target_humidity: '恒湿',
  continuous: '持续',
  silent: '静音',
  quiet: '静音',
};

const ILLUMINANCE_RAW_ZH: Record<string, string> = {
  strong: '光照强',
  强: '光照强',
  bright: '光照亮',
  亮: '光照亮',
  weak: '光照弱',
  弱: '光照弱',
  dim: '光照弱',
  dark: '光照暗',
  暗: '光照暗',
};

export function formatHvacModeLabel(mode: string): string {
  return HVAC_ZH[mode.trim().toLowerCase()] ?? mode;
}

export function formatFanModeLabel(mode: string): string {
  return FAN_MODE_ZH[mode.trim().toLowerCase()] ?? mode;
}

export function formatHumidifierModeLabel(mode: string): string {
  return HUMIDIFIER_MODE_ZH[mode.trim().toLowerCase()] ?? mode;
}

export function formatRelativeChanged(
  isoTimestamp: string | undefined,
  nowMs: number = Date.now(),
): string | null {
  if (!isoTimestamp) return null;
  const parsed = Date.parse(isoTimestamp);
  if (!Number.isFinite(parsed)) return null;
  const diffSec = Math.max(0, Math.floor((nowMs - parsed) / 1000));
  if (diffSec < 60) return '刚刚';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin} 分钟前`;
  const diffHours = Math.floor(diffMin / 60);
  if (diffHours < 24) return `${diffHours} 小时前`;
  const diffDays = Math.floor(diffHours / 24);
  return `${diffDays} 天前`;
}

export function formatAnimateBubble(binding: DeviceBindingConfig, state: BindingState): string {
  const formatted = formatBindingStatus(state);
  if (state.kind === 'media_player') {
    if (state.mediaTitle) {
      return `${binding.name} ${state.mediaTitle}`;
    }
    if (state.source) {
      return `${binding.name} ${state.source}`;
    }
  }
  if (state.kind === 'vacuum' && state.batteryPercent !== null) {
    return `${binding.name} ${formatted.label} ${state.batteryPercent}%`;
  }
  if (formatted.detail) {
    return `${binding.name} ${formatted.detail}`;
  }
  return `${binding.name} ${formatted.label}`;
}

export function isNightSurface(plan: SunLightingPlan): boolean {
  return (
    plan.phase === 'night' ||
    plan.phase === 'twilight' ||
    (plan.phase === 'golden' && plan.elevationDeg < 8)
  );
}

export interface InitialSurfaceInput {
  themeMode?: 'auto' | 'day' | 'night';
  hassDarkMode?: boolean;
  sunEntity?: EntityStateSnapshot;
  northAngleDeg?: number;
  prefersDark?: boolean;
}

/**
 * Resolves the initial light/dark surface before the 3D diorama finishes loading:
 * honors explicit `theme_mode`, then Home Assistant's `hass.themes.darkMode`,
 * then `sun.sun` (for standalone embeds), and finally `prefers-color-scheme`.
 */
export function resolveInitialNightSurface(input: InitialSurfaceInput): boolean {
  if (input.themeMode === 'night') return true;
  if (input.themeMode === 'day') return false;
  if (typeof input.hassDarkMode === 'boolean') return input.hassDarkMode;
  if (input.sunEntity) {
    return isNightSurface(
      computeSunLighting(input.sunEntity, input.northAngleDeg ?? 0, 'auto'),
    );
  }
  return Boolean(input.prefersDark);
}

export function formatTemperatureC(celsius: number, decimals = 1): string {
  return `${celsius.toFixed(decimals)} °C`;
}

function formatNumericWithUnit(value: number, unit: string | null): string {
  const rounded = Math.abs(value) >= 100
    ? Math.round(value).toString()
    : Number(value.toFixed(1)).toString();
  if (!unit) return rounded;
  return unit === '%' ? `${rounded}%` : `${rounded} ${unit}`;
}

function inferMetricPrefix(entityId: string, unit: string | null): string | null {
  const id = entityId.toLowerCase();
  if (/pm2[._]?5/.test(id)) return 'PM2.5';
  if (unit === '%') {
    if (/cpu|processor|load/.test(id)) return 'CPU';
    if (/memory|ram/.test(id)) return '内存';
    if (/humidity/.test(id)) return '湿度';
    if (/battery/.test(id)) return '电量';
  }
  return null;
}

export interface TelemetryReadingParts {
  label: string;
  value: string;
}

export function formatTelemetryReadingParts(reading: TelemetryReading): TelemetryReadingParts | null {
  if (reading.availability !== 'available') return null;
  if (reading.celsius !== null) {
    return { label: '温度', value: formatTemperatureC(reading.celsius, 1) };
  }
  if (reading.value !== null) {
    const base = formatNumericWithUnit(reading.value, reading.unit);
    const prefix = inferMetricPrefix(reading.entityId, reading.unit);
    if (prefix) return { label: prefix, value: base };
    if (/^(?:w|kw)$/i.test(reading.unit ?? '')) return { label: '功耗', value: base };
    return { label: '读数', value: base };
  }
  if (reading.raw) {
    const normalized = reading.raw.trim().toLowerCase();
    const mapped = ILLUMINANCE_RAW_ZH[normalized] ?? ILLUMINANCE_RAW_ZH[reading.raw.trim()] ?? reading.raw;
    return { label: '状态', value: mapped };
  }
  return null;
}

export function formatTelemetryReadingText(reading: TelemetryReading, includeLabel = false): string | null {
  if (reading.availability !== 'available') return null;
  if (reading.celsius !== null) {
    const tempStr = includeLabel
      ? formatTemperatureC(reading.celsius, 1)
      : `${Math.round(reading.celsius)} °C`;
    return includeLabel ? `温度 ${tempStr}` : tempStr;
  }
  if (reading.value !== null) {
    const base = formatNumericWithUnit(reading.value, reading.unit);
    const prefix = inferMetricPrefix(reading.entityId, reading.unit);
    if (prefix) return `${prefix} ${base}`;
    return base;
  }
  if (reading.raw) {
    const normalized = reading.raw.trim().toLowerCase();
    return ILLUMINANCE_RAW_ZH[normalized] ?? ILLUMINANCE_RAW_ZH[reading.raw.trim()] ?? reading.raw;
  }
  return null;
}

export function formatTelemetryLine(readings: readonly TelemetryReading[]): string | null {
  const parts: string[] = [];
  for (const reading of readings) {
    const text = formatTelemetryReadingText(reading, false);
    if (text) parts.push(text);
  }
  return parts.length > 0 ? parts.join('  ') : null;
}

export function formatBindingStatus(state: BindingState): FormattedBindingStatus {
  const telemetry = formatTelemetryLine(state.telemetry);

  switch (state.kind) {
    case 'unavailable':
      return {
        label: state.availability === 'missing' ? '未找到' : '离线',
        detail: telemetry,
        tone: 'offline',
        active: false,
      };
    case 'light':
      if (!state.on) {
        return { label: '已关', detail: telemetry, tone: 'idle', active: false };
      }
      return {
        label: state.brightnessPercent !== null ? `开启 ${state.brightnessPercent}%` : '开启',
        detail: telemetry,
        tone: 'warm',
        active: true,
      };
    case 'climate': {
      const current = state.currentTemperature ? formatTemperatureC(state.currentTemperature.celsius, 1) : null;
      const target = state.targetTemperature ? formatTemperatureC(state.targetTemperature.celsius, 0) : null;
      if (!state.on) {
        return {
          label: current ? `已关 ${current}` : '已关',
          detail: telemetry,
          tone: 'idle',
          active: false,
        };
      }
      const modeText = HVAC_ZH[state.hvacAction] ?? '运行中';
      const tone: IndicatorTone =
        state.hvacAction === 'heating'
          ? 'warm'
          : state.hvacAction === 'cooling' || state.hvacAction === 'drying'
            ? 'cool'
            : 'active';
      return {
        label: target ? `${modeText} ${target}` : modeText,
        detail: [current ? `室温 ${current}` : null, telemetry].filter(Boolean).join('  ') || null,
        tone,
        active: true,
      };
    }
    case 'fan':
      if (!state.on) {
        return { label: '已关', detail: telemetry, tone: 'idle', active: false };
      }
      return {
        label: state.percentage !== null ? `送风 ${state.percentage}%` : '运行中',
        detail: telemetry,
        tone: 'active',
        active: true,
      };
    case 'humidifier': {
      const verb = state.deviceClass === 'dehumidifier' ? '除湿' : '运行';
      if (!state.on) {
        return { label: '已关', detail: telemetry, tone: 'idle', active: false };
      }
      return {
        label: state.targetHumidity !== null ? `${verb} ${state.targetHumidity}%` : `${verb}中`,
        detail: state.currentHumidity !== null
          ? [`当前 ${state.currentHumidity}%`, telemetry].filter(Boolean).join('  ')
          : telemetry,
        tone: 'cool',
        active: true,
      };
    }
    case 'switch':
      return state.on
        ? { label: '已开启', detail: telemetry, tone: 'active', active: true }
        : { label: '已关', detail: telemetry, tone: 'idle', active: false };
    case 'binary_sensor': {
      const dc = state.deviceClass;
      if (dc === 'door' || dc === 'window' || dc === 'opening' || dc === 'garage_door') {
        return state.on
          ? { label: '已打开', detail: telemetry, tone: 'alert', active: true }
          : { label: '已关闭', detail: telemetry, tone: 'idle', active: false };
      }
      if (dc === 'motion' || dc === 'occupancy' || dc === 'presence') {
        return state.on
          ? { label: '有人', detail: telemetry, tone: 'active', active: true }
          : { label: '无人', detail: telemetry, tone: 'idle', active: false };
      }
      return state.on
        ? { label: '触发', detail: telemetry, tone: 'alert', active: true }
        : { label: '正常', detail: telemetry, tone: 'idle', active: false };
    }
    case 'media_player':
      if (state.playbackState === 'playing' || state.playbackState === 'buffering') {
        return {
          label: '播放中',
          detail: telemetry,
          tone: 'active',
          active: true,
        };
      }
      if (state.playbackState === 'paused') {
        return { label: '已暂停', detail: telemetry, tone: 'idle', active: false };
      }
      if (state.playbackState === 'off') {
        return { label: '已关', detail: telemetry, tone: 'idle', active: false };
      }
      return { label: '待机', detail: telemetry, tone: 'idle', active: false };
    case 'vacuum':
      if (state.vacuumState === 'cleaning') {
        return { label: '清扫中', detail: telemetry, tone: 'active', active: true };
      }
      if (state.vacuumState === 'returning') {
        return { label: '回充中', detail: telemetry, tone: 'cool', active: true };
      }
      if (state.vacuumState === 'error') {
        return { label: '异常', detail: telemetry, tone: 'alert', active: true };
      }
      if (state.vacuumState === 'paused') {
        return { label: '已暂停', detail: telemetry, tone: 'idle', active: false };
      }
      if (state.vacuumState === 'docked') {
        return { label: '已回充', detail: telemetry, tone: 'idle', active: false };
      }
      if (state.vacuumState === 'idle') {
        return { label: '待机', detail: telemetry, tone: 'idle', active: false };
      }
      return { label: '在线', detail: telemetry, tone: 'idle', active: false };
    case 'cover':
      if (state.coverState === 'open') {
        return {
          label: state.position !== null ? `已开 ${state.position}%` : '已打开',
          detail: telemetry,
          tone: 'active',
          active: true,
        };
      }
      if (state.coverState === 'opening') {
        return { label: '开启中', detail: telemetry, tone: 'active', active: true };
      }
      if (state.coverState === 'closing') {
        return { label: '关闭中', detail: telemetry, tone: 'idle', active: false };
      }
      if (state.coverState === 'stopped') {
        return {
          label: state.position !== null ? `已停 ${state.position}%` : '已停止',
          detail: telemetry,
          tone: 'idle',
          active: false,
        };
      }
      if (state.coverState === 'closed') {
        return { label: '已关闭', detail: telemetry, tone: 'idle', active: false };
      }
      return { label: '在线', detail: telemetry, tone: 'idle', active: false };
    case 'sensor':
      if (state.reading.celsius !== null) {
        return {
          label: formatTemperatureC(state.reading.celsius, 1),
          detail: telemetry,
          tone: 'active',
          active: false,
        };
      }
      if (state.reading.value !== null) {
        const base = formatNumericWithUnit(state.reading.value, state.reading.unit);
        const prefix = inferMetricPrefix(state.entityId, state.reading.unit);
        return {
          label: prefix ? `${prefix} ${base}` : base,
          detail: telemetry,
          tone: 'active',
          active: false,
        };
      }
      if (state.reading.raw) {
        const norm = state.reading.raw.trim().toLowerCase();
        const mapped = ILLUMINANCE_RAW_ZH[norm] ?? ILLUMINANCE_RAW_ZH[state.reading.raw.trim()];
        return { label: mapped ?? state.reading.raw, detail: telemetry, tone: 'idle', active: false };
      }
      return { label: '在线', detail: telemetry, tone: 'idle', active: false };
    case 'generic':
      return {
        label: state.rawState || '在线',
        detail: telemetry,
        tone: state.on ? 'active' : 'idle',
        active: state.on,
      };
  }
}

export function formatEnvironmentSummary(
  env: EnvironmentConfig | undefined,
  states: EntityStateMap,
): EnvironmentSummary {
  let weatherLabel: string | null = null;
  let temperatureText: string | null = null;
  let humidityText: string | null = null;
  let presenceText: string | null = null;

  if (env?.weather_entity) {
    const weather = states[env.weather_entity];
    if (weather && isEntityAvailable(weather)) {
      const key = weather.state.trim().toLowerCase();
      weatherLabel = WEATHER_ZH[key] ?? weather.state;
      const rawTemp = parseNumericValue(weather.attributes?.temperature);
      if (rawTemp !== null) {
        const unit = typeof weather.attributes?.temperature_unit === 'string'
          ? weather.attributes.temperature_unit
          : '°C';
        const celsius = normalizeTemperatureToCelsius(rawTemp, unit);
        temperatureText = formatTemperatureC(celsius, 1);
      }
      const rawHumidity = parseNumericValue(weather.attributes?.humidity);
      if (rawHumidity !== null) {
        humidityText = `湿度 ${Math.round(rawHumidity)}%`;
      }
    }
  }

  if (env?.person_entity) {
    const person = states[env.person_entity];
    if (person && isEntityAvailable(person)) {
      const raw = person.state.trim();
      const lower = raw.toLowerCase();
      if (lower === 'home') {
        presenceText = '在家';
      } else if (lower === 'not_home' || lower === 'away') {
        presenceText = '离家';
      } else if (raw) {
        presenceText = raw;
      }
    }
  }

  const weatherCompact = [weatherLabel, temperatureText].filter(Boolean).join(' ');
  const compactLine = [weatherCompact, presenceText].filter(Boolean).join('  ') || null;

  return {
    weatherLabel,
    temperatureText,
    humidityText,
    presenceText,
    compactLine,
  };
}

export function summarizeLiveBindings(
  bindings: readonly DeviceBindingConfig[],
  states: EntityStateMap,
): LiveBindingOverview {
  let activeCount = 0;
  let offlineCount = 0;

  for (const binding of bindings) {
    const state = describeBindingState(binding, states);
    const formatted = formatBindingStatus(state);
    if (formatted.tone === 'offline') {
      offlineCount += 1;
    } else if (formatted.active) {
      activeCount += 1;
    }
  }

  let summaryText: string;
  if (bindings.length === 0) {
    summaryText = '实时';
  } else if (activeCount > 0 && offlineCount > 0) {
    summaryText = `${activeCount} 项运行，${offlineCount} 离线`;
  } else if (activeCount > 0) {
    summaryText = `${activeCount} 项运行中`;
  } else if (offlineCount === bindings.length) {
    summaryText = '设备离线';
  } else if (offlineCount > 0) {
    summaryText = `待机，${offlineCount} 离线`;
  } else {
    summaryText = '全部待机';
  }

  return {
    activeCount,
    offlineCount,
    totalCount: bindings.length,
    summaryText,
  };
}

export function formatActionFeedback(name: string, action: BindingAction): string {
  if (action.kind === 'animate') {
    return name;
  }
  if (action.kind !== 'call-service') {
    return name;
  }
  if (action.intent === 'turn_on') {
    return `${name} 正在开启…`;
  }
  if (action.intent === 'turn_off') {
    return `${name} 正在关闭…`;
  }
  return `${name} 正在执行…`;
}

export function formatPendingStatusLabel(intent: 'turn_on' | 'turn_off' | 'update'): string {
  if (intent === 'turn_on') return '正在开启';
  if (intent === 'turn_off') return '正在关闭';
  return '同步中';
}

export function formatUnconfirmedTimeoutMessage(name: string, realState: BindingState): string {
  const realLabel = formatBindingStatus(realState).label;
  return `${name} 未确认，当前仍为${realLabel}`;
}

export function formatConfirmPrompt(
  name: string,
  action: Extract<BindingAction, { kind: 'call-service' }>,
): { heading: string; description: string; confirmLabel: string } {
  const verb = action.intent === 'turn_off' ? '关闭' : action.intent === 'turn_on' ? '开启' : '执行操作';
  return {
    heading: `${verb}「${name}」？`,
    description: `将向 Home Assistant 发送 ${action.domain}.${action.service} 指令。`,
    confirmLabel: `确认${verb}`,
  };
}

export function formatModelLoadProgress(progress: DioramaLoadProgress | null): FormattedLoadProgress {
  if (!progress) {
    return { label: '正在加载箱庭模型…', percent: null };
  }
  const loaded = Number.isFinite(progress.loaded) && progress.loaded > 0 ? progress.loaded : 0;
  const total = Number.isFinite(progress.total) && progress.total > 0 ? progress.total : 0;
  if (progress.phase === 'preparing') {
    return {
      label: '正在初始化场景…',
      percent: progress.lengthComputable && total > 0 ? 100 : null,
    };
  }
  if (progress.lengthComputable && total > 0) {
    const percent = Math.max(0, Math.min(100, Math.round((loaded / total) * 100)));
    if (percent >= 100) {
      return { label: '正在初始化场景…', percent: 100 };
    }
    return { label: `正在加载箱庭模型 · ${percent}%`, percent };
  }
  if (loaded > 0) {
    const sizeText =
      loaded < 100 * 1024
        ? `${Math.max(1, Math.round(loaded / 1024))} KB`
        : `${(loaded / (1024 * 1024)).toFixed(1)} MB`;
    return { label: `正在加载箱庭模型 · ${sizeText}`, percent: null };
  }
  return { label: '正在加载箱庭模型…', percent: null };
}
