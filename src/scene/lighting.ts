import * as THREE from 'three';
import type { Home3DCardConfig, HomeAssistant } from '../types';
import type { BuiltSceneHandles, DeviceVisualHandle } from './builder';
import { describeDeviceState, isEntityAvailable, parseFiniteNumber } from '../state/entity-state';

export type AtmosphereMode = 'realtime' | 'simulated' | 'fixed_day' | 'fixed_night';
export type SolarStage = 'morning' | 'midday' | 'sunset' | 'night';

export interface AtmosphereState {
  /** 0..24 local hour of day */
  hour: number;
  /** 0 = bright day, 1 = deep night */
  nightFactor: number;
  /** 4-stage solar phase */
  stage: SolarStage;
  /** Recalibrated ACES Filmic exposure for this stage */
  exposure: number;
  bgHex: string;
  /** Center luminous studio backdrop hex for radial depth gradient */
  bgCenterHex: string;
  /** Outer subtle vignette studio backdrop hex for radial depth gradient */
  bgEdgeHex: string;
  /** Real solar azimuth in degrees (0 = North, 90 = East, 180 = South, 270 = West) */
  azimuthDeg: number;
  /** Real solar elevation angle in degrees (-90..+90) */
  elevationDeg: number;
  /** Whether the sun is currently rising (morning) vs setting (afternoon/evening) */
  rising: boolean;
  /** Floorplan True North heading in degrees clockwise from -Z */
  northAngleDeg: number;
  /** Normalized HA weather condition (e.g. 'sunny', 'cloudy', 'rainy') */
  weatherState: string;
  isRaining: boolean;
  isOvercast: boolean;
  isSunny: boolean;
  /** Calibrated light intensities & palette hexes */
  sunIntensity: number;
  hemiIntensity: number;
  fillIntensity: number;
  envIntensity: number;
  sunColorHex: string;
  hemiSkyHex: string;
  hemiGroundHex: string;
  fillColorHex: string;
  wallColorHex: string;
  /** Whether azimuth/elevation came from live HA sun.sun entity or local clock fallback */
  source: 'ha_sun' | 'clock';
  /** Distinguishes real-time sun/clock vs manual scrubber vs forced theme_mode */
  mode: AtmosphereMode;
}

export interface DeviceSyncResult {
  /** True while any continuous animation (fan, airflow, mist, playing music, cleaning vacuum, high-load PC, door motion) needs frames */
  animating: boolean;
  /** True when any shadow-casting door moved this step */
  doorsMoved: boolean;
  /** True when any shadow-casting dynamic mesh (door or moving/parking vacuum) changed pose this step */
  shadowsMoved: boolean;
}

interface StagePalette {
  bg: THREE.Color;
  bgCenter: THREE.Color;
  bgEdge: THREE.Color;
  sun: THREE.Color;
  hemiSky: THREE.Color;
  hemiGround: THREE.Color;
  fill: THREE.Color;
  sunI: number;
  hemiI: number;
  fillI: number;
  envI: number;
  exposure: number;
}

const PALETTE_MORNING: StagePalette = {
  bg: new THREE.Color('#ece7de'),
  bgCenter: new THREE.Color('#f4f1ea'),
  bgEdge: new THREE.Color('#e2dcd1'),
  sun: new THREE.Color('#ffebd0'),
  hemiSky: new THREE.Color('#f5f3ec'),
  hemiGround: new THREE.Color('#c8b79f'),
  fill: new THREE.Color('#dce8f4'),
  sunI: 1.24,
  hemiI: 0.66,
  fillI: 0.16,
  envI: 0.27,
  exposure: 1.0,
};

const PALETTE_MIDDAY: StagePalette = {
  bg: new THREE.Color('#edeae2'),
  bgCenter: new THREE.Color('#f5f2eb'),
  bgEdge: new THREE.Color('#e3ded4'),
  sun: new THREE.Color('#fff6ea'),
  hemiSky: new THREE.Color('#f7f5ef'),
  hemiGround: new THREE.Color('#cabaa3'),
  fill: new THREE.Color('#dfeaf5'),
  sunI: 1.32,
  hemiI: 0.70,
  fillI: 0.17,
  envI: 0.29,
  exposure: 1.0,
};

const PALETTE_SUNSET: StagePalette = {
  bg: new THREE.Color('#4f4741'),
  bgCenter: new THREE.Color('#5f554e'),
  bgEdge: new THREE.Color('#3d3733'),
  sun: new THREE.Color('#ffb278'),
  hemiSky: new THREE.Color('#eee0d5'),
  hemiGround: new THREE.Color('#926f58'),
  fill: new THREE.Color('#b6c2d4'),
  sunI: 0.96,
  hemiI: 0.44,
  fillI: 0.13,
  envI: 0.19,
  exposure: 1.0,
};

const PALETTE_NIGHT: StagePalette = {
  bg: new THREE.Color('#23211e'),
  bgCenter: new THREE.Color('#2d2a26'),
  bgEdge: new THREE.Color('#1a1916'),
  sun: new THREE.Color('#9ea7b8'),
  hemiSky: new THREE.Color('#8e96a3'),
  hemiGround: new THREE.Color('#534b43'),
  fill: new THREE.Color('#8b93a1'),
  sunI: 0.12,
  hemiI: 0.27,
  fillI: 0.14,
  envI: 0.13,
  exposure: 1.02,
};

const LAMP_CALIBRATION: Record<
  string,
  { maxIntensity: number; distance: number; defaultColor: string }
> = {
  donut_lamp: { maxIntensity: 1.5, distance: 2.4, defaultColor: '#FFB275' },
  desk_lamp: { maxIntensity: 0.85, distance: 1.6, defaultColor: '#FFE1B5' },
  monitor_bar: { maxIntensity: 0.35, distance: 1.0, defaultColor: '#FFF0D9' },
  ambient_lamp: { maxIntensity: 0.65, distance: 1.8, defaultColor: '#FFC48B' },
  ceiling_light: { maxIntensity: 2.8, distance: 4.5, defaultColor: '#FFF1DD' },
};

const RAIN_SLATE_DAY = new THREE.Color('#9fa5a3');
const RAIN_SLATE_NIGHT = new THREE.Color('#1c1e20');
const OVERCAST_COOL = new THREE.Color('#e8e6e0');
const PC_RGB_VIOLET = new THREE.Color('#9b72ff');
const PC_RGB_WARM = new THREE.Color('#ff5e4d');

function smoothstep01(x: number): number {
  const t = THREE.MathUtils.clamp(x, 0, 1);
  return t * t * (3 - 2 * t);
}

function blendPalettes(a: StagePalette, b: StagePalette, t: number): StagePalette {
  const k = THREE.MathUtils.clamp(t, 0, 1);
  return {
    bg: a.bg.clone().lerp(b.bg, k),
    bgCenter: a.bgCenter.clone().lerp(b.bgCenter, k),
    bgEdge: a.bgEdge.clone().lerp(b.bgEdge, k),
    sun: a.sun.clone().lerp(b.sun, k),
    hemiSky: a.hemiSky.clone().lerp(b.hemiSky, k),
    hemiGround: a.hemiGround.clone().lerp(b.hemiGround, k),
    fill: a.fill.clone().lerp(b.fill, k),
    sunI: THREE.MathUtils.lerp(a.sunI, b.sunI, k),
    hemiI: THREE.MathUtils.lerp(a.hemiI, b.hemiI, k),
    fillI: THREE.MathUtils.lerp(a.fillI, b.fillI, k),
    envI: THREE.MathUtils.lerp(a.envI, b.envI, k),
    exposure: THREE.MathUtils.lerp(a.exposure, b.exposure, k),
  };
}

