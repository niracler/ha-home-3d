import type { HassEntityState } from 'home-assistant-js-websocket';
import type { DeviceBindingConfig } from '../schema/diorama.ts';

export type EntityStateSnapshot = Pick<HassEntityState, 'entity_id' | 'state' | 'attributes'> & {
  last_changed?: string;
};
export type EntityStateMap = Readonly<Record<string, EntityStateSnapshot | undefined>>;

export type EntityAvailability = 'available' | 'unavailable' | 'unknown' | 'missing';

export interface TemperatureValue {
  value: number;
  unit: string;
  celsius: number;
}

export interface TelemetryReading {
  entityId: string;
  availability: EntityAvailability;
  raw: string | null;
  value: number | null;
  unit: string | null;
  /** Celsius-normalized temperature when the reading uses a temperature unit (°C / °F). */
  celsius: number | null;
}

export type HvacVisualAction = 'cooling' | 'heating' | 'drying' | 'fan' | 'idle' | 'off';
export type HumidifierAction = 'humidifying' | 'drying' | 'idle' | 'unknown';
export type MediaPlaybackState = 'playing' | 'buffering' | 'paused' | 'idle' | 'standby' | 'off' | 'unknown';
export type VacuumState = 'cleaning' | 'returning' | 'paused' | 'docked' | 'idle' | 'error' | 'unknown';
export type CoverState = 'open' | 'opening' | 'closed' | 'closing' | 'stopped' | 'unknown';

interface BindingStateBase {
  entityId: string;
  domain: string;
  availability: EntityAvailability;
  on: boolean;
  active: boolean;
  telemetry: TelemetryReading[];
}

export type BindingState =
  | (BindingStateBase & {
      kind: 'unavailable';
      availability: Exclude<EntityAvailability, 'available'>;
      on: false;
      active: false;
    })
  | (BindingStateBase & {
      kind: 'light';
      availability: 'available';
      brightnessPercent: number | null;
      colorTempKelvin: number | null;
      rgbColor: readonly [number, number, number] | null;
      supportsBrightness: boolean;
      supportsColorTemp: boolean;
      supportsRgb: boolean;
      minColorTempKelvin: number;
      maxColorTempKelvin: number;
    })
  | (BindingStateBase & {
      kind: 'climate';
      availability: 'available';
      hvacMode: string;
      hvacAction: HvacVisualAction;
      targetTemperature: TemperatureValue | null;
      currentTemperature: TemperatureValue | null;
      hvacModes: string[];
      fanModes: string[];
      fanMode: string | null;
      minTemp: number;
      maxTemp: number;
      tempStep: number;
    })
  | (BindingStateBase & {
      kind: 'fan';
      availability: 'available';
      percentage: number | null;
      presetModes: string[];
      presetMode: string | null;
      oscillating: boolean | null;
      supportsOscillate: boolean;
    })
  | (BindingStateBase & {
      kind: 'humidifier';
      availability: 'available';
      action: HumidifierAction;
      targetHumidity: number | null;
      currentHumidity: number | null;
      minHumidity: number;
      maxHumidity: number;
      availableModes: string[];
      mode: string | null;
      deviceClass: string | null;
    })
  | (BindingStateBase & {
      kind: 'media_player';
      availability: 'available';
      playbackState: MediaPlaybackState;
      mediaTitle: string | null;
      mediaArtist: string | null;
      entityPicture: string | null;
      volumePercent: number | null;
      sourceList: string[];
      source: string | null;
    })
  | (BindingStateBase & {
      kind: 'vacuum';
      availability: 'available';
      vacuumState: VacuumState;
      charging: boolean;
      batteryPercent: number | null;
    })
  | (BindingStateBase & {
      kind: 'cover';
      availability: 'available';
      coverState: CoverState;
      position: number | null;
    })
  | (BindingStateBase & {
      kind: 'binary_sensor';
      availability: 'available';
      deviceClass: string | null;
    })
  | (BindingStateBase & {
      kind: 'switch';
      availability: 'available';
    })
  | (BindingStateBase & {
      kind: 'sensor';
      availability: 'available';
      on: false;
      reading: {
        raw: string;
        value: number | null;
        unit: string | null;
        celsius: number | null;
      };
    })
  | (BindingStateBase & {
      kind: 'generic';
      availability: 'available';
      rawState: string;
    });

