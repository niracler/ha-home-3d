import * as THREE from 'three';
import type { HomeAssistant } from '../types';
import type { BuiltSceneHandles, DeviceVisualHandle } from './builder';
import { describeDeviceState, isEntityAvailable, parseFiniteNumber } from '../state/entity-state';

export type AtmosphereMode = 'realtime' | 'simulated' | 'fixed_day' | 'fixed_night';

export interface AtmosphereState {
  /** 0..24 local hour of day */
  hour: number;
  /** 0 = bright day, 1 = deep night */
  nightFactor: number;
  bgHex: string;
  /** Center luminous studio backdrop hex for radial depth gradient */
  bgCenterHex: string;
  /** Outer subtle vignette studio backdrop hex for radial depth gradient */
  bgEdgeHex: string;
  /** Real solar azimuth in degrees (0 = North, 90 = East, 180 = South, 270 = West) */
  azimuthDeg: number;
  /** Real solar elevation angle in degrees (-90..+90) */
  elevationDeg: number;
  /** Floorplan True North heading in degrees clockwise from -Z */
  northAngleDeg: number;
  /** Whether azimuth/elevation came from live HA sun.sun entity or local clock fallback */
  source: 'ha_sun' | 'clock';
  /** Distinguishes real-time sun/clock vs manual scrubber vs forced theme_mode */
  mode: AtmosphereMode;
}

export interface DeviceSyncResult {
  /** True while any continuous animation (fan, airflow, mist, playing pulse, door motion) needs frames */
  animating: boolean;
  /** True when any shadow-casting door moved this step */
  doorsMoved: boolean;
}

const DAY_BG = new THREE.Color('#f3f2ee');
const DUSK_BG = new THREE.Color('#5a5047');
const NIGHT_BG = new THREE.Color('#231f1b');

const DAY_BG_CENTER = new THREE.Color('#faf8f4');
const DUSK_BG_CENTER = new THREE.Color('#716255');
const NIGHT_BG_CENTER = new THREE.Color('#2f2a24');

const DAY_BG_EDGE = new THREE.Color('#e3ded4');
const DUSK_BG_EDGE = new THREE.Color('#423931');
const NIGHT_BG_EDGE = new THREE.Color('#161310');

const DAY_SUN = new THREE.Color('#fff8ec');
const DUSK_SUN = new THREE.Color('#ffae72');
const NIGHT_SUN = new THREE.Color('#6b84ab');

const DAY_HEMI_SKY = new THREE.Color('#f4f8ff');
const DUSK_HEMI_SKY = new THREE.Color('#ffd3aa');
const NIGHT_HEMI_SKY = new THREE.Color('#5a7298');

const DAY_HEMI_GROUND = new THREE.Color('#d7c5ac');
const DUSK_HEMI_GROUND = new THREE.Color('#7b5e4b');
const NIGHT_HEMI_GROUND = new THREE.Color('#302821');

const DAY_FILL = new THREE.Color('#cde0f2');
const DUSK_FILL = new THREE.Color('#97a8c4');
const NIGHT_FILL = new THREE.Color('#51688a');

const DAY_WALL = new THREE.Color('#f3efe6');
const NIGHT_WALL = new THREE.Color('#a69e94');

function lerpTriColor(
  out: THREE.Color,
  day: THREE.Color,
  dusk: THREE.Color,
  night: THREE.Color,
  n: number,
): THREE.Color {
  if (n < 0.5) {
    return out.copy(day).lerp(dusk, n * 2);
  }
  return out.copy(dusk).lerp(night, (n - 0.5) * 2);
}

