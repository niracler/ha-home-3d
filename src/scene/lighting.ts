import type { EntityStateSnapshot } from '../state/entity-state.ts';
import { isEntityAvailable, parseNumericValue } from '../state/entity-state.ts';

export type DaylightPhase = 'day' | 'golden' | 'twilight' | 'night';

export interface RoomIlluminanceReading {
  /** Normalized daytime natural-light factor in [0.20, 1.0]. */
  factor: number;
  /** Numeric illuminance value in lux when reported by a continuous sensor, otherwise null. */
  lux: number | null;
  /** Concise human-readable label displayed alongside the room header in the Status Drawer. */
  label: string;
}

const ILLUMINANCE_BRIGHT_RE = /^(?:强|亮|明亮|充足|bright|high|strong|light|on|true)$/i;
const ILLUMINANCE_MEDIUM_RE = /^(?:中|适中|一般|medium|normal|moderate)$/i;
const ILLUMINANCE_WEAK_RE = /^(?:弱|暗|微弱|昏暗|weak|low|dim|dark|off|false)$/i;
const DEFAULT_INDOOR_FULL_LUX = 200;
const MIN_ROOM_DAYLIGHT_FACTOR = 0.2;

/**
 * Parses a continuous (`lx`) or enum/binary (`强`/`弱`, `bright`/`dim`, etc.) illuminance entity
 * into a perceptual daytime availability factor in `[0.20, 1.0]`.
 */
export function parseRoomIlluminance(
  entity: EntityStateSnapshot | undefined,
  fullLux = DEFAULT_INDOOR_FULL_LUX,
): RoomIlluminanceReading | null {
  if (!isEntityAvailable(entity) || !entity) return null;

  const numeric = parseNumericValue(entity.state);
  if (numeric !== null && numeric >= 0) {
    const safeFullLux = Number.isFinite(fullLux) && fullLux > 0 ? fullLux : DEFAULT_INDOOR_FULL_LUX;
    const normalized = Math.max(
      0,
      Math.min(1, Math.log10(numeric + 1) / Math.log10(safeFullLux + 1)),
    );
    const factor = MIN_ROOM_DAYLIGHT_FACTOR + (1 - MIN_ROOM_DAYLIGHT_FACTOR) * Math.pow(normalized, 1.2);
    const rawUnit = entity.attributes?.unit_of_measurement;
    const unit = typeof rawUnit === 'string' && rawUnit.trim().length > 0 ? rawUnit.trim() : 'lx';
    const numText =
      numeric >= 10 || Number.isInteger(numeric) ? String(Math.round(numeric)) : numeric.toFixed(1);
    return {
      factor,
      lux: numeric,
      label: `${numText} ${unit}`,
    };
  }

  const stateText = entity.state.trim();
  if (ILLUMINANCE_BRIGHT_RE.test(stateText)) {
    return { factor: 1.0, lux: null, label: '光照强' };
  }
  if (ILLUMINANCE_MEDIUM_RE.test(stateText)) {
    return { factor: 0.82, lux: null, label: '光照适中' };
  }
  if (ILLUMINANCE_WEAK_RE.test(stateText)) {
    return { factor: 0.68, lux: null, label: '光照弱' };
  }
  return null;
}

/**
 * Smooth daylight weight in `[0, 1]` derived from solar elevation: `0` at night (`<= -4°`),
 * ramping smoothly to `1` by daytime (`>= 12°`) so indoor lamps at night never falsely brighten daylight.
 */
export function computeDaylightModulationWeight(sunElevationDeg: number): number {
  const t = Math.max(0, Math.min(1, (sunElevationDeg + 4) / 16));
  return t * t * (3 - 2 * t);
}

/**
 * Combines a room's real-time illuminance reading with solar elevation into a safe downward-only
 * daylight multiplier (`[0.20, 1.0]`). Never brightens above `1.0` and cleanly releases to `1.0` at night.
 */
export function computeEffectiveRoomDaylightFactor(
  reading: RoomIlluminanceReading | null,
  sunElevationDeg: number,
): number {
  if (!reading) return 1.0;
  const weight = computeDaylightModulationWeight(sunElevationDeg);
  return lerp(1.0, Math.max(MIN_ROOM_DAYLIGHT_FACTOR, Math.min(1.0, reading.factor)), weight);
}

export interface SunOverride {
  /** Solar elevation angle in degrees (-90..90). */
  elevation: number;
  /** Solar azimuth angle in degrees clockwise from True North (0..360). */
  azimuth: number;
}

export interface SunLightingPlan {
  phase: DaylightPhase;
  elevationDeg: number;
  azimuthDeg: number;
  /** Normalized world-space direction vector pointing FROM the scene TOWARD the sun/moon light source. */
  direction: readonly [number, number, number];
  sunColor: number;
  sunIntensity: number;
  hemiSkyColor: number;
  hemiGroundColor: number;
  hemiIntensity: number;
  fillColor: number;
  fillIntensity: number;
  envIntensity: number;
  backgroundColor: number;
  backdropCenterColor: number;
  backdropEdgeColor: number;
  /** Multiplier for interior artificial lights (boosted at dusk/night for warm cozy glow). */
  indoorLightBoost: number;
}