export type BindingAction =
  | {
      kind: 'disabled';
      reason: Exclude<EntityAvailability, 'available'>;
    }
  | {
      kind: 'call-service';
      domain: string;
      service: string;
      target: { entity_id: string };
      serviceData?: Record<string, unknown>;
      intent: 'turn_on' | 'turn_off' | 'custom';
      confirm: boolean;
    }
  | {
      kind: 'animate';
      entityId: string;
    }
  | {
      kind: 'more-info';
      entityId: string;
    };

const POWER_DOMAINS = new Set(['light', 'switch', 'fan', 'humidifier']);
const CLIMATE_FEATURE_TURN_OFF = 128;
const CLIMATE_FEATURE_TURN_ON = 256;

function resolveClimatePowerAction(
  binding: DeviceBindingConfig,
  entity: EntityStateSnapshot | undefined,
  isOn: boolean,
  confirm: boolean,
): BindingAction {
  const features = parseNumericValue(entity?.attributes?.supported_features);
  if (isOn) {
    if (features === null || (Math.trunc(features) & CLIMATE_FEATURE_TURN_OFF) !== 0) {
      return {
        kind: 'call-service',
        domain: 'climate',
        service: 'turn_off',
        target: { entity_id: binding.entity },
        ...(binding.service_data ? { serviceData: binding.service_data } : {}),
        intent: 'turn_off',
        confirm,
      };
    }
    const hvacModes = Array.isArray(entity?.attributes?.hvac_modes) ? entity.attributes.hvac_modes : [];
    if (hvacModes.some((m) => typeof m === 'string' && m.toLowerCase() === 'off')) {
      return {
        kind: 'call-service',
        domain: 'climate',
        service: 'set_hvac_mode',
        target: { entity_id: binding.entity },
        serviceData: { ...binding.service_data, hvac_mode: 'off' },
        intent: 'turn_off',
        confirm,
      };
    }
    return { kind: 'more-info', entityId: binding.entity };
  }

  if (features === null || (Math.trunc(features) & CLIMATE_FEATURE_TURN_ON) !== 0) {
    return {
      kind: 'call-service',
      domain: 'climate',
      service: 'turn_on',
      target: { entity_id: binding.entity },
      ...(binding.service_data ? { serviceData: binding.service_data } : {}),
      intent: 'turn_on',
      confirm,
    };
  }

  return { kind: 'more-info', entityId: binding.entity };
}
const NUMERIC_WITH_UNIT_RE =
  /^([-+]?\d+(?:\.\d+)?)\s*(%|°[cf]|[cf]|ppm|ppb|µg\/m³|ug\/m3|w|kw|v|a|hz|mb|gb)?$/i;

export function getEntityDomain(entityId: string): string {
  const dot = entityId.indexOf('.');
  return dot === -1 ? '' : entityId.slice(0, dot).toLowerCase();
}

export function getEntityAvailability(entity: EntityStateSnapshot | undefined): EntityAvailability {
  if (!entity) return 'missing';
  const normalized = String(entity.state ?? '').trim().toLowerCase();
  if (!normalized || normalized === 'unavailable') return 'unavailable';
  if (normalized === 'unknown') return 'unknown';
  return 'available';
}

export function isEntityAvailable(entity: EntityStateSnapshot | undefined): entity is EntityStateSnapshot {
  return getEntityAvailability(entity) === 'available';
}

export function parseNumericValue(raw: unknown): number | null {
  if (raw === null || raw === undefined) return null;
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : null;
  const trimmed = String(raw).trim();
  if (!trimmed) return null;
  const lower = trimmed.toLowerCase();
  if (lower === 'unavailable' || lower === 'unknown') return null;

  const direct = Number(trimmed);
  if (Number.isFinite(direct)) return direct;

  const match = NUMERIC_WITH_UNIT_RE.exec(trimmed);
  if (!match) return null;
  const parsed = Number(match[1]);
  return Number.isFinite(parsed) ? parsed : null;
}

function extractInlineUnit(raw: string): string | null {
  const match = NUMERIC_WITH_UNIT_RE.exec(raw.trim());
  const unit = match?.[2]?.trim();
  return unit ? unit : null;
}

export function isTemperatureUnit(unit: string | null | undefined): boolean {
  if (!unit) return false;
  const upper = unit.trim().toUpperCase();
  return upper === '°C' || upper === 'C' || upper === '°F' || upper === 'F' || upper === 'CELSIUS' || upper === 'FAHRENHEIT';
}

