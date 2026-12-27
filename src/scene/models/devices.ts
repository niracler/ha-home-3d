import * as THREE from 'three';
import type { DeviceConfig } from '../../types';
import {
  getDehumidifierTopTexture,
  getIntakeLouverTexture,
  getKeyboardTexture,
  getLampGlowTexture,
  getMonitorTextures,
  getPerforatedVentTexture,
  getWovenMeshTexture,
} from '../textures';
import {
  addBox,
  addContactShadow,
  addCyl,
  addRoundedBox,
  DEG2RAD,
  makeMat,
  mergeGroupByMaterial,
  tagTree,
} from './primitives';

export interface DeviceVisualHandle {
  config: DeviceConfig;
  root: THREE.Group;
  pointLight?: THREE.PointLight | THREE.SpotLight;
  emissiveMaterials: THREE.MeshStandardMaterial[];
  spinGroup?: THREE.Object3D;
  mistGroup?: THREE.Group;
  airflowGroup?: THREE.Group;
  /** Soft additive radial wall/surface bloom material for lamps */
  wallGlowMat?: THREE.MeshBasicMaterial;
  /** Floating audio wave/note rings above HomePod / speaker when playing */
  musicGroup?: THREE.Group;
  /** Rear exhaust fan spinner inside the 270° panoramic PC case */
  pcFanSpinGroup?: THREE.Group;
  /** RGB accent materials inside PC case that shift violet -> coral-red under high load */
  pcRgbMaterials?: THREE.MeshStandardMaterial[];
  screenMat?: THREE.MeshStandardMaterial;
  indicatorMat?: THREE.MeshStandardMaterial;
  baseColor: THREE.Color;
}

