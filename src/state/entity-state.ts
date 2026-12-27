import type {
  AlertRuleConfig,
  DeviceConfig,
  HassEntity,
  MachineItemConfig,
} from '../types';

export type StatusTone = 'on' | 'green' | 'warn' | 'alert' | 'muted' | 'accent';

export type AcVisualAction = 'cooling' | 'heating' | 'drying' | 'fan' | 'idle' | 'off';

export interface DeviceStateSummary {
  available: boolean;
  /** True when the entity is powered on or in an active state */
  isOn: boolean;
  /** True when actively operating/glowing/playing/running */
  isActive: boolean;
  label: string;
  tone: StatusTone;
  /** Door open status for door_sensor: true=open, false=closed, null=offline/unknown */
  doorOpen?: boolean | null;
  /** Real HVAC action for AC airflow animation */
  acAction?: AcVisualAction;
  /** True when PC should display active screens */
  pcPowered?: boolean;
}

export type ResolvedDeviceAction =
  | {
      kind: 'disabled';
      reason: string;
    }
  | {
      kind: 'service';
      domain: string;
      service: string;
      serviceData?: Record<string, unknown>;
      target?: Record<string, unknown>;
      label: string;
      pendingLabel: string;
      isTurnOn: boolean;
      confirm: boolean;
      confirmTitle?: string;
      confirmMessage?: string;
    }
  | {
      kind: 'more-info';
      label: string;
    };

export interface MachineStateSummary {
  available: boolean;
  online: boolean;
  rightText: string;
  dotClass: '' | 'green' | 'warn' | 'alert';
}

const UNAVAILABLE_STATES = new Set(['unavailable', 'unknown', '']);
const POWER_DOMAINS = new Set(['light', 'switch', 'fan', 'humidifier']);

export function isEntityAvailable(entity: HassEntity | undefined): entity is HassEntity {
  if (!entity) return false;
  const raw = String(entity.state ?? '').trim().toLowerCase();
  return !UNAVAILABLE_STATES.has(raw);
}

const NUMERIC_WITH_UNIT_RE = /^([-+]?\d+(?:\.\d+)?)\s*(?:%|°[cf]|[cf]|ppm|ppb|µg\/m³|ug\/m3|w|kw|v|a|hz|mb|gb)?$/i;