export function normalizeTemperatureToCelsius(value: number, unit?: string | null): number {
  const upper = unit ? unit.trim().toUpperCase() : '';
  if (upper === '°F' || upper === 'F' || upper === 'FAHRENHEIT') {
    return ((value - 32) * 5) / 9;
  }
  return value;
}

function resolveEntityUnit(entity: EntityStateSnapshot): string | null {
  const attrUnit = entity.attributes?.unit_of_measurement ?? entity.attributes?.temperature_unit;
  if (typeof attrUnit === 'string' && attrUnit.trim()) {
    return attrUnit.trim();
  }
  return extractInlineUnit(String(entity.state ?? ''));
}

function parseTemperature(rawValue: unknown, unit: string | null): TemperatureValue | null {
  const numeric = parseNumericValue(rawValue);
  if (numeric === null) return null;
  const effectiveUnit =
    unit ??
    (typeof rawValue === 'string' ? extractInlineUnit(rawValue) : null) ??
    '°C';
  return {
    value: numeric,
    unit: effectiveUnit,
    celsius: normalizeTemperatureToCelsius(numeric, effectiveUnit),
  };
}

function parseRgbColor(raw: unknown): readonly [number, number, number] | null {
  if (!Array.isArray(raw) || raw.length !== 3) return null;
  const [r, g, b] = raw;
  if (typeof r !== 'number' || typeof g !== 'number' || typeof b !== 'number') return null;
  if (!Number.isFinite(r) || !Number.isFinite(g) || !Number.isFinite(b)) return null;
  return [r, g, b];
}

export function parseTelemetryReadings(
  entityIds: readonly string[] | undefined,
  states: EntityStateMap | undefined,
): TelemetryReading[] {
  if (!entityIds || entityIds.length === 0) return [];
  return entityIds.map((entityId) => {
    const entity = states?.[entityId];
    const availability = getEntityAvailability(entity);
    if (availability !== 'available' || !entity) {
      return {
        entityId,
        availability,
        raw: entity ? String(entity.state) : null,
        value: null,
        unit: null,
        celsius: null,
      };
    }

    const raw = String(entity.state).trim();
    const value = parseNumericValue(raw);
    const unit = resolveEntityUnit(entity);
    const celsius = value !== null && isTemperatureUnit(unit) ? normalizeTemperatureToCelsius(value, unit) : null;

    return {
      entityId,
      availability: 'available',
      raw,
      value,
      unit,
      celsius,
    };
  });
}

export function requiresControlConfirmation(binding: DeviceBindingConfig): boolean {
  if (typeof binding.confirm_control === 'boolean') {
    return binding.confirm_control;
  }
  return getEntityDomain(binding.entity) === 'switch';
}