const DEG2RAD = Math.PI / 180;

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * Math.max(0, Math.min(1, t));
}

function lerpHexColor(hexA: number, hexB: number, t: number): number {
  const k = Math.max(0, Math.min(1, t));
  const rA = (hexA >> 16) & 0xff;
  const gA = (hexA >> 8) & 0xff;
  const bA = hexA & 0xff;
  const rB = (hexB >> 16) & 0xff;
  const gB = (hexB >> 8) & 0xff;
  const bB = hexB & 0xff;
  const r = Math.round(rA + (rB - rA) * k);
  const g = Math.round(gA + (gB - gA) * k);
  const b = Math.round(bA + (bB - bA) * k);
  return (r << 16) | (g << 8) | b;
}

/**
 * Converts a color temperature in Kelvin (1800K-10000K) to a 24-bit RGB hex number.
 */
export function kelvinToHex(kelvin: number): number {
  const clamped = Math.max(1800, Math.min(10000, kelvin)) / 100;
  let r: number;
  let g: number;
  let b: number;

  if (clamped <= 66) {
    r = 255;
    g = 99.4708025861 * Math.log(clamped) - 161.1195681661;
    b = clamped <= 19 ? 0 : 138.5177312231 * Math.log(clamped - 10) - 305.0447927307;
  } else {
    r = 329.698727446 * Math.pow(clamped - 60, -0.1332047592);
    g = 288.1221695283 * Math.pow(clamped - 60, -0.0755148492);
    b = 255;
  }

  const rc = Math.max(0, Math.min(255, Math.round(r)));
  const gc = Math.max(0, Math.min(255, Math.round(g)));
  const bc = Math.max(0, Math.min(255, Math.round(b)));
  return (rc << 16) | (gc << 8) | bc;
}

/**
 * Converts Home Assistant solar coordinates (elevation, azimuth clockwise from True North)
 * rotated by `northAngleDeg` (True North clockwise from -Z) into a unit Three.js vector.
 */
export function solarToWorldDirection(
  elevationDeg: number,
  azimuthDeg: number,
  northAngleDeg = 0,
): readonly [number, number, number] {
  const elevRad = elevationDeg * DEG2RAD;
  const headingRad = ((azimuthDeg + northAngleDeg) % 360) * DEG2RAD;
  const cosElev = Math.cos(elevRad);
  const x = cosElev * Math.sin(headingRad);
  const y = Math.sin(elevRad);
  const z = -cosElev * Math.cos(headingRad);
  return [x, y, z];
}

export function extractSunPosition(
  sunEntity: EntityStateSnapshot | undefined,
  themeMode: 'auto' | 'day' | 'night' = 'auto',
  override?: SunOverride,
): SunOverride {
  if (override) {
    return override;
  }
  if (themeMode === 'day') {
    return { elevation: 38, azimuth: 325 };
  }
  if (themeMode === 'night') {
    return { elevation: -24, azimuth: 215 };
  }

  const elev = parseNumericValue(sunEntity?.attributes?.elevation);
  const azim = parseNumericValue(sunEntity?.attributes?.azimuth);
  if (elev !== null && azim !== null) {
    return { elevation: elev, azimuth: azim };
  }

  if (sunEntity?.state?.trim().toLowerCase() === 'below_horizon') {
    return { elevation: -22, azimuth: 215 };
  }
  return { elevation: 38, azimuth: 325 };
}

/**
 * Computes physical daylight/twilight/night lighting parameters from HA `sun.sun` state
 * (or explicit solar override) aligned to `northAngleDeg`.
 * Balanced for warm cozy contrast under AgX tone mapping without washing out interior shadows.
 */