export function parseFiniteNumber(raw: unknown): number | null {
  if (raw === null || raw === undefined) return null;
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : null;
  const s = String(raw).trim();
  if (!s || UNAVAILABLE_STATES.has(s.toLowerCase())) return null;
  const direct = Number(s);
  if (Number.isFinite(direct)) return direct;
  const m = NUMERIC_WITH_UNIT_RE.exec(s);
  if (m) {
    const parsed = Number(m[1]);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

export function normalizeTempToCelsius(value: number, unit?: unknown): number {
  const u = typeof unit === 'string' ? unit.trim().toUpperCase() : '';
  if (u === '°F' || u === 'F' || u === 'FAHRENHEIT') {
    return ((value - 32) * 5) / 9;
  }
  return value;
}

export function getEntityTempUnit(entity: HassEntity | undefined): string {
  const u = entity?.attributes?.unit_of_measurement ?? entity?.attributes?.temperature_unit;
  if (typeof u === 'string' && u.trim()) return u.trim();
  return '°C';
}

export function formatTemperature(value: number | null, unit = '°C', digits = 1): string {
  if (value === null) return '—';
  return `${value.toFixed(digits)}${unit}`;
}

export function formatPercent(value: number | null): string {
  if (value === null) return '—';
  return `${Math.round(value)}%`;
}

/** Unified inclusive upper-threshold check used across alerts and remote sensors. */
export function isAboveOrEqualThreshold(value: number, threshold: number): boolean {
  return value >= threshold;
}

export function requiresControlConfirmation(dev: DeviceConfig): boolean {
  if (typeof dev.confirm_control === 'boolean') return dev.confirm_control;
  const domain = dev.entity.split('.')[0];
  return dev.kind === 'pc' || domain === 'switch';
}

export function describeDeviceState(
  dev: DeviceConfig,
  states: Record<string, HassEntity> | undefined,
): DeviceStateSummary {
  const entity = states?.[dev.entity];
  const rawState = entity?.state;
  if (!isEntityAvailable(entity)) {
    const raw = String(rawState ?? '').trim().toLowerCase();
    const label = raw === 'unknown' ? '状态未知' : '离线';
    return {
      available: false,
      isOn: false,
      isActive: false,
      label: dev.kind === 'door_sensor' ? '离线/未知' : label,
      tone: 'warn',
      doorOpen: dev.kind === 'door_sensor' ? null : undefined,
      acAction: dev.kind === 'ac' ? 'off' : undefined,
      pcPowered: dev.kind === 'pc' ? false : undefined,
    };
  }

  const st = String(entity.state).trim();
  const stLower = st.toLowerCase();
  const attrs = entity.attributes ?? {};

  if (
    dev.kind === 'donut_lamp' ||
    dev.kind === 'desk_lamp' ||
    dev.kind === 'monitor_bar' ||
    dev.kind === 'ambient_lamp' ||
    dev.kind === 'ceiling_light'
  ) {
    if (stLower === 'on') {
      const briNum = parseFiniteNumber(attrs.brightness);
      const bri = briNum !== null ? Math.round((briNum / 255) * 100) : null;
      return {
        available: true,
        isOn: true,
        isActive: true,
        label: bri !== null ? `开启 · ${bri}%` : '开启',
        tone: 'on',
      };
    }
    return { available: true, isOn: false, isActive: false, label: '关闭', tone: 'muted' };
  }

  if (dev.kind === 'ac') {
    if (stLower === 'off') {
      return {
        available: true,
        isOn: false,
        isActive: false,
        label: '关闭',
        tone: 'muted',
        acAction: 'off',
      };
    }
    const modeMap: Record<string, string> = {
      cool: '制冷',
      heat: '制热',
      heat_cool: '冷暖',
      dry: '除湿',
      fan_only: '送风',
      auto: '自动',
    };
    const hvacAction = typeof attrs.hvac_action === 'string' ? attrs.hvac_action.toLowerCase() : '';
    let acAction: AcVisualAction;
    if (hvacAction === 'cooling' || hvacAction === 'heating' || hvacAction === 'drying' || hvacAction === 'fan' || hvacAction === 'idle' || hvacAction === 'off') {
      acAction = hvacAction;
    } else if (stLower === 'heat') {
      acAction = 'heating';
    } else if (stLower === 'dry') {
      acAction = 'drying';
    } else if (stLower === 'fan_only') {
      acAction = 'fan';
    } else {
      acAction = 'cooling';
    }

    const temp = parseFiniteNumber(attrs.temperature);
    const unit = getEntityTempUnit(entity);
    const modeLabel = modeMap[stLower] ?? st;
    const isActivelyBlowing = acAction !== 'idle' && acAction !== 'off';
    const tempPart = temp !== null ? ` ${temp}${unit}` : '';
    const label = acAction === 'idle' ? `${modeLabel} · 待机${tempPart}` : `${modeLabel}${tempPart}`;
    const tone: StatusTone = !isActivelyBlowing ? 'muted' : acAction === 'heating' ? 'warn' : 'green';
    return {
      available: true,
      isOn: true,
      isActive: isActivelyBlowing,
      label,
      tone,
      acAction,
    };
  }

  if (dev.kind === 'humidifier') {
    if (stLower !== 'on') {
      return { available: true, isOn: false, isActive: false, label: '关闭', tone: 'muted' };
    }
    const action = typeof attrs.action === 'string' ? attrs.action.toLowerCase() : '';
    const targetHum = parseFiniteNumber(attrs.humidity);
    const curHum = parseFiniteNumber(attrs.current_humidity);
    const actionLabel =
      action === 'drying'
        ? '除湿中'
        : action === 'humidifying'
          ? '加湿中'
          : action === 'idle'
            ? '待机'
            : '开启';
    const humSuffix = targetHum !== null ? ` · 目标 ${Math.round(targetHum)}%` : curHum !== null ? ` · ${Math.round(curHum)}%` : '';
    const isActivelyWorking = action !== 'idle' && action !== 'off';
    return {
      available: true,
      isOn: true,
      isActive: isActivelyWorking,
      label: `${actionLabel}${humSuffix}`,
      tone: isActivelyWorking ? 'green' : 'muted',
    };
  }

  if (dev.kind === 'fan' || dev.kind === 'air_purifier') {
    if (stLower !== 'on') {
      return { available: true, isOn: false, isActive: false, label: '关闭', tone: 'muted' };
    }
    const pct = parseFiniteNumber(attrs.percentage);
    return {
      available: true,
      isOn: true,
      isActive: true,
      label: pct !== null ? `运行中 · ${Math.round(pct)}%` : '运行中',
      tone: 'green',
    };
  }

  if (dev.kind === 'diffuser') {
    const isOn = stLower === 'on';
    return {
      available: true,
      isOn,
      isActive: isOn,
      label: isOn ? '喷雾中' : '关闭',
      tone: isOn ? 'green' : 'muted',
    };
  }

  if (dev.kind === 'tv' || dev.kind === 'media_box' || dev.kind === 'speaker') {
    if (stLower === 'playing') return { available: true, isOn: true, isActive: true, label: '播放中', tone: 'green' };
    if (stLower === 'buffering') return { available: true, isOn: true, isActive: true, label: '缓冲中', tone: 'green' };
    if (stLower === 'paused') return { available: true, isOn: true, isActive: true, label: '已暂停', tone: 'warn' };
    if (stLower === 'on') return { available: true, isOn: true, isActive: true, label: '开启', tone: 'green' };
    if (stLower === 'idle') return { available: true, isOn: true, isActive: false, label: '空闲', tone: 'muted' };
    if (stLower === 'standby') return { available: true, isOn: false, isActive: false, label: '待机', tone: 'muted' };
    return { available: true, isOn: false, isActive: false, label: '关闭', tone: 'muted' };
  }

  if (dev.kind === 'vacuum') {
    if (stLower === 'cleaning') return { available: true, isOn: true, isActive: true, label: '清扫中', tone: 'on' };
    if (stLower === 'returning') return { available: true, isOn: true, isActive: true, label: '回充中', tone: 'warn' };
    if (stLower === 'paused') return { available: true, isOn: true, isActive: false, label: '已暂停', tone: 'warn' };
    if (stLower === 'error') return { available: true, isOn: true, isActive: true, label: '异常', tone: 'alert' };
    if (stLower === 'docked') {
      const statusStr = typeof attrs.status === 'string' ? attrs.status.toLowerCase() : '';
      const isCharging = statusStr.includes('charg') || attrs.charging === true;
      return {
        available: true,
        isOn: false,
        isActive: false,
        label: isCharging ? '充电中' : '已停靠',
        tone: 'green',
      };
    }
    if (stLower === 'idle') return { available: true, isOn: false, isActive: false, label: '空闲', tone: 'muted' };
    return { available: true, isOn: false, isActive: false, label: st, tone: 'muted' };
  }

  if (dev.kind === 'door_sensor') {
    const open = stLower === 'on' || stLower === 'open';
    return {
      available: true,
      isOn: open,
      isActive: open,
      label: open ? '已打开' : '已关闭',
      tone: open ? 'alert' : 'green',
      doorOpen: open,
    };
  }

  if (dev.kind === 'raspberry_pi') {
    const cpu = parseFiniteNumber(st);
    const domain = dev.entity.split('.')[0];
    const isBinary = domain === 'switch' || domain === 'binary_sensor';
    const online = isBinary ? stLower === 'on' : true;
    let tempC: number | null = null;
    if (states && dev.linked_entities) {
      for (const lid of dev.linked_entities) {
        const le = states[lid];
        if (!isEntityAvailable(le)) continue;
        const unit = String(le.attributes?.unit_of_measurement ?? '').trim();
        const unitUpper = unit.toUpperCase();
        const isTempUnit =
          unitUpper === '°C' ||
          unitUpper === 'C' ||
          unitUpper === '°F' ||
          unitUpper === 'F' ||
          unitUpper === 'FAHRENHEIT';
        if (isTempUnit || lid.toLowerCase().includes('temp')) {
          const val = parseFiniteNumber(le.state);
          if (val !== null) {
            const stateUnit = unit || (String(le.state).trim().match(/°?[cf]$/i)?.[0] ?? '');
            tempC = normalizeTempToCelsius(val, stateUnit);
            break;
          }
        }
      }
    }
    const parts: string[] = [];
    if (cpu !== null) parts.push(`CPU ${Math.round(cpu)}%`);
    if (tempC !== null) parts.push(`${tempC.toFixed(1)}°C`);
    const hasTelemetry = parts.length > 0;
    const tone: StatusTone = !online
      ? 'muted'
      : !hasTelemetry && !isBinary
        ? 'muted'
        : (tempC !== null && tempC >= 75) || (cpu !== null && cpu >= 90)
          ? 'alert'
          : (tempC !== null && tempC >= 62) || (cpu !== null && cpu >= 75)
            ? 'warn'
            : 'green';
    return {
      available: true,
      isOn: online && (isBinary || hasTelemetry),
      isActive: online && (isBinary || hasTelemetry),
      label: hasTelemetry ? parts.join(' · ') : isBinary ? (online ? '运行中' : '关机') : '暂无读数',
      tone,
    };
  }

  if (dev.kind === 'pc') {
    const domain = dev.entity.split('.')[0];
    // Explicit power switch / binary_sensor always takes precedence over stale linked CPU telemetry
    let powered: boolean;
    if (domain === 'switch' || domain === 'binary_sensor' || domain === 'input_boolean') {
      powered = stLower === 'on';
    } else {
      const cpu = parseFiniteNumber(st);
      powered = stLower === 'on' || (cpu !== null && cpu >= 0);
    }
    return {
      available: true,
      isOn: powered,
      isActive: powered,
      label: powered ? '运行中' : '关机',
      tone: powered ? 'green' : 'muted',
      pcPowered: powered,
    };
  }

  const unit = typeof attrs.unit_of_measurement === 'string' ? ` ${attrs.unit_of_measurement}` : '';
  const isOn = !['off', 'idle', 'standby', 'docked'].includes(stLower);
  const label = stLower === 'on' ? '开启' : stLower === 'off' ? '关闭' : `${st}${unit}`;
  return { available: true, isOn, isActive: isOn, label, tone: isOn ? 'on' : 'muted' };
}

export function resolveDeviceAction(
  dev: DeviceConfig,
  states: Record<string, HassEntity> | undefined,
): ResolvedDeviceAction {
  const summary = describeDeviceState(dev, states);
  if (!summary.available) {
    return { kind: 'disabled', reason: `${dev.name}当前离线或状态未知，已禁用操作` };
  }

  const domain = dev.entity.split('.')[0];
  const tapAction = dev.tap_action ?? (POWER_DOMAINS.has(domain) ? 'toggle' : 'more-info');

  if (tapAction === 'more-info') {
    return { kind: 'more-info', label: '查看详情' };
  }

  if (tapAction === 'call-service' && dev.service) {
    const [rawDomain, rawName] = dev.service.split('.');
    const svcDomain = rawDomain?.trim().toLowerCase();
    const svcName = rawName?.trim().toLowerCase();
    if (svcDomain && svcName) {
      const confirm = requiresControlConfirmation(dev);
      if (svcName === 'toggle') {
        const resolvedDomain = POWER_DOMAINS.has(svcDomain)
          ? svcDomain
          : svcDomain === 'homeassistant' && POWER_DOMAINS.has(domain)
            ? domain
            : null;
        if (!resolvedDomain) {
          return { kind: 'more-info', label: '查看详情' };
        }
        const turningOn = !summary.isOn;
        const explicitService = turningOn ? 'turn_on' : 'turn_off';
        return {
          kind: 'service',
          domain: resolvedDomain,
          service: explicitService,
          serviceData: dev.service_data,
          target: { entity_id: dev.entity },
          label: turningOn ? '开启' : '关闭',
          pendingLabel: turningOn ? '开启中…' : '关闭中…',
          isTurnOn: turningOn,
          confirm,
          confirmTitle: turningOn ? `确认开启「${dev.name}」？` : `确认关闭「${dev.name}」？`,
          confirmMessage:
            dev.kind === 'pc'
              ? `此操作会直接控制电源开关（${dev.entity}），${turningOn ? '唤醒或上电主机' : '可能导致未保存工作丢失'}。`
              : `将对开关设备 ${dev.entity} 执行显式 ${explicitService} 指令。`,
        };
      }
      return {
        kind: 'service',
        domain: svcDomain,
        service: svcName,
        serviceData: dev.service_data,
        target: { entity_id: dev.entity },
        label: '执行',
        pendingLabel: '执行中…',
        isTurnOn: true,
        confirm,
        confirmTitle: `确认操作「${dev.name}」？`,
        confirmMessage: `将向 ${dev.entity} 发送 ${dev.service} 指令。`,
      };
    }
    return { kind: 'more-info', label: '查看详情' };
  }

  if (POWER_DOMAINS.has(domain)) {
    const turningOn = !summary.isOn;
    const service = turningOn ? 'turn_on' : 'turn_off';
    const confirm = requiresControlConfirmation(dev);
    return {
      kind: 'service',
      domain,
      service,
      target: { entity_id: dev.entity },
      label: turningOn ? '开启' : '关闭',
      pendingLabel: turningOn ? '开启中…' : '关闭中…',
      isTurnOn: turningOn,
      confirm,
      confirmTitle: turningOn ? `确认开启「${dev.name}」？` : `确认关闭「${dev.name}」？`,
      confirmMessage:
        dev.kind === 'pc'
          ? `此操作会直接控制电源开关（${dev.entity}），${turningOn ? '唤醒或上电主机' : '可能导致未保存工作丢失'}。`
          : `将对开关设备 ${dev.entity} 执行显式 ${service} 指令。`,
    };
  }

  return { kind: 'more-info', label: '查看详情' };
}

export function describeMachineState(
  machine: MachineItemConfig,
  states: Record<string, HassEntity> | undefined,
): MachineStateSummary {
  const stEntity = states?.[machine.state_entity];
  if (!isEntityAvailable(stEntity)) {
    return { available: false, online: false, rightText: '离线', dotClass: 'warn' };
  }

  const raw = String(stEntity.state).trim();
  const lower = raw.toLowerCase();
  const unit =
    typeof stEntity.attributes?.unit_of_measurement === 'string'
      ? stEntity.attributes.unit_of_measurement
      : '';
  const num = parseFiniteNumber(raw);

  // Numeric telemetry sensors (e.g. Raspberry Pi 0% CPU) are online whenever available!
  const online = num !== null ? true : !['off', 'standby', 'idle', 'false'].includes(lower);
  const formattedMain = num !== null && unit ? `${raw}${unit}` : raw;

  const detailEntity = machine.detail_entity ? states?.[machine.detail_entity] : undefined;
  let detailStr = '';
  if (isEntityAvailable(detailEntity)) {
    const dUnit =
      typeof detailEntity.attributes?.unit_of_measurement === 'string'
        ? detailEntity.attributes.unit_of_measurement
        : '';
    detailStr = `${detailEntity.state}${dUnit}`;
  }

  return {
    available: true,
    online,
    rightText: detailStr ? `${formattedMain} · ${detailStr}` : formattedMain,
    dotClass: online ? 'green' : '',
  };
}

export function evaluateAlertRule(
  rule: AlertRuleConfig,
  states: Record<string, HassEntity> | undefined,
): { triggered: boolean; text: string } {
  const stObj = states?.[rule.entity];
  if (!isEntityAvailable(stObj)) {
    return { triggered: false, text: '' };
  }
  const val = String(stObj.state);
  const checks: boolean[] = [];

  if (rule.state !== undefined) checks.push(val === rule.state);
  if (rule.state_not !== undefined) checks.push(val !== rule.state_not);

  const num = parseFiniteNumber(val);
  if (rule.above !== undefined) {
    checks.push(num !== null && isAboveOrEqualThreshold(num, rule.above));
  }
  if (rule.below !== undefined) {
    checks.push(num !== null && num <= rule.below);
  }

  if (checks.length === 0) return { triggered: false, text: '' };
  const mode = rule.match ?? 'all';
  const triggered = mode === 'any' ? checks.some(Boolean) : checks.every(Boolean);
  if (!triggered) return { triggered: false, text: '' };

  const unit =
    typeof stObj.attributes?.unit_of_measurement === 'string'
      ? ` ${stObj.attributes.unit_of_measurement}`
      : '';
  const text = rule.label.includes('{state}')
    ? rule.label.replace('{state}', `${val}${unit}`)
    : rule.label;
  return { triggered: true, text };
}