function kelvinToColor(kelvin: number, out: THREE.Color): THREE.Color {
  const t = THREE.MathUtils.clamp((kelvin - 2200) / (6500 - 2200), 0, 1);
  // Warm amber-white (2200K) -> soft neutral (4000K) -> crisp daylight white (6500K)
  if (t < 0.5) {
    return out.set('#ffaa5c').lerp(new THREE.Color('#ffe8cc'), t * 2);
  }
  return out.set('#ffe8cc').lerp(new THREE.Color('#eef5ff'), (t - 0.5) * 2);
}

export function computeAtmosphere(
  hour: number,
  options?: {
    elevationDeg?: number;
    azimuthDeg?: number;
    northAngleDeg?: number;
    mode?: AtmosphereMode;
    rising?: boolean;
    weatherState?: string;
    rainOverride?: boolean | null;
  },
): AtmosphereState {
  const h = ((hour % 24) + 24) % 24;
  const northAngleDeg = options?.northAngleDeg ?? 0;
  const mode: AtmosphereMode = options?.mode ?? 'realtime';

  const hasHaSun =
    typeof options?.elevationDeg === 'number' &&
    Number.isFinite(options.elevationDeg) &&
    typeof options?.azimuthDeg === 'number' &&
    Number.isFinite(options.azimuthDeg);

  let elevationDeg: number;
  let azimuthDeg: number;
  let rising: boolean;

  if (hasHaSun) {
    elevationDeg = options!.elevationDeg!;
    azimuthDeg = options!.azimuthDeg!;
    rising =
      typeof options?.rising === 'boolean'
        ? options.rising
        : azimuthDeg < 180;
  } else {
    if (h >= 6 && h <= 18) {
      const t = (h - 6) / 12;
      azimuthDeg = 90 + t * 180;
      elevationDeg = Math.sin(t * Math.PI) * 55;
      rising = h < 12;
    } else {
      azimuthDeg = h < 6 ? 65 : 295;
      // Smooth twilight curve around 05:20-06:00 and 18:00-19:00
      if (h > 18 && h < 19.2) {
        elevationDeg = -((h - 18) / 1.2) * 10;
      } else if (h >= 4.8 && h < 6) {
        elevationDeg = -((6 - h) / 1.2) * 10;
      } else {
        elevationDeg = -18;
      }
      rising = h < 12;
    }
  }

  // Continuous nightFactor: 0 at >= 10°, 1 at <= -4°
  const nightFactor =
    elevationDeg >= 10
      ? 0
      : elevationDeg <= -4
        ? 1
        : smoothstep01((10 - elevationDeg) / 14);

  // 4-Stage Solar Palette Blending
  let palette: StagePalette;
  let stage: SolarStage;

  if (elevationDeg <= -4) {
    palette = blendPalettes(PALETTE_NIGHT, PALETTE_NIGHT, 0);
    stage = 'night';
  } else if (elevationDeg >= 26) {
    palette = blendPalettes(PALETTE_MIDDAY, PALETTE_MIDDAY, 0);
    stage = 'midday';
  } else if (rising) {
    if (elevationDeg < 4) {
      // Dawn transition (-4°..4°): Night -> Sunset-dawn -> Morning
      const t = smoothstep01((elevationDeg + 4) / 8);
      if (t < 0.5) {
        palette = blendPalettes(PALETTE_NIGHT, PALETTE_SUNSET, t * 2);
      } else {
        palette = blendPalettes(PALETTE_SUNSET, PALETTE_MORNING, (t - 0.5) * 2);
      }
      stage = elevationDeg < 0 ? 'night' : 'morning';
    } else {
      // Morning Golden (4°..26°): keeps warm morning character through ~22°, gently transitions to midday
      const t = smoothstep01((elevationDeg - 16) / 10);
      palette = blendPalettes(PALETTE_MORNING, PALETTE_MIDDAY, t);
      stage = elevationDeg < 24 ? 'morning' : 'midday';
    }
  } else {
    // Setting afternoon / evening
    if (elevationDeg >= 16) {
      // Late afternoon (16°..26°): Midday -> Golden Sunset
      const t = smoothstep01((26 - elevationDeg) / 10);
      palette = blendPalettes(PALETTE_MIDDAY, PALETTE_SUNSET, t);
      stage = elevationDeg >= 20 ? 'midday' : 'sunset';
    } else if (elevationDeg >= 2) {
      // Golden Sunset (2°..16°)
      const t = smoothstep01((16 - elevationDeg) / 14);
      palette = blendPalettes(PALETTE_SUNSET, PALETTE_NIGHT, t * 0.22);
      stage = 'sunset';
    } else {
      // Twilight (-4°..2°): Sunset -> True Cozy Night
      const t = smoothstep01((2 - elevationDeg) / 6);
      palette = blendPalettes(PALETTE_SUNSET, PALETTE_NIGHT, 0.22 + t * 0.78);
      stage = elevationDeg <= -1 ? 'night' : 'sunset';
    }
  }

  // Weather condition modulation
  const weatherState = (options?.weatherState ?? '').trim().toLowerCase();
  const weatherRaining =
    weatherState === 'rainy' ||
    weatherState === 'pouring' ||
    weatherState === 'lightning' ||
    weatherState === 'lightning-rainy';
  const isRaining =
    options?.rainOverride === true ||
    (options?.rainOverride !== false && weatherRaining);
  const isOvercast =
    !isRaining && (weatherState === 'cloudy' || weatherState === 'fog');
  const isSunny =
    !isRaining &&
    !isOvercast &&
    (weatherState === '' ||
      weatherState === 'sunny' ||
      weatherState === 'partlycloudy' ||
      weatherState === 'clear-night' ||
      weatherState === 'windy');

  if (isRaining) {
    palette.sunI *= 0.48;
    palette.hemiI *= 0.78;
    palette.envI *= 0.78;
    const rainTint = nightFactor > 0.5 ? RAIN_SLATE_NIGHT : RAIN_SLATE_DAY;
    const tintAmt = nightFactor > 0.5 ? 0.25 : 0.28;
    palette.hemiSky.lerp(rainTint, tintAmt);
    palette.fill.lerp(rainTint, tintAmt);
    palette.bg.lerp(rainTint, tintAmt * 0.8);
    palette.bgCenter.lerp(rainTint, tintAmt * 0.75);
    palette.bgEdge.lerp(rainTint, tintAmt * 0.85);
  } else if (isOvercast) {
    palette.sunI *= 0.58;
    palette.hemiI *= 0.9;
    palette.envI *= 0.88;
    if (nightFactor < 0.5) {
      palette.hemiSky.lerp(OVERCAST_COOL, 0.24);
      palette.sun.lerp(OVERCAST_COOL, 0.2);
      palette.bgCenter.lerp(OVERCAST_COOL, 0.14);
    }
  }

  return {
    hour: h,
    nightFactor,
    stage,
    exposure: palette.exposure,
    bgHex: `#${palette.bg.getHexString()}`,
    bgCenterHex: `#${palette.bgCenter.getHexString()}`,
    bgEdgeHex: `#${palette.bgEdge.getHexString()}`,
    azimuthDeg,
    elevationDeg,
    rising,
    northAngleDeg,
    weatherState,
    isRaining,
    isOvercast,
    isSunny,
    sunIntensity: palette.sunI,
    hemiIntensity: palette.hemiI,
    fillIntensity: palette.fillI,
    envIntensity: palette.envI,
    sunColorHex: `#${palette.sun.getHexString()}`,
    hemiSkyHex: `#${palette.hemiSky.getHexString()}`,
    hemiGroundHex: `#${palette.hemiGround.getHexString()}`,
    fillColorHex: `#${palette.fill.getHexString()}`,
    wallColorHex: '#dccab2',
    source: hasHaSun ? 'ha_sun' : 'clock',
    mode,
  };
}