export function describeBindingState(
  binding: DeviceBindingConfig,
  states: EntityStateMap | undefined,
): BindingState {
  const domain = getEntityDomain(binding.entity);
  const primaryEntity = states?.[binding.entity];
  const primaryAvailability = getEntityAvailability(primaryEntity);
  const telemetry = parseTelemetryReadings(binding.telemetry_entities, states);

  // For media_player bindings backed by Music Assistant, resolve effective playback state from
  // `music_assistant.player_entity` whenever the primary speaker entity is off/idle/unavailable
  // or the Music Assistant queue is actively playing/buffering/paused.
  let effectiveEntityId = binding.entity;
  let entity = primaryEntity;
  let availability = primaryAvailability;
  if (domain === 'media_player' && binding.music_assistant?.player_entity) {
    const maEntityId = binding.music_assistant.player_entity;
    const maEntity = states?.[maEntityId];
    if (maEntity && isEntityAvailable(maEntity)) {
      const primaryLower =
        primaryAvailability === 'available' && primaryEntity
          ? String(primaryEntity.state).trim().toLowerCase()
          : 'off';
      const maLower = String(maEntity.state).trim().toLowerCase();
      const maActive = maLower === 'playing' || maLower === 'buffering' || maLower === 'paused';
      const primaryInactive =
        primaryAvailability !== 'available' ||
        primaryLower === 'off' ||
        primaryLower === 'standby' ||
        primaryLower === 'idle';
      if (maActive || primaryInactive) {
        effectiveEntityId = maEntityId;
        entity = maEntity;
        availability = 'available';
      }
    }
  }

  if (availability !== 'available' || !entity) {
    return {
      kind: 'unavailable',
      entityId: binding.entity,
      domain,
      availability: availability === 'available' ? 'missing' : availability,
      on: false,
      active: false,
      telemetry,
    };
  }

  const rawState = String(entity.state).trim();
  const stateLower = rawState.toLowerCase();
  const attrs = entity.attributes ?? {};

  switch (domain) {
    case 'light': {
      const on = stateLower === 'on';
      const brightnessRaw = on ? parseNumericValue(attrs.brightness) : null;
      const brightnessPercent =
        brightnessRaw !== null ? Math.max(0, Math.min(100, Math.round((brightnessRaw / 255) * 100))) : null;
      const kelvinAttr = on ? parseNumericValue(attrs.color_temp_kelvin) : null;
      const miredAttr = on ? parseNumericValue(attrs.color_temp) : null;
      const colorTempKelvin =
        kelvinAttr !== null
          ? Math.round(kelvinAttr)
          : miredAttr !== null && miredAttr > 0
            ? Math.round(1_000_000 / miredAttr)
            : null;
      const rgbColor = on ? parseRgbColor(attrs.rgb_color) : null;
      const rawModes = Array.isArray(attrs.supported_color_modes)
        ? attrs.supported_color_modes
            .filter((m): m is string => typeof m === 'string')
            .map((m) => m.trim().toLowerCase())
        : [];
      const supportsRgb = rawModes.some((m) => m === 'rgb' || m === 'rgbw' || m === 'rgbww' || m === 'hs' || m === 'xy');
      const supportsColorTemp = rawModes.includes('color_temp') || attrs.min_color_temp_kelvin !== undefined || attrs.max_color_temp_kelvin !== undefined;
      const supportsBrightness =
        rawModes.length === 0
          ? attrs.brightness !== undefined
          : rawModes.some((m) => m !== 'onoff' && m !== 'unknown');
      const minColorTempKelvin = Math.round(parseNumericValue(attrs.min_color_temp_kelvin) ?? 2200);
      const maxColorTempKelvin = Math.round(parseNumericValue(attrs.max_color_temp_kelvin) ?? 6500);

      return {
        kind: 'light',
        entityId: binding.entity,
        domain,
        availability: 'available',
        on,
        active: on,
        brightnessPercent,
        colorTempKelvin,
        rgbColor,
        supportsBrightness,
        supportsColorTemp,
        supportsRgb,
        minColorTempKelvin: Math.min(minColorTempKelvin, maxColorTempKelvin - 100),
        maxColorTempKelvin: Math.max(maxColorTempKelvin, minColorTempKelvin + 100),
        telemetry,
      };
    }

    case 'climate': {
      const unit = resolveEntityUnit(entity) ?? '°C';
      const targetTemperature = parseTemperature(attrs.temperature, unit);
      const currentTemperature = parseTemperature(attrs.current_temperature, unit);
      const hvacModes = Array.isArray(attrs.hvac_modes)
        ? attrs.hvac_modes.filter((m): m is string => typeof m === 'string').map((m) => m.trim().toLowerCase())
        : [];
      const fanModes = Array.isArray(attrs.fan_modes)
        ? attrs.fan_modes.filter((m): m is string => typeof m === 'string' && m.trim().length > 0)
        : [];
      const fanMode = typeof attrs.fan_mode === 'string' && attrs.fan_mode.trim() ? attrs.fan_mode.trim() : null;
      const minTemp = parseNumericValue(attrs.min_temp) ?? 16;
      const maxTemp = parseNumericValue(attrs.max_temp) ?? 30;
      const tempStep = parseNumericValue(attrs.target_temp_step) ?? 1;

      if (stateLower === 'off') {
        return {
          kind: 'climate',
          entityId: binding.entity,
          domain,
          availability: 'available',
          on: false,
          active: false,
          hvacMode: 'off',
          hvacAction: 'off',
          targetTemperature,
          currentTemperature,
          hvacModes,
          fanModes,
          fanMode,
          minTemp,
          maxTemp,
          tempStep,
          telemetry,
        };
      }

      const rawAction = typeof attrs.hvac_action === 'string' ? attrs.hvac_action.trim().toLowerCase() : '';
      let hvacAction: HvacVisualAction;
      if (
        rawAction === 'cooling' ||
        rawAction === 'heating' ||
        rawAction === 'drying' ||
        rawAction === 'fan' ||
        rawAction === 'idle' ||
        rawAction === 'off'
      ) {
        hvacAction = rawAction;
      } else if (stateLower === 'heat') {
        hvacAction = 'heating';
      } else if (stateLower === 'dry') {
        hvacAction = 'drying';
      } else if (stateLower === 'fan_only') {
        hvacAction = 'fan';
      } else {
        hvacAction = 'cooling';
      }

      return {
        kind: 'climate',
        entityId: binding.entity,
        domain,
        availability: 'available',
        on: true,
        active: hvacAction !== 'idle' && hvacAction !== 'off',
        hvacMode: stateLower,
        hvacAction,
        targetTemperature,
        currentTemperature,
        hvacModes,
        fanModes,
        fanMode,
        minTemp,
        maxTemp,
        tempStep,
        telemetry,
      };
    }

    case 'fan': {
      const on = stateLower === 'on';
      const pct = on ? parseNumericValue(attrs.percentage) : null;
      const presetModes = Array.isArray(attrs.preset_modes)
        ? attrs.preset_modes.filter((m): m is string => typeof m === 'string' && m.trim().length > 0)
        : [];
      const presetMode =
        typeof attrs.preset_mode === 'string' && attrs.preset_mode.trim() ? attrs.preset_mode.trim() : null;
      const features = parseNumericValue(attrs.supported_features);
      const supportsOscillate =
        attrs.oscillating !== undefined || (features !== null && (Math.trunc(features) & 2) !== 0);
      const oscillating = typeof attrs.oscillating === 'boolean' ? attrs.oscillating : null;

      return {
        kind: 'fan',
        entityId: binding.entity,
        domain,
        availability: 'available',
        on,
        active: on,
        percentage: pct !== null ? Math.round(pct) : null,
        presetModes,
        presetMode,
        oscillating,
        supportsOscillate,
        telemetry,
      };
    }

    case 'humidifier': {
      const on = stateLower === 'on';
      const rawAction = typeof attrs.action === 'string' ? attrs.action.trim().toLowerCase() : '';
      const action: HumidifierAction =
        rawAction === 'humidifying' || rawAction === 'drying' || rawAction === 'idle' ? rawAction : 'unknown';
      const targetHumidity = parseNumericValue(attrs.humidity);
      const currentHumidity = parseNumericValue(attrs.current_humidity);
      const minHumidity = Math.round(parseNumericValue(attrs.min_humidity) ?? 30);
      const maxHumidity = Math.round(parseNumericValue(attrs.max_humidity) ?? 80);
      const availableModes = Array.isArray(attrs.available_modes)
        ? attrs.available_modes.filter((m): m is string => typeof m === 'string' && m.trim().length > 0)
        : [];
      const mode = typeof attrs.mode === 'string' && attrs.mode.trim() ? attrs.mode.trim() : null;
      const deviceClass =
        typeof attrs.device_class === 'string' && attrs.device_class.trim() ? attrs.device_class.trim() : null;
      const active = on && action !== 'idle';

      return {
        kind: 'humidifier',
        entityId: binding.entity,
        domain,
        availability: 'available',
        on,
        active,
        action,
        targetHumidity: targetHumidity !== null ? Math.round(targetHumidity) : null,
        currentHumidity: currentHumidity !== null ? Math.round(currentHumidity) : null,
        minHumidity,
        maxHumidity,
        availableModes,
        mode,
        deviceClass,
        telemetry,
      };
    }

    case 'media_player': {
      const playbackState: MediaPlaybackState =
        stateLower === 'playing' ||
        stateLower === 'buffering' ||
        stateLower === 'paused' ||
        stateLower === 'idle' ||
        stateLower === 'standby' ||
        stateLower === 'off'
          ? stateLower
          : stateLower === 'on'
            ? 'idle'
            : 'unknown';
      const on = stateLower !== 'off' && stateLower !== 'standby';
      const active = stateLower === 'playing' || stateLower === 'buffering' || stateLower === 'on';
      const mediaTitle =
        typeof attrs.media_title === 'string' && attrs.media_title.trim() ? attrs.media_title.trim() : null;
      const mediaArtist =
        typeof attrs.media_artist === 'string' && attrs.media_artist.trim() ? attrs.media_artist.trim() : null;
      const entityPictureLocal =
        typeof attrs.entity_picture_local === 'string' && attrs.entity_picture_local.trim()
          ? attrs.entity_picture_local.trim()
          : null;
      const entityPictureRaw =
        typeof attrs.entity_picture === 'string' && attrs.entity_picture.trim()
          ? attrs.entity_picture.trim()
          : null;
      const entityPicture = entityPictureLocal ?? entityPictureRaw;
      const volRaw = parseNumericValue(attrs.volume_level);
      const volumePercent = volRaw !== null ? Math.max(0, Math.min(100, Math.round(volRaw * 100))) : null;
      const sourceList = Array.isArray(attrs.source_list)
        ? attrs.source_list.filter((s): s is string => typeof s === 'string' && s.trim().length > 0)
        : [];
      const source = typeof attrs.source === 'string' && attrs.source.trim() ? attrs.source.trim() : null;

      return {
        kind: 'media_player',
        entityId: effectiveEntityId,
        domain,
        availability: 'available',
        on,
        active,
        playbackState,
        mediaTitle,
        mediaArtist,
        entityPicture,
        volumePercent,
        sourceList,
        source,
        telemetry,
      };
    }

    case 'vacuum': {
      const vacuumState: VacuumState =
        stateLower === 'cleaning' ||
        stateLower === 'returning' ||
        stateLower === 'paused' ||
        stateLower === 'docked' ||
        stateLower === 'idle' ||
        stateLower === 'error'
          ? stateLower
          : 'unknown';
      const statusText = typeof attrs.status === 'string' ? attrs.status.toLowerCase() : '';
      const charging = vacuumState === 'docked' && (attrs.charging === true || statusText.includes('charg'));
      const on = vacuumState === 'cleaning' || vacuumState === 'returning' || vacuumState === 'paused' || vacuumState === 'error';
      const active = vacuumState === 'cleaning' || vacuumState === 'returning' || vacuumState === 'error';
      const batteryRaw = parseNumericValue(attrs.battery ?? attrs.battery_level);
      const batteryPercent = batteryRaw !== null ? Math.max(0, Math.min(100, Math.round(batteryRaw))) : null;

      return {
        kind: 'vacuum',
        entityId: binding.entity,
        domain,
        availability: 'available',
        on,
        active,
        vacuumState,
        charging,
        batteryPercent,
        telemetry,
      };
    }

    case 'cover': {
      const coverState: CoverState =
        stateLower === 'open' ||
        stateLower === 'opening' ||
        stateLower === 'closed' ||
        stateLower === 'closing' ||
        stateLower === 'stopped'
          ? stateLower
          : 'unknown';
      const positionRaw = parseNumericValue(attrs.current_position);
      const on = coverState !== 'closed';
      const active = coverState === 'opening' || coverState === 'closing';

      return {
        kind: 'cover',
        entityId: binding.entity,
        domain,
        availability: 'available',
        on,
        active,
        coverState,
        position: positionRaw !== null ? Math.round(positionRaw) : null,
        telemetry,
      };
    }

    case 'binary_sensor': {
      const on = stateLower === 'on';
      const deviceClass =
        typeof attrs.device_class === 'string' && attrs.device_class.trim() ? attrs.device_class.trim() : null;
      return {
        kind: 'binary_sensor',
        entityId: binding.entity,
        domain,
        availability: 'available',
        on,
        active: on,
        deviceClass,
        telemetry,
      };
    }

    case 'switch': {
      // Switch state strictly reflects the switch entity itself, never stale companion telemetry.
      const on = stateLower === 'on';
      return {
        kind: 'switch',
        entityId: binding.entity,
        domain,
        availability: 'available',
        on,
        active: on,
        telemetry,
      };
    }

    case 'sensor': {
      const value = parseNumericValue(rawState);
      const unit = resolveEntityUnit(entity);
      const celsius = value !== null && isTemperatureUnit(unit) ? normalizeTemperatureToCelsius(value, unit) : null;
      return {
        kind: 'sensor',
        entityId: binding.entity,
        domain,
        availability: 'available',
        on: false,
        active: value !== null,
        reading: {
          raw: rawState,
          value,
          unit,
          celsius,
        },
        telemetry,
      };
    }

    default: {
      const on = !['off', 'idle', 'standby', 'docked', 'closed'].includes(stateLower);
      return {
        kind: 'generic',
        entityId: binding.entity,
        domain,
        availability: 'available',
        on,
        active: on,
        rawState,
        telemetry,
      };
    }
  }
}