export function computeSunLighting(
  sunEntity: EntityStateSnapshot | undefined,
  northAngleDeg = 0,
  themeMode: 'auto' | 'day' | 'night' = 'auto',
  override?: SunOverride,
): SunLightingPlan {
  const { elevation, azimuth } = extractSunPosition(sunEntity, themeMode, override);

  // Preserve true solar azimuth throughout daytime, golden hour, and upper twilight down to -4 deg,
  // where directional intensity crosses 0 before smoothly fading in high-angle moonlight from the opposite side.
  const useMoonlightDirection = elevation < -4;
  const effectiveElev = useMoonlightDirection
    ? Math.max(26, 36 - Math.min(18, Math.abs(elevation) * 0.4))
    : Math.max(2, elevation);
  const effectiveAzim = useMoonlightDirection ? (azimuth + 180) % 360 : azimuth;
  const direction = solarToWorldDirection(effectiveElev, effectiveAzim, northAngleDeg);

  if (elevation >= 18) {
    const t = Math.min(1, (elevation - 18) / 36);
    return {
      phase: 'day',
      elevationDeg: elevation,
      azimuthDeg: azimuth,
      direction,
      sunColor: lerpHexColor(0xffe6bf, 0xfff5e4, t),
      sunIntensity: lerp(1.65, 1.95, t),
      hemiSkyColor: lerpHexColor(0xedece5, 0xf5f4ee, t),
      hemiGroundColor: 0xba9d7d,
      hemiIntensity: lerp(0.56, 0.64, t),
      fillColor: 0xdbe8f5,
      fillIntensity: lerp(0.18, 0.22, t),
      envIntensity: lerp(0.22, 0.28, t),
      backgroundColor: lerpHexColor(0xe4dfd6, 0xedeae2, t),
      backdropCenterColor: lerpHexColor(0xeeebe4, 0xf5f2eb, t),
      backdropEdgeColor: lerpHexColor(0xd8d2c7, 0xe2ddd3, t),
      indoorLightBoost: 1.25,
    };
  }

  if (elevation >= 2) {
    const t = (elevation - 2) / 16;
    const k = t * t * (3 - 2 * t);
    // Keep golden-hour backdrops out of the low-contrast mid-grey band: stay luminous warm parchment
    // above 8 deg (dark ink surface) and step cleanly into deep sunset espresso below 8 deg (light ink surface).
    const isLightBackdrop = elevation >= 8;
    const lightK = Math.max(0, Math.min(1, (elevation - 8) / 10));
    const darkK = Math.max(0, Math.min(1, (elevation - 2) / 6));
    const backgroundColor = isLightBackdrop
      ? lerpHexColor(0xdcd1c1, 0xe4dfd6, lightK)
      : lerpHexColor(0x2f2925, 0x3e3630, darkK);
    const backdropCenterColor = isLightBackdrop
      ? lerpHexColor(0xe8dfd1, 0xeeebe4, lightK)
      : lerpHexColor(0x3a322d, 0x4c423b, darkK);
    const backdropEdgeColor = isLightBackdrop
      ? lerpHexColor(0xcfc2b0, 0xd8d2c7, lightK)
      : lerpHexColor(0x231f1c, 0x302924, darkK);
    return {
      phase: 'golden',
      elevationDeg: elevation,
      azimuthDeg: azimuth,
      direction,
      sunColor: lerpHexColor(0xffa466, 0xffe6bf, k),
      sunIntensity: lerp(1.0, 1.65, k),
      hemiSkyColor: lerpHexColor(0xd9c8be, 0xedece5, k),
      hemiGroundColor: lerpHexColor(0x82634c, 0xba9d7d, k),
      hemiIntensity: lerp(0.4, 0.56, k),
      fillColor: lerpHexColor(0xaab8cc, 0xdbe8f5, k),
      fillIntensity: lerp(0.14, 0.18, k),
      envIntensity: lerp(0.15, 0.22, k),
      backgroundColor,
      backdropCenterColor,
      backdropEdgeColor,
      indoorLightBoost: lerp(1.6, 1.25, k),
    };
  }

  if (elevation >= -8) {
    const t = (elevation + 8) / 10;
    const duskT = Math.max(0, Math.min(1, (elevation + 2) / 4));
    const duskK = duskT * duskT;
    const sunColor = useMoonlightDirection
      ? 0x9aa8bd
      : lerpHexColor(0xc7745e, 0xffa466, (elevation + 4) / 6);
    const sunIntensity = useMoonlightDirection
      ? lerp(0, 0.13, (-4 - elevation) / 4)
      : lerp(0, 1.0, (elevation + 4) / 6);
    return {
      phase: 'twilight',
      elevationDeg: elevation,
      azimuthDeg: azimuth,
      direction,
      sunColor,
      sunIntensity,
      hemiSkyColor: lerpHexColor(0x959dab, 0xd9c8be, t),
      hemiGroundColor: lerpHexColor(0x5b4b3c, 0x82634c, t),
      hemiIntensity: lerp(0.27, 0.4, t),
      fillColor: lerpHexColor(0x8f99aa, 0xaab8cc, t),
      fillIntensity: lerp(0.12, 0.14, t),
      envIntensity: lerp(0.10, 0.15, t),
      backgroundColor: lerpHexColor(0x23211e, 0x2f2925, duskK),
      backdropCenterColor: lerpHexColor(0x2d2a26, 0x3a322d, duskK),
      backdropEdgeColor: lerpHexColor(0x1a1916, 0x231f1c, duskK),
      indoorLightBoost: lerp(1.95, 1.6, t),
    };
  }

  return {
    phase: 'night',
    elevationDeg: elevation,
    azimuthDeg: azimuth,
    direction,
    sunColor: 0x9aa8bd,
    sunIntensity: 0.13,
    hemiSkyColor: 0x959dab,
    hemiGroundColor: 0x5b4b3c,
    hemiIntensity: 0.27,
    fillColor: 0x8f99aa,
    fillIntensity: 0.12,
    envIntensity: 0.10,
    backgroundColor: 0x22201d,
    backdropCenterColor: 0x2c2925,
    backdropEdgeColor: 0x191815,
    indoorLightBoost: 1.95,
  };
}