interface PatrolWaypoint {
  x: number;
  z: number;
}

interface VacuumRuntimeState {
  configRef: Home3DCardConfig | null;
  dockX: number;
  dockZ: number;
  route: PatrolWaypoint[];
  routeTotalLen: number;
  patrolDist: number;
  lastTrailX: number;
  lastTrailZ: number;
  hasTrailPos: boolean;
}

export class SceneLighting {
  readonly hemiLight: THREE.HemisphereLight;
  readonly sunLight: THREE.DirectionalLight;
  readonly fillLight: THREE.DirectionalLight;
  private readonly tmpColor = new THREE.Color();
  private readonly tmpSize = new THREE.Vector3();
  private readonly lastSunPos = new THREE.Vector3();
  private readonly bgColor = new THREE.Color('#f0eee9');
  private bgCanvas: HTMLCanvasElement | null = null;
  private bgTexture: THREE.CanvasTexture | null = null;
  private lastBgKey = '';
  private lastShadowExtent = 0;

  /** Preserves last known door open state when a door binary_sensor goes offline/unknown */
  private readonly lastKnownDoorOpen = new Map<string, boolean>();

  /** Per-device vacuum patrol route & wet-mop drop state keyed by device ID */
  private readonly vacuumStates = new Map<string, VacuumRuntimeState>();
  private vacuumTrailCursor = 0;

  constructor(scene: THREE.Scene) {
    this.hemiLight = new THREE.HemisphereLight('#e6f0ff', '#b9a38a', 0.56);
    scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight('#fff4e5', 1.35);
    this.sunLight.position.set(7, 12, 6);
    this.sunLight.castShadow = true;
    // Shadows are cached (shadowMap.autoUpdate = false) and never redraw during orbit/pan/pinch,
    // so full 2048² crispness costs zero extra shadow rasterization during touch gestures.
    this.sunLight.shadow.mapSize.set(2048, 2048);
    this.sunLight.shadow.camera.near = 1;
    this.sunLight.shadow.camera.far = 48;
    const d = 8.5;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.00015;
    this.sunLight.shadow.normalBias = 0.006;
    this.sunLight.shadow.radius = 2.0;
    scene.add(this.sunLight);
    scene.add(this.sunLight.target);

    this.fillLight = new THREE.DirectionalLight('#c7ddf5', 0.16);
    this.fillLight.position.set(-7, 6.5, -5);
    scene.add(this.fillLight);
    scene.add(this.fillLight.target);
  }

  /**
   * Applies recalibrated 4-stage atmosphere & weather lighting and returns true when directional shadows need updating.
   */
  applyAtmosphere(
    scene: THREE.Scene,
    handles: BuiltSceneHandles | null,
    atmo: AtmosphereState,
    center: THREE.Vector3,
  ): boolean {
    this.updateBackdrop(scene, atmo);

    let shadowDirty = false;
    let span = 8;

    // Fit directional shadow frustum tightly to apartment bounds
    if (handles) {
      handles.roomCenterBounds.getSize(this.tmpSize);
      span = Math.max(this.tmpSize.x, this.tmpSize.z, 5.5);
      const radiusDiag = Math.hypot(this.tmpSize.x, this.tmpSize.y, this.tmpSize.z) * 0.56 + 1.4;
      const extent = Math.max(5.5, radiusDiag);
      if (Math.abs(extent - this.lastShadowExtent) > 0.1) {
        this.lastShadowExtent = extent;
        this.sunLight.shadow.camera.left = -extent;
        this.sunLight.shadow.camera.right = extent;
        this.sunLight.shadow.camera.top = extent;
        this.sunLight.shadow.camera.bottom = -extent;
        this.sunLight.shadow.camera.far = Math.max(42, extent * 4.5);
        this.sunLight.shadow.camera.updateProjectionMatrix();
        shadowDirty = true;
      }
    }

    const radius = Math.max(15, span * 1.9);
    let keyPhi: number;
    if (atmo.elevationDeg > 0) {
      keyPhi = THREE.MathUtils.degToRad(atmo.northAngleDeg + atmo.azimuthDeg);
      const clampedElev = THREE.MathUtils.degToRad(Math.max(10, atmo.elevationDeg));
      const horiz = radius * Math.cos(clampedElev);
      const sunX = center.x + Math.sin(keyPhi) * horiz;
      const sunY = Math.max(2.6, radius * Math.sin(clampedElev));
      const sunZ = center.z - Math.cos(keyPhi) * horiz;
      this.sunLight.position.set(sunX, sunY, sunZ);
    } else {
      keyPhi = THREE.MathUtils.degToRad(atmo.northAngleDeg + 215);
      this.sunLight.position.set(
        center.x + Math.sin(keyPhi) * (radius * 0.6),
        Math.max(12.5, radius * 0.8),
        center.z - Math.cos(keyPhi) * (radius * 0.6),
      );
    }
    this.sunLight.target.position.copy(center);
    this.sunLight.target.updateMatrixWorld();

    if (this.lastSunPos.distanceToSquared(this.sunLight.position) > 0.001) {
      this.lastSunPos.copy(this.sunLight.position);
      shadowDirty = true;
    }

    // Counter-fill light opposite key sun
    const fillPhi = keyPhi + Math.PI * 0.85;
    this.fillLight.position.set(
      center.x + Math.sin(fillPhi) * (radius * 0.7),
      7.2,
      center.z - Math.cos(fillPhi) * (radius * 0.7),
    );
    this.fillLight.target.position.copy(center);
    this.fillLight.target.updateMatrixWorld();

    this.sunLight.color.set(atmo.sunColorHex);
    this.hemiLight.color.set(atmo.hemiSkyHex);
    this.hemiLight.groundColor.set(atmo.hemiGroundHex);
    this.fillLight.color.set(atmo.fillColorHex);

    this.sunLight.intensity = atmo.sunIntensity;
    this.hemiLight.intensity = atmo.hemiIntensity;
    this.fillLight.intensity = atmo.fillIntensity;
    scene.environmentIntensity = atmo.envIntensity;

    if (handles) {
      if (handles.northMarkerMat) {
        handles.northMarkerMat.opacity = THREE.MathUtils.lerp(0.46, 0.38, atmo.nightFactor);
        handles.northMarkerMat.color.set(atmo.nightFactor >= 0.48 ? '#e8e3da' : '#3b352d');
      }

      // Balcony wet-floor specular gloss modulation during rain (strictly balcony_tile only)
      if (handles.balconyFloorMaterial) {
        handles.balconyFloorMaterial.roughness = atmo.isRaining ? 0.34 : 0.72;
      }

      // Dynamic window sunbeam floor patches on sunny/partlycloudy days when sun is above 6°
      this.updateWindowSunbeams(handles, atmo, keyPhi);
    }

    return shadowDirty;
  }