export function resolveBindingAction(
  binding: DeviceBindingConfig,
  states: EntityStateMap | undefined,
): BindingAction {
  const state = describeBindingState(binding, states);
  if (state.availability !== 'available') {
    return {
      kind: 'disabled',
      reason: state.availability,
    };
  }

  const domain = state.domain;
  const entity = states?.[binding.entity];
  const supportsDefaultPower = POWER_DOMAINS.has(domain) || domain === 'climate';
  const tapAction = binding.tap_action ?? (supportsDefaultPower ? 'toggle' : 'more-info');

  if (tapAction === 'animate') {
    return {
      kind: 'animate',
      entityId: binding.entity,
    };
  }

  if (tapAction === 'more-info') {
    return {
      kind: 'more-info',
      entityId: binding.entity,
    };
  }

  if (tapAction === 'call-service' && binding.service) {
    const [rawDomain, rawName] = binding.service.split('.');
    const svcDomain = rawDomain?.trim().toLowerCase();
    const svcName = rawName?.trim().toLowerCase();
    if (!svcDomain || !svcName) {
      return { kind: 'more-info', entityId: binding.entity };
    }

    const confirm = requiresControlConfirmation(binding);

    if (svcName === 'toggle') {
      if (domain === 'climate' && (svcDomain === 'climate' || svcDomain === 'homeassistant')) {
        return resolveClimatePowerAction(binding, entity, state.on, confirm);
      }
      const resolvedDomain = POWER_DOMAINS.has(svcDomain)
        ? svcDomain
        : svcDomain === 'homeassistant' && POWER_DOMAINS.has(domain)
          ? domain
          : null;
      if (!resolvedDomain) {
        return { kind: 'more-info', entityId: binding.entity };
      }
      const intent = state.on ? 'turn_off' : 'turn_on';
      return {
        kind: 'call-service',
        domain: resolvedDomain,
        service: intent,
        target: { entity_id: binding.entity },
        ...(binding.service_data ? { serviceData: binding.service_data } : {}),
        intent,
        confirm,
      };
    }

    return {
      kind: 'call-service',
      domain: svcDomain,
      service: svcName,
      target: { entity_id: binding.entity },
      ...(binding.service_data ? { serviceData: binding.service_data } : {}),
      intent: 'custom',
      confirm,
    };
  }

  if (domain === 'climate') {
    return resolveClimatePowerAction(binding, entity, state.on, requiresControlConfirmation(binding));
  }

  if (POWER_DOMAINS.has(domain)) {
    const intent = state.on ? 'turn_off' : 'turn_on';
    return {
      kind: 'call-service',
      domain,
      service: intent,
      target: { entity_id: binding.entity },
      intent,
      confirm: requiresControlConfirmation(binding),
    };
  }

  return {
    kind: 'more-info',
    entityId: binding.entity,
  };
}

