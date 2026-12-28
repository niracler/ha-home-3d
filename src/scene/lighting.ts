import type { EntityStateSnapshot } from '../state/entity-state.ts';
import { parseNumericValue } from '../state/entity-state.ts';

export type DaylightPhase = 'day' | 'golden' | 'twilight' | 'night';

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
  envIntensity: number;
  backgroundColor: number;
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

  // At night, keep a gentle high-angle moonlight direction so shadows stay grounded rather than projecting from below the floor.
  const effectiveElev = elevation >= 4 ? elevation : Math.max(26, 36 - Math.min(18, Math.abs(elevation) * 0.4));
  const effectiveAzim = elevation >= 4 ? azimuth : (azimuth + 180) % 360;
  const direction = solarToWorldDirection(effectiveElev, effectiveAzim, northAngleDeg);

  if (elevation >= 18) {
    const t = Math.min(1, (elevation - 18) / 36);
    return {
      phase: 'day',
      elevationDeg: elevation,
      azimuthDeg: azimuth,
      direction,
      sunColor: lerpHexColor(0xffe0b0, 0xfff3db, t),
      sunIntensity: lerp(2.35, 2.85, t),
      hemiSkyColor: lerpHexColor(0xd2e4fb, 0xe1effe, t),
      hemiGroundColor: 0xa68768,
      hemiIntensity: lerp(0.68, 0.78, t),
      envIntensity: lerp(0.32, 0.42, t),
      backgroundColor: lerpHexColor(0xd9d1c2, 0xe2dbd0, t),
      indoorLightBoost: 0.65,
    };
  }

  if (elevation >= 2) {
    const t = (elevation - 2) / 16;
    return {
      phase: 'golden',
      elevationDeg: elevation,
      azimuthDeg: azimuth,
      direction,
      sunColor: lerpHexColor(0xff944d, 0xffdba8, t),
      sunIntensity: lerp(1.6, 2.2, t),
      hemiSkyColor: lerpHexColor(0xb49bc8, 0xc4daf6, t),
      hemiGroundColor: lerpHexColor(0x6e5544, 0x8d7053, t),
      hemiIntensity: lerp(0.42, 0.52, t),
      envIntensity: lerp(0.22, 0.28, t),
      backgroundColor: lerpHexColor(0xc2b0a0, 0xd1c7b8, t),
      indoorLightBoost: lerp(1.25, 0.85, t),
    };
  }

  if (elevation >= -8) {
    const t = (elevation + 8) / 10;
    return {
      phase: 'twilight',
      elevationDeg: elevation,
      azimuthDeg: azimuth,
      direction,
      sunColor: lerpHexColor(0x7e9fd4, 0xff944d, t),
      sunIntensity: lerp(0.45, 1.45, t),
      hemiSkyColor: lerpHexColor(0x36476b, 0xb49bc8, t),
      hemiGroundColor: lerpHexColor(0x25222c, 0x6e5544, t),
      hemiIntensity: lerp(0.28, 0.42, t),
      envIntensity: lerp(0.14, 0.22, t),
      backgroundColor: lerpHexColor(0x1b2231, 0xc2b0a0, t),
      indoorLightBoost: lerp(1.5, 1.25, t),
    };
  }

  return {
    phase: 'night',
    elevationDeg: elevation,
    azimuthDeg: azimuth,
    direction,
    sunColor: 0x84a6dc,
    sunIntensity: 0.36,
    hemiSkyColor: 0x334466,
    hemiGroundColor: 0x1d1c24,
    hemiIntensity: 0.24,
    envIntensity: 0.12,
    backgroundColor: 0x181f2d,
    indoorLightBoost: 1.65,
  };
}