export function computeAtmosphere(
  hour: number,
  options?: {
    elevationDeg?: number;
    azimuthDeg?: number;
    northAngleDeg?: number;
    mode?: AtmosphereMode;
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
  let nightFactor: number;

  if (hasHaSun) {
    elevationDeg = options!.elevationDeg!;
    azimuthDeg = options!.azimuthDeg!;
    if (elevationDeg >= 12) {
      nightFactor = 0;
    } else if (elevationDeg <= -6) {
      nightFactor = 1;
    } else {
      nightFactor = (12 - elevationDeg) / 18;
    }
  } else {
    if (h >= 6 && h <= 18) {
      const t = (h - 6) / 12;
      azimuthDeg = 90 + t * 180;
      elevationDeg = Math.sin(t * Math.PI) * 55;
    } else {
      azimuthDeg = h < 6 ? 60 : 300;
      elevationDeg = -18;
    }

    if (h >= 7 && h <= 17) {
      nightFactor = 0;
    } else if (h > 17 && h < 20) {
      nightFactor = (h - 17) / 3;
    } else if (h >= 20 || h < 5.5) {
      nightFactor = 1;
    } else {
      nightFactor = 1 - (h - 5.5) / 1.5;
    }
  }

  const c = lerpTriColor(new THREE.Color(), DAY_BG, DUSK_BG, NIGHT_BG, nightFactor);
  const cCenter = lerpTriColor(new THREE.Color(), DAY_BG_CENTER, DUSK_BG_CENTER, NIGHT_BG_CENTER, nightFactor);
  const cEdge = lerpTriColor(new THREE.Color(), DAY_BG_EDGE, DUSK_BG_EDGE, NIGHT_BG_EDGE, nightFactor);

  return {
    hour: h,
    nightFactor,
    bgHex: `#${c.getHexString()}`,
    bgCenterHex: `#${cCenter.getHexString()}`,
    bgEdgeHex: `#${cEdge.getHexString()}`,
    azimuthDeg,
    elevationDeg,
    northAngleDeg,
    source: hasHaSun ? 'ha_sun' : 'clock',
    mode,
  };
}

export class SceneLighting {
  readonly hemiLight: THREE.HemisphereLight;
  readonly sunLight: THREE.DirectionalLight;
  readonly fillLight: THREE.DirectionalLight;
  private readonly tmpColor = new THREE.Color();
  private readonly tmpSize = new THREE.Vector3();
  private readonly lastSunPos = new THREE.Vector3();
  private readonly bgColor = new THREE.Color('#f3f2ee');
  private bgCanvas: HTMLCanvasElement | null = null;
  private bgTexture: THREE.CanvasTexture | null = null;
  private lastBgKey = '';
  private lastShadowExtent = 0;
  /** Preserves last known door open state when a door binary_sensor goes offline/unknown */
  private readonly lastKnownDoorOpen = new Map<string, boolean>();

  constructor(scene: THREE.Scene) {
    this.hemiLight = new THREE.HemisphereLight('#f4f8ff', '#d7c5ac', 1.08);
    scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight('#fff8ec', 1.24);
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
    this.sunLight.shadow.bias = -0.00035;
    this.sunLight.shadow.normalBias = 0.018;
    this.sunLight.shadow.radius = 3.2;
    scene.add(this.sunLight);
    scene.add(this.sunLight.target);

    this.fillLight = new THREE.DirectionalLight('#cde0f2', 0.36);
    this.fillLight.position.set(-7, 6.5, -5);
    scene.add(this.fillLight);
    scene.add(this.fillLight.target);
  }

  /**
   * Applies atmosphere lighting and returns true when directional shadows need updating.
   */
  applyAtmosphere(
    scene: THREE.Scene,
    handles: BuiltSceneHandles | null,
    atmo: AtmosphereState,
    center: THREE.Vector3,
  ): boolean {
    // Opaque radial studio backdrop rendered inside WebGL (one cheap background quad, no canvas alpha
    // compositing). Keeps the v0.7 centre-bright / edge-vignette depth instead of a flat colour.
    this.updateBackdrop(scene, atmo);

    let shadowDirty = false;
    let span = 8;

    // Fit directional shadow frustum tightly to apartment bounds (no arbitrary upper cap for large floorplans)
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

    // Point cool counter-fill light directly at apartment center so orientation stays consistent
    const fillPhi = keyPhi + Math.PI * 0.85;
    this.fillLight.position.set(
      center.x + Math.sin(fillPhi) * (radius * 0.7),
      7.2,
      center.z - Math.cos(fillPhi) * (radius * 0.7),
    );
    this.fillLight.target.position.copy(center);
    this.fillLight.target.updateMatrixWorld();

    const n = atmo.nightFactor;
    lerpTriColor(this.sunLight.color, DAY_SUN, DUSK_SUN, NIGHT_SUN, n);
    lerpTriColor(this.hemiLight.color, DAY_HEMI_SKY, DUSK_HEMI_SKY, NIGHT_HEMI_SKY, n);
    lerpTriColor(this.hemiLight.groundColor, DAY_HEMI_GROUND, DUSK_HEMI_GROUND, NIGHT_HEMI_GROUND, n);
    lerpTriColor(this.fillLight.color, DAY_FILL, DUSK_FILL, NIGHT_FILL, n);

    this.sunLight.intensity = THREE.MathUtils.lerp(1.22, 0.28, n);
    this.hemiLight.intensity = THREE.MathUtils.lerp(1.08, 0.36, n);
    this.fillLight.intensity = THREE.MathUtils.lerp(0.36, 0.16, n);
    scene.environmentIntensity = THREE.MathUtils.lerp(0.55, 0.22, n);

    if (handles) {
      this.tmpColor.copy(DAY_WALL).lerp(NIGHT_WALL, n * 0.55);
      for (const m of handles.wallSideMaterials) {
        m.color.copy(this.tmpColor);
      }
      if (handles.northMarkerMat) {
        handles.northMarkerMat.opacity = THREE.MathUtils.lerp(0.55, 0.42, n);
        handles.northMarkerMat.color.set(n >= 0.48 ? '#e8e2d8' : '#2d2924');
      }
    }

    return shadowDirty;
  }

  private updateBackdrop(scene: THREE.Scene, atmo: AtmosphereState): void {
    const key = `${atmo.bgCenterHex}|${atmo.bgEdgeHex}`;
    if (typeof document === 'undefined') {
      this.bgColor.set(atmo.bgHex);
      scene.background = this.bgColor;
      return;
    }
    if (!this.bgCanvas) {
      this.bgCanvas = document.createElement('canvas');
      this.bgCanvas.width = 256;
      this.bgCanvas.height = 256;
    }
    if (key !== this.lastBgKey) {
      this.lastBgKey = key;
      const ctx = this.bgCanvas.getContext('2d');
      if (ctx) {
        const grad = ctx.createRadialGradient(128, 113, 0, 128, 113, 181);
        grad.addColorStop(0, atmo.bgCenterHex);
        grad.addColorStop(1, atmo.bgEdgeHex);
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, 256, 256);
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
    nightFactor: number,
    elapsedSec: number,
    dt: number,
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

    for (const handle of handles.deviceHandles.values()) {
      if (this.syncOneDevice(handle, states, nightFactor, elapsedSec, stepDt)) {
        animating = true;
      }
    }

    return { animating, doorsMoved };
  }

  private syncOneDevice(
    handle: DeviceVisualHandle,
    states: Record<string, { entity_id: string; state: string; attributes: Record<string, unknown> }>,
    nightFactor: number,
    elapsedSec: number,
    dt: number,
  ): boolean {
    const { config } = handle;
    const entity = states[config.entity];
    const summary = describeDeviceState(config, states);
    const attrs = entity?.attributes ?? {};

    const lightBoost = THREE.MathUtils.lerp(0.65, 1.85, nightFactor);

    if (
      config.kind === 'donut_lamp' ||
      config.kind === 'desk_lamp' ||
      config.kind === 'monitor_bar' ||
      config.kind === 'ambient_lamp' ||
      config.kind === 'ceiling_light'
    ) {
      const isOn = summary.available && summary.isOn;
      const briRaw = parseFiniteNumber(attrs.brightness);
      const bri = briRaw !== null ? briRaw / 255 : 1;
      const rgb = Array.isArray(attrs.rgb_color) ? attrs.rgb_color : null;
      const color = rgb
        ? this.tmpColor.setRGB(rgb[0] / 255, rgb[1] / 255, rgb[2] / 255)
        : handle.baseColor;

      if (handle.pointLight) {
        handle.pointLight.color.copy(color);
        handle.pointLight.intensity = isOn ? 2.4 * Math.max(0.25, bri) * lightBoost : 0;
        // Keep visible = true with intensity = 0 so toggling lamps never triggers a full shader recompile hitch on iPad
        handle.pointLight.visible = true;
      }
      for (const m of handle.emissiveMaterials) {
        m.emissive.copy(color);
        m.emissiveIntensity = isOn ? 1.5 * Math.max(0.35, bri) : 0;
      }
      return false;
    }

    if (config.kind === 'ac') {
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

    if (config.kind === 'fan') {
      const isOn = summary.available && summary.isActive;
      if (handle.spinGroup && isOn) {
        const pctNum = parseFiniteNumber(attrs.percentage);
        const pct = pctNum !== null ? Math.max(0, Math.min(1, pctNum / 100)) : 0.6;
        // Frame-rate-independent angular speed (~140..280 RPM regardless of 30/60/120Hz)
        handle.spinGroup.rotation.z += (6.5 + pct * 12.5) * dt;
      }
      return isOn;
    }

    if (config.kind === 'air_purifier' || config.kind === 'humidifier') {
      if (handle.indicatorMat) {
        handle.indicatorMat.emissive.set(!summary.available ? '#d48c32' : '#5eb86c');
        handle.indicatorMat.emissiveIntensity = !summary.available ? 0.5 : summary.isActive ? 1.3 : summary.isOn ? 0.45 : 0.08;
      }
      return false;
    }

    if (config.kind === 'diffuser') {
      const isOn = summary.available && summary.isOn;
      const linkedLightId = config.linked_entities?.find((e) => e.startsWith('light.'));
      const linkedLightEntity = linkedLightId ? states[linkedLightId] : undefined;
      const ambientOn = linkedLightId
        ? isEntityAvailable(linkedLightEntity) && linkedLightEntity.state === 'on'
        : isOn;
      if (handle.indicatorMat) {
        handle.indicatorMat.emissiveIntensity = ambientOn ? 1.4 : 0;
      }
      if (handle.pointLight) {
        handle.pointLight.intensity = ambientOn ? 0.9 * lightBoost : 0;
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

    if (config.kind === 'pc') {
      const isOn = summary.available && Boolean(summary.pcPowered);
      for (const m of handle.emissiveMaterials) {
        m.emissiveIntensity = isOn ? (m === handle.indicatorMat ? 1.4 : 0.85) : 0;
      }
      if (handle.pointLight) {
        handle.pointLight.intensity = isOn ? 0.9 * lightBoost : 0;
      }
      return false;
    }

    if (config.kind === 'tv' || config.kind === 'media_box') {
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
        handle.pointLight.intensity = isLit ? 0.95 * lightBoost : 0;
      }
      return isPlaying;
    }

    if (config.kind === 'speaker') {
      const stLower = String(entity?.state ?? '').toLowerCase();
      const active = summary.available && (stLower === 'playing' || stLower === 'buffering' || stLower === 'paused');
      if (handle.indicatorMat) {
        handle.indicatorMat.emissiveIntensity = active ? 1.1 + Math.sin(elapsedSec * 3) * 0.3 : 0.08;
      }
      return active;
    }

    if (config.kind === 'vacuum') {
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
      return active;
    }

    if (config.kind === 'door_sensor') {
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