/**
 * Produces an immediate optimistic entity snapshot for explicit power commands so 3D visuals,
 * status labels, and rapid follow-up taps respond on the same frame without blocking on network roundtrips.
 */
export function createOptimisticSnapshot(
  current: EntityStateSnapshot | undefined,
  action: BindingAction,
): EntityStateSnapshot | null {
  if (action.kind !== 'call-service') return null;
  if (action.intent !== 'turn_on' && action.intent !== 'turn_off') return null;
  if (!current || !isEntityAvailable(current)) return null;

  const domain = getEntityDomain(current.entity_id);
  const attrs: Record<string, unknown> = { ...(current.attributes ?? {}) };

  if (domain === 'climate') {
    if (action.intent === 'turn_off') {
      return {
        ...current,
        state: 'off',
        attributes: { ...attrs, hvac_action: 'off' },
      };
    }

    const requestedMode =
      typeof action.serviceData?.hvac_mode === 'string' && action.serviceData.hvac_mode.trim()
        ? action.serviceData.hvac_mode.trim().toLowerCase()
        : null;
    const currentLower = String(current.state ?? '').trim().toLowerCase();
    const rawModes = Array.isArray(attrs.hvac_modes)
      ? attrs.hvac_modes
          .filter((m): m is string => typeof m === 'string')
          .map((m) => m.trim().toLowerCase())
      : [];
    const fallbackMode =
      rawModes.find((m) => m === 'auto') ??
      rawModes.find((m) => m === 'cool') ??
      rawModes.find((m) => m === 'heat') ??
      rawModes.find((m) => m !== 'off') ??
      'auto';
    const nextMode = requestedMode ?? (currentLower && currentLower !== 'off' ? currentLower : fallbackMode);
    const nextHvacAction =
      nextMode === 'cool'
        ? 'cooling'
        : nextMode === 'heat'
          ? 'heating'
          : nextMode === 'dry'
            ? 'drying'
            : nextMode === 'fan_only'
              ? 'fan'
              : 'idle';

    return {
      ...current,
      state: nextMode,
      attributes: { ...attrs, hvac_action: nextHvacAction },
    };
  }

  if (POWER_DOMAINS.has(domain)) {
    const nextState = action.intent === 'turn_on' ? 'on' : 'off';
    if (domain === 'humidifier' && attrs.action !== undefined) {
      const deviceClass = typeof attrs.device_class === 'string' ? attrs.device_class.trim().toLowerCase() : '';
      attrs.action =
        action.intent === 'turn_on' ? (deviceClass === 'dehumidifier' ? 'drying' : 'humidifying') : 'off';
    }
    return {
      ...current,
      state: nextState,
      attributes: attrs,
    };
  }

  return null;
}

