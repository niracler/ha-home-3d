import type { DeviceBindingConfig, EnvironmentConfig, RoomConfig } from '../schema/diorama.ts';
import {
  describeBindingState,
  isEntityAvailable,
  normalizeTemperatureToCelsius,
  parseNumericValue,
  type BindingAction,
  type BindingState,
  type EntityStateMap,
  type TelemetryReading,
} from '../state/entity-state.ts';
import { parseRoomIlluminance, type SunLightingPlan } from '../scene/lighting.ts';

export type IndicatorTone = 'active' | 'warm' | 'cool' | 'idle' | 'alert' | 'offline';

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

const HUMIDIFIER_MODE_ZH: Record<string, string> = {
  sleep: '睡眠',
  normal: '标准',
  auto: '自动',
  boost: '强力',
  comfort: '舒适',
  eco: '节能',
  away: '离家',
  home: '在家',
};

export function formatHvacModeLabel(mode: string): string {
  return HVAC_ZH[mode.trim().toLowerCase()] ?? mode;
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
      return `${binding.name} · ${state.mediaTitle}`;
    }
    if (state.source) {
      return `${binding.name} · ${state.source}`;
    }
  }
  if (state.kind === 'vacuum' && state.batteryPercent !== null) {
    return `${binding.name} · ${formatted.label} · ${state.batteryPercent}%`;
  }
  if (formatted.detail) {
    return `${binding.name} · ${formatted.detail}`;
  }
  return `${binding.name} · ${formatted.label}`;
}

export function isNightSurface(plan: SunLightingPlan): boolean {
  return (
    plan.phase === 'night' ||
    plan.phase === 'twilight' ||
    (plan.phase === 'golden' && plan.elevationDeg < 8)
  );
}

export function formatTemperatureC(celsius: number, decimals = 1): string {
  return `${celsius.toFixed(decimals)} °C`;
}

export function formatTelemetryLine(readings: readonly TelemetryReading[]): string | null {
  const parts: string[] = [];
  for (const reading of readings) {
    if (reading.availability !== 'available') continue;
    if (reading.celsius !== null) {
      parts.push(`${Math.round(reading.celsius)} °C`);
    } else if (reading.value !== null) {
      const rounded = Math.abs(reading.value) >= 100
        ? Math.round(reading.value).toString()
        : Number(reading.value.toFixed(1)).toString();
      parts.push(reading.unit ? `${rounded} ${reading.unit}` : rounded);
    } else if (reading.raw) {
      parts.push(reading.raw);
    }
  }
  return parts.length > 0 ? parts.join(' · ') : null;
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
        label: state.brightnessPercent !== null ? `开启 · ${state.brightnessPercent}%` : '开启',
        detail: telemetry,
        tone: 'warm',
        active: true,
      };
    case 'climate': {
      const current = state.currentTemperature ? formatTemperatureC(state.currentTemperature.celsius, 1) : null;
      const target = state.targetTemperature ? formatTemperatureC(state.targetTemperature.celsius, 0) : null;
      if (!state.on) {
        return {
          label: current ? `已关 · ${current}` : '已关',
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
        label: target ? `${modeText} · ${target}` : modeText,
        detail: [current ? `室温 ${current}` : null, telemetry].filter(Boolean).join(' · ') || null,
        tone,
        active: true,
      };
    }
    case 'fan':
      if (!state.on) {
        return { label: '已关', detail: telemetry, tone: 'idle', active: false };
      }
      return {
        label: state.percentage !== null ? `送风 · ${state.percentage}%` : '运行中',
        detail: telemetry,
        tone: 'active',
        active: true,
      };
    case 'humidifier':
      if (!state.on) {
        return { label: '已关', detail: telemetry, tone: 'idle', active: false };
      }
      return {
        label: state.targetHumidity !== null ? `运行 · ${state.targetHumidity}%` : '运行中',
        detail: state.currentHumidity !== null
          ? [`当前 ${state.currentHumidity}%`, telemetry].filter(Boolean).join(' · ')
          : telemetry,
        tone: 'cool',
        active: true,
      };
    case 'switch':
      return state.on
        ? { label: '已开启', detail: telemetry, tone: 'active', active: true }
        : { label: '已关闭', detail: telemetry, tone: 'idle', active: false };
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
          label: state.position !== null ? `已开 · ${state.position}%` : '已打开',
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
          label: state.position !== null ? `已停 · ${state.position}%` : '已停止',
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
        const val = Number(state.reading.value.toFixed(1)).toString();
        return {
          label: state.reading.unit ? `${val} ${state.reading.unit}` : val,
          detail: telemetry,
          tone: 'active',
          active: false,
        };
      }
      return { label: state.reading.raw || '在线', detail: telemetry, tone: 'idle', active: false };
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
  const compactLine = [weatherCompact, presenceText].filter(Boolean).join(' · ') || null;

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
    summaryText = `${activeCount} 项运行 · ${offlineCount} 离线`;
  } else if (activeCount > 0) {
    summaryText = `${activeCount} 项运行中`;
  } else if (offlineCount === bindings.length) {
    summaryText = '设备离线';
  } else if (offlineCount > 0) {
    summaryText = `待机 · ${offlineCount} 离线`;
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
    return `${name} · 正在开启…`;
  }
  if (action.intent === 'turn_off') {
    return `${name} · 正在关闭…`;
  }
  return `${name} · 正在执行…`;
}

export function formatPendingStatusLabel(intent: 'turn_on' | 'turn_off' | 'update'): string {
  if (intent === 'turn_on') return '正在开启';
  if (intent === 'turn_off') return '正在关闭';
  return '同步中';
}

export function formatUnconfirmedTimeoutMessage(name: string, realState: BindingState): string {
  const realLabel = formatBindingStatus(realState).label;
  return `${name} · 未确认，当前仍为${realLabel}`;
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