  private updateWindowSunbeams(
    handles: BuiltSceneHandles,
    atmo: AtmosphereState,
    keyPhi: number,
  ): void {
    if (handles.sunbeamMeshes.length === 0) return;
    const showSunbeams = atmo.isSunny && atmo.elevationDeg > 6 && !atmo.isRaining && !atmo.isOvercast;
    if (!showSunbeams) {
      for (const sb of handles.sunbeamMeshes) {
        sb.mesh.visible = false;
        sb.mat.opacity = 0;
      }
      return;
    }

    // Incoming horizontal light ray travels FROM sun position INTO the room
    const rayX = -Math.sin(keyPhi);
    const rayZ = Math.cos(keyPhi);
    const elevRad = THREE.MathUtils.degToRad(THREE.MathUtils.clamp(atmo.elevationDeg, 8, 72));
    const beamLen = THREE.MathUtils.clamp(1.25 / Math.tan(elevRad), 0.95, 2.35);
    const elevFade = smoothstep01((atmo.elevationDeg - 6) / 14);
    const weatherMul = atmo.weatherState === 'partlycloudy' ? 0.8 : 1.0;

    for (const sb of handles.sunbeamMeshes) {
      const align = rayX * sb.normalX + rayZ * sb.normalZ;
      if (align <= 0.05) {
        sb.mesh.visible = false;
        sb.mat.opacity = 0;
        continue;
      }
      // Gently bias beam direction inward so grazing angles stay neatly inside the room
      let dirX = rayX * 0.7 + sb.normalX * 0.3;
      let dirZ = rayZ * 0.7 + sb.normalZ * 0.3;
      const dLen = Math.hypot(dirX, dirZ) || 1;
      dirX /= dLen;
      dirZ /= dLen;

      sb.mesh.visible = true;
      sb.mesh.position.set(sb.originX + sb.normalX * 0.08, 0.007, sb.originZ + sb.normalZ * 0.08);
      sb.mesh.rotation.y = Math.atan2(dirX, dirZ);
      sb.mesh.scale.set(sb.width * 0.92, 1, beamLen);
      sb.mat.color.set(atmo.sunColorHex);
      sb.mat.opacity = (0.1 + 0.08 * Math.min(1, align)) * elevFade * weatherMul;
    }
  }