export interface OptimisticMatchOptions {
  /** Require exact state string match even for climate entities (e.g. `set_hvac_mode`). */
  exactState?: boolean;
  /** Patched attributes that must also match on the real entity before clearing the override. */
  patchedAttributes?: Readonly<Record<string, unknown>>;
}

function attributeMatchesExpected(key: string, actual: unknown, expected: unknown): boolean {
  if (expected === undefined) return true;
  if (expected === null) return actual === null || actual === undefined;

  if (Array.isArray(expected)) {
    if (!Array.isArray(actual) || actual.length !== expected.length) return false;
    return expected.every((val, idx) => {
      const a = actual[idx];
      if (typeof val === 'number' && typeof a === 'number') {
        return Math.abs(a - val) <= 20;
      }
      return a === val;
    });
  }

  if (typeof expected === 'number') {
    const actualNum = parseNumericValue(actual);
    if (actualNum === null) return false;
    const tolerance =
      key === 'brightness'
        ? 4
        : key === 'color_temp_kelvin'
          ? 120
          : key === 'volume_level'
            ? 0.03
            : key === 'temperature'
              ? 0.1
              : key === 'percentage' || key === 'humidity'
                ? 2
                : 0.01;
    return Math.abs(actualNum - expected) <= tolerance;
  }

  if (typeof expected === 'boolean') {
    return actual === expected;
  }

  if (typeof expected === 'string') {
    return typeof actual === 'string' && actual.trim().toLowerCase() === expected.trim().toLowerCase();
  }

  return actual === expected;
}