function addLampHalo(
  parent: THREE.Group,
  width: number,
  height: number,
  x: number,
  y: number,
  z: number,
  rotX: number,
  rotY: number,
  color: THREE.Color,
): THREE.MeshBasicMaterial {
  const mat = new THREE.MeshBasicMaterial({
    map: getLampGlowTexture(),
    color: color.clone(),
    transparent: true,
    opacity: 0,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
  const plane = new THREE.Mesh(new THREE.PlaneGeometry(width, height), mat);
  plane.position.set(x, y, z);
  plane.rotation.set(rotX, rotY, 0);
  plane.renderOrder = 2;
  plane.userData.isHitProxy = true;
  plane.raycast = () => {};
  parent.add(plane);
  return mat;
}

export function buildDevice(dev: DeviceConfig, parent: THREE.Group): DeviceVisualHandle {
  const g = new THREE.Group();
  g.name = `device:${dev.id}`;
  const scale = dev.scale ?? 1;
  g.scale.setScalar(scale);

  const emissiveMaterials: THREE.MeshStandardMaterial[] = [];
  const defaultKindColor =
    dev.kind === 'monitor_bar'
      ? '#FFF0D9'
      : dev.kind === 'desk_lamp'
        ? '#FFE1B5'
        : dev.kind === 'ambient_lamp'
          ? '#FFC48B'
          : dev.kind === 'donut_lamp'
            ? '#FFB275'
            : dev.kind === 'ceiling_light'
              ? '#FFF1DD'
              : '#FFE1B5';
  const baseColor = new THREE.Color(dev.color ?? defaultKindColor);
  let pointLight: THREE.PointLight | THREE.SpotLight | undefined;
  let spinGroup: THREE.Object3D | undefined;
  let mistGroup: THREE.Group | undefined;
  let airflowGroup: THREE.Group | undefined;
  let wallGlowMat: THREE.MeshBasicMaterial | undefined;
  let musicGroup: THREE.Group | undefined;
  let pcFanSpinGroup: THREE.Group | undefined;
  let pcRgbMaterials: THREE.MeshStandardMaterial[] | undefined;
  let screenMat: THREE.MeshStandardMaterial | undefined;
  let indicatorMat: THREE.MeshStandardMaterial | undefined;

  switch (dev.kind) {
    case 'donut_lamp': {
      // IKEA VARMBLIXT Ø300×110mm glossy translucent amber-orange glass torus + recessed LED core + crisp center hole
      const glassMat = new THREE.MeshStandardMaterial({
        color: '#D96B20',
        roughness: 0.16,
        metalness: 0,
        transparent: true,
        opacity: 0.86,
        emissive: new THREE.Color('#E86F1F'),
        emissiveIntensity: 0,
      });
      const innerCoreMat = makeMat('#FFD39E', 0.28, 0, {
        emissive: new THREE.Color('#FF9F4D'),
        emissiveIntensity: 0,
      });
      const innerRimMat = makeMat('#8E4618', 0.45, 0);
      emissiveMaterials.push(glassMat, innerCoreMat);

      const wallMounted = (dev.y ?? 0) >= 0.8;
      const outerTorus = new THREE.Mesh(new THREE.TorusGeometry(0.095, 0.052, 20, 32), glassMat);
      const innerCore = new THREE.Mesh(new THREE.TorusGeometry(0.095, 0.022, 12, 28), innerCoreMat);
      const centerRim = new THREE.Mesh(new THREE.TorusGeometry(0.044, 0.005, 8, 24), innerRimMat);

      if (wallMounted) {
        const mount = addCyl(g, 0.065, 0.065, 0.012, 18, 0, 0, 0.006, makeMat('#E8E9E7', 0.48, 0), false, false);
        mount.rotation.x = Math.PI / 2;
        outerTorus.position.set(0, 0, 0.062);
        outerTorus.castShadow = true;
        innerCore.position.set(0, 0, 0.062);
        centerRim.position.set(0, 0, 0.062);
        g.add(innerCore, centerRim, outerTorus);
        wallGlowMat = addLampHalo(g, 0.86, 0.86, 0, 0, 0.018, 0, 0, baseColor);
        pointLight = new THREE.PointLight(baseColor, 0, 2.4, 2);
        pointLight.position.set(0, 0.02, 0.22);
        g.add(pointLight);
      } else {
        outerTorus.position.set(0, 0.16, 0);
        outerTorus.castShadow = true;
        innerCore.position.set(0, 0.16, 0);
        centerRim.position.set(0, 0.16, 0);
        g.add(innerCore, centerRim, outerTorus);
        addRoundedBox(g, 0.14, 0.02, 0.1, 0.015, 0, 0.01, 0, makeMat('#E8E9E7', 0.5, 0));
        addContactShadow(g, 0.22, 0.18, 0.18, 0, 0, 0.002);
        wallGlowMat = addLampHalo(g, 0.68, 0.68, 0, 0.008, 0, -Math.PI / 2, 0, baseColor);
        pointLight = new THREE.PointLight(baseColor, 0, 2.4, 2);
        pointLight.position.set(0, 0.22, 0.12);
        g.add(pointLight);
      }
      break;
    }

    case 'desk_lamp': {
      // Mijia LED Desk Lamp 1S: thin circular base + rotary knob + slim pole + silver elbow + SIGNATURE RED TEXTILE HINGE CABLE
      const whiteMat = makeMat('#E1E6E8', 0.36, 0);
      const hingeMat = makeMat('#c2c6cc', 0.25, 0.72);
      const redCableMat = makeMat('#d93829', 0.78, 0.04);
      const bulbMat = makeMat('#fff4de', 0.2, 0, {
        emissive: baseColor.clone(),
        emissiveIntensity: 0,
      });
      emissiveMaterials.push(bulbMat);

      addCyl(g, 0.075, 0.077, 0.016, 22, 0, 0.008, 0, whiteMat);
      addCyl(g, 0.014, 0.014, 0.01, 16, 0, 0.02, 0.042, makeMat('#d8dddf', 0.42, 0), false, false);

      addCyl(g, 0.0065, 0.0065, 0.39, 12, 0, 0.205, -0.048, whiteMat);
      const elbow = addCyl(g, 0.011, 0.011, 0.022, 12, 0, 0.402, -0.048, hingeMat, false, false);
      elbow.rotation.z = Math.PI / 2;

      const cableCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0, 0.348, -0.048),
        new THREE.Vector3(0, 0.378, -0.076),
        new THREE.Vector3(0, 0.416, -0.072),
        new THREE.Vector3(0, 0.412, -0.022),
      ]);
      const cableMesh = new THREE.Mesh(new THREE.TubeGeometry(cableCurve, 14, 0.0034, 8, false), redCableMat);
      g.add(cableMesh);

      addRoundedBox(g, 0.018, 0.014, 0.36, 0.005, 0, 0.402, 0.13, whiteMat, { bevel: 0.002 });
      addBox(g, 0.012, 0.004, 0.29, 0, 0.393, 0.145, bulbMat, false, false);

      addContactShadow(g, 0.19, 0.19, 0.18, 0, 0, 0.002);
      wallGlowMat = addLampHalo(g, 0.64, 0.64, 0, 0.012, 0.14, -Math.PI / 2, 0, baseColor);
      pointLight = new THREE.PointLight(baseColor, 0, 1.6, 2);
      pointLight.position.set(0, 0.32, 0.14);
      g.add(pointLight);
      break;
    }

    case 'monitor_bar': {
      // Mijia ScreenBar 1S: matte-black anodized cylinder + angled SpotLight illuminating keyboard/desk (ZERO screen glare!)
      const barMat = makeMat('#1d1f23', 0.38, 0.42);
      const clampMat = makeMat('#24272c', 0.48, 0.25);
      const glowMat = makeMat('#fff7e8', 0.25, 0, {
        emissive: baseColor.clone(),
        emissiveIntensity: 0,
      });
      emissiveMaterials.push(glowMat);

      const tube = addCyl(g, 0.012, 0.012, 0.45, 16, 0, 0.016, 0.016, barMat);
      tube.rotation.z = Math.PI / 2;
      const strip = addBox(g, 0.41, 0.006, 0.012, 0, 0.006, 0.02, glowMat, false, false);
      strip.rotation.x = 0.35;
      addBox(g, 0.056, 0.018, 0.048, 0, 0.016, -0.012, clampMat, false, false);
      addRoundedBox(g, 0.055, 0.05, 0.038, 0.008, 0, -0.008, -0.032, clampMat, {
        bevel: 0.004,
        cast: false,
      });

      wallGlowMat = addLampHalo(g, 0.86, 0.56, 0, -0.5, 0.24, -Math.PI / 2, 0, baseColor);
      const spot = new THREE.SpotLight(baseColor, 0, 1.0, 0.65, 0.75, 2);
      spot.position.set(0, -0.015, 0.035);
      spot.target.position.set(0, -0.52, 0.34);
      g.add(spot);
      g.add(spot.target);
      pointLight = spot;
      break;
    }

    case 'ambient_lamp': {
      // Mijia Bedside Lamp 2 (Ø140×200mm): satin-white base + seamless frosted translucent opal capsule + front touch groove
      const baseCollarMat = makeMat('#DDE1E3', 0.45, 0);
      const capsuleMat = new THREE.MeshStandardMaterial({
        color: '#E8ECEE',
        roughness: 0.32,
        metalness: 0,
        transparent: true,
        opacity: 0.92,
        emissive: baseColor.clone(),
        emissiveIntensity: 0,
      });
      emissiveMaterials.push(capsuleMat);

      addCyl(g, 0.065, 0.063, 0.032, 24, 0, 0.016, 0, baseCollarMat);
      addCyl(g, 0.068, 0.07, 0.148, 24, 0, 0.106, 0, capsuleMat);
      const cap = new THREE.Mesh(new THREE.SphereGeometry(0.068, 22, 12, 0, Math.PI * 2, 0, Math.PI / 2), capsuleMat);
      cap.scale.set(1, 0.3, 1);
      cap.position.set(0, 0.18, 0);
      g.add(cap);
      addRoundedBox(g, 0.018, 0.072, 0.008, 0.007, 0, 0.072, 0.068, makeMat('#d5d9dc', 0.45, 0), {
        bevel: 0.002,
        cast: false,
      });
      addBox(g, 0.004, 0.042, 0.004, 0, 0.078, 0.072, makeMat('#9da2a6', 0.5, 0), false, false);
      addCyl(g, 0.0035, 0.0035, 0.004, 10, 0, 0.046, 0.072, makeMat('#858a8e', 0.4, 0), false, false).rotation.x =
        Math.PI / 2;

      addContactShadow(g, 0.18, 0.18, 0.2, 0, 0, 0.002);
      wallGlowMat = addLampHalo(g, 0.68, 0.68, 0, 0.012, 0, -Math.PI / 2, 0, baseColor);
      pointLight = new THREE.PointLight(baseColor, 0, 1.8, 2);
      pointLight.position.set(0, 0.24, 0);
      g.add(pointLight);
      break;
    }

    case 'ceiling_light': {
      const shadeMat = makeMat('#E8E9E7', 0.38, 0, {
        emissive: baseColor.clone(),
        emissiveIntensity: 0,
      });
      emissiveMaterials.push(shadeMat);
      addCyl(g, 0.18, 0.18, 0.04, 22, 0, 0, 0, shadeMat, false, false);
      pointLight = new THREE.PointLight(baseColor, 0, 4.5, 2);
      pointLight.position.set(0, -0.1, 0);
      g.add(pointLight);
      break;
    }

    case 'ac': {
      const bodyMat = makeMat('#E1E6E8', 0.36, 0);
      indicatorMat = makeMat('#99a3a8', 0.3, 0.1, {
        emissive: new THREE.Color('#56b4e9'),
        emissiveIntensity: 0,
      });
      emissiveMaterials.push(indicatorMat);
      addRoundedBox(g, 0.86, 0.28, 0.22, 0.028, 0, 0, 0, bodyMat, { bevel: 0.008, cast: true });
      addBox(g, 0.78, 0.028, 0.028, 0, -0.1, 0.106, makeMat('#dcd9d1', 0.5));
      addBox(g, 0.12, 0.022, 0.012, 0.28, -0.02, 0.112, indicatorMat, false, false);

      // Each airflow ribbon owns its own MeshBasicMaterial so wave opacity animates independently,
      // and disables raycasting + marks isHitProxy so decorative waves never intercept clicks or bloat anchors.
      airflowGroup = new THREE.Group();
      for (let i = 0; i < 3; i++) {
        const waveMat = new THREE.MeshBasicMaterial({
          color: '#73c7f0',
          transparent: true,
          opacity: 0.32,
          side: THREE.DoubleSide,
          depthWrite: false,
        });
        const ribbon = new THREE.Mesh(new THREE.PlaneGeometry(0.68, 0.045), waveMat);
        ribbon.position.set(0, -0.22 - i * 0.16, 0.2 + i * 0.14);
        ribbon.rotation.x = -0.7;
        ribbon.userData.isHitProxy = true;
        ribbon.raycast = () => {};
        airflowGroup.add(ribbon);
      }
      airflowGroup.visible = false;
      g.add(airflowGroup);
      break;
    }

    case 'air_purifier': {
      // Xiaomi Mijia Air Purifier 5 (exact 250×250×555mm rounded-square housing):
      // Intake micro-slot decals & front circular OLED bezel sit cleanly flush on the exact ±0.125 surface!
      const bodyMat = makeMat('#E1E6E8', 0.36, 0);
      const intakeMat = makeMat('#ffffff', 0.52, 0.04, { map: getIntakeLouverTexture() });
      const darkCavityMat = makeMat('#1f2328', 0.75, 0.12, { map: getPerforatedVentTexture() });
      const oledFaceMat = makeMat('#15181c', 0.2, 0.15);
      indicatorMat = makeMat('#3b4248', 0.25, 0.1, {
        emissive: new THREE.Color('#3ed17a'),
        emissiveIntensity: 0,
      });
      emissiveMaterials.push(indicatorMat);

      const towerW = 0.25;
      const towerH = 0.555;
      const faceOffset = towerW / 2 + 0.0012; // 1.2mm cleanly proud of exact 0.125 housing wall

      addRoundedBox(g, towerW, towerH, towerW, 0.026, 0, towerH / 2, 0, bodyMat, {
        bevel: 0.008,
        cast: true,
      });

      // Lower 55% wraparound 360° micro-slot intake bands flush on all 4 sides
      const intakeH = 0.29;
      const intakeY = 0.185;
      const intakeW = 0.206;
      for (const [ix, iz, ry] of [
        [0, faceOffset, 0],
        [0, -faceOffset, Math.PI],
        [faceOffset, 0, Math.PI / 2],
        [-faceOffset, 0, -Math.PI / 2],
      ]) {
        const panel = new THREE.Mesh(new THREE.PlaneGeometry(intakeW, intakeH), intakeMat);
        panel.position.set(ix, intakeY, iz);
        panel.rotation.y = ry;
        g.add(panel);
      }

      // Recessed dark circular top fan cavity + 10 crisp parallel white louver slats
      addCyl(g, 0.1, 0.1, 0.006, 22, 0, towerH - 0.001, 0, darkCavityMat, false, false);
      const slatCount = 10;
      for (let i = 0; i < slatCount; i++) {
        const sz = -0.092 + (i / (slatCount - 1)) * 0.184;
        addBox(g, 0.196, 0.006, 0.005, 0, towerH + 0.003, sz, bodyMat, false, false);
      }

      // Flush front circular black OLED display rimmed by glowing emerald status ring
      const oled = addCyl(g, 0.042, 0.042, 0.004, 22, 0, 0.43, towerW / 2 + 0.0015, oledFaceMat, false, false);
      oled.rotation.x = Math.PI / 2;
      const statusRing = new THREE.Mesh(new THREE.TorusGeometry(0.036, 0.0042, 8, 22), indicatorMat);
      statusRing.position.set(0, 0.43, towerW / 2 + 0.0038);
      g.add(statusRing);

      addContactShadow(g, 0.34, 0.34, 0.26);
      break;
    }

    case 'humidifier': {
      // Xiaomi Smart Dehumidifier 13L (DM-CS13BFA5A, Ø290×520mm):
      // Matte-white cylindrical body, recessed dark omnidirectional caster base, top 360° concentric louver grille
      // + curved black digital humidity OLED control dial, twin recessed upper side carry handles, rear vertical
      // intake filter grille, and lower pull-out 3L water tank with translucent blue-tinted water-level window!
      const bodyMat = makeMat('#E6EAEB', 0.38, 0);
      const darkRimMat = makeMat('#24282E', 0.58, 0.08);
      const recessMat = makeMat('#CFD4D8', 0.62, 0);
      const seamMat = makeMat('#C8CDD2', 0.55, 0);
      const intakeMat = makeMat('#ffffff', 0.55, 0.04, { map: getIntakeLouverTexture() });
      const topDialMat = makeMat('#ffffff', 0.34, 0.04, { map: getDehumidifierTopTexture() });
      const gaugeMat = new THREE.MeshStandardMaterial({
        color: '#8CB1C7',
        roughness: 0.16,
        metalness: 0.04,
        transparent: true,
        opacity: 0.78,
      });
      indicatorMat = makeMat('#6F7E86', 0.26, 0.08, {
        emissive: new THREE.Color('#5BC0E4'),
        emissiveIntensity: 0,
      });
      emissiveMaterials.push(indicatorMat);

      // Recessed dark mobile caster plinth + matte-white seamless cylindrical body + tapered top crown
      addCyl(g, 0.128, 0.128, 0.014, 24, 0, 0.007, 0, darkRimMat, false, false);
      addCyl(g, 0.145, 0.145, 0.502, 32, 0, 0.265, 0, bodyMat, true, true);
      addCyl(g, 0.136, 0.145, 0.014, 32, 0, 0.523, 0, bodyMat, false, false);

      // Authentic top 360° louver exhaust & curved black digital humidity display dial
      const topDisc = new THREE.Mesh(new THREE.CircleGeometry(0.134, 32), topDialMat);
      topDisc.rotation.x = -Math.PI / 2;
      topDisc.position.set(0, 0.531, 0);
      g.add(topDisc);

      // Glowing status indicator arc flanking the top OLED
      const arc = new THREE.Mesh(new THREE.TorusGeometry(0.064, 0.0038, 8, 22, Math.PI * 0.68), indicatorMat);
      arc.rotation.x = Math.PI / 2;
      arc.rotation.z = Math.PI * 0.16;
      arc.position.set(0, 0.5325, 0);
      g.add(arc);

      // Twin concealed side ergonomic carry-handle recesses (-X and +X upper shoulders)
      for (const side of [-1, 1] as const) {
        addRoundedBox(g, 0.012, 0.032, 0.092, 0.006, side * 0.141, 0.445, 0, recessMat, {
          bevel: 0.002,
          cast: false,
        });
        addBox(g, 0.006, 0.018, 0.072, side * 0.1445, 0.445, 0, darkRimMat, false, false);
      }

      // Rear (-Z) vertical intake filter grille + top filter latch slot
      const rearGrille = new THREE.Mesh(
        new THREE.CylinderGeometry(0.1462, 0.1462, 0.21, 20, 1, true, Math.PI * 0.72, Math.PI * 0.56),
        intakeMat,
      );
      rearGrille.position.set(0, 0.355, 0);
      g.add(rearGrille);
      addBox(g, 0.044, 0.01, 0.006, 0, 0.47, -0.144, seamMat, false, false);

      // Lower 3L pull-out water tank horizontal split seam + vertical water-level window (+Z) + lower pull notch
      const seam = new THREE.Mesh(new THREE.TorusGeometry(0.1456, 0.0022, 6, 32), seamMat);
      seam.rotation.x = Math.PI / 2;
      seam.position.set(0, 0.232, 0);
      g.add(seam);

      addRoundedBox(g, 0.022, 0.14, 0.008, 0.006, 0, 0.135, 0.143, darkRimMat, {
        bevel: 0.002,
        cast: false,
      });
      addBox(g, 0.013, 0.126, 0.006, 0, 0.135, 0.1465, gaugeMat, false, false);
      addBox(g, 0.013, 0.056, 0.0065, 0, 0.10, 0.1472, makeMat('#5A93B8', 0.2, 0.05), false, false);
      addBox(g, 0.056, 0.01, 0.008, 0, 0.218, 0.143, recessMat, false, false);

      addContactShadow(g, 0.36, 0.36, 0.26);
      break;
    }

    case 'fan': {
      // Mijia DC Pedestal Fan
      const whiteMat = makeMat('#E1E6E8', 0.36, 0);
      const wireMat = makeMat('#e2e0da', 0.38, 0.25);
      const bladeMat = new THREE.MeshStandardMaterial({
        color: '#e8ecee',
        roughness: 0.35,
        metalness: 0.02,
        transparent: true,
        opacity: 0.82,
      });

      addCyl(g, 0.165, 0.168, 0.026, 24, 0, 0.013, 0, whiteMat);
      addCyl(g, 0.024, 0.028, 0.022, 14, 0, 0.032, 0, whiteMat, false, false);
      addCyl(g, 0.015, 0.016, 0.72, 14, 0, 0.39, 0, whiteMat, true, true);

      const headY = 0.78;
      const motor = addCyl(g, 0.044, 0.044, 0.12, 18, 0, headY, -0.02, whiteMat);
      motor.rotation.x = Math.PI / 2;
      for (const dz of [-0.045, -0.02, 0.005]) {
        addCyl(g, 0.004, 0.004, 0.004, 8, 0, headY + 0.044, dz, makeMat('#adb2b8', 0.4), false, false);
      }

      const guardZ = 0.045;
      const bezel = new THREE.Mesh(new THREE.TorusGeometry(0.172, 0.011, 10, 26), whiteMat);
      bezel.position.set(0, headY, guardZ);
      g.add(bezel);

      for (const r of [0.135, 0.095, 0.056]) {
        const frontWire = new THREE.Mesh(new THREE.TorusGeometry(r, 0.003, 6, 22), wireMat);
        frontWire.position.set(0, headY, guardZ + 0.024);
        g.add(frontWire);
      }
      for (const r of [0.13, 0.082]) {
        const rearWire = new THREE.Mesh(new THREE.TorusGeometry(r, 0.003, 6, 20), wireMat);
        rearWire.position.set(0, headY, guardZ - 0.022);
        g.add(rearWire);
      }
      for (let i = 0; i < 4; i++) {
        const spoke = addBox(g, 0.004, 0.33, 0.004, 0, headY, guardZ + 0.024, wireMat, false, false);
        spoke.rotation.z = (i * Math.PI) / 4;
      }
      const cap = addCyl(g, 0.038, 0.038, 0.012, 16, 0, headY, guardZ + 0.026, whiteMat, false, false);
      cap.rotation.x = Math.PI / 2;

      const rotor = new THREE.Group();
      rotor.position.set(0, headY, guardZ);
      const hub = addCyl(rotor, 0.032, 0.032, 0.022, 14, 0, 0, 0, whiteMat, false, false);
      hub.rotation.x = Math.PI / 2;

      const bladeShape = new THREE.Shape();
      bladeShape.moveTo(0, 0.024);
      bladeShape.quadraticCurveTo(0.038, 0.075, 0.032, 0.148);
      bladeShape.quadraticCurveTo(0.006, 0.16, -0.022, 0.142);
      bladeShape.quadraticCurveTo(-0.026, 0.078, -0.006, 0.024);
      bladeShape.closePath();
      const bladeGeo = new THREE.ExtrudeGeometry(bladeShape, {
        depth: 0.004,
        bevelEnabled: false,
        curveSegments: 3,
      });

      for (let i = 0; i < 7; i++) {
        const a = (i / 7) * Math.PI * 2;
        const holder = new THREE.Group();
        holder.rotation.z = a;
        const blade = new THREE.Mesh(bladeGeo, bladeMat);
        blade.rotation.y = 0.38;
        holder.add(blade);
        rotor.add(holder);
      }
      mergeGroupByMaterial(rotor);
      spinGroup = rotor;
      g.add(rotor);

      addContactShadow(g, 0.38, 0.38, 0.24);
      break;
    }

    case 'diffuser': {
      // Mijia Smart Fragrance Diffuser (MJXFJ03XW, 74×74×75mm warm stone-beige rounded-square PP cube!)
      const bodyMat = makeMat('#E3DFD7', 0.62, 0);
      const capMat = makeMat('#EAE7E0', 0.54, 0);
      const sensorMat = makeMat('#4A4D52', 0.45, 0.1);
      indicatorMat = makeMat('#F8DFC0', 0.28, 0, {
        emissive: new THREE.Color('#FFB970'),
        emissiveIntensity: 0,
      });
      emissiveMaterials.push(indicatorMat);

      // Compact matte rounded-square cube body + translucent lower warm-candlelight ambient band
      const cubeW = 0.078;
      const cubeH = 0.078;
      addRoundedBox(g, cubeW * 0.94, 0.012, cubeW * 0.94, 0.018, 0, 0.006, 0, indicatorMat, {
        bevel: 0.002,
        cast: false,
      });
      addRoundedBox(g, cubeW, cubeH - 0.012, cubeW, 0.02, 0, 0.012 + (cubeH - 0.012) / 2, 0, bodyMat, {
        bevel: 0.005,
        cast: false,
      });
      // Soft recessed circular mist top well + dark micro ultrasonic nozzle + flush front radar dot
      addCyl(g, 0.022, 0.024, 0.004, 28, 0, cubeH + 0.001, 0, capMat, false, false);
      addCyl(g, 0.006, 0.006, 0.003, 24, 0, cubeH + 0.0028, 0, makeMat('#262A30', 0.48), false, false);
      addCyl(g, 0.0034, 0.0034, 0.0014, 24, 0, cubeH * 0.56, cubeW / 2 + 0.0004, sensorMat, false, false).rotation.x =
        Math.PI / 2;

      addContactShadow(g, 0.115, 0.115, 0.18, 0, 0, 0.0015);

      mistGroup = new THREE.Group();
      const mistMat = new THREE.MeshBasicMaterial({
        color: '#ffffff',
        transparent: true,
        opacity: 0.45,
        depthWrite: false,
      });
      for (let i = 0; i < 3; i++) {
        const puff = new THREE.Mesh(new THREE.SphereGeometry(0.018 + i * 0.006, 8, 8), mistMat);
        puff.position.set((i - 1) * 0.012, cubeH + 0.024 + i * 0.055, 0);
        puff.userData.isHitProxy = true;
        puff.raycast = () => {};
        mistGroup.add(puff);
      }
      mistGroup.visible = false;
      g.add(mistGroup);
      break;
    }

    case 'pc': {
      // Real dual-monitor desk setup matched to IMG_2653.jpg:
      // - LG 27" 4K monitor with properly flipped forward-curving silver arc stand solidly joined to rear column
      // - Left angled secondary monitor supported by rear desk-clamped monitor arm (zero float!)
      // - HORIZONTAL (SIDEWAYS!) white panoramic glass PC showcase (44cm wide × 42cm tall × 24cm deep)
      //   with full 44cm glass panel facing straight toward the user (+Z), violet RGB rear fan + AIO ring,
      //   horizontal white MSI RTX GPU, 2 interior anime figures + 1 bunny maid figure perched on top!
      const frameMat = makeMat('#22252a', 0.42, 0.35);
      const standMat = makeMat('#b8bdc2', 0.28, 0.68);
      const armMat = makeMat('#25282e', 0.42, 0.42);
      const whiteCaseMat = makeMat('#E1E6E8', 0.36, 0);
      const cableMat = makeMat('#1d2025', 0.72, 0);
      const monTex = getMonitorTextures();

      // Matte anti-glare LCD screens (roughness: 0.48, metalness: 0) with neutral white emissive so colors aren't double-tinted
      screenMat = makeMat('#d8dce4', 0.48, 0, {
        map: monTex.main,
        emissiveMap: monTex.main,
        emissive: new THREE.Color('#ffffff'),
        emissiveIntensity: 0,
      });
      const sideScreenMat = makeMat('#d8dce4', 0.48, 0, {
        map: monTex.portrait,
        emissiveMap: monTex.portrait,
        emissive: new THREE.Color('#ffffff'),
        emissiveIntensity: 0,
      });
      emissiveMaterials.push(screenMat, sideScreenMat);

      // 1. Center-right LG 27UQ850V-W 27" 4K landscape monitor:
      //    authentic matte-white rear panel + slim 3-side black bezel + white/satin-silver arc stand!
      const mainX = -0.04;
      const mainZ = -0.09;
      const colZ = -0.15;
      const lgWhiteBackMat = makeMat('#ECEEEB', 0.42, 0);
      const lgStandColMat = makeMat('#E4E7E9', 0.36, 0.12);
      const arcStand = new THREE.Mesh(new THREE.TorusGeometry(0.14, 0.01, 8, 22, Math.PI), standMat);
      arcStand.rotation.x = -Math.PI / 2;
      arcStand.position.set(mainX, 0.01, -0.01);
      g.add(arcStand);
      addCyl(g, 0.019, 0.02, 0.33, 14, mainX, 0.175, colZ, lgStandColMat);
      addRoundedBox(g, 0.068, 0.068, 0.048, 0.012, mainX, 0.33, (colZ + mainZ) / 2, lgWhiteBackMat, {
        bevel: 0.004,
        cast: false,
      });
      // Matte-white LG rear housing + slim black front borderless display frame + crisp screen
      addRoundedBox(g, 0.58, 0.36, 0.018, 0.008, mainX, 0.34, mainZ - 0.005, lgWhiteBackMat, {
        bevel: 0.003,
        cast: true,
      });
      addBox(g, 0.578, 0.358, 0.009, mainX, 0.34, mainZ + 0.008, frameMat, false, true);
      addBox(g, 0.556, 0.332, 0.006, mainX, 0.344, mainZ + 0.013, screenMat, false, false);
      addContactShadow(g, 0.32, 0.18, 0.16, mainX, -0.08, 0.002);

      // 2. Left VERTICAL Portrait LG UltraFine monitor (0.33m W × 0.57m H rotated 90° on articulated arm, IMG_4002.MOV frame_04.jpg!)
      const leftMon = new THREE.Group();
      const leftX = -0.51;
      const leftY = 0.39;
      const leftZ = -0.04;
      leftMon.position.set(leftX, leftY, leftZ);
      leftMon.rotation.y = 0.24;
      addBox(leftMon, 0.33, 0.57, 0.024, 0, 0, 0, frameMat, true, true);
      addBox(leftMon, 0.304, 0.54, 0.01, 0, 0, 0.014, sideScreenMat, false, false);
      addBox(leftMon, 0.075, 0.075, 0.022, 0, 0, -0.02, armMat, false, false);
      g.add(leftMon);

      // Articulated rear monitor arm desk clamp + pole + diagonal boom connecting solidly to portrait VESA hub
      const clampX = -0.44;
      const clampZ = -0.32;
      addRoundedBox(g, 0.065, 0.028, 0.065, 0.008, clampX, 0.014, clampZ, armMat);
      addCyl(g, 0.015, 0.016, 0.39, 10, clampX, 0.205, clampZ, armMat);
      const armStart = new THREE.Vector3(clampX, 0.38, clampZ);
      const armEnd = new THREE.Vector3(leftX - 0.01, leftY, leftZ - 0.032);
      const armVec = armEnd.clone().sub(armStart);
      const armBeam = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.013, armVec.length(), 8), armMat);
      armBeam.position.copy(armStart).addScaledVector(armVec, 0.5);
      armBeam.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), armVec.clone().normalize());
      armBeam.castShadow = false;
      g.add(armBeam);

      // 2 slim dark display cables curving neatly behind the monitors down into the desk cable mesh
      const mainCableCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(mainX + 0.05, 0.22, mainZ - 0.015),
        new THREE.Vector3(mainX + 0.08, 0.11, -0.22),
        new THREE.Vector3(mainX + 0.12, 0.015, -0.31),
      ]);
      g.add(new THREE.Mesh(new THREE.TubeGeometry(mainCableCurve, 10, 0.004, 6, false), cableMat));
      const sideCableCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(leftX + 0.04, 0.19, leftZ - 0.03),
        new THREE.Vector3(-0.42, 0.1, -0.2),
        new THREE.Vector3(-0.36, 0.015, -0.31),
      ]);
      g.add(new THREE.Mesh(new THREE.TubeGeometry(sideCableCurve, 10, 0.0038, 6, false), cableMat));

      // 3. Sleek tripod desktop condenser microphone cleanly grounded to y = 0 + soft desk contact shadow
      const micX = -0.31;
      const micZ = 0.05;
      const micDarkMat = makeMat('#262930', 0.42, 0.45);
      const micSilverMat = makeMat('#d8dce2', 0.32, 0.65);
      const hubPt = new THREE.Vector3(micX, 0.074, micZ);
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * Math.PI * 2 + 0.3;
        const footPt = new THREE.Vector3(micX + Math.sin(a) * 0.054, 0.002, micZ + Math.cos(a) * 0.054);
        const legVec = hubPt.clone().sub(footPt);
        const legMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.0036, 0.0034, legVec.length(), 6), micDarkMat);
        legMesh.position.copy(footPt).addScaledVector(legVec, 0.5);
        legMesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), legVec.clone().normalize());
        g.add(legMesh);
        addCyl(g, 0.005, 0.005, 0.004, 6, footPt.x, 0.002, footPt.z, cableMat, false, false);
      }
      addCyl(g, 0.0085, 0.0095, 0.042, 10, micX, 0.095, micZ, micDarkMat, false, false);
      addCyl(g, 0.017, 0.016, 0.068, 12, micX, 0.145, micZ, micDarkMat, false, false);
      addCyl(g, 0.0175, 0.0175, 0.036, 12, micX, 0.188, micZ, micSilverMat, false, false);
      addContactShadow(g, 0.15, 0.15, 0.14, micX, micZ, 0.002);

      // 4. Filco full-size keyboard + MX Master mouse (skipped when standalone clickable peripherals are configured via `hide_peripherals`) + Xbox controller + ScreenBar puck
      if (!dev.hide_peripherals) {
        addBox(g, 0.38, 0.018, 0.12, -0.04, 0.009, 0.14, makeMat('#1d2026', 0.62, 0));
        const keycapPlane = new THREE.Mesh(
          new THREE.PlaneGeometry(0.356, 0.102),
          makeMat('#ffffff', 0.65, 0, { map: getKeyboardTexture() }),
        );
        keycapPlane.rotation.x = -Math.PI / 2;
        keycapPlane.position.set(-0.04, 0.0195, 0.14);
        keycapPlane.receiveShadow = true;
        g.add(keycapPlane);
        addContactShadow(g, 0.44, 0.16, 0.2, -0.04, 0.14, 0.002);

        // MX Master ergonomic mouse: matte body + left thumb wing + crisp L/R button split seam + metallic scroll wheel
        addRoundedBox(g, 0.068, 0.032, 0.105, 0.024, 0.24, 0.016, 0.2, makeMat('#292d34', 0.58, 0));
        addRoundedBox(g, 0.018, 0.012, 0.068, 0.008, 0.204, 0.006, 0.206, makeMat('#22262c', 0.65, 0), {
          bevel: 0.002,
          cast: false,
        });
        addBox(g, 0.0025, 0.003, 0.044, 0.24, 0.0325, 0.172, makeMat('#14161a', 0.7, 0), false, false);
        const scrollWheel = addCyl(g, 0.006, 0.006, 0.007, 10, 0.24, 0.031, 0.176, makeMat('#9da4ad', 0.26, 0.78), false, false);
        scrollWheel.rotation.z = Math.PI / 2;
        addContactShadow(g, 0.1, 0.14, 0.22, 0.24, 0.2, 0.002);
      }

      addRoundedBox(g, 0.13, 0.024, 0.08, 0.022, -0.08, 0.012, 0.27, makeMat('#E8E9E7', 0.48, 0));
      addCyl(g, 0.024, 0.026, 0.022, 16, 0.4, 0.011, 0.115, makeMat('#1d1f23', 0.35, 0.28), false, false);

      // 5. Authentic SAMA 270° panoramic white PC case (0.42 W × 0.42 H × 0.24 D) + hardware & 3 sculpted anime figures!
      const cx = 0.54;
      const cz = -0.19;
      const cw = 0.42;
      const ch = 0.42;
      const cd = 0.24;
      const basePlateH = 0.022;
      const shroudH = 0.088;
      const topT = 0.018;
      const wallT = 0.02;
      const x0 = cx - cw / 2; // open glass side (-X, 0.33)
      const x1 = cx + cw / 2; // solid exhaust wall (+X, 0.75)
      const z0 = cz - cd / 2; // solid rear wall (-Z, -0.31)
      const z1 = cz + cd / 2; // open glass front (+Z, -0.07)
      const glassTop = ch - topT;
      const shroudW = cw * 0.54; // half-width left SAMA PSU shroud (x0..cx+0.02) so right floor sits lower for standing maid!

      addContactShadow(g, 0.46, 0.29, 0.24, cx, cz, 0.002);

      // Solid opaque neutral-white SAMA chassis (#E1E6E8): slim full floor + left half-width PSU shroud + top/rear/right walls
      addBox(g, cw, basePlateH, cd, cx, basePlateH / 2, cz, whiteCaseMat, true, true);
      addBox(g, shroudW, shroudH - basePlateH, cd - 0.01, x0 + shroudW / 2, basePlateH + (shroudH - basePlateH) / 2, cz - 0.005, whiteCaseMat, true, true);
      addBox(g, shroudW * 0.55, 0.008, 0.003, x0 + shroudW * 0.62, shroudH * 0.62, z1 - 0.004, makeMat('#b4bac2', 0.45, 0.1), false, false);
      addBox(g, cw, topT, cd, cx, ch - topT / 2, cz, whiteCaseMat, true, true);
      addBox(g, cw, ch, wallT, cx, ch / 2, z0 + wallT / 2, whiteCaseMat, true, true);
      addBox(g, wallT, ch, cd, x1 - wallT / 2, ch / 2, cz, whiteCaseMat, false, true);

      // Deep matte charcoal interior backplane & motherboard hardware (non-emissive!)
      indicatorMat = makeMat('#8d6be0', 0.28, 0.05, {
        emissive: new THREE.Color('#9e74f5'),
        emissiveIntensity: 0,
      });
      const backplaneMat = makeMat('#272930', 0.7, 0);
      const vrmMat = makeMat('#CFD4DA', 0.3, 0.75);
      const ramMat = makeMat('#E6E9EC', 0.4, 0);
      const aioTubeMat = makeMat('#E8EAEE', 0.6, 0);
      emissiveMaterials.push(indicatorMat);
      pcRgbMaterials = [indicatorMat];

      const backH = glassTop - basePlateH - 0.012;
      addBox(g, cw - wallT - 0.02, backH, 0.008, cx - wallT / 2, basePlateH + backH / 2, z0 + wallT + 0.004, backplaneMat, false, false);
      // Brushed silver MSI VRM heatsink + left IO shield shroud + twin slim white DDR5 RAM sticks
      addBox(g, 0.088, 0.026, 0.018, cx - 0.105, 0.352, z0 + wallT + 0.014, vrmMat, false, false);
      addBox(g, 0.026, 0.095, 0.018, cx - 0.165, 0.295, z0 + wallT + 0.014, vrmMat, false, false);
      addBox(g, 0.006, 0.072, 0.012, cx - 0.02, 0.304, z0 + wallT + 0.012, ramMat, false, false);
      addBox(g, 0.006, 0.072, 0.012, cx - 0.006, 0.304, z0 + wallT + 0.012, ramMat, false, false);

      // Horizontal white MSI GeForce RTX GAMING SLIM GPU slab across left panoramic bay (top surface y = 0.209)
      const gpuY = 0.192;
      const gpuH = 0.034;
      const gpuTopY = gpuY + gpuH / 2;
      addRoundedBox(g, 0.25, gpuH, 0.115, 0.007, cx - 0.075, gpuY, cz + 0.006, makeMat('#E9ECEE', 0.36, 0.12), {
        cast: false,
      });
      addBox(g, 0.11, 0.01, 0.003, cx - 0.01, gpuY, cz + 0.065, makeMat('#2e3138', 0.45, 0.2), false, false);

      // Glowing CPU AIO pump block + 2 iconic curved white AIO tubes arching cleanly to top-right radiator!
      const aioRing = new THREE.Mesh(new THREE.TorusGeometry(0.028, 0.0075, 8, 20), indicatorMat);
      aioRing.position.set(cx - 0.08, 0.3, z0 + wallT + 0.016);
      g.add(aioRing);

      const tubeCurve1 = new THREE.CatmullRomCurve3([
        new THREE.Vector3(cx - 0.056, 0.308, z0 + wallT + 0.022),
        new THREE.Vector3(cx + 0.02, 0.312, cz - 0.04),
        new THREE.Vector3(cx + 0.11, 0.292, cz - 0.03),
        new THREE.Vector3(x1 - wallT - 0.024, 0.355, cz - 0.035),
        new THREE.Vector3(x1 - wallT - 0.02, glassTop - 0.008, cz - 0.04),
      ]);
      const tubeCurve2 = new THREE.CatmullRomCurve3([
        new THREE.Vector3(cx - 0.056, 0.292, z0 + wallT + 0.022),
        new THREE.Vector3(cx + 0.015, 0.296, cz - 0.032),
        new THREE.Vector3(cx + 0.11, 0.278, cz - 0.022),
        new THREE.Vector3(x1 - wallT - 0.036, 0.348, cz - 0.028),
        new THREE.Vector3(x1 - wallT - 0.032, glassTop - 0.008, cz - 0.034),
      ]);
      g.add(new THREE.Mesh(new THREE.TubeGeometry(tubeCurve1, 12, 0.0055, 6, false), aioTubeMat));
      g.add(new THREE.Mesh(new THREE.TubeGeometry(tubeCurve2, 12, 0.0055, 6, false), aioTubeMat));

      // Spinning violet exhaust fan rotor on inner face of right (+X) wall (above maid shoulder, rotates around local Z)
      const fanX = x1 - wallT - 0.012;
      const fanY = 0.305;
      const rgbFan = new THREE.Mesh(new THREE.TorusGeometry(0.048, 0.009, 8, 20), indicatorMat);
      rgbFan.rotation.y = Math.PI / 2;
      rgbFan.position.set(fanX, fanY, cz - 0.015);
      g.add(rgbFan);

      const fanMount = new THREE.Group();
      fanMount.position.set(fanX - 0.002, fanY, cz - 0.015);
      fanMount.rotation.y = Math.PI / 2;
      pcFanSpinGroup = new THREE.Group();
      const fanBladeMat = makeMat('#e2dcff', 0.42, 0.08);
      const fanHub = addCyl(pcFanSpinGroup, 0.015, 0.015, 0.01, 10, 0, 0, 0, makeMat('#1f1d26', 0.52), false, false);
      fanHub.rotation.x = Math.PI / 2;
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2;
        const blade = new THREE.Mesh(new THREE.BoxGeometry(0.011, 0.036, 0.004), fanBladeMat);
        blade.position.set(Math.sin(a) * 0.024, Math.cos(a) * 0.024, 0);
        blade.rotation.z = -a;
        pcFanSpinGroup.add(blade);
      }
      mergeGroupByMaterial(pcFanSpinGroup);
      fanMount.add(pcFanSpinGroup);
      g.add(fanMount);

      // Violet LED strip under the top radiator panel
      addBox(g, cw - 0.06, 0.006, 0.012, cx - 0.01, glassTop - 0.006, cz + 0.02, indicatorMat, false, false);

      // Shared lightweight limb helper for articulated miniature anime figures (all castShadow = false -> vertex-color merged!)
      const addLimb = (
        parentObj: THREE.Object3D,
        a: [number, number, number],
        b: [number, number, number],
        rA: number,
        rB: number,
        mat: THREE.Material,
      ) => {
        const pA = new THREE.Vector3(a[0], a[1], a[2]);
        const pB = new THREE.Vector3(b[0], b[1], b[2]);
        const v = pB.clone().sub(pA);
        const len = v.length();
        if (len < 0.002) return;
        const mesh = new THREE.Mesh(new THREE.CylinderGeometry(rB, rA, len, 6), mat);
        mesh.position.copy(pA).addScaledVector(v, 0.5);
        mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), v.normalize());
        parentObj.add(mesh);
      };

      const skinMat = makeMat('#FCE6D8', 0.7, 0);
      const bootBlackMat = makeMat('#252329', 0.3, 0);
      const maidBlackMat = makeMat('#22242A', 0.7, 0);
      const maidWhiteMat = makeMat('#ECEAE4', 0.7, 0);

      // Figure 1: Seated Machu (GQuuuuuuX) on top of the white MSI RTX GPU (left bay) with dangling leg + red bob + green hairpins!
      {
        const fg = new THREE.Group();
        fg.position.set(cx - 0.11, gpuTopY, cz + 0.036);
        const sweaterMat = makeMat('#EAE6DC', 0.7, 0);
        const collarMat = makeMat('#2A6E6B', 0.7, 0);
        const skirtMat = makeMat('#215452', 0.7, 0);
        const redHairMat = makeMat('#D84852', 0.7, 0);
        const pinMat = makeMat('#7ED46B', 0.7, 0);

        // Seated pleated dark-teal mini-skirt + cream knit sweater torso + teal sailor collar
        addCyl(fg, 0.015, 0.023, 0.022, 10, 0, 0.011, 0, skirtMat, false, false);
        addCyl(fg, 0.013, 0.015, 0.038, 10, 0, 0.04, -0.002, sweaterMat, false, false);
        addCyl(fg, 0.017, 0.015, 0.012, 10, 0, 0.056, -0.002, collarMat, false, false);
        addBox(fg, 0.007, 0.009, 0.006, 0, 0.048, 0.012, makeMat('#C8424A', 0.7, 0), false, false);

        // Articulated left leg dangling off the front edge of the white GPU + black calf boot!
        addLimb(fg, [-0.011, 0.01, 0.002], [-0.014, 0.006, 0.034], 0.007, 0.0055, skinMat);
        addLimb(fg, [-0.014, 0.006, 0.034], [-0.012, -0.024, 0.04], 0.0055, 0.0048, skinMat);
        addLimb(fg, [-0.012, -0.024, 0.04], [-0.01, -0.062, 0.044], 0.0056, 0.0052, bootBlackMat);
        addBox(fg, 0.009, 0.007, 0.016, -0.01, -0.064, 0.049, bootBlackMat, false, false);

        // Tucked right leg resting sideways on top of GPU backplate
        addLimb(fg, [0.01, 0.009, 0.004], [0.026, 0.009, 0.024], 0.0068, 0.0052, skinMat);
        addLimb(fg, [0.026, 0.009, 0.024], [0.042, 0.007, 0.008], 0.0052, 0.0046, skinMat);
        addBox(fg, 0.013, 0.008, 0.009, 0.045, 0.007, 0.006, bootBlackMat, false, false);

        // Arms: right arm bent with chin resting on hand, left arm resting down on thigh/GPU
        addLimb(fg, [-0.014, 0.052, -0.002], [-0.018, 0.034, 0.014], 0.0046, 0.004, sweaterMat);
        addLimb(fg, [-0.018, 0.034, 0.014], [-0.005, 0.056, 0.015], 0.004, 0.0036, sweaterMat);
        addLimb(fg, [0.015, 0.052, -0.002], [0.022, 0.03, 0.008], 0.0046, 0.004, sweaterMat);
        addLimb(fg, [0.022, 0.03, 0.008], [0.02, 0.012, 0.016], 0.004, 0.0035, skinMat);

        // Head + coral-red bob hair + side locks + twin lime-green hairpins
        const head = new THREE.Mesh(new THREE.SphereGeometry(0.0165, 10, 8), skinMat);
        head.position.set(0, 0.075, 0);
        fg.add(head);
        const hairCrown = new THREE.Mesh(new THREE.SphereGeometry(0.0182, 10, 8), redHairMat);
        hairCrown.scale.set(1.06, 1.04, 1.05);
        hairCrown.position.set(0, 0.079, -0.0025);
        fg.add(hairCrown);
        addBox(fg, 0.009, 0.02, 0.012, -0.014, 0.068, 0.004, redHairMat, false, false);
        addBox(fg, 0.009, 0.02, 0.012, 0.014, 0.068, 0.004, redHairMat, false, false);
        addBox(fg, 0.006, 0.003, 0.003, -0.006, 0.086, 0.016, pinMat, false, false);
        addBox(fg, 0.006, 0.003, 0.003, 0.004, 0.085, 0.0165, pinMat, false, false);
        g.add(fg);
      }

      // Figure 2: Tall standing maid figure on lowered right floor (dark round base, flowing white cape, cascading black hair!)
      {
        const fg = new THREE.Group();
        fg.position.set(cx + 0.112, basePlateH, cz + 0.022);
        const darkHairMat = makeMat('#26282E', 0.7, 0);
        const baseMat = makeMat('#1E2126', 0.4, 0);

        // Sleek dark round base disc + subtle silver rim ring
        addCyl(fg, 0.05, 0.052, 0.009, 18, 0, 0.0045, 0, baseMat, false, true);
        const rim = new THREE.Mesh(new THREE.TorusGeometry(0.047, 0.0022, 6, 20), vrmMat);
        rim.rotation.x = Math.PI / 2;
        rim.position.set(0, 0.0095, 0);
        fg.add(rim);

        // Slender contrapposto legs + black heels
        addLimb(fg, [-0.011, 0.01, 0.002], [-0.012, 0.064, 0.004], 0.0046, 0.0062, skinMat);
        addLimb(fg, [-0.012, 0.064, 0.004], [-0.01, 0.118, 0], 0.0062, 0.008, skinMat);
        addLimb(fg, [0.008, 0.01, 0.008], [0.013, 0.064, 0.006], 0.0046, 0.0062, skinMat);
        addLimb(fg, [0.013, 0.064, 0.006], [0.009, 0.118, 0], 0.0062, 0.008, skinMat);
        addBox(fg, 0.008, 0.008, 0.016, -0.011, 0.012, 0.005, bootBlackMat, false, false);
        addBox(fg, 0.008, 0.008, 0.016, 0.008, 0.012, 0.011, bootBlackMat, false, false);

        // Short flared black pleated maid skirt + crisp white lace hem + fitted white corset bodice
        addCyl(fg, 0.015, 0.028, 0.032, 12, 0, 0.132, 0, maidBlackMat, false, false);
        addCyl(fg, 0.027, 0.029, 0.005, 12, 0, 0.118, 0, maidWhiteMat, false, false);
        addCyl(fg, 0.016, 0.013, 0.044, 10, 0, 0.168, 0, maidWhiteMat, false, false);
        addBox(fg, 0.007, 0.022, 0.006, 0, 0.162, 0.013, maidBlackMat, false, false);
        addCyl(fg, 0.005, 0.006, 0.014, 8, 0, 0.195, 0, skinMat, false, false);

        // Draped flowing open white cape/coat panels sweeping gracefully down both flanks
        for (const side of [-1, 1] as const) {
          const cape = addBox(fg, 0.014, 0.105, 0.034, side * 0.024, 0.138, -0.006, maidWhiteMat, false, false);
          cape.rotation.z = side * 0.16;
          cape.rotation.y = side * -0.25;
        }

        // Raised graceful arms framing her head/hair
        addLimb(fg, [-0.018, 0.184, 0], [-0.034, 0.204, 0.006], 0.0044, 0.0038, skinMat);
        addLimb(fg, [-0.034, 0.204, 0.006], [-0.016, 0.222, 0.002], 0.0038, 0.0032, skinMat);
        addLimb(fg, [0.018, 0.184, 0], [0.034, 0.208, 0.004], 0.0044, 0.0038, skinMat);
        addLimb(fg, [0.034, 0.208, 0.004], [0.018, 0.224, 0.006], 0.0038, 0.0032, skinMat);

        // Head + long cascading charcoal-black hair + crisp white ruffled maid headband
        const head = new THREE.Mesh(new THREE.SphereGeometry(0.017, 10, 8), skinMat);
        head.position.set(0, 0.212, 0.002);
        fg.add(head);
        const hairCrown = new THREE.Mesh(new THREE.SphereGeometry(0.0188, 10, 8), darkHairMat);
        hairCrown.scale.set(1.06, 1.05, 1.06);
        hairCrown.position.set(0, 0.216, -0.001);
        fg.add(hairCrown);
        // Long twin cascading hair sheets flowing past shoulders & waist
        addBox(fg, 0.034, 0.105, 0.014, 0, 0.16, -0.014, darkHairMat, false, false);
        addBox(fg, 0.008, 0.032, 0.008, -0.015, 0.198, 0.005, darkHairMat, false, false);
        addBox(fg, 0.008, 0.032, 0.008, 0.015, 0.198, 0.005, darkHairMat, false, false);
        // White ruffled maid headband
        const headband = new THREE.Mesh(new THREE.TorusGeometry(0.0175, 0.0042, 6, 14, Math.PI), maidWhiteMat);
        headband.position.set(0, 0.221, 0.003);
        fg.add(headband);
        g.add(fg);
      }

      // Figure 3: Kneeling Nino Nakano bunny-girl perched on top-left roof of white PC case (y = ch)
      {
        const fg = new THREE.Group();
        fg.position.set(cx - 0.15, ch, cz + 0.025);
        const bunnyCorsetMat = makeMat('#1D1E24', 0.3, 0);
        const pinkHairMat = makeMat('#DF6472', 0.7, 0);

        // Kneeling thighs & folded calves sitting flush on top of case
        addLimb(fg, [-0.013, 0.006, 0.018], [-0.012, 0.034, 0.002], 0.006, 0.0074, skinMat);
        addLimb(fg, [0.013, 0.006, 0.018], [0.012, 0.034, 0.002], 0.006, 0.0074, skinMat);
        addLimb(fg, [-0.013, 0.006, 0.018], [-0.022, 0.007, -0.02], 0.0054, 0.0044, skinMat);
        addLimb(fg, [0.013, 0.006, 0.018], [0.022, 0.007, -0.02], 0.0054, 0.0044, skinMat);

        // Multi-tier flared ruffled black bunny skirt + glossy hourglass corset + white neck collar & bow
        addCyl(fg, 0.015, 0.032, 0.024, 12, 0, 0.036, 0, bunnyCorsetMat, false, false);
        addCyl(fg, 0.018, 0.036, 0.014, 12, 0, 0.026, 0, makeMat('#2B2D35', 0.7, 0), false, false);
        addCyl(fg, 0.014, 0.011, 0.038, 10, 0, 0.064, 0, bunnyCorsetMat, false, false);
        addCyl(fg, 0.009, 0.01, 0.007, 10, 0, 0.086, 0, maidWhiteMat, false, false);
        addBox(fg, 0.012, 0.007, 0.005, 0, 0.084, 0.009, maidBlackMat, false, false);

        // Left arm akimbo on hip + right arm bent gracefully toward cheek
        addLimb(fg, [0.015, 0.078, 0], [0.028, 0.062, 0.004], 0.0042, 0.0036, skinMat);
        addLimb(fg, [0.028, 0.062, 0.004], [0.018, 0.048, 0.006], 0.0036, 0.0032, skinMat);
        addLimb(fg, [-0.015, 0.078, 0], [-0.028, 0.084, 0.01], 0.0042, 0.0036, skinMat);
        addLimb(fg, [-0.028, 0.084, 0.01], [-0.012, 0.096, 0.014], 0.0036, 0.0032, skinMat);

        // Sculpted head + coral-pink bob hair + twin angled glossy black bunny ears!
        const head = new THREE.Mesh(new THREE.SphereGeometry(0.0165, 10, 8), skinMat);
        head.position.set(0, 0.104, 0.001);
        fg.add(head);
        const hairCrown = new THREE.Mesh(new THREE.SphereGeometry(0.0182, 10, 8), pinkHairMat);
        hairCrown.scale.set(1.08, 1.02, 1.05);
        hairCrown.position.set(0, 0.108, -0.002);
        fg.add(hairCrown);
        addBox(fg, 0.008, 0.02, 0.01, -0.014, 0.098, 0.003, pinkHairMat, false, false);
        addBox(fg, 0.008, 0.02, 0.01, 0.014, 0.098, 0.003, pinkHairMat, false, false);

        // Twin angled glossy black bunny ears
        const earL = addCyl(fg, 0.0028, 0.0052, 0.038, 6, -0.012, 0.136, 0, bunnyCorsetMat, false, false);
        earL.rotation.z = 0.36;
        earL.scale.set(1, 1, 0.55);
        const earR = addCyl(fg, 0.0028, 0.0052, 0.036, 6, 0.004, 0.138, 0, bunnyCorsetMat, false, false);
        earR.rotation.z = 0.14;
        earR.scale.set(1, 1, 0.55);
        g.add(fg);
      }

      // Crystal-clear single-layer tempered glass panes (#C9D6DE, opacity 0.10, roughness 0.16, metalness 0, NO diagonal glare strips!)
      const pcGlassMat = new THREE.MeshStandardMaterial({
        color: '#C9D6DE',
        roughness: 0.16,
        metalness: 0,
        transparent: true,
        opacity: 0.1,
        depthWrite: false,
      });
      const frontW = x1 - wallT - x0;
      const sideD = z1 - (z0 + wallT);
      const frontGlassH = glassTop - basePlateH;
      const frontGlass = new THREE.Mesh(new THREE.PlaneGeometry(frontW, frontGlassH), pcGlassMat);
      frontGlass.position.set(x0 + frontW / 2, basePlateH + frontGlassH / 2, z1 - 0.001);
      g.add(frontGlass);
      const sideGlassH = glassTop - shroudH;
      const sideGlass = new THREE.Mesh(new THREE.PlaneGeometry(sideD, sideGlassH), pcGlassMat);
      sideGlass.rotation.y = -Math.PI / 2;
      sideGlass.position.set(x0 + 0.001, shroudH + sideGlassH / 2, z0 + wallT + sideD / 2);
      g.add(sideGlass);

      // Subtle architectural glass-edge highlight lines (opacity: 0.28, zero plastic glare!)
      const edgeMat = new THREE.MeshBasicMaterial({
        color: '#e8eff4',
        transparent: true,
        opacity: 0.28,
        depthWrite: false,
      });
      const e = 0.0025;
      addBox(g, frontW, e, e, x0 + frontW / 2, glassTop - e / 2, z1, edgeMat, false, false);
      addBox(g, frontW, e, e, x0 + frontW / 2, basePlateH + e / 2, z1, edgeMat, false, false);
      addBox(g, e, e, sideD, x0, glassTop - e / 2, z0 + wallT + sideD / 2, edgeMat, false, false);
      addBox(g, e, e, sideD, x0, shroudH + e / 2, z0 + wallT + sideD / 2, edgeMat, false, false);
      addBox(g, e, frontGlassH, e, x0, basePlateH + frontGlassH / 2, z1, edgeMat, false, false);
      break;
    }

    case 'media_box': {
      // Apple TV 4K
      const topMat = makeMat('#1c1e22', 0.38, 0.16);
      const sideGlossMat = new THREE.MeshStandardMaterial({
        color: '#14161a',
        roughness: 0.12,
        metalness: 0.15,
      });
      indicatorMat = makeMat('#80848a', 0.2, 0.1, {
        emissive: new THREE.Color('#ffffff'),
        emissiveIntensity: 0,
      });
      emissiveMaterials.push(indicatorMat);

      addRoundedBox(g, 0.112, 0.032, 0.112, 0.024, 0, 0.016, 0, sideGlossMat, { bevel: 0.003 });
      addRoundedBox(g, 0.106, 0.006, 0.106, 0.022, 0, 0.033, 0, topMat, { bevel: 0.002, cast: false });
      addCyl(g, 0.0032, 0.0032, 0.004, 10, 0.032, 0.014, 0.056, indicatorMat, false, false).rotation.x = Math.PI / 2;
      addContactShadow(g, 0.145, 0.145, 0.18, 0, 0, 0.002);
      break;
    }

    case 'tv': {
      const bezelMat = makeMat('#1f2023', 0.4, 0.3);
      screenMat = makeMat('#16181c', 0.18, 0.1, {
        emissive: new THREE.Color('#7ca8d4'),
        emissiveIntensity: 0,
      });
      emissiveMaterials.push(screenMat);
      addBox(g, 1.18, 0.66, 0.042, 0, 0.38, 0, bezelMat, true, true);
      addBox(g, 1.12, 0.6, 0.01, 0, 0.38, 0.026, screenMat, false, false);
      addBox(g, 0.04, 0.08, 0.18, -0.35, 0.04, 0, bezelMat);
      addBox(g, 0.04, 0.08, 0.18, 0.35, 0.04, 0, bezelMat);
      addRoundedBox(g, 0.1, 0.032, 0.1, 0.02, 0.48, 0.016, 0.08, bezelMat);
      break;
    }

    case 'speaker': {
      // HomePod mini + floating animated sound wave / music rings (`musicGroup`, hidden until playing)
      const meshMat = makeMat(dev.color ?? '#f3f2ee', 0.88, 0.03, { map: getWovenMeshTexture() });
      indicatorMat = makeMat('#d4cfc7', 0.16, 0.1, {
        emissive: new THREE.Color('#f5a673'),
        emissiveIntensity: 0,
      });
      emissiveMaterials.push(indicatorMat);

      const orb = new THREE.Mesh(new THREE.SphereGeometry(0.068, 20, 16), meshMat);
      orb.scale.set(1, 0.86, 1);
      orb.position.set(0, 0.056, 0);
      orb.castShadow = false;
      orb.receiveShadow = true;
      g.add(orb);
      const rim = new THREE.Mesh(new THREE.TorusGeometry(0.042, 0.0035, 8, 22), makeMat('#dcd9d2', 0.45));
      rim.rotation.x = Math.PI / 2;
      rim.position.set(0, 0.112, 0);
      g.add(rim);
      addCyl(g, 0.041, 0.041, 0.005, 20, 0, 0.111, 0, indicatorMat, false, false);

      // Music visualization group: children[0] = top glowing Siri halo ring, children[1..3] = 3 floating wave rings
      musicGroup = new THREE.Group();
      const topGlowMat = new THREE.MeshBasicMaterial({
        color: '#ffcf96',
        transparent: true,
        opacity: 0.85,
        depthWrite: false,
      });
      const topGlowRing = new THREE.Mesh(new THREE.TorusGeometry(0.044, 0.004, 8, 22), topGlowMat);
      topGlowRing.rotation.x = Math.PI / 2;
      topGlowRing.position.set(0, 0.116, 0);
      topGlowRing.userData.isHitProxy = true;
      topGlowRing.raycast = () => {};
      musicGroup.add(topGlowRing);

      const wavePalette = ['#f5a673', '#9d8df1', '#7cc7e8'];
      for (let i = 0; i < 3; i++) {
        const ringMat = new THREE.MeshBasicMaterial({
          color: wavePalette[i],
          transparent: true,
          opacity: 0.72,
          depthWrite: false,
        });
        const ring = new THREE.Mesh(new THREE.TorusGeometry(0.036 + i * 0.014, 0.0035, 6, 20), ringMat);
        ring.rotation.x = Math.PI / 2;
        ring.position.set((i - 1) * 0.012, 0.145 + i * 0.045, 0);
        ring.userData.isHitProxy = true;
        ring.raycast = () => {};
        musicGroup.add(ring);
      }
      musicGroup.visible = false;
      g.add(musicGroup);

      addContactShadow(g, 0.15, 0.15, 0.18, 0, 0, 0.002);
      break;
    }

    case 'vacuum': {
      // Mijia Robot Vacuum 5 (M40S, Ø350×88mm ultra-slim chassis + flush-retractable low-profile LDS LiDAR + dual mop pads!)
      const bodyMat = makeMat('#E5E8EA', 0.36, 0);
      const lidSeamMat = makeMat('#CDD2D6', 0.5, 0);
      const bumperMat = makeMat('#24282E', 0.44, 0.14);
      const glassVisorMat = makeMat('#111419', 0.14, 0.25);
      const mopPadMat = makeMat('#A2A8AE', 0.9, 0);
      indicatorMat = makeMat('#69a870', 0.3, 0.1, {
        emissive: new THREE.Color('#5eb86c'),
        emissiveIntensity: 0.25,
      });
      emissiveMaterials.push(indicatorMat);

      // Ultra-slim white disc chassis + beveled top deck seam
      addCyl(g, 0.174, 0.175, 0.072, 32, 0, 0.042, 0, bodyMat, true, true);
      const deckSeam = new THREE.Mesh(new THREE.TorusGeometry(0.156, 0.0018, 6, 32), lidSeamMat);
      deckSeam.rotation.x = Math.PI / 2;
      deckSeam.position.set(0, 0.0785, 0);
      g.add(deckSeam);

      // Front dark bumper + glossy S-Cross structured-light obstacle sensor window
      const bumper = new THREE.Mesh(
        new THREE.CylinderGeometry(0.1765, 0.1765, 0.032, 24, 1, true, -Math.PI * 0.46, Math.PI * 0.92),
        bumperMat,
      );
      bumper.position.set(0, 0.038, 0);
      g.add(bumper);
      addRoundedBox(g, 0.074, 0.022, 0.012, 0.006, 0, 0.042, 0.172, glassVisorMat, {
        bevel: 0.002,
        cast: false,
      });

      // M40S signature low-profile retractable LDS LiDAR collar (flush dark optical slit + sleek top cap)
      addCyl(g, 0.052, 0.054, 0.006, 22, 0, 0.079, -0.028, lidSeamMat, false, false);
      addCyl(g, 0.045, 0.045, 0.011, 22, 0, 0.084, -0.028, glassVisorMat, false, false);
      addCyl(g, 0.047, 0.047, 0.004, 22, 0, 0.091, -0.028, bodyMat, false, false);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.054, 0.0032, 8, 24), indicatorMat);
      ring.rotation.x = Math.PI / 2;
      ring.position.set(0, 0.0795, -0.028);
      g.add(ring);

      // Dual front physical touch pills (Power + Dock)
      addRoundedBox(g, 0.022, 0.003, 0.008, 0.003, -0.016, 0.079, 0.088, lidSeamMat, { bevel: 0.001, cast: false });
      addRoundedBox(g, 0.022, 0.003, 0.008, 0.003, 0.016, 0.079, 0.088, lidSeamMat, { bevel: 0.001, cast: false });

      // Underside twin rotary fuzzy mop pads (visible when spinning 360° in Museum Showcase!)
      addCyl(g, 0.062, 0.062, 0.007, 18, -0.066, 0.004, -0.058, mopPadMat, false, false);
      addCyl(g, 0.062, 0.062, 0.007, 18, 0.066, 0.004, -0.058, mopPadMat, false, false);

      addContactShadow(g, 0.4, 0.4, 0.26);
      break;
    }

    case 'raspberry_pi': {
      // Raspberry Pi 4 Model B in Black CNC Aluminum Passive Heatsink Armor Case (88×60×26mm, desk miniature 1.25×)
      const armorMat = makeMat(dev.color ?? '#22262C', 0.34, 0.72);
      const armorFinMat = makeMat('#1A1D22', 0.3, 0.78);
      const pcbMat = makeMat('#247542', 0.56, 0.06);
      const steelPortMat = makeMat('#C8CED6', 0.24, 0.86);
      const portDarkMat = makeMat('#13161B', 0.52, 0.1);
      const usbBlueMat = makeMat('#2B7CD3', 0.42, 0.08);
      const goldPinMat = makeMat('#D8B256', 0.26, 0.88);
      const screwMat = makeMat('#D4DAE0', 0.22, 0.9);
      const pwrLedMat = makeMat('#E54D42', 0.25, 0, {
        emissive: new THREE.Color('#FF4B3E'),
        emissiveIntensity: 0.9,
      });
      indicatorMat = makeMat('#4AD47A', 0.25, 0, {
        emissive: new THREE.Color('#3FE378'),
        emissiveIntensity: 0.8,
      });
      emissiveMaterials.push(pwrLedMat, indicatorMat);

      const pw = 0.112;
      const pd = 0.078;

      // 1. Lower black CNC aluminum armor baseplate + emerald-green Pi 4B PCB sandwich!
      addRoundedBox(g, pw, 0.007, pd, 0.008, 0, 0.0038, 0, armorMat, { bevel: 0.0012, cast: true });
      addRoundedBox(g, pw - 0.003, 0.0032, pd - 0.003, 0.006, 0, 0.0092, 0, pcbMat, {
        bevel: 0.0005,
        cast: false,
      });

      // 2. Upper CNC black aluminum heatsink armor shell + 7 precision milled cooling fins + 4 corner hex screws
      addRoundedBox(g, pw, 0.011, pd, 0.008, 0, 0.0165, 0, armorMat, { bevel: 0.0014, cast: true });
      const finCount = 7;
      for (let i = 0; i < finCount; i++) {
        const fz = -pd * 0.34 + (i / (finCount - 1)) * (pd * 0.68);
        addBox(g, pw * 0.78, 0.0082, 0.0034, -0.004, 0.0256, fz, armorFinMat, false, true);
      }
      // Raised CNC perimeter rails + 4 stainless hex socket screws at corners
      addBox(g, 0.01, 0.0075, pd * 0.88, -pw * 0.44, 0.0252, 0, armorMat, false, true);
      addBox(g, 0.01, 0.0075, pd * 0.88, pw * 0.44, 0.0252, 0, armorMat, false, true);
      for (const sx of [-pw * 0.41, pw * 0.41]) {
        for (const sz of [-pd * 0.38, pd * 0.38]) {
          addCyl(g, 0.0028, 0.0028, 0.0025, 8, sx, 0.0294, sz, screwMat, false, false);
        }
      }

      // 3. Right short edge (+X): RJ45 Gigabit Ethernet + dual stacked USB 3.0 (blue) + dual stacked USB 2.0
      const portX = pw / 2 + 0.0012;
      // Gigabit Ethernet RJ45 cage
      addBox(g, 0.007, 0.0155, 0.0185, portX - 0.001, 0.0168, -pd * 0.27, steelPortMat, false, false);
      addBox(g, 0.002, 0.0105, 0.013, portX + 0.002, 0.0168, -pd * 0.27, portDarkMat, false, false);
      // Stacked USB 3.0 (signature blue tongues)
      addBox(g, 0.006, 0.016, 0.016, portX - 0.001, 0.017, 0.002, steelPortMat, false, false);
      for (const uy of [0.0128, 0.021]) {
        addBox(g, 0.002, 0.0044, 0.0122, portX + 0.0018, uy, 0.002, portDarkMat, false, false);
        addBox(g, 0.0022, 0.0014, 0.0105, portX + 0.002, uy + 0.0009, 0.002, usbBlueMat, false, false);
      }
      // Stacked USB 2.0
      addBox(g, 0.006, 0.016, 0.016, portX - 0.001, 0.017, pd * 0.28, steelPortMat, false, false);
      for (const uy of [0.0128, 0.021]) {
        addBox(g, 0.002, 0.0044, 0.0122, portX + 0.0018, uy, pd * 0.28, portDarkMat, false, false);
      }

      // 4. Front long edge (+Z): USB-C power + 2× micro-HDMI + 3.5mm audio jack + PWR (red) & ACT (green) LEDs!
      const sideZ = pd / 2 + 0.0004;
      addRoundedBox(g, 0.0105, 0.0042, 0.003, 0.0015, -pw * 0.34, 0.012, sideZ, steelPortMat, {
        bevel: 0.0004,
        cast: false,
      });
      addBox(g, 0.0075, 0.0024, 0.002, -pw * 0.34, 0.012, sideZ + 0.0012, portDarkMat, false, false);
      for (const hx of [-pw * 0.16, 0.002]) {
        addBox(g, 0.0082, 0.0038, 0.003, hx, 0.0118, sideZ, steelPortMat, false, false);
        addBox(g, 0.006, 0.002, 0.002, hx, 0.0118, sideZ + 0.0012, portDarkMat, false, false);
      }
      const audioJack = addCyl(g, 0.0032, 0.0032, 0.0035, 10, pw * 0.17, 0.0125, sideZ, portDarkMat, false, false);
      audioJack.rotation.x = Math.PI / 2;
      // Left-front PWR (red) & ACT (live green) status LEDs!
      addBox(g, 0.0028, 0.0028, 0.0022, -pw * 0.45, 0.0115, sideZ + 0.0008, pwrLedMat, false, false);
      addBox(g, 0.0028, 0.0028, 0.0022, -pw * 0.41, 0.0115, sideZ + 0.0008, indicatorMat, false, false);

      // 5. Rear long edge (-Z): recessed 40-pin 2×20 gold GPIO pin header cutout!
      addBox(g, pw * 0.62, 0.0045, 0.0085, -0.008, 0.0135, -pd / 2 + 0.005, portDarkMat, false, false);
      for (let pin = 0; pin < 14; pin++) {
        const px = -pw * 0.37 + pin * 0.0048;
        addBox(g, 0.0014, 0.0072, 0.0014, px, 0.0168, -pd / 2 + 0.004, goldPinMat, false, false);
        addBox(g, 0.0014, 0.0072, 0.0014, px, 0.0168, -pd / 2 + 0.0072, goldPinMat, false, false);
      }

      addContactShadow(g, pw * 1.24, pd * 1.24, 0.22, 0, 0, 0.0015);
      break;
    }

    case 'door_sensor':
    case 'sensor': {
      indicatorMat = makeMat('#ece8df', 0.5, 0.05, {
        emissive: new THREE.Color(dev.kind === 'door_sensor' ? '#e66353' : '#7ea882'),
        emissiveIntensity: 0.15,
      });
      emissiveMaterials.push(indicatorMat);
      addRoundedBox(g, 0.046, 0.105, 0.032, 0.008, 0, 0.052, 0, indicatorMat, { bevel: 0.003 });
      break;
    }
  }

  // Proportionally sized invisible hit-proxy sphere tagged with `isHitProxy = true` so
  // engine bounding-box anchors ignore it and snap popovers/reticles to true visible mesh height!
  const isCompact =
    dev.kind === 'speaker' ||
    dev.kind === 'media_box' ||
    dev.kind === 'diffuser' ||
    dev.kind === 'raspberry_pi' ||
    dev.kind === 'door_sensor' ||
    dev.kind === 'sensor';
  const isLamp =
    dev.kind === 'desk_lamp' ||
    dev.kind === 'ambient_lamp' ||
    dev.kind === 'donut_lamp' ||
    dev.kind === 'monitor_bar';
  const hitR = isCompact ? 0.095 : isLamp ? 0.14 : 0.2;
  const hitY =
    dev.kind === 'ac' ||
    dev.kind === 'ceiling_light' ||
    dev.kind === 'monitor_bar' ||
    (dev.kind === 'donut_lamp' && (dev.y ?? 0) >= 0.8)
      ? 0
      : hitR;
  const hitGeo = new THREE.SphereGeometry(hitR, 8, 6);
  const hitMat = new THREE.MeshBasicMaterial({ visible: false });
  const hitMesh = new THREE.Mesh(hitGeo, hitMat);
  hitMesh.position.set(0, hitY, 0);
  hitMesh.userData.isHitProxy = true;
  g.add(hitMesh);

  // Merge static sub-parts within each device while strictly protecting animated subtrees & emissive materials
  mergeGroupByMaterial(
    g,
    [spinGroup, mistGroup, airflowGroup, musicGroup, pcFanSpinGroup],
    [...emissiveMaterials, wallGlowMat],
  );

  g.position.set(dev.x, dev.y ?? 0, dev.z);
  g.rotation.y = (dev.rotation ?? 0) * DEG2RAD;
  tagTree(g, { category: 'device', id: dev.id });
  parent.add(g);

  return {
    config: dev,
    root: g,
    pointLight,
    emissiveMaterials,
    spinGroup,
    mistGroup,
    airflowGroup,
    wallGlowMat,
    musicGroup,
    pcFanSpinGroup,
    pcRgbMaterials,
    screenMat,
    indicatorMat,
    baseColor,
  };
}