  private updateBackdrop(scene: THREE.Scene, atmo: AtmosphereState): void {
    const isNight = atmo.nightFactor >= 0.48;
    const key = `${atmo.bgCenterHex}|${atmo.bgEdgeHex}|${isNight ? 'n' : 'd'}`;
    if (typeof document === 'undefined') {
      this.bgColor.set(atmo.bgHex);
      scene.background = this.bgColor;
      return;
    }
    if (!this.bgCanvas) {
      this.bgCanvas = document.createElement('canvas');
      this.bgCanvas.width = 512;
      this.bgCanvas.height = 512;
    }
    if (key !== this.lastBgKey) {
      this.lastBgKey = key;
      const ctx = this.bgCanvas.getContext('2d');
      if (ctx) {
        const w = 512;
        const h = 512;
        const grad = ctx.createRadialGradient(w * 0.5, h * 0.44, 0, w * 0.5, h * 0.44, w * 0.72);
        grad.addColorStop(0, atmo.bgCenterHex);
        grad.addColorStop(1, atmo.bgEdgeHex);
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, w, h);

        // Tactile fine washi/plaster grain overlay (deterministic, zero runtime cost once cached)
        let seed = 1337;
        const nextRand = () => {
          seed = (seed * 16807) % 2147483647;
          return (seed - 1) / 2147483646;
        };
        const darkAlpha = isNight ? 0.045 : 0.022;
        const lightAlpha = isNight ? 0.022 : 0.026;
        for (let i = 0; i < 2400; i++) {
          const px = nextRand() * w;
          const py = nextRand() * h;
          const sz = nextRand() > 0.75 ? 2 : 1;
          ctx.fillStyle =
            i % 2 === 0
              ? `rgba(45, 38, 30, ${darkAlpha * (0.5 + nextRand() * 0.5)})`
              : `rgba(255, 252, 245, ${lightAlpha * (0.5 + nextRand() * 0.5)})`;
          ctx.fillRect(px, py, sz, sz);
        }
        // Subtle organic paper fibers
        ctx.lineWidth = 0.75;
        for (let i = 0; i < 64; i++) {
          const fx = nextRand() * w;
          const fy = nextRand() * h;
          const len = 10 + nextRand() * 24;
          const ang = (nextRand() - 0.5) * 0.55;
          ctx.strokeStyle = isNight ? 'rgba(255, 248, 236, 0.014)' : 'rgba(92, 80, 66, 0.018)';
          ctx.beginPath();
          ctx.moveTo(fx, fy);
          ctx.lineTo(fx + Math.cos(ang) * len, fy + Math.sin(ang) * len);
          ctx.stroke();
        }
      }
      if (!this.bgTexture) {
        this.bgTexture = new THREE.CanvasTexture(this.bgCanvas);
        this.bgTexture.colorSpace = THREE.SRGBColorSpace;
      } else {
        this.bgTexture.needsUpdate = true;
      }
    }
    if (scene.background !== this.bgTexture) {
      scene.background = this.bgTexture;
    }
  }

  dispose(): void {
    this.bgTexture?.dispose();
    this.bgTexture = null;
    this.bgCanvas = null;
  }

  syncDevices(
    handles: BuiltSceneHandles,
    hass: HomeAssistant | undefined,
    atmo: AtmosphereState,
    elapsedSec: number,
    dt: number,
    config?: Home3DCardConfig | null,
  ): DeviceSyncResult {
    const states = hass?.states ?? {};
    const stepDt = Math.min(Math.max(dt, 0.001), 0.05);
    const doorLerp = 1 - Math.exp(-9 * stepDt);

    let animating = false;
    let doorsMoved = false;

    // Sync doors linked to binary_sensor (preserve last known pose if sensor goes offline/unknown!)
    for (const door of handles.doorHandles) {
      if (!door.entity) continue;
      const entity = states[door.entity];
      let targetOpen: boolean | undefined;
      if (isEntityAvailable(entity)) {
        const st = String(entity.state).trim().toLowerCase();
        targetOpen = st === 'on' || st === 'open';
        this.lastKnownDoorOpen.set(door.entity, targetOpen);
      } else {
        targetOpen = this.lastKnownDoorOpen.get(door.entity);
      }
      if (targetOpen === undefined) continue;

      const targetAngle = targetOpen ? door.openAngle : door.closedAngle;
      const diff = targetAngle - door.pivot.rotation.y;
      if (Math.abs(diff) > 0.003) {
        door.pivot.rotation.y += diff * doorLerp;
        animating = true;
        doorsMoved = true;
      } else if (diff !== 0) {
        door.pivot.rotation.y = targetAngle;
        doorsMoved = true;
      }
    }

    let anyVacuumActive = false;
    let shadowsMoved = doorsMoved;
    for (const handle of handles.deviceHandles.values()) {
      const isVacuum = handle.config.kind === 'vacuum';
      const prevX = isVacuum ? handle.root.position.x : 0;
      const prevZ = isVacuum ? handle.root.position.z : 0;
      const prevRotY = isVacuum ? handle.root.rotation.y : 0;
      const devAnimating = this.syncOneDevice(
        handle,
        handles,
        states,
        atmo.nightFactor,
        elapsedSec,
        stepDt,
        config ?? null,
      );
      if (isVacuum) {
        if (
          Math.abs(handle.root.position.x - prevX) > 1e-4 ||
          Math.abs(handle.root.position.z - prevZ) > 1e-4 ||
          Math.abs(handle.root.rotation.y - prevRotY) > 1e-3
        ) {
          shadowsMoved = true;
        }
      }
      if (devAnimating) {
        animating = true;
        if (isVacuum) {
          anyVacuumActive = true;
        }
      }
    }

    // Age or hide shared wet-mop floor trail ovals once per pass so multiple vacuums never interfere
    const trailSegs = handles.vacuumTrail.segments;
    if (trailSegs.length > 0) {
      if (anyVacuumActive) {
        for (const seg of trailSegs) {
          if (!seg.mesh.visible) continue;
          seg.age += stepDt * 0.14;
          if (seg.age >= 1) {
            seg.mesh.visible = false;
            seg.mat.opacity = 0;
          } else {
            seg.mat.opacity = (1 - seg.age) * 0.42;
          }
        }
      } else {
        for (const seg of trailSegs) {
          if (seg.mesh.visible) {
            seg.mesh.visible = false;
            seg.mat.opacity = 0;
            seg.age = 1;
          }
        }
      }
    }

    if (this.vacuumStates.size > 0) {
      for (const devId of this.vacuumStates.keys()) {
        if (!handles.deviceHandles.has(devId)) {
          this.vacuumStates.delete(devId);
        }
      }
    }

    // Sync minimalist resident status figurine and invalidate cached shadows on visibility/pose changes
    if (handles.avatarHandle && config) {
      const av = handles.avatarHandle;
      const prevVis = av.root.visible;
      const prevX = av.root.position.x;
      const prevY = av.root.position.y;
      const prevZ = av.root.position.z;
      const prevRotY = av.root.rotation.y;
      const prevBodyRotX = av.bodyMesh.rotation.x;
      this.syncResidentAvatar(av, config, states, atmo.hour, elapsedSec);
      if (
        av.root.visible !== prevVis ||
        Math.abs(av.root.position.x - prevX) > 1e-4 ||
        Math.abs(av.root.position.y - prevY) > 1e-4 ||
        Math.abs(av.root.position.z - prevZ) > 1e-4 ||
        Math.abs(av.root.rotation.y - prevRotY) > 1e-3 ||
        Math.abs(av.bodyMesh.rotation.x - prevBodyRotX) > 1e-3
      ) {
        shadowsMoved = true;
      }
    }

    return { animating, doorsMoved, shadowsMoved };
  }

  private getVacuumState(devId: string): VacuumRuntimeState {
    let state = this.vacuumStates.get(devId);
    if (!state) {
      state = {
        configRef: null,
        dockX: NaN,
        dockZ: NaN,
        route: [],
        routeTotalLen: 0,
        patrolDist: 0,
        lastTrailX: 0,
        lastTrailZ: 0,
        hasTrailPos: false,
      };
      this.vacuumStates.set(devId, state);
    }
    return state;
  }

  private ensureVacuumRoute(
    vState: VacuumRuntimeState,
    config: Home3DCardConfig | null,
    dockX: number,
    dockZ: number,
  ): void {
    if (
      vState.configRef === config &&
      vState.dockX === dockX &&
      vState.dockZ === dockZ &&
      vState.route.length >= 2
    ) {
      return;
    }
    vState.configRef = config;
    vState.dockX = dockX;
    vState.dockZ = dockZ;
    const pts: PatrolWaypoint[] = [{ x: dockX, z: dockZ }];

    if (config) {
      // Collect interior non-balcony, non-bathroom rooms for safe patrolling
      const walkable = config.rooms.filter(
        (r) => r.floor !== 'balcony_tile' && !r.id.toLowerCase().includes('bath'),
      );
      const targetRooms = walkable.length > 0 ? walkable : config.rooms;

      const isObstacleFurniture = (f: Home3DCardConfig['furniture'][number]): boolean => {
        if (
          f.kind === 'rug' ||
          f.kind === 'curtain' ||
          f.kind === 'wall_poster' ||
          f.kind === 'towel_rack' ||
          f.kind === 'vacuum_dock'
        ) {
          return false;
        }
        return (f.y ?? 0) < 0.35;
      };

      const isBlockedByFurniture = (px: number, pz: number): boolean => {
        for (const f of config.furniture) {
          if (!isObstacleFurniture(f)) continue;
          const halfW = f.width * 0.5 + 0.18;
          const halfD = f.depth * 0.5 + 0.18;
          // Inverse of Three.js Y-rotation (+rad): local = Ry(-rad) * worldOffset
          const rad = ((f.rotation ?? 0) * Math.PI) / 180;
          const dx = px - f.x;
          const dz = pz - f.z;
          const lx = dx * Math.cos(rad) - dz * Math.sin(rad);
          const lz = dx * Math.sin(rad) + dz * Math.cos(rad);
          if (Math.abs(lx) <= halfW && Math.abs(lz) <= halfD) return true;
        }
        return false;
      };

      const isSegmentBlockedByFurniture = (ax: number, az: number, bx: number, bz: number): boolean => {
        for (const f of config.furniture) {
          if (!isObstacleFurniture(f)) continue;
          const halfW = f.width * 0.5 + 0.18;
          const halfD = f.depth * 0.5 + 0.18;
          const rad = ((f.rotation ?? 0) * Math.PI) / 180;
          const cosR = Math.cos(rad);
          const sinR = Math.sin(rad);
          const adx = ax - f.x;
          const adz = az - f.z;
          const bdx = bx - f.x;
          const bdz = bz - f.z;
          const alx = adx * cosR - adz * sinR;
          const alz = adx * sinR + adz * cosR;
          const blx = bdx * cosR - bdz * sinR;
          const blz = bdx * sinR + bdz * cosR;

          let tMin = 0;
          let tMax = 1;
          const clip = (p0: number, dp: number, lo: number, hi: number): boolean => {
            if (Math.abs(dp) < 1e-6) return p0 >= lo && p0 <= hi;
            let u1 = (lo - p0) / dp;
            let u2 = (hi - p0) / dp;
            if (u1 > u2) {
              const tmp = u1;
              u1 = u2;
              u2 = tmp;
            }
            tMin = Math.max(tMin, u1);
            tMax = Math.min(tMax, u2);
            return tMin <= tMax;
          };
          if (clip(alx, blx - alx, -halfW, halfW) && clip(alz, blz - alz, -halfD, halfD)) {
            return true;
          }
        }
        return false;
      };

      const candidates: PatrolWaypoint[] = [];
      for (const room of targetRooms) {
        const zones = [room.bounds, ...(room.extra_bounds ?? [])];
        for (const b of zones) {
          const margin = 0.36;
          if (b.width < margin * 2 || b.depth < margin * 2) continue;
          const cols = Math.max(2, Math.min(4, Math.floor(b.width / 0.9)));
          const rows = Math.max(2, Math.min(4, Math.floor(b.depth / 0.9)));
          for (let r = 0; r < rows; r++) {
            for (let c = 0; c < cols; c++) {
              const px = b.x + margin + ((b.width - margin * 2) * (c + 0.5)) / cols;
              const pz = b.z + margin + ((b.depth - margin * 2) * (r + 0.5)) / rows;
              if (!isBlockedByFurniture(px, pz)) {
                candidates.push({ x: px, z: pz });
              }
            }
          }
        }
      }

      const isSegmentBlockedByWall = (ax: number, az: number, bx: number, bz: number): boolean => {
        const vacRadius = 0.16;
        for (const wall of config.walls) {
          const wdx = wall.x2 - wall.x1;
          const wdz = wall.z2 - wall.z1;
          const len = Math.hypot(wdx, wdz);
          if (len < 1e-4) continue;
          const ux = wdx / len;
          const uz = wdz / len;
          const nx = -uz;
          const nz = ux;
          const halfThick = (wall.thickness ?? 0.14) * 0.5 + vacRadius;

          const aAlong = (ax - wall.x1) * ux + (az - wall.z1) * uz;
          const aPerp = (ax - wall.x1) * nx + (az - wall.z1) * nz;
          const bAlong = (bx - wall.x1) * ux + (bz - wall.z1) * uz;
          const bPerp = (bx - wall.x1) * nx + (bz - wall.z1) * nz;

          // Liang-Barsky slab clip of segment [0, 1] against expanded wall rectangle
          let tMin = 0;
          let tMax = 1;
          const clip = (p0: number, dp: number, lo: number, hi: number): boolean => {
            if (Math.abs(dp) < 1e-6) return p0 >= lo && p0 <= hi;
            let u1 = (lo - p0) / dp;
            let u2 = (hi - p0) / dp;
            if (u1 > u2) {
              const tmp = u1;
              u1 = u2;
              u2 = tmp;
            }
            tMin = Math.max(tMin, u1);
            tMax = Math.min(tMax, u2);
            return tMin <= tMax;
          };

          if (!clip(aPerp, bPerp - aPerp, -halfThick, halfThick)) continue;
          if (!clip(aAlong, bAlong - aAlong, -vacRadius, len + vacRadius)) continue;

          const enterAlong = aAlong + (bAlong - aAlong) * tMin;
          const exitAlong = aAlong + (bAlong - aAlong) * tMax;
          const loAlong = Math.min(enterAlong, exitAlong);
          const hiAlong = Math.max(enterAlong, exitAlong);

          const passesOpening = (wall.openings ?? []).some(
            (op) =>
              (op.type === 'door' || op.type === 'arch' || op.type === 'sliding_door') &&
              op.width >= vacRadius * 2 + 0.04 &&
              loAlong >= op.offset - op.width * 0.5 + vacRadius &&
              hiAlong <= op.offset + op.width * 0.5 - vacRadius,
          );
          if (!passesOpening) return true;
        }
        return false;
      };

      const isSegmentBlocked = (ax: number, az: number, bx: number, bz: number): boolean =>
        isSegmentBlockedByWall(ax, az, bx, bz) || isSegmentBlockedByFurniture(ax, az, bx, bz);

      // Pick up to 6 well-spaced, wall- and furniture-free reachable waypoints around the dock
      let curX = dockX;
      let curZ = dockZ;
      const used = new Set<number>();
      for (let step = 0; step < 6 && used.size < candidates.length; step++) {
        let bestIdx = -1;
        let bestScore = -1;
        for (let i = 0; i < candidates.length; i++) {
          if (used.has(i)) continue;
          const c = candidates[i];
          const d = Math.hypot(c.x - curX, c.z - curZ);
          if (
            d >= 0.45 &&
            d <= 2.4 &&
            !isSegmentBlocked(curX, curZ, c.x, c.z) &&
            (bestIdx === -1 || d < bestScore)
          ) {
            bestIdx = i;
            bestScore = d;
          }
        }
        if (bestIdx === -1) {
          // Fallback: nearest unused reachable candidate
          let nearestD = Infinity;
          for (let i = 0; i < candidates.length; i++) {
            if (used.has(i)) continue;
            const c = candidates[i];
            const d = Math.hypot(c.x - curX, c.z - curZ);
            if (d < nearestD && !isSegmentBlocked(curX, curZ, c.x, c.z)) {
              nearestD = d;
              bestIdx = i;
            }
          }
        }
        if (bestIdx === -1) break;
        used.add(bestIdx);
        pts.push(candidates[bestIdx]);
        curX = candidates[bestIdx].x;
        curZ = candidates[bestIdx].z;
      }

      // Close loop back to dock without ever crossing a solid wall or floor furniture
      if (pts.length >= 2) {
        const last = pts[pts.length - 1];
        if (!isSegmentBlocked(last.x, last.z, dockX, dockZ)) {
          pts.push({ x: dockX, z: dockZ });
        } else {
          for (let i = pts.length - 2; i >= 0; i--) {
            pts.push({ x: pts[i].x, z: pts[i].z });
          }
        }
      }
    }

    // Fallback mini patrol loop if no reachable open waypoints exist
    if (pts.length < 3) {
      pts.length = 1;
      pts.push(
        { x: dockX + 0.25, z: dockZ + 0.18 },
        { x: dockX + 0.35, z: dockZ - 0.12 },
        { x: dockX, z: dockZ },
      );
    }

    vState.route = pts;
    let total = 0;
    for (let i = 0; i < pts.length - 1; i++) {
      total += Math.hypot(pts[i + 1].x - pts[i].x, pts[i + 1].z - pts[i].z);
    }
    vState.routeTotalLen = Math.max(0.1, total);
    vState.patrolDist = 0;
  }

  private sampleVacuumRoute(
    vState: VacuumRuntimeState,
    distAlong: number,
  ): { x: number; z: number; angle: number } {
    const pts = vState.route;
    let rem = ((distAlong % vState.routeTotalLen) + vState.routeTotalLen) % vState.routeTotalLen;
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i];
      const b = pts[i + 1];
      const segLen = Math.hypot(b.x - a.x, b.z - a.z);
      if (segLen < 1e-4) continue;
      if (rem <= segLen || i === pts.length - 2) {
        const t = THREE.MathUtils.clamp(rem / segLen, 0, 1);
        return {
          x: THREE.MathUtils.lerp(a.x, b.x, t),
          z: THREE.MathUtils.lerp(a.z, b.z, t),
          angle: Math.atan2(b.x - a.x, b.z - a.z),
        };
      }
      rem -= segLen;
    }
    return { x: pts[0]?.x ?? 0, z: pts[0]?.z ?? 0, angle: 0 };
  }

  private syncResidentAvatar(
    avatar: NonNullable<BuiltSceneHandles['avatarHandle']>,
    config: Home3DCardConfig,
    states: Record<string, { entity_id: string; state: string; attributes: Record<string, unknown> }>,
    hour: number,
    elapsedSec: number,
  ): void {
    const personEntity = config.person_entity ? states[config.person_entity] : undefined;
    const personAvailable = isEntityAvailable(personEntity);
    const isAway =
      personAvailable && String(personEntity!.state).trim().toLowerCase() !== 'home';

    if (isAway) {
      avatar.root.visible = false;
      avatar.zzzSprite.visible = false;
      return;
    }

    avatar.root.visible = true;

    const pcDev = config.devices.find((d) => d.kind === 'pc');
    const pcOn = pcDev ? Boolean(describeDeviceState(pcDev, states).pcPowered) : false;
    const isLateNight = hour >= 22 || hour < 7;

    if (pcOn && pcDev) {
      // Pose 1: Seated at the desk chair facing the dual monitors
      let bestChair = config.furniture.find((f) => f.kind === 'chair');
      let bestDist = Infinity;
      for (const f of config.furniture) {
        if (f.kind !== 'chair') continue;
        const d = Math.hypot(f.x - pcDev.x, f.z - pcDev.z);
        if (d < bestDist) {
          bestDist = d;
          bestChair = f;
        }
      }
      const ax = bestChair ? bestChair.x : pcDev.x;
      const az = bestChair ? bestChair.z : pcDev.z - 0.55;
      avatar.root.position.set(ax, bestChair ? 0.44 : 0, az);
      avatar.root.rotation.set(0, Math.atan2(pcDev.x - ax, pcDev.z - az), 0);
      avatar.bodyMesh.rotation.set(0, 0, 0);
      avatar.zzzSprite.visible = false;
      return;
    }

    if (isLateNight) {
      // Pose 2: Tucked resting on the bed near the shark with gently bobbing zZz
      const bed = config.furniture.find((f) => f.kind === 'bed');
      if (bed) {
        const matTop = (bed.y ?? 0) + bed.height + 0.03;
        avatar.root.position.set(bed.x - 0.14, matTop, bed.z - 0.14);
        avatar.root.rotation.set(0, ((bed.rotation ?? 0) * Math.PI) / 180, 0);
        avatar.bodyMesh.rotation.set(-Math.PI * 0.34, 0, 0);
        avatar.zzzSprite.visible = true;
        avatar.zzzSprite.position.set(0.08, 0.38 + Math.sin(elapsedSec * 2.1) * 0.035, 0);
        return;
      }
    }

    // Pose 3: Standing neatly in living room center
    const livingRoom =
      config.rooms.find(
        (r) => r.id.toLowerCase().includes('liv') || r.name.includes('客') || r.name.toLowerCase().includes('living'),
      ) ?? config.rooms[0];
    if (livingRoom) {
      const b = livingRoom.bounds;
      avatar.root.position.set(b.x + b.width * 0.46, 0, b.z + b.depth * 0.46);
    } else {
      avatar.root.position.set(2, 0, 2);
    }
    avatar.root.rotation.set(0, 0, 0);
    avatar.bodyMesh.rotation.set(0, 0, 0);
    avatar.zzzSprite.visible = false;
  }

  private syncOneDevice(
    handle: DeviceVisualHandle,
    handles: BuiltSceneHandles,
    states: Record<string, { entity_id: string; state: string; attributes: Record<string, unknown> }>,
    nightFactor: number,
    elapsedSec: number,
    dt: number,
    config: Home3DCardConfig | null,
  ): boolean {
    const { config: dev } = handle;
    const entity = states[dev.entity];
    const summary = describeDeviceState(dev, states);
    const attrs = entity?.attributes ?? {};

    // Per-fixture calibrated night boost (0.75 day -> 1.15 night) avoids blown-out orange hotspots
    const lightBoost = THREE.MathUtils.lerp(0.75, 1.15, nightFactor);

    if (
      dev.kind === 'donut_lamp' ||
      dev.kind === 'desk_lamp' ||
      dev.kind === 'monitor_bar' ||
      dev.kind === 'ambient_lamp' ||
      dev.kind === 'ceiling_light'
    ) {
      const spec = LAMP_CALIBRATION[dev.kind] ?? {
        maxIntensity: 1.0,
        distance: 2.0,
        defaultColor: '#FFE1B5',
      };
      const isOn = summary.available && summary.isOn;
      const briRaw = parseFiniteNumber(attrs.brightness);
      const bri = briRaw !== null ? briRaw / 255 : 1;
      const effectiveBri = Math.max(0.05, bri);
      const rgb = Array.isArray(attrs.rgb_color) ? attrs.rgb_color : null;
      const kelvin = parseFiniteNumber(attrs.color_temp_kelvin);
      const mireds = parseFiniteNumber(attrs.color_temp);

      let color: THREE.Color;
      if (rgb && rgb.length >= 3) {
        // Convert HA sRGB 0..255 into Three.js linear working color space accurately
        color = this.tmpColor.setRGB(rgb[0] / 255, rgb[1] / 255, rgb[2] / 255, THREE.SRGBColorSpace);
      } else if (kelvin !== null && kelvin > 1000) {
        color = kelvinToColor(kelvin, this.tmpColor);
      } else if (mireds !== null && mireds > 50) {
        color = kelvinToColor(1_000_000 / mireds, this.tmpColor);
      } else if (dev.color) {
        color = handle.baseColor;
      } else {
        color = this.tmpColor.set(spec.defaultColor);
      }

      if (handle.pointLight) {
        handle.pointLight.color.copy(color);
        handle.pointLight.distance = spec.distance;
        handle.pointLight.decay = 2;
        handle.pointLight.intensity = isOn ? spec.maxIntensity * effectiveBri * lightBoost : 0;
        // Keep visible = true with intensity = 0 so toggling lamps never triggers a full shader recompile hitch on iPad
        handle.pointLight.visible = true;
      }
      if (handle.wallGlowMat) {
        handle.wallGlowMat.color.copy(color);
        handle.wallGlowMat.opacity = isOn
          ? Math.min(0.24, THREE.MathUtils.lerp(0.08, 0.24, nightFactor) * effectiveBri)
          : 0;
      }
      for (const m of handle.emissiveMaterials) {
        m.emissive.copy(color);
        m.emissiveIntensity = isOn
          ? THREE.MathUtils.lerp(0.65, 1.1, nightFactor) * Math.max(0.2, effectiveBri)
          : 0;
      }
      return false;
    }

    if (dev.kind === 'ac') {
      const acAction = summary.acAction ?? 'off';
      const isBlowing =
        summary.available &&
        (acAction === 'cooling' || acAction === 'heating' || acAction === 'drying' || acAction === 'fan');
      const tint =
        acAction === 'heating'
          ? '#f59e42'
          : acAction === 'drying'
            ? '#4ec9b0'
            : '#56b4e9';
      if (handle.indicatorMat) {
        handle.indicatorMat.emissive.set(!summary.available ? '#d48c32' : tint);
        handle.indicatorMat.emissiveIntensity = !summary.available ? 0.45 : summary.isOn ? (isBlowing ? 1.4 : 0.45) : 0;
      }
      if (handle.airflowGroup) {
        handle.airflowGroup.visible = isBlowing;
        if (isBlowing) {
          handle.airflowGroup.children.forEach((c, idx) => {
            c.position.y = -0.22 - idx * 0.16 - Math.sin(elapsedSec * 2.5 + idx) * 0.03;
            const mat = (c as THREE.Mesh).material as THREE.MeshBasicMaterial;
            mat.color.set(tint);
            mat.opacity = 0.22 + 0.14 * Math.sin(elapsedSec * 2.5 - idx * 0.8);
          });
        }
      }
      return isBlowing;
    }

    if (dev.kind === 'fan') {
      const isOn = summary.available && summary.isActive;
      if (handle.spinGroup && isOn) {
        const pctNum = parseFiniteNumber(attrs.percentage);
        const pct = pctNum !== null ? Math.max(0, Math.min(1, pctNum / 100)) : 0.6;
        handle.spinGroup.rotation.z += (6.5 + pct * 12.5) * dt;
      }
      return isOn;
    }

    if (dev.kind === 'air_purifier' || dev.kind === 'humidifier') {
      if (handle.indicatorMat) {
        handle.indicatorMat.emissive.set(!summary.available ? '#d48c32' : '#5eb86c');
        handle.indicatorMat.emissiveIntensity = !summary.available
          ? 0.5
          : summary.isActive
            ? 1.3
            : summary.isOn
              ? 0.45
              : 0.08;
      }
      return false;
    }

    if (dev.kind === 'diffuser') {
      const isOn = summary.available && summary.isOn;
      const linkedLightId = dev.linked_entities?.find((e) => e.startsWith('light.'));
      const linkedLightEntity = linkedLightId ? states[linkedLightId] : undefined;
      const ambientOn = linkedLightId
        ? isEntityAvailable(linkedLightEntity) && linkedLightEntity.state === 'on'
        : isOn;
      if (handle.indicatorMat) {
        handle.indicatorMat.emissiveIntensity = ambientOn ? 1.4 : 0;
      }
      if (handle.pointLight) {
        handle.pointLight.distance = 1.6;
        handle.pointLight.decay = 2;
        handle.pointLight.intensity = ambientOn ? 0.55 * lightBoost : 0;
      }
      if (handle.mistGroup) {
        handle.mistGroup.visible = isOn;
        if (isOn) {
          handle.mistGroup.children.forEach((puff, idx) => {
            const phase = (elapsedSec * 0.7 + idx * 0.33) % 1;
            puff.position.y = 0.18 + phase * 0.28;
            puff.scale.setScalar(0.7 + phase * 0.8);
          });
        }
      }
      return isOn;
    }

    if (dev.kind === 'pc') {
      const isOn = summary.available && Boolean(summary.pcPowered);
      const loadEntity = dev.load_entity ? states[dev.load_entity] : undefined;
      const loadVal = isEntityAvailable(loadEntity) ? parseFiniteNumber(loadEntity.state) : null;
      const highLoad = isOn && loadVal !== null && loadVal > 50;
      const warmBlend = loadVal !== null ? smoothstep01((loadVal - 50) / 30) : 0;
      const rgbColor = this.tmpColor.copy(PC_RGB_VIOLET).lerp(PC_RGB_WARM, warmBlend);

      const rgbSet = new Set(handle.pcRgbMaterials ?? []);
      for (const m of handle.emissiveMaterials) {
        if (rgbSet.has(m)) {
          m.color.copy(rgbColor);
          m.emissive.copy(rgbColor);
          m.emissiveIntensity = isOn ? 0.55 + warmBlend * 0.35 : 0;
        } else {
          m.emissiveIntensity = isOn ? (m === handle.indicatorMat ? 0.9 : 0.72) : 0;
        }
      }
      if (handle.pcFanSpinGroup && isOn) {
        const fanSpeed = highLoad ? 10 + warmBlend * 14 : 6.0;
        handle.pcFanSpinGroup.rotation.z += fanSpeed * dt;
      }
      if (handle.pointLight) {
        handle.pointLight.color.copy(rgbColor);
        handle.pointLight.distance = 1.8;
        handle.pointLight.decay = 2;
        handle.pointLight.intensity = isOn ? (0.45 + warmBlend * 0.2) * lightBoost : 0;
      }
      // Spin continuously during high CPU load (>50%); stay battery-friendly & sleep RAF when idle
      return highLoad;
    }

    if (dev.kind === 'tv' || dev.kind === 'media_box') {
      const stLower = String(entity?.state ?? '').toLowerCase();
      const isPlaying = summary.available && (stLower === 'playing' || stLower === 'buffering');
      const isLit = summary.available && (isPlaying || stLower === 'on' || stLower === 'paused');
      if (handle.screenMat) {
        const pulse = isPlaying ? 0.8 + Math.sin(elapsedSec * 1.4) * 0.15 : 0.45;
        handle.screenMat.emissiveIntensity = isLit ? pulse : 0;
      }
      if (handle.indicatorMat) {
        handle.indicatorMat.emissiveIntensity = isLit ? 1.4 : 0.08;
      }
      if (handle.pointLight) {
        handle.pointLight.distance = 2.2;
        handle.pointLight.decay = 2;
        handle.pointLight.intensity = isLit ? 0.55 * lightBoost : 0;
      }
      return isPlaying;
    }

    if (dev.kind === 'speaker') {
      const stLower = String(entity?.state ?? '').toLowerCase();
      const isPlaying = summary.available && (stLower === 'playing' || stLower === 'buffering');
      const isPaused = summary.available && stLower === 'paused';
      if (handle.indicatorMat) {
        handle.indicatorMat.emissiveIntensity = isPlaying
          ? 1.2 + Math.sin(elapsedSec * 3.8) * 0.35
          : isPaused
            ? 0.45
            : 0.08;
      }
      if (handle.musicGroup) {
        handle.musicGroup.visible = isPlaying;
        if (isPlaying) {
          const ring = handle.musicGroup.children[0];
          if (ring) {
            const pulse = 1 + 0.09 * Math.sin(elapsedSec * 4.2);
            ring.scale.set(pulse, 1, pulse);
          }
          for (let i = 1; i < handle.musicGroup.children.length; i++) {
            const wave = handle.musicGroup.children[i] as THREE.Mesh;
            const phase = (elapsedSec * 0.78 + (i - 1) * 0.33) % 1;
            wave.position.y = 0.14 + phase * 0.18;
            wave.scale.setScalar(0.75 + phase * 0.7);
            const mat = wave.material as THREE.MeshBasicMaterial;
            if (mat && 'opacity' in mat) {
              mat.opacity = Math.sin(phase * Math.PI) * 0.82;
            }
          }
        }
      }
      return isPlaying;
    }

    if (dev.kind === 'vacuum') {
      const stLower = String(entity?.state ?? '').toLowerCase();
      const active = summary.available && (stLower === 'cleaning' || stLower === 'returning');
      if (handle.indicatorMat) {
        handle.indicatorMat.emissive.set(
          !summary.available
            ? '#d48c32'
            : stLower === 'error'
              ? '#e65b4c'
              : active
                ? '#fb8f68'
                : stLower === 'paused'
                  ? '#d48c32'
                  : '#5eb86c',
        );
        handle.indicatorMat.emissiveIntensity = active ? 1.3 + Math.sin(elapsedSec * 4) * 0.4 : 0.4;
      }

      const dockX = dev.dock_x ?? dev.x;
      const dockZ = dev.dock_z ?? dev.z;
      const vState = this.getVacuumState(dev.id);

      if (active) {
        this.ensureVacuumRoute(vState, config, dockX, dockZ);
        // Kick off immediately away from exact dock coordinate on first active step
        if (vState.patrolDist < 0.12) {
          vState.patrolDist = 0.25;
        }
        vState.patrolDist += 0.42 * dt;
        const pose = this.sampleVacuumRoute(vState, vState.patrolDist);
        handle.root.position.set(pose.x, dev.y ?? 0, pose.z);
        handle.root.rotation.y = pose.angle;

        const segs = handles.vacuumTrail.segments;
        if (segs.length > 0) {
          const movedSinceDrop = vState.hasTrailPos
            ? Math.hypot(pose.x - vState.lastTrailX, pose.z - vState.lastTrailZ)
            : Infinity;
          if (movedSinceDrop >= 0.24) {
            const seg = segs[this.vacuumTrailCursor % segs.length];
            this.vacuumTrailCursor++;
            seg.mesh.position.set(pose.x, 0.006, pose.z);
            seg.mesh.rotation.z = -pose.angle;
            seg.age = 0;
            seg.mesh.visible = true;
            seg.mat.opacity = 0.42;
            vState.lastTrailX = pose.x;
            vState.lastTrailZ = pose.z;
            vState.hasTrailPos = true;
          }
        }
      } else {
        // Park this vacuum neatly at its dock without disturbing any other patrolling vacuum
        handle.root.position.set(dockX, dev.y ?? 0, dockZ);
        handle.root.rotation.y = ((dev.rotation ?? 0) * Math.PI) / 180;
        vState.patrolDist = 0;
        vState.hasTrailPos = false;
      }
      return active;
    }

    if (dev.kind === 'raspberry_pi') {
      if (handle.indicatorMat) {
        if (!summary.available || !summary.isOn) {
          handle.indicatorMat.emissiveIntensity = 0.05;
        } else {
          const loadEntity = dev.load_entity ? states[dev.load_entity] : states[dev.entity];
          const cpuVal = loadEntity ? Number.parseFloat(loadEntity.state) : 15;
          const cpuNorm = Number.isFinite(cpuVal) ? THREE.MathUtils.clamp(cpuVal / 100, 0, 1) : 0.15;
          handle.indicatorMat.emissive.set(
            summary.tone === 'alert' ? '#e85d4a' : summary.tone === 'warn' ? '#e59c38' : '#3fe378',
          );
          handle.indicatorMat.emissiveIntensity =
            0.55 + Math.max(0, Math.sin(elapsedSec * (2.6 + cpuNorm * 7))) * (0.65 + cpuNorm * 0.5);
        }
      }
      return summary.available && summary.isOn;
    }

    if (dev.kind === 'door_sensor') {
      if (handle.indicatorMat) {
        if (!summary.available) {
          handle.indicatorMat.emissive.set('#d48c32');
          handle.indicatorMat.emissiveIntensity = 0.85;
        } else {
          const open = Boolean(summary.doorOpen);
          handle.indicatorMat.emissive.set(open ? '#e85d4a' : '#5eb86c');
          handle.indicatorMat.emissiveIntensity = open ? 1.5 : 0.15;
        }
      }
      return false;
    }

    return false;
  }
}