/**
 * Checks whether a real Home Assistant entity state now agrees with an active optimistic target,
 * accounting for climate units that restore their remembered non-off HVAC mode on `climate.turn_on`
 * as well as patched Inspector Sheet attributes (brightness, color temp, volume, temperature, etc.).
 */
export function doesRealStateMatchOptimistic(
  real: EntityStateSnapshot | undefined,
  optimistic: EntityStateSnapshot,
  options?: OptimisticMatchOptions,
): boolean {
  if (!real || !isEntityAvailable(real)) return false;
  const realLower = String(real.state ?? '').trim().toLowerCase();
  const optLower = String(optimistic.state ?? '').trim().toLowerCase();

  const domain = getEntityDomain(optimistic.entity_id);
  const stateMatched =
    domain === 'climate' && !options?.exactState
      ? optLower === 'off'
        ? realLower === 'off'
        : realLower !== 'off'
      : domain === 'media_player' && optLower === 'playing'
        ? realLower === 'playing' || realLower === 'buffering'
        : realLower === optLower;

  if (!stateMatched) return false;

  const patched = options?.patchedAttributes;
  if (!patched) return true;

  const realAttrs = real.attributes ?? {};
  for (const [key, expected] of Object.entries(patched)) {
    if (!attributeMatchesExpected(key, realAttrs[key], expected)) {
      return false;
    }
  }
  return true;
}
