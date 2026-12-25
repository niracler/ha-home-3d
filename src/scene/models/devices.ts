import * as THREE from 'three';
import type { DeviceConfig } from '../../types';
import {
  getIntakeLouverTexture,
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
  pointLight?: THREE.PointLight;
  emissiveMaterials: THREE.MeshStandardMaterial[];
  spinGroup?: THREE.Object3D;
  mistGroup?: THREE.Group;
  airflowGroup?: THREE.Group;
  screenMat?: THREE.MeshStandardMaterial;
  indicatorMat?: THREE.MeshStandardMaterial;
  baseColor: THREE.Color;
}

export function buildDevice(dev: DeviceConfig, parent: THREE.Group): DeviceVisualHandle {
  const g = new THREE.Group();
  g.name = `device:${dev.id}`;
  const scale = dev.scale ?? 1;
  g.scale.setScalar(scale);

  const emissiveMaterials: THREE.MeshStandardMaterial[] = [];
  const baseColor = new THREE.Color(dev.color ?? '#ff9e52');
  let pointLight: THREE.PointLight | undefined;
  let spinGroup: THREE.Object3D | undefined;
  let mistGroup: THREE.Group | undefined;
  let airflowGroup: THREE.Group | undefined;
  let screenMat: THREE.MeshStandardMaterial | undefined;
  let indicatorMat: THREE.MeshStandardMaterial | undefined;

  switch (dev.kind) {
    case 'donut_lamp': {
      // IKEA VARMBLIXT Ø300×110mm glossy translucent amber-orange glass torus + inner glowing LED core torus
      const glassMat = new THREE.MeshStandardMaterial({
        color: '#e67e2e',
        roughness: 0.12,
        metalness: 0.02,
        transparent: true,
        opacity: 0.88,
        emissive: new THREE.Color('#ff7a22'),
        emissiveIntensity: 0,
      });
      const innerCoreMat = makeMat('#ffd7a8', 0.25, 0, {
        emissive: new THREE.Color('#ffb469'),
        emissiveIntensity: 0,
      });
      emissiveMaterials.push(glassMat, innerCoreMat);

      const wallMounted = (dev.y ?? 0) >= 0.8;
      const outerTorus = new THREE.Mesh(new THREE.TorusGeometry(0.095, 0.055, 20, 32), glassMat);
      const innerCore = new THREE.Mesh(new THREE.TorusGeometry(0.095, 0.026, 12, 28), innerCoreMat);

      if (wallMounted) {
        const mount = addCyl(g, 0.065, 0.065, 0.012, 18, 0, 0, 0.006, makeMat('#f0ece5', 0.5), false, false);
        mount.rotation.x = Math.PI / 2;
        outerTorus.position.set(0, 0, 0.062);
        outerTorus.castShadow = true;
        innerCore.position.set(0, 0, 0.062);
        g.add(innerCore, outerTorus);
        pointLight = new THREE.PointLight('#ff9a4c', 0, 5.0, 1.7);
        pointLight.position.set(0, 0.02, 0.22);
        g.add(pointLight);
      } else {
        outerTorus.position.set(0, 0.16, 0);
        outerTorus.castShadow = true;
        innerCore.position.set(0, 0.16, 0);
        g.add(innerCore, outerTorus);
        addRoundedBox(g, 0.14, 0.02, 0.1, 0.015, 0, 0.01, 0, makeMat('#f0ece5', 0.55));
        addContactShadow(g, 0.22, 0.18, 0.18, 0, 0, 0.002);
        pointLight = new THREE.PointLight('#ff9a4c', 0, 4.6, 1.8);
        pointLight.position.set(0, 0.22, 0.12);
        g.add(pointLight);
      }
      break;
    }

    case 'desk_lamp': {
      // Mijia LED Desk Lamp 1S: thin circular base + rotary knob + slim pole + silver elbow + SIGNATURE RED TEXTILE HINGE CABLE
      const whiteMat = makeMat('#f4f2ec', 0.42, 0.08);
      const hingeMat = makeMat('#c2c6cc', 0.25, 0.72);
      const redCableMat = makeMat('#d93829', 0.78, 0.04);
      const bulbMat = makeMat('#fff4de', 0.2, 0, {
        emissive: new THREE.Color('#ffc478'),
        emissiveIntensity: 0,
      });
      emissiveMaterials.push(bulbMat);

      addCyl(g, 0.075, 0.077, 0.016, 22, 0, 0.008, 0, whiteMat);
      addCyl(g, 0.014, 0.014, 0.01, 16, 0, 0.02, 0.042, makeMat('#ece9e2', 0.45), false, false);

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
      pointLight = new THREE.PointLight('#ffd299', 0, 4.2, 1.8);
      pointLight.position.set(0, 0.32, 0.14);
      g.add(pointLight);
      break;
    }

    case 'monitor_bar': {
      // Mijia ScreenBar 1S: matte-black anodized cylinder + angled underside LED lens + rear saddle counterweight clamp
      const barMat = makeMat('#1d1f23', 0.36, 0.45);
      const clampMat = makeMat('#24272c', 0.48, 0.28);
      const glowMat = makeMat('#fff5e0', 0.2, 0, {
        emissive: new THREE.Color('#ffda9e'),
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

      pointLight = new THREE.PointLight('#ffdfad', 0, 4.0, 1.8);
      pointLight.position.set(0, -0.06, 0.16);
      g.add(pointLight);
      break;
    }

    case 'ambient_lamp': {
      // Mijia Bedside Lamp 2 (Ø140×200mm): recessed satin-white base + seamless frosted translucent opal capsule + front touch groove
      const baseCollarMat = makeMat('#e8e5de', 0.52, 0.04);
      const capsuleMat = new THREE.MeshStandardMaterial({
        color: '#f7f4ee',
        roughness: 0.28,
        metalness: 0.02,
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
      addRoundedBox(g, 0.018, 0.072, 0.008, 0.007, 0, 0.072, 0.068, makeMat('#dcd9d1', 0.45), {
        bevel: 0.002,
        cast: false,
      });
      addBox(g, 0.004, 0.042, 0.004, 0, 0.078, 0.072, makeMat('#a7a49c', 0.5), false, false);
      addCyl(g, 0.0035, 0.0035, 0.004, 10, 0, 0.046, 0.072, makeMat('#8d8a82', 0.4), false, false).rotation.x =
        Math.PI / 2;

      addContactShadow(g, 0.18, 0.18, 0.2, 0, 0, 0.002);
      pointLight = new THREE.PointLight(baseColor, 0, 5.2, 1.7);
      pointLight.position.set(0, 0.24, 0);
      g.add(pointLight);
      break;
    }

    case 'ceiling_light': {
      const shadeMat = makeMat('#f4efe6', 0.35, 0.02, {
        emissive: baseColor.clone(),
        emissiveIntensity: 0,
      });
      emissiveMaterials.push(shadeMat);
      addCyl(g, 0.18, 0.18, 0.04, 22, 0, 0, 0, shadeMat, false, false);
      pointLight = new THREE.PointLight(baseColor, 0, 5.2, 1.7);
      pointLight.position.set(0, -0.1, 0);
      g.add(pointLight);
      break;
    }

    case 'ac': {
      const bodyMat = makeMat('#f4f3ef', 0.42, 0.06);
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
      const bodyMat = makeMat('#f4f3ef', 0.45, 0.05);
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
      // Xiaomi Smart Dehumidifier 13L (Ø290×520mm)
      const bodyMat = makeMat('#f5f4f0', 0.42, 0.05);
      const darkRimMat = makeMat('#2a2e34', 0.65, 0.1);
      const seamMat = makeMat('#d2d5da', 0.5);
      const gaugeMat = new THREE.MeshStandardMaterial({
        color: '#9db4c4',
        roughness: 0.18,
        metalness: 0.05,
        transparent: true,
        opacity: 0.72,
      });
      indicatorMat = makeMat('#7f8a90', 0.28, 0.1, {
        emissive: new THREE.Color('#5fb8d9'),
        emissiveIntensity: 0,
      });
      emissiveMaterials.push(indicatorMat);

      addCyl(g, 0.122, 0.122, 0.014, 18, 0, 0.007, 0, darkRimMat, false, false);
      addCyl(g, 0.145, 0.145, 0.506, 26, 0, 0.265, 0, bodyMat, true, true);
      addCyl(g, 0.138, 0.145, 0.012, 26, 0, 0.522, 0, bodyMat, false, false);

      const exhaustRing = new THREE.Mesh(new THREE.RingGeometry(0.088, 0.128, 26), darkRimMat);
      exhaustRing.rotation.x = -Math.PI / 2;
      exhaustRing.position.set(0, 0.529, 0);
      g.add(exhaustRing);
      addCyl(g, 0.086, 0.086, 0.004, 22, 0, 0.528, 0, bodyMat, false, false);
      const arc = new THREE.Mesh(new THREE.TorusGeometry(0.068, 0.005, 8, 20, Math.PI * 0.75), indicatorMat);
      arc.rotation.x = Math.PI / 2;
      arc.rotation.z = -Math.PI * 0.88;
      arc.position.set(0, 0.531, 0);
      g.add(arc);

      const seam = new THREE.Mesh(new THREE.TorusGeometry(0.1455, 0.0022, 6, 26), seamMat);
      seam.rotation.x = Math.PI / 2;
      seam.position.set(0, 0.24, 0);
      g.add(seam);

      addBox(g, 0.018, 0.135, 0.008, 0, 0.145, 0.143, darkRimMat, false, false);
      addBox(g, 0.013, 0.125, 0.006, 0, 0.145, 0.146, gaugeMat, false, false);

      addContactShadow(g, 0.36, 0.36, 0.28);
      break;
    }

    case 'fan': {
      // Mijia DC Pedestal Fan
      const whiteMat = makeMat('#f3f2ee', 0.42, 0.08);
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

      spinGroup = new THREE.Group();
      spinGroup.position.set(0, headY, guardZ);
      const hub = addCyl(spinGroup, 0.032, 0.032, 0.022, 14, 0, 0, 0, whiteMat, false, false);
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
        spinGroup.add(holder);
      }
      g.add(spinGroup);

      addContactShadow(g, 0.38, 0.38, 0.24);
      break;
    }

    case 'diffuser': {
      // Mijia Smart Fragrance Diffuser (mist puffs are non-raycasted decorative effects!)
      const bodyMat = makeMat('#ece9e2', 0.52, 0.04);
      indicatorMat = makeMat('#f7d8b5', 0.25, 0, {
        emissive: new THREE.Color('#ffb56b'),
        emissiveIntensity: 0,
      });
      emissiveMaterials.push(indicatorMat);

      addCyl(g, 0.044, 0.046, 0.072, 20, 0, 0.036, 0, bodyMat);
      const halo = new THREE.Mesh(new THREE.TorusGeometry(0.044, 0.0045, 8, 22), indicatorMat);
      halo.rotation.x = Math.PI / 2;
      halo.position.set(0, 0.074, 0);
      g.add(halo);
      addCyl(g, 0.042, 0.044, 0.092, 20, 0, 0.122, 0, bodyMat);
      addCyl(g, 0.008, 0.008, 0.004, 12, 0, 0.169, 0, makeMat('#2b2f35', 0.5), false, false);

      addContactShadow(g, 0.12, 0.12, 0.18, 0, 0, 0.002);

      mistGroup = new THREE.Group();
      const mistMat = new THREE.MeshBasicMaterial({
        color: '#ffffff',
        transparent: true,
        opacity: 0.45,
        depthWrite: false,
      });
      for (let i = 0; i < 3; i++) {
        const puff = new THREE.Mesh(new THREE.SphereGeometry(0.022 + i * 0.007, 8, 8), mistMat);
        puff.position.set((i - 1) * 0.014, 0.19 + i * 0.075, 0);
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
      const whiteCaseMat = makeMat('#f4f3ef', 0.34, 0.12);
      const monTex = getMonitorTextures();

      screenMat = makeMat('#26324d', 0.2, 0.08, {
        map: monTex.main,
        emissiveMap: monTex.main,
        emissive: new THREE.Color('#8cb8ff'),
        emissiveIntensity: 0,
      });
      const sideScreenMat = makeMat('#3a3e4d', 0.2, 0.08, {
        map: monTex.side,
        emissiveMap: monTex.side,
        emissive: new THREE.Color('#ffd6e8'),
        emissiveIntensity: 0,
      });
      emissiveMaterials.push(screenMat, sideScreenMat);

      // 1. Center LG 27" 4K monitor + flipped silver curved arc stand connected solidly to rear column
      const mainX = -0.05;
      const mainZ = -0.09;
      const colZ = -0.15;
      const arcStand = new THREE.Mesh(new THREE.TorusGeometry(0.14, 0.01, 8, 22, Math.PI), standMat);
      arcStand.rotation.x = -Math.PI / 2; // Apex at -Z (z = -0.15, joining column); horns sweep forward to z = -0.01 behind keyboard!
      arcStand.position.set(mainX, 0.01, -0.01);
      g.add(arcStand);
      // Solid column + VESA neck bridging column cleanly into monitor back
      addCyl(g, 0.018, 0.019, 0.33, 12, mainX, 0.175, colZ, standMat);
      addBox(g, 0.06, 0.06, 0.055, mainX, 0.33, (colZ + mainZ) / 2, frameMat, false, false);
      addBox(g, 0.58, 0.36, 0.026, mainX, 0.34, mainZ, frameMat, true, true);
      addBox(g, 0.548, 0.326, 0.01, mainX, 0.34, mainZ + 0.015, screenMat, false, false);

      // 2. Left angled secondary monitor + articulated matte-black monitor arm anchored to rear desk edge
      const leftMon = new THREE.Group();
      const leftX = -0.54;
      const leftY = 0.34;
      const leftZ = -0.02;
      leftMon.position.set(leftX, leftY, leftZ);
      leftMon.rotation.y = 0.26;
      addBox(leftMon, 0.46, 0.295, 0.024, 0, 0, 0, frameMat, true, true);
      addBox(leftMon, 0.428, 0.262, 0.01, 0, 0, 0.014, sideScreenMat, false, false);
      // VESA mount hub behind left monitor
      addBox(leftMon, 0.075, 0.075, 0.022, 0, 0, -0.02, armMat, false, false);
      g.add(leftMon);

      // Monitor arm desk clamp + vertical pole + connecting arm beam into left monitor VESA hub (zero float!)
      const clampX = -0.44;
      const clampZ = -0.32;
      addRoundedBox(g, 0.065, 0.028, 0.065, 0.008, clampX, 0.014, clampZ, armMat);
      addCyl(g, 0.015, 0.016, 0.34, 10, clampX, 0.18, clampZ, armMat);
      const armStart = new THREE.Vector3(clampX, 0.33, clampZ);
      const armEnd = new THREE.Vector3(leftX - 0.01, leftY, leftZ - 0.032);
      const armVec = armEnd.clone().sub(armStart);
      const armBeam = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.013, armVec.length(), 8), armMat);
      armBeam.position.copy(armStart).addScaledVector(armVec, 0.5);
      armBeam.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), armVec.clone().normalize());
      armBeam.castShadow = false;
      g.add(armBeam);

      // 3. iPad Pro resting angled on dark folio stand under left/center monitor
      const ipad = new THREE.Group();
      ipad.position.set(-0.34, 0.08, 0.11);
      ipad.rotation.set(-0.42, 0.15, 0);
      addRoundedBox(ipad, 0.22, 0.16, 0.012, 0.01, 0, 0, 0, frameMat, { bevel: 0.002 });
      addBox(
        ipad,
        0.2,
        0.14,
        0.006,
        0,
        0,
        0.006,
        makeMat('#7fb4e8', 0.24, 0.05, { emissive: new THREE.Color('#6ca8e6'), emissiveIntensity: 0.45 }),
        false,
        false,
      );
      g.add(ipad);

      // 4. Filco full-size keyboard + MX Master mouse + white Xbox controller + black ScreenBar rotary puck
      addBox(g, 0.38, 0.018, 0.12, -0.04, 0.009, 0.13, makeMat('#22252b', 0.72));
      addBox(g, 0.35, 0.008, 0.095, -0.04, 0.021, 0.13, makeMat('#3a3e47', 0.8), false, false);
      addRoundedBox(g, 0.068, 0.032, 0.105, 0.024, 0.24, 0.016, 0.2, makeMat('#2c3037', 0.58));
      addRoundedBox(g, 0.13, 0.024, 0.08, 0.022, -0.08, 0.012, 0.27, makeMat('#f4f2ec', 0.48));
      addCyl(g, 0.024, 0.026, 0.022, 16, 0.4, 0.011, 0.115, makeMat('#1d1f23', 0.35, 0.28), false, false);

      // 5. Horizontal "海景房" white PC case (0.42 W × 0.42 H × 0.24 D) shifted cleanly right (+0.54) so there is a
      // clear ~9cm gap between the LG 27" monitor (+0.24) and the frameless 90° glass corner (+0.33)!
      const cx = 0.54;
      const cz = -0.19;
      const cw = 0.42;
      const ch = 0.42;
      const cd = 0.24;
      const shroudH = 0.08;
      const topT = 0.018;
      const wallT = 0.02;
      const x0 = cx - cw / 2; // open glass side (-X)
      const x1 = cx + cw / 2; // solid exhaust wall (+X)
      const z0 = cz - cd / 2; // solid rear wall (-Z)
      const z1 = cz + cd / 2; // open glass front (+Z)
      const glassBottom = shroudH;
      const glassTop = ch - topT;
      const glassH = glassTop - glassBottom;
      const glassMidY = (glassBottom + glassTop) / 2;

      // Solid opaque white chassis
      addBox(g, cw, shroudH, cd, cx, shroudH / 2, cz, whiteCaseMat, true, true);
      addBox(g, cw, topT, cd, cx, ch - topT / 2, cz, whiteCaseMat, true, true);
      addBox(g, cw, ch, wallT, cx, ch / 2, z0 + wallT / 2, whiteCaseMat, true, true);
      addBox(g, wallT, ch, cd, x1 - wallT / 2, ch / 2, cz, whiteCaseMat, false, true);
      // PSU shroud vent slot + front IO dots on the shroud
      addBox(g, cw * 0.5, 0.006, 0.002, cx + 0.04, shroudH * 0.5, z1 + 0.001, makeMat('#c9ccd1', 0.5), false, false);

      // Purple-lit interior: emissive violet backplane (glows with PC power) + white GPU + AIO + exhaust fan
      indicatorMat = makeMat('#8d6be0', 0.25, 0.1, {
        emissive: new THREE.Color('#a46eff'),
        emissiveIntensity: 0,
      });
      const backplaneMat = makeMat('#2a2340', 0.62, 0.05, {
        emissive: new THREE.Color('#5b3fa8'),
        emissiveIntensity: 0,
      });
      emissiveMaterials.push(indicatorMat, backplaneMat);
      addBox(g, cw - wallT - 0.03, glassH - 0.02, 0.008, cx - wallT / 2, glassMidY, z0 + wallT + 0.004, backplaneMat, false, false);

      // Horizontal white MSI GeForce RTX GPU slab across the panoramic window
      addRoundedBox(g, 0.27, 0.038, 0.115, 0.008, cx - 0.05, 0.2, cz + 0.005, makeMat('#f3f2ee', 0.36, 0.16), {
        cast: false,
      });
      addBox(g, 0.12, 0.01, 0.003, cx - 0.01, 0.2, cz + 0.064, makeMat('#2e3138', 0.45), false, false);

      // AIO pump ring on rear wall + violet exhaust fan on the inner face of the right (+X) wall
      const aioRing = new THREE.Mesh(new THREE.TorusGeometry(0.03, 0.008, 8, 20), indicatorMat);
      aioRing.position.set(cx - 0.07, 0.3, z0 + wallT + 0.014);
      g.add(aioRing);
      const fanX = x1 - wallT - 0.012;
      const rgbFan = new THREE.Mesh(new THREE.TorusGeometry(0.05, 0.011, 8, 22), indicatorMat);
      rgbFan.rotation.y = Math.PI / 2;
      rgbFan.position.set(fanX, 0.27, cz - 0.01);
      g.add(rgbFan);
      const fanHub = addCyl(g, 0.02, 0.02, 0.01, 12, fanX + 0.004, 0.27, cz - 0.01, makeMat('#1f1d26', 0.6), false, false);
      fanHub.rotation.z = Math.PI / 2;
      // Violet LED strip under the top panel
      addBox(g, cw - 0.06, 0.006, 0.012, cx - 0.01, glassTop - 0.006, cz + 0.02, indicatorMat, false, false);

      // 2 anime figures inside (one seated on the GPU, one standing on the shroud) + bunny figure on top
      addCyl(g, 0.013, 0.02, 0.065, 8, cx - 0.105, 0.2515, cz + 0.02, makeMat('#f2e8f6', 0.65), false, false);
      addCyl(g, 0.014, 0.014, 0.024, 8, cx - 0.105, 0.296, cz + 0.02, makeMat('#d97c8a', 0.68), false, false);
      addCyl(g, 0.015, 0.026, 0.13, 8, cx + 0.13, shroudH + 0.065, cz + 0.03, makeMat('#5c5280', 0.64), false, false);
      addCyl(g, 0.017, 0.017, 0.028, 8, cx + 0.13, shroudH + 0.144, cz + 0.03, makeMat('#dfd4f4', 0.68), false, false);
      addCyl(g, 0.014, 0.026, 0.088, 8, cx - 0.16, ch + 0.044, cz + 0.02, makeMat('#24222a', 0.62), false, false);
      addCyl(g, 0.016, 0.016, 0.026, 8, cx - 0.16, ch + 0.102, cz + 0.02, makeMat('#c84448', 0.6), false, false);
      addBox(g, 0.005, 0.024, 0.005, cx - 0.167, ch + 0.124, cz + 0.02, makeMat('#24222a', 0.6), false, false);
      addBox(g, 0.005, 0.024, 0.005, cx - 0.153, ch + 0.124, cz + 0.02, makeMat('#24222a', 0.6), false, false);

      // Frameless tinted tempered glass: front (+Z) and left (-X) panes meet edge-to-edge at the corner
      const pcGlassMat = new THREE.MeshStandardMaterial({
        color: '#e4dcff',
        roughness: 0.08,
        metalness: 0.1,
        transparent: true,
        opacity: 0.22,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      const glassT = 0.004;
      const frontW = x1 - wallT - x0;
      addBox(g, frontW, glassH, glassT, x0 + frontW / 2, glassMidY, z1 - glassT / 2, pcGlassMat, false, false);
      const sideD = z1 - (z0 + wallT);
      addBox(g, glassT, glassH, sideD, x0 + glassT / 2, glassMidY, z0 + wallT + sideD / 2, pcGlassMat, false, false);

      // Crisp glass-edge highlight lines (no pillar) + diagonal reflection sheen so the glass reads clearly
      const edgeMat = new THREE.MeshBasicMaterial({
        color: '#ffffff',
        transparent: true,
        opacity: 0.75,
        depthWrite: false,
      });
      const e = 0.003;
      addBox(g, frontW, e, e, x0 + frontW / 2, glassTop - e / 2, z1, edgeMat, false, false);
      addBox(g, frontW, e, e, x0 + frontW / 2, glassBottom + e / 2, z1, edgeMat, false, false);
      addBox(g, e, e, sideD, x0, glassTop - e / 2, z0 + wallT + sideD / 2, edgeMat, false, false);
      addBox(g, e, e, sideD, x0, glassBottom + e / 2, z0 + wallT + sideD / 2, edgeMat, false, false);
      addBox(g, e, glassH, e, x0, glassMidY, z1, edgeMat, false, false); // frameless glass corner seam

      const sheenMat = new THREE.MeshBasicMaterial({
        color: '#ffffff',
        transparent: true,
        opacity: 0.13,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      for (const [sx, sw] of [
        [cx - 0.1, 0.03],
        [cx - 0.05, 0.012],
      ] as const) {
        const sheen = new THREE.Mesh(new THREE.PlaneGeometry(sw, glassH * 0.82), sheenMat);
        sheen.position.set(sx, glassMidY, z1 + 0.0015);
        sheen.rotation.z = -0.42;
        sheen.userData.isHitProxy = true;
        sheen.raycast = () => {};
        g.add(sheen);
      }
      const sideSheen = new THREE.Mesh(new THREE.PlaneGeometry(0.02, glassH * 0.78), sheenMat);
      sideSheen.rotation.set(0, -Math.PI / 2, 0.42);
      sideSheen.position.set(x0 - 0.0015, glassMidY, cz + 0.02);
      sideSheen.userData.isHitProxy = true;
      sideSheen.raycast = () => {};
      g.add(sideSheen);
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
      // HomePod mini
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
      addContactShadow(g, 0.15, 0.15, 0.18, 0, 0, 0.002);
      break;
    }

    case 'vacuum': {
      // Mijia Robot Vacuum 5 (Ø350×82mm)
      const bodyMat = makeMat('#f5f4f0', 0.42, 0.06);
      const bumperMat = makeMat('#24282e', 0.48, 0.16);
      const turretMat = makeMat('#e5e3dc', 0.38, 0.1);
      indicatorMat = makeMat('#69a870', 0.3, 0.1, {
        emissive: new THREE.Color('#5eb86c'),
        emissiveIntensity: 0.25,
      });
      emissiveMaterials.push(indicatorMat);

      addCyl(g, 0.175, 0.175, 0.076, 26, 0, 0.042, 0, bodyMat, true, true);
      const bumper = new THREE.Mesh(
        new THREE.CylinderGeometry(0.177, 0.177, 0.034, 20, 1, true, -Math.PI / 2, Math.PI),
        bumperMat,
      );
      bumper.position.set(0, 0.036, 0);
      g.add(bumper);
      addBox(g, 0.064, 0.022, 0.012, 0, 0.04, 0.174, makeMat('#111317', 0.18, 0.25), false, false);

      addCyl(g, 0.046, 0.048, 0.02, 18, 0, 0.09, -0.025, turretMat);
      addCyl(g, 0.044, 0.044, 0.008, 18, 0, 0.086, -0.025, makeMat('#23262b', 0.3), false, false);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.052, 0.005, 8, 22), indicatorMat);
      ring.rotation.x = Math.PI / 2;
      ring.position.set(0, 0.081, -0.025);
      g.add(ring);

      addContactShadow(g, 0.4, 0.4, 0.28);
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
  mergeGroupByMaterial(g, [spinGroup, mistGroup, airflowGroup], emissiveMaterials);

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
    screenMat,
    indicatorMat,
    baseColor,
  };
}
