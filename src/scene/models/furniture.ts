import * as THREE from 'three';
import type { DoorPosterConfig, FurnitureConfig } from '../../types';
import {
  getAirFryerWindowTexture,
  getAnkerDisplayTexture,
  getBeddingTexture,
  getBlahajTexture,
  getChairMeshTexture,
  getDakimakuraTexture,
  getKeyboardTexture,
  getPerforatedSteelTexture,
  getPerforatedVentTexture,
  getPosterTexture,
  getScaleGlassTexture,
  getWoodCabinetTexture,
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

export interface FurnitureBuildOptions {
  /** Skip generic built-in double pillows when custom pillows/plushies rest on top of the bed */
  hasCustomBedding?: boolean;
  /** Invoked when an asynchronous custom image texture (poster/dakimakura) finishes loading */
  onAssetLoad?: () => void;
}

/**
 * Sculpted 3D IKEA BLÅHAJ 100cm plush shark (snout -Z, tail +Z, resting cleanly on y=0).
 * Eyes & 5 gill slits per side are evaluated directly on the vertex-deformed torso surface
 * (0mm float), and overall fin-to-fin / snout-to-tail bounds are calibrated to nominal w × h × d.
 */
function buildBlahaj(
  g: THREE.Group,
  w: number,
  h: number,
  d: number,
  baseColor?: string,
  accent?: string,
): void {
  const dorsalHex = baseColor ?? '#5e7f9c';
  const bellyHex = accent ?? '#f2efe7';

  const dorsalMat = makeMat(dorsalHex, 0.92, 0.01);
  const bellyMat = makeMat(bellyHex, 0.92, 0.01);
  const bodyTex = getBlahajTexture(dorsalHex, bellyHex);
  const bodyMat = makeMat('#ffffff', 0.92, 0.01, { map: bodyTex });
  const mouthMat = makeMat('#d97c8a', 0.86, 0.01);
  const toothMat = makeMat('#f8f6f0', 0.55, 0.02);
  const eyeMat = makeMat('#1b1e23', 0.22, 0.08);
  const glintMat = makeMat('#ffffff', 0.2, 0.0);
  const gillMat = makeMat('#3b5166', 0.88, 0.01);

  const sharkGroup = new THREE.Group();

  const curveX = (t: number) => Math.sin((t + 0.25) * 2.1) * (w * 0.058);
  const widthProfile = (t: number) => {
    if (t < -0.35) {
      const k = (t + 1) / 0.65; // 0 at nose -> 1 at chest
      return 0.44 + 0.56 * Math.pow(Math.max(0, k), 0.55);
    }
    const k = (t + 0.35) / 1.35; // 0 at chest -> 1 at tail peduncle
    return 0.2 + 0.8 * Math.pow(Math.max(0, 1 - k), 1.35);
  };
  const heightProfile = (t: number) => {
    if (t < -0.35) {
      const k = (t + 1) / 0.65;
      return 0.58 + 0.42 * Math.pow(Math.max(0, k), 0.55);
    }
    const k = (t + 0.35) / 1.35;
    return 0.24 + 0.76 * Math.pow(Math.max(0, 1 - k), 1.25);
  };
  const yShiftProfile = (t: number) => {
    const snoutLift = t < -0.45 ? Math.pow((-0.45 - t) / 0.55, 1.5) * h * 0.11 : 0;
    const tailLift = t > 0.35 ? Math.pow((t - 0.35) / 0.65, 1.4) * h * 0.07 : 0;
    return snoutLift + tailLift;
  };
  const zFromT = (t: number) => t * 0.5 * (d * 0.86) - d * 0.05;

  // Exact parametric surface evaluator matching SphereGeometry(0.5) deformation
  const torsoSurface = (t: number, side: 1 | -1, alpha: number, embed = 1.0) => {
    const rho = 0.5 * Math.sqrt(Math.max(0, 1 - t * t));
    const vx = side * rho * Math.cos(alpha) * embed;
    const vy = rho * Math.sin(alpha);
    return new THREE.Vector3(
      vx * (w * 0.58) * widthProfile(t) + curveX(t),
      (vy + 0.5) * (h * 0.74) * heightProfile(t) + yShiftProfile(t),
      zFromT(t),
    );
  };

  // 1. Deformed plush torso with smooth S-curve & crisp countershading texture
  const torsoGeo = new THREE.SphereGeometry(0.5, 28, 18);
  const pos = torsoGeo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const vx = pos.getX(i);
    const vy = pos.getY(i);
    const vz = pos.getZ(i);
    const t = THREE.MathUtils.clamp(vz * 2, -1, 1);

    const nx = vx * (w * 0.58) * widthProfile(t) + curveX(t);
    const ny = (vy + 0.5) * (h * 0.74) * heightProfile(t) + yShiftProfile(t);
    const nz = zFromT(t);
    pos.setXYZ(i, nx, ny, nz);
  }
  torsoGeo.computeVertexNormals();
  const torso = new THREE.Mesh(torsoGeo, bodyMat);
  // Full 100cm bed shark casts a crisp shadow; compact 55cm mini sofa shark relies on its contact shadow
  torso.castShadow = Math.max(w, d) >= 0.7;
  torso.receiveShadow = true;
  sharkGroup.add(torso);

  // 2. Open rose-pink mouth cavity tucked tightly under overhanging snout + row of tiny white teeth
  const mouthT = -0.82;
  const mouthRho = 0.5 * Math.sqrt(Math.max(0, 1 - mouthT * mouthT));
  const mouthHalfW = mouthRho * (w * 0.58) * widthProfile(mouthT);
  const mouthGroup = new THREE.Group();
  mouthGroup.position.set(curveX(mouthT), yShiftProfile(mouthT) + h * 0.14, zFromT(mouthT));
  const mouthCavity = new THREE.Mesh(new THREE.SphereGeometry(0.5, 14, 10), mouthMat);
  mouthCavity.scale.set(mouthHalfW * 1.55, h * 0.14, d * 0.11);
  mouthCavity.rotation.x = 0.22;
  mouthGroup.add(mouthCavity);

  const toothCount = 7;
  for (let i = 0; i < toothCount; i++) {
    const frac = (i / (toothCount - 1)) * 2 - 1;
    const angle = frac * 1.15;
    const tooth = new THREE.Mesh(
      new THREE.ConeGeometry(Math.max(0.0055, w * 0.017), Math.max(0.013, h * 0.07), 3),
      toothMat,
    );
    tooth.rotation.x = Math.PI;
    tooth.position.set(
      Math.sin(angle) * mouthHalfW * 0.72,
      h * 0.048,
      -Math.cos(angle) * d * 0.046 - d * 0.004,
    );
    mouthGroup.add(tooth);
  }
  sharkGroup.add(mouthGroup);

  // Snap surface accessories directly onto the actual tessellated torso triangles (0.0mm gap!)
  const snapRay = new THREE.Raycaster();
  torso.updateMatrixWorld(true);
  const snapToTorso = (t: number, side: 1 | -1, alpha: number, inset = 0.001): THREE.Vector3 => {
    const approx = torsoSurface(t, side, alpha, 1.0);
    snapRay.set(new THREE.Vector3(approx.x + side * 0.5, approx.y, approx.z), new THREE.Vector3(-side, 0, 0));
    const hits = snapRay.intersectObject(torso, false);
    if (hits.length > 0) {
      const p = hits[0].point.clone();
      p.x -= side * inset;
      return p;
    }
    return torsoSurface(t, side, alpha, 0.94);
  };

  // 3. Cute glossy side eyes seated directly onto the deformed cheek surface (0mm float!)
  const eyeT = -0.68;
  const eyeAlpha = 0.24;
  const eyeR = Math.max(0.012, h * 0.06);
  for (const side of [-1, 1] as const) {
    const pSurf = snapToTorso(eyeT, side, eyeAlpha, eyeR * 0.22);
    const eye = new THREE.Mesh(new THREE.SphereGeometry(eyeR, 10, 8), eyeMat);
    eye.scale.set(0.62, 1, 1);
    eye.position.copy(pSurf);
    sharkGroup.add(eye);

    const glint = new THREE.Mesh(new THREE.SphereGeometry(eyeR * 0.36, 6, 6), glintMat);
    glint.position.set(pSurf.x + side * eyeR * 0.52, pSurf.y + eyeR * 0.32, pSurf.z - eyeR * 0.28);
    sharkGroup.add(glint);
  }

  // 4. 5 diagonal gill slits per side hugging the actual tessellated flank triangles (0mm float!)
  const gillThick = Math.max(0.0045, Math.min(0.008, d * 0.008));
  for (let gi = 0; gi < 5; gi++) {
    const gt = -0.46 + gi * 0.055;
    for (const side of [-1, 1] as const) {
      const pCurr = snapToTorso(gt, side, 0.04, 0.0015);
      const pPrev = snapToTorso(gt - 0.02, side, 0.04, 0.0015);
      const pNext = snapToTorso(gt + 0.02, side, 0.04, 0.0015);
      const slopeY = Math.atan2(pNext.x - pPrev.x, pNext.z - pPrev.z);

      const gill = addBox(
        sharkGroup,
        gillThick,
        Math.max(0.016, h * 0.145),
        gillThick * 0.9,
        pCurr.x,
        pCurr.y,
        pCurr.z,
        gillMat,
        false,
        false,
      );
      gill.rotation.order = 'YXZ';
      gill.rotation.y = slopeY;
      gill.rotation.x = 0.24;
      gill.rotation.z = side * -0.1;
    }
  }

  // 5. Swept-back floppy dorsal fin (beveled ExtrudeGeometry leaning gently sideways)
  const dorsalShape = new THREE.Shape();
  dorsalShape.moveTo(0, 0);
  dorsalShape.quadraticCurveTo(d * 0.05, h * 0.26, d * 0.15, h * 0.38);
  dorsalShape.quadraticCurveTo(d * 0.11, h * 0.17, d * 0.17, 0);
  dorsalShape.closePath();
  const finScale = THREE.MathUtils.clamp(d, 0.45, 1.2);
  const dorsalThick = 0.016 * finScale;
  const dorsalGeo = new THREE.ExtrudeGeometry(dorsalShape, {
    depth: dorsalThick,
    bevelEnabled: true,
    bevelThickness: 0.005 * finScale,
    bevelSize: 0.004 * finScale,
    bevelSegments: 2,
    curveSegments: 3,
  });
  dorsalGeo.translate(0, 0, -dorsalThick / 2);
  dorsalGeo.rotateY(-Math.PI / 2);
  const dorsalFin = new THREE.Mesh(dorsalGeo, dorsalMat);
  const dorsalT = -0.12;
  dorsalFin.position.set(curveX(dorsalT), h * 0.62, zFromT(dorsalT) - d * 0.05);
  dorsalFin.rotation.z = 0.15;
  dorsalFin.castShadow = false;
  dorsalFin.receiveShadow = true;
  sharkGroup.add(dorsalFin);

  // 6. Pair of wide swept pectoral fins (distinct positive-winding left/right geometry)
  const makeSideFinGeo = (side: 1 | -1, len: number, chord: number, thick = 0.015) => {
    const s = new THREE.Shape();
    if (side === 1) {
      s.moveTo(0, -chord * 0.45);
      s.quadraticCurveTo(len * 0.65, -chord * 0.22, len, chord * 0.35);
      s.quadraticCurveTo(len * 0.45, chord * 0.52, 0, chord * 0.36);
    } else {
      s.moveTo(0, chord * 0.36);
      s.quadraticCurveTo(-len * 0.45, chord * 0.52, -len, chord * 0.35);
      s.quadraticCurveTo(-len * 0.65, -chord * 0.22, 0, -chord * 0.45);
    }
    s.closePath();
    const geo = new THREE.ExtrudeGeometry(s, {
      depth: thick,
      bevelEnabled: true,
      bevelThickness: 0.004,
      bevelSize: 0.004,
      bevelSegments: 2,
      curveSegments: 3,
    });
    geo.rotateX(Math.PI / 2);
    return geo;
  };

  const pecT = -0.26;
  const pecLen = w * 0.3;
  const pecChord = d * 0.15;
  for (const side of [-1, 1] as const) {
    const pRoot = torsoSurface(pecT, side, -0.32, 0.85);
    const pecGeo = makeSideFinGeo(side, pecLen, pecChord, 0.015);
    const finGroup = new THREE.Group();
    const finMesh = new THREE.Mesh(pecGeo, dorsalMat);
    finMesh.castShadow = false;
    finMesh.receiveShadow = true;
    finGroup.add(finMesh);
    const underMesh = new THREE.Mesh(pecGeo, bellyMat);
    underMesh.scale.set(0.92, 0.45, 0.9);
    underMesh.position.y = -0.008;
    finGroup.add(underMesh);

    finGroup.position.set(pRoot.x, Math.max(h * 0.16, pRoot.y), pRoot.z);
    finGroup.rotation.z = side * -0.16;
    sharkGroup.add(finGroup);
  }

  // 7. Two small pelvic fins seated into rear flanks
  const pelT = 0.36;
  for (const side of [-1, 1] as const) {
    const pPel = torsoSurface(pelT, side, -0.35, 0.82);
    const pelGeo = makeSideFinGeo(side, pecLen * 0.36, pecChord * 0.42, 0.011);
    const pel = new THREE.Mesh(pelGeo, dorsalMat);
    pel.position.set(pPel.x, Math.max(h * 0.11, pPel.y), pPel.z);
    pel.rotation.z = side * -0.2;
    sharkGroup.add(pel);
  }

  // 8. Asymmetrical crescent caudal tail fin (upper lobe 1.4× longer than lower lobe)
  const tailShape = new THREE.Shape();
  tailShape.moveTo(0, -h * 0.08);
  tailShape.quadraticCurveTo(d * 0.08, h * 0.06, d * 0.16, h * 0.42);
  tailShape.quadraticCurveTo(d * 0.08, h * 0.06, d * 0.068, -h * 0.04);
  tailShape.quadraticCurveTo(d * 0.1, -h * 0.15, d * 0.115, -h * 0.25);
  tailShape.quadraticCurveTo(d * 0.04, -h * 0.15, 0, -h * 0.08);
  tailShape.closePath();
  const tailGeo = new THREE.ExtrudeGeometry(tailShape, {
    depth: 0.014,
    bevelEnabled: true,
    bevelThickness: 0.004,
    bevelSize: 0.004,
    bevelSegments: 2,
    curveSegments: 3,
  });
  tailGeo.translate(0, 0, -0.007);
  tailGeo.rotateY(-Math.PI / 2);
  const tailFin = new THREE.Mesh(tailGeo, dorsalMat);
  const tailT = 0.9;
  tailFin.position.set(curveX(tailT), h * 0.26, zFromT(tailT));
  tailFin.rotation.y = 0.16;
  tailFin.castShadow = false;
  tailFin.receiveShadow = true;
  sharkGroup.add(tailFin);

  // Calibrate complete shark bounding box cleanly to exact nominal width × height × depth
  sharkGroup.updateMatrixWorld(true);
  const rawBox = new THREE.Box3().setFromObject(sharkGroup);
  const rawSize = new THREE.Vector3();
  const rawCenter = new THREE.Vector3();
  rawBox.getSize(rawSize);
  if (rawSize.x > 0.01 && rawSize.y > 0.01 && rawSize.z > 0.01) {
    sharkGroup.scale.set(w / rawSize.x, h / rawSize.y, d / rawSize.z);
    sharkGroup.updateMatrixWorld(true);
    rawBox.setFromObject(sharkGroup);
    rawBox.getCenter(rawCenter);
    sharkGroup.position.set(-rawCenter.x, -rawBox.min.y, -rawCenter.z);
  }
  g.add(sharkGroup);

  addContactShadow(g, w * 0.86, d * 0.92, 0.2, 0, 0, 0.002);
}

/**
 * IKEA BASTBOLL (贝斯博尔) High-Back Ergonomic Gaming Chair — Blue / Mjuk Light Grey colorway:
 * Sleek modern contoured high-backrest + adjustable ergonomic headrest + breathable blue/light-grey
 * mesh & upholstered cushion seat + streamlined light-grey outer structural frame + brushed cast-aluminum 5-star base!
 */
function buildIkeaSwivelChair(
  g: THREE.Group,
  w: number,
  h: number,
  d: number,
  baseColor: string,
): void {
  const aluBaseMat = makeMat('#C4CBD2', 0.28, 0.72);
  const frameMat = makeMat('#DFE3E6', 0.46, 0.06);
  const darkMechMat = makeMat('#2F343B', 0.52, 0.22);
  const armPadMat = makeMat('#C8D0D8', 0.58, 0);
  const wheelMat = makeMat('#2F3339', 0.65, 0.08);
  const blueFabricMat = makeMat(baseColor, 0.88, 0, {
    map: getWovenMeshTexture(),
  });
  const meshBackMat = makeMat(baseColor, 0.84, 0, {
    map: getChairMeshTexture(),
    transparent: true,
    opacity: 0.92,
  });

  const totalH = Math.max(h, 1.08);
  const seatY = totalH * 0.43;

  // 1. Brushed cast-aluminum 5-star caster base + matte-black hydraulic gas piston
  const casterR = 0.025;
  const hubY = 0.1;
  const casterTopY = 0.064;
  const spokeRad = Math.max(w, d) * 0.42;
  const spokeDy = hubY - casterTopY;
  const spokeLen3D = Math.hypot(spokeRad, spokeDy) + 0.016;
  const spokePitch = Math.atan2(spokeDy, spokeRad);

  addCyl(g, 0.038, 0.044, 0.056, 14, 0, hubY, 0, aluBaseMat);
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2 + Math.PI / 5;
    const arm = new THREE.Group();
    arm.rotation.y = a;
    const spoke = addBox(
      arm,
      0.03,
      0.022,
      spokeLen3D,
      0,
      (hubY + casterTopY) / 2,
      spokeRad * 0.5,
      aluBaseMat,
    );
    spoke.rotation.x = spokePitch;
    addCyl(arm, 0.016, 0.016, 0.018, 8, 0, casterTopY, spokeRad, aluBaseMat, false, false);
    addCyl(arm, 0.009, 0.009, casterTopY - casterR, 8, 0, (casterTopY + casterR) / 2, spokeRad, darkMechMat, false, false);
    const wheel = addCyl(arm, casterR, casterR, 0.032, 10, 0, casterR, spokeRad, wheelMat);
    wheel.rotation.z = Math.PI / 2;
    g.add(arm);
  }

  const liftH = seatY - hubY - 0.036;
  addCyl(g, 0.024, 0.028, liftH, 12, 0, hubY + liftH / 2 + 0.01, 0, darkMechMat);
  addRoundedBox(g, w * 0.36, 0.048, d * 0.38, 0.02, 0, seatY - 0.044, -0.01, darkMechMat);

  // 2. Sculpted BASTBOLL padded seat cushion (light-grey under-shell + contoured soft-blue upholstered cushion)
  const seatW = w * 0.88;
  const seatD = d * 0.84;
  addRoundedBox(g, seatW, 0.034, seatD, 0.06, 0, seatY - 0.012, 0.02, frameMat, {
    bevel: 0.008,
    cast: true,
  });
  addRoundedBox(g, seatW - 0.02, 0.064, seatD - 0.02, 0.055, 0, seatY + 0.024, 0.02, blueFabricMat, {
    bevel: 0.016,
    cast: true,
  });

  // 3. Sleek architectural rear spine connecting under-seat to tall contoured gaming backrest
  const backZ = -seatD * 0.44;
  const spineLower = addBox(g, 0.072, 0.13, 0.028, 0, seatY - 0.012, backZ - 0.006, frameMat);
  spineLower.rotation.x = 0.36;
  const backH = totalH * 0.46;
  const backCenterY = seatY + 0.09 + backH / 2;

  const backGroup = new THREE.Group();
  backGroup.position.set(0, backCenterY, backZ - 0.025);
  backGroup.rotation.x = -0.11;

  const shoulderW = w * 0.78;
  const waistW = w * 0.68;
  const railT = 0.03;
  addRoundedBox(backGroup, shoulderW, railT, 0.032, 0.012, 0, backH / 2 - railT / 2, 0, frameMat);
  addRoundedBox(backGroup, waistW, railT, 0.032, 0.012, 0, -backH / 2 + railT / 2, 0, frameMat);
  const leftRib = addBox(backGroup, railT, backH - railT * 0.6, 0.03, -(shoulderW + waistW) / 4 + railT / 2, 0, 0, frameMat);
  leftRib.rotation.z = -0.06;
  const rightRib = addBox(backGroup, railT, backH - railT * 0.6, 0.03, (shoulderW + waistW) / 4 - railT / 2, 0, 0, frameMat);
  rightRib.rotation.z = 0.06;
  addBox(backGroup, 0.052, backH * 0.88, 0.024, 0, 0, -0.016, frameMat);
  addRoundedBox(backGroup, waistW * 0.82, 0.052, 0.026, 0.018, 0, -backH * 0.24, 0.008, blueFabricMat, {
    bevel: 0.006,
  });
  addBox(backGroup, waistW - railT * 1.1, backH - railT * 1.4, 0.012, 0, 0.01, 0.004, meshBackMat, true, true);
  g.add(backGroup);

  // 4. Signature BASTBOLL adjustable curved headrest perched cleanly above shoulder rail
  const headY = seatY + 0.09 + backH + 0.085;
  addBox(g, 0.044, 0.095, 0.022, 0, headY - 0.055, backZ - 0.068, frameMat);
  const headGroup = new THREE.Group();
  headGroup.position.set(0, headY, backZ - 0.052);
  headGroup.rotation.x = 0.14;
  addRoundedBox(headGroup, w * 0.48, 0.118, 0.034, 0.044, 0, 0, -0.004, frameMat, { bevel: 0.008 });
  addRoundedBox(headGroup, w * 0.44, 0.098, 0.042, 0.038, 0, 0, 0.006, blueFabricMat, { bevel: 0.01 });
  g.add(headGroup);

  // 5. Sleek multi-directional armrests (grey/aluminum stems + soft ergonomic pads)
  const armTopY = seatY + 0.205;
  for (const side of [-1, 1] as const) {
    const ax = side * (seatW * 0.54);
    addBox(g, 0.085, 0.024, 0.032, side * (seatW * 0.43), seatY - 0.02, -0.02, darkMechMat);
    addBox(g, 0.026, armTopY - seatY + 0.02, 0.036, ax, (armTopY + seatY) / 2 - 0.006, -0.02, frameMat);
    addRoundedBox(g, 0.082, 0.026, 0.25, 0.022, ax, armTopY + 0.012, 0.025, armPadMat, { bevel: 0.006 });
  }

  addContactShadow(g, w * 1.18, d * 1.18, 0.28);
}

/**
 * Split-back ergonomic mesh office chair (backrest at -Z, seat front at +Z).
 * Dark configurations (e.g. `#2b2f36`) render the tall black ergonomic mesh chair with lumbar & headrest;
 * light/pastel blue configurations (luminance > 0.45 or blue-dominant pastel like `#95bddc`) render
 * the distinct mid-back IKEA light-blue curved swivel chair silhouette!
 */
function buildErgonomicChair(
  g: THREE.Group,
  w: number,
  h: number,
  d: number,
  baseColor?: string,
  chairStyle?: 'ergonomic' | 'swivel',
): void {
  if (chairStyle === 'swivel') {
    buildIkeaSwivelChair(g, w, h, d, baseColor ?? '#A2B8C3');
    return;
  }
  const chosenHex = baseColor ?? '#2b2f36';
  if (chairStyle !== 'ergonomic') {
    const c = new THREE.Color(chosenHex);
    const lum = 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
    const isLightOrPastelBlue = lum > 0.45 || (c.b > c.r * 1.18 && c.b > 0.45);
    if (isLightOrPastelBlue) {
      buildIkeaSwivelChair(g, w, h, d, chosenHex);
      return;
    }
  }

  const meshColor = chosenHex;
  const frameMat = makeMat('#242931', 0.52, 0.15);
  const pistonMat = makeMat('#2d323b', 0.34, 0.62);
  const armPadMat = makeMat('#2e343e', 0.72, 0);
  const meshMat = makeMat(meshColor, 0.86, 0, {
    map: getChairMeshTexture(),
    transparent: true,
    opacity: 0.9,
  });

  const totalH = h < 1.0 ? h * 1.08 : h;
  const seatY = h * 0.46;

  // 1. 5-star caster base: each spoke & caster built in its own Y-rotated arm group
  // so every spoke connects solidly from the central hub directly into the caster stem (0mm gap!)
  const casterR = 0.026;
  const hubY = 0.105;
  const casterTopY = 0.068;
  const spokeRad = Math.max(w, d) * 0.42;
  const spokeDy = hubY - casterTopY;
  const spokeLen3D = Math.hypot(spokeRad, spokeDy) + 0.016;
  const spokePitch = Math.atan2(spokeDy, spokeRad);

  addCyl(g, 0.04, 0.044, 0.058, 14, 0, hubY, 0, frameMat);
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2 + Math.PI / 5;
    const arm = new THREE.Group();
    arm.rotation.y = a;

    // Sloped tapered spoke running cleanly from (0, hubY, 0) to (0, casterTopY, spokeRad)
    const spoke = addBox(
      arm,
      0.032,
      0.024,
      spokeLen3D,
      0,
      (hubY + casterTopY) / 2,
      spokeRad * 0.5,
      frameMat,
    );
    spoke.rotation.x = spokePitch;

    // Caster socket cap + vertical pin + twin wheels touching y=0
    addCyl(arm, 0.018, 0.018, 0.02, 10, 0, casterTopY, spokeRad, frameMat, false, false);
    addCyl(arm, 0.01, 0.01, casterTopY - casterR, 8, 0, (casterTopY + casterR) / 2, spokeRad, pistonMat, false, false);
    const wheel = addCyl(arm, casterR, casterR, 0.036, 12, 0, casterR, spokeRad, frameMat);
    wheel.rotation.z = Math.PI / 2;

    g.add(arm);
  }

  // 2. Pneumatic gas lift + under-seat tilt mechanism
  const liftH = seatY - hubY - 0.035;
  addCyl(g, 0.024, 0.028, liftH, 12, 0, hubY + liftH / 2 + 0.01, 0, pistonMat);
  addRoundedBox(g, w * 0.34, 0.055, d * 0.38, 0.02, 0, seatY - 0.045, -0.02, frameMat);

  // 3. Contoured ergonomic mesh seat pan (frame rim + breathable mesh + curved front waterfall edge)
  const seatW = w * 0.86;
  const seatD = d * 0.82;
  addRoundedBox(g, seatW, 0.044, seatD, 0.06, 0, seatY, 0.02, frameMat, { bevel: 0.01, cast: true });
  addRoundedBox(g, seatW - 0.06, 0.048, seatD - 0.06, 0.045, 0, seatY + 0.004, 0.02, meshMat, {
    bevel: 0.008,
  });
  const frontLip = addCyl(g, 0.022, 0.022, seatW - 0.08, 12, 0, seatY - 0.004, seatD * 0.5 + 0.01, frameMat);
  frontLip.rotation.z = Math.PI / 2;

  // 4. T-shaped adjustable armrests on left & right
  const armH = totalH * 0.63;
  for (const side of [-1, 1]) {
    const ax = side * (w * 0.46);
    addBox(g, 0.08, 0.024, 0.036, side * (w * 0.38), seatY - 0.025, -0.03, frameMat);
    addBox(g, 0.026, armH - seatY + 0.02, 0.036, ax, (armH + seatY) / 2 - 0.01, -0.03, frameMat);
    addRoundedBox(g, 0.082, 0.024, 0.25, 0.025, ax, armH + 0.012, 0.01, armPadMat, { bevel: 0.006 });
  }

  // 5. Rear structural spine connecting under-seat to lumbar, upper backrest, and headrest
  const backZ = -d * 0.4;
  const spineLower = addBox(g, 0.065, 0.14, 0.036, 0, seatY - 0.01, backZ + 0.06, frameMat);
  spineLower.rotation.x = 0.65;
  const spineH = totalH * 0.54;
  const spineMain = addBox(g, 0.052, spineH, 0.032, 0, seatY + spineH * 0.46, backZ - 0.025, frameMat);
  spineMain.rotation.x = -0.11;

  // 6. Independent curved pill-shaped lumbar pad (clear visible split gap below upper back)
  const lumbarY = totalH * 0.57;
  const lumbarGroup = new THREE.Group();
  lumbarGroup.position.set(0, lumbarY, backZ + 0.025);
  lumbarGroup.rotation.x = 0.08;
  addRoundedBox(lumbarGroup, w * 0.66, totalH * 0.145, 0.038, 0.055, 0, 0, 0, frameMat, { bevel: 0.008 });
  addRoundedBox(lumbarGroup, w * 0.58, totalH * 0.11, 0.044, 0.042, 0, 0, 0.005, meshMat, { bevel: 0.006 });
  g.add(lumbarGroup);

  // 7. Upper framed semi-sheer mesh backrest
  const upperY = totalH * 0.81;
  const upperW = w * 0.78;
  const upperH = totalH * 0.27;
  const upperGroup = new THREE.Group();
  upperGroup.position.set(0, upperY, backZ - 0.018);
  upperGroup.rotation.x = -0.12;
  const barT = 0.032;
  addRoundedBox(upperGroup, upperW, barT, 0.032, 0.012, 0, upperH / 2 - barT / 2, 0, frameMat);
  addRoundedBox(upperGroup, upperW * 0.9, barT, 0.032, 0.012, 0, -upperH / 2 + barT / 2, 0, frameMat);
  const leftBar = addBox(upperGroup, barT, upperH - barT * 0.6, 0.03, -upperW / 2 + barT / 2, 0, 0, frameMat);
  leftBar.rotation.z = 0.08;
  const rightBar = addBox(upperGroup, barT, upperH - barT * 0.6, 0.03, upperW / 2 - barT / 2, 0, 0, frameMat);
  rightBar.rotation.z = -0.08;
  addBox(upperGroup, upperW - barT * 1.6, upperH - barT * 1.4, 0.012, 0, 0, 0.004, meshMat, true, true);
  g.add(upperGroup);

  // 8. Neck bracket + curved pill-shaped mesh headrest
  const headY = totalH * 1.01;
  addBox(g, 0.038, 0.08, 0.024, 0, upperY + upperH * 0.56, backZ - 0.038, frameMat);
  const headGroup = new THREE.Group();
  headGroup.position.set(0, headY, backZ - 0.028);
  headGroup.rotation.x = 0.1;
  addRoundedBox(headGroup, w * 0.46, totalH * 0.115, 0.034, 0.042, 0, 0, 0, frameMat, { bevel: 0.007 });
  addRoundedBox(headGroup, w * 0.39, totalH * 0.082, 0.038, 0.032, 0, 0, 0.005, meshMat, { bevel: 0.005 });
  g.add(headGroup);

  addContactShadow(g, w * 1.18, d * 1.18, 0.28);
}

/** Richer Heyanpo-grade bed with white tubular metal headboard slats (frame_25.jpg) & stitched duvet folds */
function buildBed(
  g: THREE.Group,
  w: number,
  h: number,
  d: number,
  baseColor?: string,
  accent?: string,
  hasCustomBedding = false,
): void {
  // Matte-satin painted white iron frame (metalness: 0), warm linen sheets (#E7E3D8), sage/gray-green duvet (#89958F)
  const frameHex = baseColor ?? '#E9EBE7';
  const frameMat = makeMat(frameHex, 0.42, 0);
  const mattressMat = makeMat('#E7E3D8', 0.94, 0);
  const duvetTex = getBeddingTexture();
  const duvetMat = makeMat(accent ?? '#89958F', 0.95, 0, { map: duvetTex });
  const cuffMat = makeMat('#E7E3D8', 0.94, 0, { map: duvetTex });
  const pillowMat = makeMat('#E7E3D8', 0.94, 0);

  // White tubular metal headboard frame with vertical slats (matching IMG_4002.MOV frame_25.jpg!)
  const hbZ = -d / 2 + 0.032;
  const hbH = h * 1.68;
  const postR = 0.02;
  addCyl(g, postR, postR, hbH, 10, -w / 2 + 0.026, hbH / 2, hbZ, frameMat, true, true);
  addCyl(g, postR, postR, hbH, 10, w / 2 - 0.026, hbH / 2, hbZ, frameMat, true, true);
  const topRail = addCyl(g, 0.018, 0.018, w - 0.04, 10, 0, hbH - 0.018, hbZ, frameMat, true, true);
  topRail.rotation.z = Math.PI / 2;
  const midRail = addCyl(g, 0.015, 0.015, w - 0.04, 10, 0, h * 0.44, hbZ, frameMat, false, true);
  midRail.rotation.z = Math.PI / 2;
  const slatCount = Math.max(7, Math.round(w * 6.5));
  const slatH = hbH - h * 0.44 - 0.02;
  const slatY = h * 0.44 + slatH / 2;
  for (let i = 1; i < slatCount; i++) {
    const sx = -w / 2 + 0.03 + (i / slatCount) * (w - 0.06);
    addCyl(g, 0.0085, 0.0085, slatH, 8, sx, slatY, hbZ, frameMat, false, true);
  }
  addCyl(g, 0.018, 0.018, h * 0.62, 10, -w / 2 + 0.026, h * 0.31, d / 2 - 0.026, frameMat, false, true);
  addCyl(g, 0.018, 0.018, h * 0.62, 10, w / 2 - 0.026, h * 0.31, d / 2 - 0.026, frameMat, false, true);
  const footRail = addCyl(g, 0.015, 0.015, w - 0.04, 10, 0, h * 0.56, d / 2 - 0.026, frameMat, false, true);
  footRail.rotation.z = Math.PI / 2;

  // Bed platform box frame + warm linen mattress
  addRoundedBox(g, w, h * 0.28, d, 0.02, 0, h * 0.3, 0, frameMat, { bevel: 0.006, cast: true });
  addRoundedBox(g, w - 0.06, h * 0.42, d - 0.1, 0.05, 0, h * 0.62, 0.02, mattressMat, {
    bevel: 0.018,
  });

  // Organic quilted duvet draped over lower 66% with gentle ~1.5cm vertex drape folds
  const duvW = w - 0.01;
  const duvH = h * 0.16;
  const duvD = d * 0.65;
  const duvGeo = new THREE.BoxGeometry(duvW, duvH, duvD, 14, 2, 14);
  const pos = duvGeo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const vx = pos.getX(i);
    const vy = pos.getY(i);
    const vz = pos.getZ(i);
    const nx = vx / (duvW * 0.5);
    const nz = vz / (duvD * 0.5);
    if (vy > 0) {
      const fold = 0.011 * Math.sin(nx * 4.2 + nz * 2.1) + 0.005 * Math.cos(nz * 5.6 - nx * 1.8);
      const edgeX = Math.max(0, (Math.abs(nx) - 0.78) / 0.22);
      const edgeZ = Math.max(0, (Math.abs(nz) - 0.78) / 0.22);
      const edgeDroop = -0.022 * Math.max(edgeX * edgeX, edgeZ * edgeZ);
      pos.setY(i, vy + fold + edgeDroop);
    } else if (vy < 0 && (Math.abs(nx) > 0.88 || Math.abs(nz) > 0.88)) {
      pos.setY(i, vy - 0.012);
    }
  }
  duvGeo.computeVertexNormals();
  const duvetMesh = new THREE.Mesh(duvGeo, duvetMat);
  duvetMesh.position.set(0, h * 0.84, d * 0.165);
  duvetMesh.castShadow = true;
  duvetMesh.receiveShadow = true;
  g.add(duvetMesh);

  const cuff = addRoundedBox(g, w - 0.02, h * 0.075, 0.18, 0.032, 0, h * 0.905, -d * 0.115, cuffMat, {
    bevel: 0.012,
  });
  cuff.rotation.x = -0.04;
  addBox(g, w + 0.01, h * 0.22, 0.035, 0, h * 0.72, d * 0.49, duvetMat);

  // Only render generic double sleeping pillows when no custom pillows/dakimakura/BLÅHAJ occupy the bed
  if (!hasCustomBedding) {
    for (const px of [-w * 0.24, w * 0.24]) {
      const pGeo = new THREE.SphereGeometry(0.24, 16, 10);
      const p = new THREE.Mesh(pGeo, pillowMat);
      p.scale.set(Math.min(1.42, w * 0.62), 0.44, 0.88);
      p.position.set(px, h * 0.92, -d / 2 + 0.34);
      p.rotation.x = 0.2;
      p.castShadow = false;
      p.receiveShadow = true;
      g.add(p);
    }
  }

  addContactShadow(g, w * 1.12, d * 1.1, 0.3);
}

/** IKEA UTESPELARE White Gaming Desk (160×80×75cm) matched to frame_04.jpg & IMG_2653.jpg */
function buildDesk(
  g: THREE.Group,
  w: number,
  h: number,
  d: number,
  baseColor?: string,
  accent?: string,
): void {
  const topColor = baseColor ?? '#E8E9E7';
  const topMat = makeMat(topColor, 0.52, 0);
  const topLum = new THREE.Color(topColor).getHSL({ h: 0, s: 0, l: 0 }).l;
  const legHex =
    topLum > 0.8 && (!accent || accent.toLowerCase() === '#464a50')
      ? '#cfd4da'
      : (accent ?? '#3a3c40');
  const legMat = makeMat(legHex, 0.42, 0.36);
  const meshStripMat = makeMat('#d2d6dc', 0.48, 0.34, {
    map: getPerforatedSteelTexture(),
  });
  const cableNetMat = makeMat('#b8bec7', 0.82, 0.12);

  addRoundedBox(g, w, 0.028, d * 0.8, 0.014, 0, h - 0.014, d * 0.1, topMat, { bevel: 0.004, cast: true });
  addBox(g, w, 0.024, d * 0.185, 0, h - 0.012, -d * 0.408, meshStripMat);

  // Signature UTESPELARE A-frame ladder steel legs with ski rail + mid cross-rung
  const legH = h - 0.03;
  for (const lx of [-w / 2 + 0.06, w / 2 - 0.06]) {
    const fLeg = addBox(g, 0.032, legH, 0.038, lx, legH / 2, d * 0.36, legMat);
    fLeg.rotation.x = -0.14;
    const bLeg = addBox(g, 0.032, legH, 0.038, lx, legH / 2, -d * 0.36, legMat);
    bLeg.rotation.x = 0.14;
    addBox(g, 0.032, 0.026, d - 0.12, lx, 0.014, 0, legMat);
    addBox(g, 0.024, 0.024, d * 0.62, lx, h * 0.25, 0, legMat);
    addBox(g, 0.028, 0.026, d - 0.16, lx, h - 0.04, 0, legMat);
  }
  // Rear cross-brace stability bar + suspended under-desk cable net solidly bolted to frame underside
  addBox(g, w - 0.16, 0.022, 0.022, 0, h * 0.25, -d * 0.32, legMat);
  const netY = h - 0.115;
  const netZ = -d * 0.33;
  addBox(g, w * 0.74, 0.06, 0.15, 0, netY, netZ, cableNetMat);
  // 4 suspension hanger straps connecting cable net cleanly up into desk underside (zero floating!)
  for (const sx of [-w * 0.34, w * 0.34]) {
    for (const sz of [netZ - 0.065, netZ + 0.065]) {
      addBox(g, 0.016, 0.085, 0.014, sx, h - 0.068, sz, legMat, false, false);
    }
  }

  // Subtle desk props along far right-front edge (local +X, +Z) clear of horizontal PC, Apple TV, HomePod & mouse
  if (w >= 1.25) {
    const tx = w * 0.445;
    const tz = d * 0.36;
    addRoundedBox(g, 0.125, 0.062, 0.084, 0.008, tx, h + 0.031, tz, makeMat('#f5f4f0', 0.65), {
      bevel: 0.003,
    });
    addBox(g, 0.126, 0.02, 0.085, tx, h + 0.062, tz, makeMat('#3f6bb3', 0.55), false, false);
    addBox(g, 0.052, 0.01, 0.024, tx, h + 0.075, tz, makeMat('#ffffff', 0.85), false, false);

    const rx = w * 0.35;
    const rz = d * 0.35;
    addRoundedBox(g, 0.132, 0.022, 0.084, 0.01, rx, h + 0.011, rz, makeMat('#f4f4f2', 0.42), {
      bevel: 0.004,
    });
    for (const ax of [-0.052, -0.018, 0.018, 0.052]) {
      addBox(g, 0.008, 0.125, 0.008, rx + ax, h + 0.068, rz - 0.038, makeMat('#f4f4f2', 0.42), false, false);
    }
  }

  addContactShadow(g, w * 1.08, d * 1.12, 0.24);
}

/** Haier 123L Double-Door Mini Fridge (brushed titanium-silver front #AAB3BC, deeper sides #858F99) */
function buildFridge(g: THREE.Group, w: number, h: number, d: number, baseColor?: string): void {
  const bodyMat = makeMat(baseColor ?? '#AAB3BC', 0.32, 0.55);
  const sideMat = makeMat('#858F99', 0.46, 0.36);
  const recessMat = makeMat('#3a3e44', 0.65, 0.2);
  const badgeMat = makeMat('#5e6670', 0.35, 0.55);

  addBox(g, w * 0.9, 0.036, d * 0.88, 0, 0.018, -0.01, recessMat);
  addRoundedBox(g, w, h - 0.036, d * 0.92, 0.018, 0, 0.036 + (h - 0.036) / 2, -d * 0.03, sideMat, {
    bevel: 0.006,
    cast: true,
  });

  const seamY = h * 0.72;
  const seamGap = 0.016;
  const doorD = 0.048;
  const doorZ = d * 0.5 - doorD / 2;

  const topDoorH = h - seamY - seamGap / 2 - 0.008;
  const botDoorH = seamY - seamGap / 2 - 0.044;

  addBox(g, w * 0.96, seamGap + 0.01, 0.03, 0, seamY, doorZ - 0.008, recessMat, false, false);
  addRoundedBox(g, w * 0.99, topDoorH, doorD, 0.016, 0, seamY + seamGap / 2 + topDoorH / 2, doorZ, bodyMat, {
    bevel: 0.008,
  });
  addRoundedBox(g, w * 0.99, botDoorH, doorD, 0.016, 0, 0.04 + botDoorH / 2, doorZ, bodyMat, {
    bevel: 0.008,
  });
  addBox(g, w * 0.36, 0.012, 0.01, w * 0.26, seamY + 0.014, doorZ + doorD / 2 - 0.002, recessMat, false, false);
  addBox(g, w * 0.36, 0.012, 0.01, w * 0.26, seamY - 0.014, doorZ + doorD / 2 - 0.002, recessMat, false, false);
  addBox(g, 0.08, 0.014, 0.006, -w * 0.24, h * 0.91, doorZ + doorD / 2 + 0.002, badgeMat, false, false);

  addContactShadow(g, w * 1.18, d * 1.18, 0.32);
}

/** Mijia Robot Vacuum 5 Omni Base Station (tall neutral-white #E1E6E8 tower + dark lower bay + ribbed ramp) */
function buildVacuumDock(g: THREE.Group, w: number, h: number, d: number, baseColor?: string): void {
  const whiteMat = makeMat(baseColor ?? '#E1E6E8', 0.36, 0);
  const seamMat = makeMat('#cfd2d6', 0.55, 0.08);
  const bayMat = makeMat('#23262b', 0.68, 0.12);
  const rampMat = makeMat('#dad8d2', 0.58, 0.05);
  const ribMat = makeMat('#bebcb5', 0.65, 0.05);
  const ledMat = makeMat('#78d48c', 0.25, 0.05, {
    emissive: new THREE.Color('#66cc7c'),
    emissiveIntensity: 0.6,
  });

  const towerD = d * 0.58;
  const towerZ = -d * 0.21;
  addRoundedBox(g, w, h, towerD, Math.min(0.045, w * 0.12), 0, h / 2, towerZ, whiteMat, {
    bevel: 0.01,
    cast: true,
  });
  addBox(g, w * 0.94, 0.004, towerD * 0.94, 0, h - 0.032, towerZ, seamMat, false, false);
  addBox(g, w * 0.62, h * 0.36, 0.006, 0, h * 0.56, towerZ + towerD / 2 + 0.001, seamMat, false, false);
  addRoundedBox(g, w * 0.59, h * 0.34, 0.01, 0.02, 0, h * 0.56, towerZ + towerD / 2 + 0.003, whiteMat, {
    bevel: 0.003,
    cast: false,
  });
  addBox(g, 0.028, 0.006, 0.006, 0, h - 0.016, towerZ + towerD / 2 + 0.002, ledMat, false, false);

  const bayH = h * 0.26;
  addRoundedBox(g, w * 0.84, bayH, 0.04, 0.025, 0, bayH / 2 + 0.015, towerZ + towerD / 2 - 0.008, bayMat, {
    bevel: 0.005,
    cast: false,
  });

  const rampD = d * 0.44;
  const rampZ = towerZ + towerD / 2 + rampD / 2 - 0.02;
  addRoundedBox(g, w * 0.92, 0.024, rampD, 0.028, 0, 0.012, rampZ, rampMat, { bevel: 0.004 });
  for (let i = 0; i < 5; i++) {
    const rz = rampZ - rampD * 0.32 + i * (rampD * 0.16);
    addBox(g, w * 0.72, 0.004, 0.009, 0, 0.025, rz, ribMat, false, false);
  }

  addContactShadow(g, w * 1.16, d * 1.14, 0.28);
}

/**
 * Warm oak kitchen counter matched to IMG_4002.MOV frame_14.jpg:
 * vertical-grain warm oak lower cabinet doors (#BD9164), satin white stone countertop (#E9E6DE) built as
 * 4-piece perimeter surround around a genuine 14cm recessed stainless-steel sink basin (#A3ABB2, R:0.28, M:0.88),
 * curved gooseneck faucet, yellow dish-soap bottle, wall mirror + slim top light bar above sink,
 * white electric kettle, mint-green mini pot (#BFE0C8), translucent 5L water jug, Philips air fryer, and charcoal hood.
 */
function buildKitchenCounter(
  g: THREE.Group,
  w: number,
  h: number,
  d: number,
  baseColor?: string,
): void {
  const oakCabMat = makeMat(baseColor ?? '#BD9164', 0.64, 0, { map: getWoodCabinetTexture() });
  const oakSeamMat = makeMat('#8B6642', 0.72, 0);
  const topMat = makeMat('#E9E6DE', 0.38, 0);
  const sinkMat = makeMat('#A3ABB2', 0.28, 0.88);
  const drainMat = makeMat('#3b4046', 0.42, 0.65);
  const hoodMat = makeMat('#222529', 0.44, 0.25);
  const ductMat = makeMat('#B5BCC2', 0.32, 0.72);

  const topT = 0.042;
  const sinkX = -w * 0.28;
  const sinkZ = 0.025;
  const sinkW = Math.min(0.46, w * 0.3);
  const sinkD = Math.min(0.38, d * 0.58);
  const sinkDepth = 0.14;
  const sx0 = sinkX - sinkW / 2;
  const sx1 = sinkX + sinkW / 2;
  const sz0 = sinkZ - sinkD / 2;
  const sz1 = sinkZ + sinkD / 2;

  // Recessed dark toe-kick + warm vertical-grain oak cabinetry split cleanly below & around the 14cm recessed sink well
  addBox(g, w * 0.96, 0.07, d * 0.88, 0, 0.035, -d * 0.04, makeMat('#4A423A', 0.86, 0));
  const belowSinkH = Math.max(0.2, h - sinkDepth - 0.08);
  addBox(g, w, belowSinkH, d, 0, 0.07 + belowSinkH / 2, 0, oakCabMat, true, true);

  // Upper cabinet aprons around the recessed sink cavity so cabinet front stays seamless while sink well stays hollow!
  const upperBandBot = 0.07 + belowSinkH;
  const upperBandTop = h - topT;
  const upperBandH = Math.max(0.02, upperBandTop - upperBandBot);
  const upperBandY = upperBandBot + upperBandH / 2;
  const leftCabW = sx0 - -w / 2;
  if (leftCabW > 0.01) {
    addBox(g, leftCabW, upperBandH, d, -w / 2 + leftCabW / 2, upperBandY, 0, oakCabMat, false, true);
  }
  const rightCabW = w / 2 - sx1;
  if (rightCabW > 0.01) {
    addBox(g, rightCabW, upperBandH, d, sx1 + rightCabW / 2, upperBandY, 0, oakCabMat, false, true);
  }
  const frontApronD = d / 2 - sz1;
  if (frontApronD > 0.01) {
    addBox(g, sinkW, upperBandH, frontApronD, sinkX, upperBandY, sz1 + frontApronD / 2, oakCabMat, false, true);
  }
  const rearApronD = sz0 - -d / 2;
  if (rearApronD > 0.01) {
    addBox(g, sinkW, upperBandH, rearApronD, sinkX, upperBandY, -d / 2 + rearApronD / 2, oakCabMat, false, true);
  }

  // Crisp vertical oak cabinet door grooves (3 doors)
  for (const gx of [-w * 0.17, w * 0.17]) {
    addBox(g, 0.008, h - 0.12, 0.008, gx, 0.07 + (h - 0.11) / 2, d / 2 + 0.002, oakSeamMat, false, false);
  }

  // Satin white stone countertop built as 4-piece beveled perimeter surround around the open sink cutout
  const ov = 0.01;
  const topY = h - topT / 2;
  const fullTopD = d + ov * 2;
  const leftTopW = sx0 - (-w / 2 - ov);
  if (leftTopW > 0.01) {
    addRoundedBox(g, leftTopW, topT, fullTopD, 0.004, -w / 2 - ov + leftTopW / 2, topY, 0, topMat, {
      bevel: 0.003,
    });
  }
  const rightTopW = w / 2 + ov - sx1;
  if (rightTopW > 0.01) {
    addRoundedBox(g, rightTopW, topT, fullTopD, 0.004, sx1 + rightTopW / 2, topY, 0, topMat, {
      bevel: 0.003,
    });
  }
  const frontTopD = d / 2 + ov - sz1;
  if (frontTopD > 0.01) {
    addRoundedBox(g, sinkW + 0.004, topT, frontTopD, 0.003, sinkX, topY, sz1 + frontTopD / 2, topMat, {
      bevel: 0.003,
    });
  }
  const rearTopD = sz0 - (-d / 2 - ov);
  if (rearTopD > 0.01) {
    addRoundedBox(g, sinkW + 0.004, topT, rearTopD, 0.003, sinkX, topY, -d / 2 - ov + rearTopD / 2, topMat, {
      bevel: 0.003,
    });
  }
  // Stone backsplash lip
  addBox(g, w + 0.01, 0.055, 0.016, 0, h + 0.028, -d / 2 + 0.008, topMat, false, true);

  // Genuine 14cm recessed brushed stainless-steel sink basin + top rolled rim + center drain + gooseneck faucet
  const wallT = 0.009;
  const basinFloorY = h - sinkDepth + 0.005;
  addBox(g, sinkW, 0.01, sinkD, sinkX, basinFloorY, sinkZ, sinkMat, false, true);
  addBox(g, wallT, sinkDepth, sinkD, sx0 + wallT / 2, h - sinkDepth / 2, sinkZ, sinkMat, false, true);
  addBox(g, wallT, sinkDepth, sinkD, sx1 - wallT / 2, h - sinkDepth / 2, sinkZ, sinkMat, false, true);
  addBox(g, sinkW, sinkDepth, wallT, sinkX, h - sinkDepth / 2, sz0 + wallT / 2, sinkMat, false, true);
  addBox(g, sinkW, sinkDepth, wallT, sinkX, h - sinkDepth / 2, sz1 - wallT / 2, sinkMat, false, true);
  // Crisp stainless top lip rim framing the cutout
  const rimW = 0.018;
  addBox(g, sinkW + rimW * 2, 0.005, rimW, sinkX, h + 0.0025, sz0 - rimW / 2, sinkMat, false, true);
  addBox(g, sinkW + rimW * 2, 0.005, rimW, sinkX, h + 0.0025, sz1 + rimW / 2, sinkMat, false, true);
  addBox(g, rimW, 0.005, sinkD, sx0 - rimW / 2, h + 0.0025, sinkZ, sinkMat, false, true);
  addBox(g, rimW, 0.005, sinkD, sx1 + rimW / 2, h + 0.0025, sinkZ, sinkMat, false, true);
  addCyl(g, 0.026, 0.026, 0.004, 14, sinkX, basinFloorY + 0.006, sinkZ, drainMat, false, false);

  // Curved stainless gooseneck faucet + yellow dish-soap pump bottle on rear deck
  const faucetZ = Math.max(-d / 2 + 0.055, sz0 - 0.05);
  addCyl(g, 0.011, 0.014, 0.175, 10, sinkX, h + 0.088, faucetZ, sinkMat);
  const spout = new THREE.Mesh(new THREE.TorusGeometry(0.056, 0.009, 8, 16, Math.PI), sinkMat);
  spout.rotation.y = Math.PI / 2;
  spout.position.set(sinkX, h + 0.175, faucetZ + 0.056);
  g.add(spout);

  // Signature yellow dish-soap bottle right beside faucet (frame_14.jpg!)
  const soapX = sx1 - 0.03;
  const soapZ = Math.max(-d / 2 + 0.06, sz0 - 0.055);
  addCyl(g, 0.024, 0.026, 0.115, 10, soapX, h + 0.058, soapZ, makeMat('#E5C24A', 0.42, 0), false, false);
  addCyl(g, 0.008, 0.008, 0.026, 8, soapX, h + 0.128, soapZ, makeMat('#f2f3f5', 0.4, 0), false, false);

  // Wall-mounted upper attachments (sink mirror + light bar + slanted range hood + duct) slice cleanly with supporting wall
  const wallMounted = new THREE.Group();
  wallMounted.name = 'kitchen:wall-mounted';
  wallMounted.userData.wallMounted = true;
  g.add(wallMounted);

  // Wall-mounted mirror with slim top light bar above the sink (frame_14.jpg!)
  const mirZ = -d / 2 + 0.018;
  const mirY = h + 0.52;
  addBox(wallMounted, 0.36, 0.52, 0.014, sinkX, mirY, mirZ, makeMat('#c8ced4', 0.42, 0.25), false, false);
  addBox(wallMounted, 0.34, 0.48, 0.01, sinkX, mirY, mirZ + 0.008, makeMat('#d4e1e6', 0.1, 0.72), false, false);
  addRoundedBox(wallMounted, 0.38, 0.032, 0.042, 0.008, sinkX, mirY + 0.272, mirZ + 0.016, makeMat('#E8E9E7', 0.42, 0), {
    bevel: 0.003,
  });
  addBox(
    wallMounted,
    0.34,
    0.008,
    0.022,
    sinkX,
    mirY + 0.254,
    mirZ + 0.022,
    makeMat('#fff8e8', 0.2, 0, { emissive: new THREE.Color('#ffefc8'), emissiveIntensity: 0.45 }),
    false,
    false,
  );

  // White electric kettle (#E1E6E8, rear center) + Mijia Rice Cooker N1 3L (creamy-white rounded squircle!)
  const kettleX = -w * 0.02;
  const kettleZ = -0.14;
  addCyl(g, 0.054, 0.064, 0.17, 14, kettleX, h + 0.085, kettleZ, makeMat('#E6EAEB', 0.36, 0));
  addBox(g, 0.015, 0.105, 0.034, kettleX - 0.062, h + 0.092, kettleZ, makeMat('#D5D9DC', 0.42, 0), false, false);

  // Mijia Rice Cooker N1 3L (creamy-white matte squircle body, flush top lid seam, front top button + subtle hidden LED display)
  const rcX = w * 0.04;
  const rcZ = 0.085;
  const rcCreamMat = makeMat('#F2EDE3', 0.44, 0);
  const rcSeamMat = makeMat('#D8D1C4', 0.52, 0);
  const rcLedMat = makeMat('#F8F2E4', 0.2, 0, {
    emissive: new THREE.Color('#FFE8BA'),
    emissiveIntensity: 0.55,
  });
  addRoundedBox(g, 0.185, 0.132, 0.21, 0.042, rcX, h + 0.066, rcZ, rcCreamMat, { bevel: 0.012 });
  addRoundedBox(g, 0.176, 0.022, 0.198, 0.038, rcX, h + 0.136, rcZ, rcCreamMat, { bevel: 0.008, cast: false });
  addBox(g, 0.174, 0.003, 0.194, rcX, h + 0.125, rcZ, rcSeamMat, false, false);
  addRoundedBox(g, 0.042, 0.008, 0.014, 0.004, rcX, h + 0.146, rcZ + 0.082, rcSeamMat, { bevel: 0.002, cast: false });
  addCyl(g, 0.018, 0.018, 0.006, 14, rcX, h + 0.149, rcZ - 0.056, rcSeamMat, false, false);
  addBox(g, 0.058, 0.012, 0.003, rcX, h + 0.095, rcZ + 0.1055, rcLedMat, false, false);

  // Philips Air Fryer NA230 (6.2L wide front transparent viewing window + internal warm cooking light + angled top touch menu!)
  const afX = w * 0.24;
  const afZ = -0.07;
  const afMat = makeMat('#1C1E22', 0.24, 0.22);
  const afGlassMat = makeMat('#111317', 0.12, 0.3);
  const afWinMat = makeMat('#ffffff', 0.14, 0.15, {
    map: getAirFryerWindowTexture(),
    emissiveMap: getAirFryerWindowTexture(),
    emissive: new THREE.Color('#ffcf86'),
    emissiveIntensity: 0.55,
  });
  const afDotMat = makeMat('#f0f3f7', 0.2, 0, {
    emissive: new THREE.Color('#d9ecff'),
    emissiveIntensity: 0.48,
  });
  addRoundedBox(g, 0.22, 0.255, 0.23, 0.046, afX, h + 0.128, afZ, afMat, { bevel: 0.012 });
  const winPane = new THREE.Mesh(new THREE.PlaneGeometry(0.152, 0.074), afWinMat);
  winPane.position.set(afX, h + 0.132, afZ + 0.1165);
  g.add(winPane);
  addBox(g, 0.158, 0.004, 0.004, afX, h + 0.17, afZ + 0.116, makeMat('#5A6068', 0.35, 0.5), false, false);
  addBox(g, 0.158, 0.004, 0.004, afX, h + 0.094, afZ + 0.116, makeMat('#5A6068', 0.35, 0.5), false, false);
  const afPanel = addBox(g, 0.145, 0.048, 0.014, afX, h + 0.224, afZ + 0.104, afGlassMat, false, false);
  afPanel.rotation.x = -0.44;
  for (const dx of [-0.042, -0.014, 0.014, 0.042]) {
    addBox(g, 0.011, 0.008, 0.005, afX + dx, h + 0.226, afZ + 0.112, afDotMat, false, false);
  }
  addRoundedBox(g, 0.026, 0.074, 0.024, 0.008, afX, h + 0.056, afZ + 0.132, makeMat('#2E3238', 0.32, 0.28), {
    bevel: 0.004,
    cast: false,
  });

  // Big translucent blue-tinted 5L water jug with blue label & cap on far right-front (frame_14.jpg!)
  const jugX = Math.min(w * 0.5 - 0.09, Math.max(afX + 0.19, w * 0.36));
  const jugZ = Math.min(d * 0.5 - 0.09, 0.11);
  const jugMat = new THREE.MeshStandardMaterial({
    color: '#d8ecf6',
    roughness: 0.16,
    transparent: true,
    opacity: 0.72,
  });
  addCyl(g, 0.076, 0.082, 0.22, 14, jugX, h + 0.11, jugZ, jugMat, false, false);
  addCyl(g, 0.024, 0.028, 0.036, 10, jugX, h + 0.236, jugZ, makeMat('#3a74c4', 0.5), false, false);
  addCyl(g, 0.08, 0.08, 0.058, 14, jugX, h + 0.102, jugZ, makeMat('#3d79c8', 0.55), false, false);

  // Black slanted range hood mounted above right counter (inside wallMounted so it clips cleanly with wall!)
  const hood = addRoundedBox(wallMounted, w * 0.52, 0.28, 0.25, 0.016, w * 0.2, h + 0.52, -d * 0.22, hoodMat, {
    bevel: 0.008,
    cast: true,
  });
  hood.rotation.x = 0.32;
  addCyl(wallMounted, 0.054, 0.054, 0.22, 14, w * 0.2, h + 0.76, -d * 0.29, ductMat);

  addContactShadow(g, w * 1.08, d * 1.12, 0.26);
}

/** Richer glass collectible display cabinet with varied colorful anime figure silhouettes */
function buildDisplayCabinet(
  g: THREE.Group,
  w: number,
  h: number,
  d: number,
  baseColor?: string,
): void {
  const frameMat = makeMat(baseColor ?? '#f2f0ec', 0.52, 0.06);
  const backMat = makeMat('#ece9e2', 0.78);
  const glassMat = new THREE.MeshStandardMaterial({
    color: '#dce8ee',
    roughness: 0.08,
    metalness: 0.04,
    transparent: true,
    opacity: 0.22,
  });
  const t = 0.026;
  addBox(g, w, t * 1.4, d, 0, t * 0.7, 0, frameMat);
  addBox(g, w, t, d, 0, h - t / 2, 0, frameMat);
  addBox(g, t, h, d, -w / 2 + t / 2, h / 2, 0, frameMat, true, true);
  addBox(g, t, h, d, w / 2 - t / 2, h / 2, 0, frameMat, true, true);
  addBox(g, w - t * 2, h - t * 2, 0.014, 0, h / 2, -d / 2 + 0.01, backMat, true, true);
  addBox(g, w - t * 2, h - t * 2, 0.01, 0, h / 2, d / 2 - 0.008, glassMat, false, false);
  addBox(g, 0.01, 0.11, 0.016, w / 2 - t - 0.025, h * 0.56, d / 2 + 0.004, makeMat('#c4c8ce', 0.3, 0.65), false, false);

  addBox(
    g,
    w * 0.72,
    0.008,
    0.018,
    0,
    h - t - 0.005,
    0,
    makeMat('#fff4de', 0.2, 0, { emissive: new THREE.Color('#ffe5ba'), emissiveIntensity: 0.55 }),
    false,
    false,
  );

  const figures: Array<{ outfit: string; hair: string; accent: string; tall: number }> = [
    { outfit: '#2f3246', hair: '#e8e2f5', accent: '#d96b88', tall: 0.17 },
    { outfit: '#c84b58', hair: '#f4d378', accent: '#ffffff', tall: 0.16 },
    { outfit: '#4d7db8', hair: '#76b8d9', accent: '#e8f1fa', tall: 0.18 },
    { outfit: '#916ec2', hair: '#f0c6d4', accent: '#f5df84', tall: 0.15 },
    { outfit: '#3d8f75', hair: '#38323e', accent: '#e8b95c', tall: 0.17 },
    { outfit: '#e3905c', hair: '#f5e8cc', accent: '#524566', tall: 0.16 },
    { outfit: '#d46b8e', hair: '#2e3348', accent: '#f2e8f5', tall: 0.18 },
    { outfit: '#6a82b5', hair: '#e8b068', accent: '#f8f5ef', tall: 0.15 },
    { outfit: '#5a5068', hair: '#a9c8e8', accent: '#e07b8a', tall: 0.16 },
  ];
  const skinMat = makeMat('#fde8da', 0.75);
  const standMat = makeMat('#30333a', 0.45, 0.15);

  for (let tier = 1; tier <= 3; tier++) {
    const sy = (tier / 4) * h;
    addBox(g, w - t * 2, 0.01, d - 0.04, 0, sy, 0, glassMat, false, false);
    const cols = w >= 0.55 ? 3 : 2;
    for (let k = 0; k < cols; k++) {
      const figSpec = figures[((tier - 1) * 3 + k) % figures.length];
      const fx = ((k + 0.5) / cols - 0.5) * (w - t * 3.2);
      const fz = k % 2 === 0 ? -0.025 : 0.025;
      const figGroup = new THREE.Group();
      figGroup.position.set(fx, sy + 0.005, fz);

      addCyl(figGroup, 0.036, 0.038, 0.008, 10, 0, 0.004, 0, standMat, false, false);
      const skirtH = figSpec.tall * 0.58;
      addCyl(figGroup, 0.014, 0.032, skirtH, 10, 0, 0.008 + skirtH / 2, 0, makeMat(figSpec.outfit, 0.62), false, false);
      addBox(figGroup, 0.034, 0.014, 0.034, 0, 0.008 + skirtH * 0.78, 0, makeMat(figSpec.accent, 0.55), false, false);
      const headY = 0.008 + skirtH + 0.024;
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.021, 8, 6), skinMat);
      head.position.set(0, headY, 0);
      figGroup.add(head);
      const hair = new THREE.Mesh(new THREE.SphereGeometry(0.024, 8, 6), makeMat(figSpec.hair, 0.68));
      hair.scale.set(1.08, 1.12, 1.05);
      hair.position.set(0, headY + 0.005, -0.005);
      figGroup.add(hair);

      g.add(figGroup);
    }
  }

  addContactShadow(g, w * 1.15, d * 1.18, 0.26);
}

/** Xiaomi 8-Electrode Body Scale (rounded glass top + 4 ITO stripes + docked pull-out handlebar) */
function buildScale(g: THREE.Group, w: number, h: number, d: number, baseColor?: string): void {
  const bodyMat = makeMat(baseColor ?? '#E1E6E8', 0.36, 0);
  const glassTopMat = new THREE.MeshStandardMaterial({
    color: '#ffffff',
    map: getScaleGlassTexture(),
    roughness: 0.16,
    metalness: 0.06,
  });
  const gripMetalMat = makeMat('#c4c9cf', 0.28, 0.65);

  addRoundedBox(g, w, h, d, Math.min(w, d) * 0.12, 0, h / 2, 0, bodyMat, {
    bevel: 0.004,
    cast: false,
  });
  const topPlane = new THREE.Mesh(new THREE.PlaneGeometry(w * 0.92, d * 0.9), glassTopMat);
  topPlane.rotation.x = -Math.PI / 2;
  topPlane.position.set(0, h + 0.0015, 0.005);
  topPlane.receiveShadow = true;
  g.add(topPlane);

  const barW = w * 0.76;
  addRoundedBox(g, barW, 0.017, 0.032, 0.008, 0, h + 0.008, -d * 0.42, bodyMat, {
    bevel: 0.003,
    cast: false,
  });
  for (const gx of [-barW * 0.36, -barW * 0.16, barW * 0.16, barW * 0.36]) {
    addBox(g, barW * 0.12, 0.019, 0.022, gx, h + 0.009, -d * 0.42, gripMetalMat, false, false);
  }

  addContactShadow(g, w * 1.12, d * 1.12, 0.18, 0, 0, 0.002);
}

/** Xbox Series S (matte Robot White slab + iconic large circular perforated black top vent grille) */
function buildXboxSeriesS(
  g: THREE.Group,
  w: number,
  h: number,
  d: number,
  baseColor?: string,
): void {
  const whiteMat = makeMat(baseColor ?? '#E1E6E8', 0.36, 0);
  const ventMat = makeMat('#ffffff', 0.85, 0.08, { map: getPerforatedVentTexture() });
  const darkMat = makeMat('#1d2024', 0.5, 0.15);

  addRoundedBox(g, w, h, d, 0.01, 0, h / 2, 0, whiteMat, { bevel: 0.003 });
  const ventR = Math.min(w, d) * 0.39;
  const vent = addCyl(g, ventR, ventR, 0.004, 22, w * 0.18, h + 0.001, 0, ventMat, false, false);
  vent.rotation.y = 0.2;
  addCyl(g, 0.007, 0.007, 0.004, 12, -w * 0.38, h * 0.58, d / 2 + 0.001, makeMat('#e5e8ec', 0.3), false, false);
  addBox(g, 0.016, 0.007, 0.004, -w * 0.28, h * 0.36, d / 2 + 0.001, darkMat, false, false);

  addContactShadow(g, w * 1.12, d * 1.14, 0.18, 0, 0, 0.002);
}

/** 3D Docked Nintendo Switch 2 console (rounded matte-black dock + larger 7.9" screen + Joy-Con 2 w/ blue/orange accents!) */
function buildNintendoSwitch(
  g: THREE.Group,
  w: number,
  h: number,
  d: number,
  baseColor?: string,
  accent?: string,
): void {
  const dockMat = makeMat('#1B1E23', 0.46, 0.04);
  const slotMat = makeMat('#101216', 0.5, 0);
  const screenMat = makeMat('#14171C', 0.18, 0.08);
  const joyLeftMat = makeMat(baseColor ?? '#282C34', 0.48, 0);
  const joyRightMat = makeMat(accent ?? baseColor ?? '#282C34', 0.48, 0);
  const switchBlueMat = makeMat('#3BA4E8', 0.42, 0);
  const switchOrangeMat = makeMat('#F06B4F', 0.42, 0);
  const buttonMat = makeMat('#181B20', 0.5, 0);
  const ledMat = makeMat('#4ED474', 0.25, 0, {
    emissive: new THREE.Color('#4ED474'),
    emissiveIntensity: 0.85,
  });

  const dockW = w * 0.74;
  const dockH = h * 0.78;
  const dockD = d * 0.76;
  addRoundedBox(g, dockW, dockH, dockD, 0.018, 0, dockH / 2, 0, dockMat, { bevel: 0.006, cast: true });
  addBox(g, dockW * 0.92, 0.008, dockD * 0.42, 0, dockH + 0.001, 0, slotMat, false, false);
  addBox(g, 0.008, 0.004, 0.003, -dockW * 0.36, dockH * 0.22, dockD / 2 + 0.0015, ledMat, false, false);

  const conW = w * 0.74;
  const conH = h * 0.9;
  const conD = Math.max(0.013, d * 0.24);
  const conY = h * 0.55;
  addRoundedBox(g, conW, conH, conD, 0.006, 0, conY, 0, screenMat, { bevel: 0.002, cast: false });

  // Magnetic Joy-Con 2 controllers w/ Switch 2 signature left-blue & right-coral stick collars + magnetic rail peek!
  const joyW = w * 0.148;
  const joyH = h * 0.86;
  const joyD = Math.max(0.018, d * 0.34);
  const joyX = conW / 2 + joyW / 2 - 0.002;
  for (const side of [-1, 1] as const) {
    const jMat = side === -1 ? joyLeftMat : joyRightMat;
    const accentMat = side === -1 ? switchBlueMat : switchOrangeMat;
    const jx = side * joyX;
    addRoundedBox(g, joyW, joyH, joyD, Math.min(joyW * 0.45, 0.014), jx, conY, 0, jMat, {
      bevel: 0.003,
      cast: false,
    });
    addBox(g, 0.003, joyH * 0.76, joyD * 0.76, side * (conW / 2 + 0.0005), conY, 0, accentMat, false, false);
    addBox(g, joyW * 0.76, 0.008, joyD * 0.82, jx, conY + joyH / 2 + 0.002, 0, buttonMat, false, false);
    const stickY = side === -1 ? conY + joyH * 0.2 : conY - joyH * 0.05;
    const collar = addCyl(g, 0.007, 0.007, 0.0035, 12, jx, stickY, joyD / 2 + 0.001, accentMat, false, false);
    collar.rotation.x = Math.PI / 2;
    const stick = addCyl(g, 0.0056, 0.0046, 0.0065, 12, jx, stickY, joyD / 2 + 0.0045, buttonMat, false, false);
    stick.rotation.x = Math.PI / 2;
    const btnY = side === -1 ? conY - joyH * 0.1 : conY + joyH * 0.18;
    addBox(g, 0.009, 0.009, 0.004, jx, btnY, joyD / 2 + 0.001, buttonMat, false, false);
  }

  addContactShadow(g, w * 1.15, Math.max(0.09, d * 1.45), 0.2, 0, 0, 0.002);
}

/**
 * Builds a complete standalone hanging tapestry scroll (front textured cloth + matte-cream fabric backing
 * + slim white top/bottom scroll rods + top hanging hook & V-cord) suitable for BOTH door mounting in `builder.ts`
 * and 360° Museum Turntable inspection in `museum-viewer.ts`.
 */
export function buildDoorPosterSpecimen(
  poster: Pick<DoorPosterConfig, 'image_url' | 'width' | 'height' | 'color' | 'accent_color'>,
  onAssetLoad?: () => void,
  withBacking = true,
): THREE.Group {
  const pw = poster.width ?? 0.42;
  const ph = poster.height ?? 0.62;
  const group = new THREE.Group();

  const artTex = getPosterTexture(
    poster.image_url,
    poster.color ?? '#d8cde8',
    poster.accent_color ?? '#59487a',
    onAssetLoad,
  );
  const artMat = new THREE.MeshStandardMaterial({
    map: artTex,
    roughness: 0.72,
    metalness: 0,
  });
  const artPlane = new THREE.Mesh(new THREE.PlaneGeometry(pw, ph), artMat);
  artPlane.name = 'poster:art';
  artPlane.position.set(0, 0, 0.002);
  artPlane.castShadow = false;
  artPlane.receiveShadow = true;
  group.add(artPlane);

  if (withBacking) {
    // Clean matte-cream fabric backing so spinning 360° in the 3D Museum viewer looks finished from behind too
    const backMat = makeMat('#EFECE5', 0.9, 0);
    const backPlane = new THREE.Mesh(new THREE.PlaneGeometry(pw, ph), backMat);
    backPlane.name = 'poster:back';
    backPlane.rotation.y = Math.PI;
    backPlane.position.set(0, 0, 0.0005);
    backPlane.castShadow = false;
    backPlane.receiveShadow = true;
    group.add(backPlane);
  }

  // Slim white top/bottom scroll rods + top hanging hook + V-cord merged cleanly into 1 mesh
  const hwMat = makeMat('#ECEAE4', 0.5, 0);
  const rodLen = pw + 0.04;
  const topRod = addCyl(group, 0.008, 0.008, rodLen, 10, 0, ph / 2, 0.004, hwMat, false, false);
  topRod.rotation.z = Math.PI / 2;
  const botRod = addCyl(group, 0.008, 0.008, rodLen, 10, 0, -ph / 2, 0.004, hwMat, false, false);
  botRod.rotation.z = Math.PI / 2;
  const hookY = ph / 2 + 0.072;
  addBox(group, 0.014, 0.022, 0.009, 0, hookY, 0.003, hwMat, false, false);

  for (const sx of [-pw * 0.36, pw * 0.36]) {
    const dx = 0 - sx;
    const dy = hookY - 0.004 - (ph / 2 + 0.003);
    const len = Math.hypot(dx, dy);
    const cord = addBox(group, 0.0025, len, 0.0025, sx / 2, (ph / 2 + 0.003 + hookY - 0.004) / 2, 0.004, hwMat, false, false);
    cord.rotation.z = -Math.atan2(dx, dy);
  }

  mergeGroupByMaterial(group);
  return group;
}

/**
 * Full-size desktop keyboard supporting both:
 * - `'low_profile'` (or `h <= 0.022`): Logitech MX Keys ultra-slim anodized graphite wireless keyboard w/ rear
 *   cylindrical battery bar, flat dark scissor-switch chiclet deck (no red Esc), Easy-Switch 1/2/3 & green battery LEDs,
 *   brushed rear aluminum strip & underside rubber grip pads.
 * - `'mechanical'` (default): Filco Majestouch 2 sloped matte-black mechanical keyboard w/ red Esc & blue Caps/Num LEDs.
 */
function buildKeyboard(
  g: THREE.Group,
  w: number,
  h: number,
  d: number,
  baseColor?: string,
  keyboardStyle?: 'mechanical' | 'low_profile',
): void {
  const isLowProfile = keyboardStyle === 'low_profile' || (keyboardStyle !== 'mechanical' && h <= 0.022);

  if (isLowProfile) {
    const bodyMat = makeMat(baseColor ?? '#32363E', 0.4, 0.25);
    const rearBarMat = makeMat('#2A2E36', 0.4, 0.25);
    const keyCharcoalMat = makeMat('#2C3038', 0.5, 0);
    const footMat = makeMat('#14171C', 0.5, 0);
    const brushedStripMat = makeMat('#8B929C', 0.3, 0.75);
    const whiteLedMat = makeMat('#F2F6FA', 0.25, 0, {
      emissive: new THREE.Color('#F2F6FA'),
      emissiveIntensity: 0.85,
    });
    const greenLedMat = makeMat('#52D67A', 0.25, 0, {
      emissive: new THREE.Color('#52D67A'),
      emissiveIntensity: 0.85,
    });

    // Underside 5 slim dark rubber grip pads flush at y = 0.001
    for (const fx of [-w * 0.44, 0, w * 0.44]) {
      addBox(g, 0.024, 0.002, 0.009, fx, 0.001, d * 0.42, footMat, false, false);
    }
    for (const fx of [-w * 0.42, w * 0.42]) {
      addBox(g, 0.028, 0.002, 0.011, fx, 0.001, -d * 0.41, footMat, false, false);
    }

    // Signature rear cylindrical battery/tilt bar along -Z + brushed aluminum rear trim strip + USB-C port
    const barR = Math.min(0.0085, Math.max(0.006, h * 0.42));
    const barZ = -d * 0.405;
    const barY = barR + 0.0015;
    const rearBar = addCyl(g, barR, barR, w * 0.96, 14, 0, barY, barZ, rearBarMat, false, false);
    rearBar.rotation.z = Math.PI / 2;
    // Brushed Logitech aluminum rear accent strip & recessed USB-C charging port (looks sharp in 360° Museum view!)
    addBox(g, w * 0.9, 0.0032, 0.003, 0, barY + 0.001, barZ - barR + 0.0005, brushedStripMat, false, false);
    addBox(g, 0.01, 0.0038, 0.003, w * 0.36, barY, barZ - barR - 0.0002, footMat, false, false);

    // Ultra-slim gently wedge-sloped anodized graphite metal deck (front lip ~5mm rising smoothly onto rear bar)
    const deck = new THREE.Group();
    const deckT = 0.0054;
    const tiltRad = Math.atan2(Math.max(0.006, barR * 1.45 - 0.003), d * 0.88);
    deck.position.set(0, 0.0046 + (d * 0.5) * Math.sin(tiltRad), 0);
    deck.rotation.x = tiltRad;

    addRoundedBox(deck, w, deckT, d, 0.006, 0, 0, 0, bodyMat, { bevel: 0.0016, cast: false, receive: false });

    // Clean flat dark-charcoal scissor-switch chiclet keycap deck
    const topY = deckT / 2 + 0.0006;
    const kw = w * 0.965;
    const kd = d * 0.84;
    const wellZ = d * 0.045;
    const keyBed = new THREE.Mesh(
      new THREE.PlaneGeometry(kw, kd),
      makeMat('#ffffff', 0.55, 0, { map: getKeyboardTexture() }),
    );
    keyBed.rotation.x = -Math.PI / 2;
    keyBed.position.set(0, topY + 0.0005, wellZ);
    keyBed.receiveShadow = true;
    deck.add(keyBed);

    // Low-profile dark-charcoal chiclet keycap covers (including flush charcoal Esc covering the mechanical red Esc!)
    const capH = 0.0018;
    const capY = topY + capH / 2 + 0.0006;
    // Matte-charcoal Esc keycap cleanly covering the top-left red Esc square in getKeyboardTexture() (x: 5..16/256, y: 6..16/96)
    addBox(deck, kw * 0.056, capH, kd * 0.145, -kw * 0.456, capY, wellZ - kd * 0.382, keyCharcoalMat, false, false);
    // Ultra-slim sculpted chiclet Spacebar, Enter & inverted-T arrow keys
    addBox(deck, kw * 0.255, capH, kd * 0.115, -kw * 0.145, capY, wellZ + kd * 0.38, keyCharcoalMat, false, false);
    addBox(deck, kw * 0.082, capH, kd * 0.115, kw * 0.125, capY, wellZ + kd * 0.07, keyCharcoalMat, false, false);
    addBox(deck, kw * 0.036, capH, kd * 0.11, kw * 0.255, capY, wellZ + kd * 0.23, keyCharcoalMat, false, false);
    for (const ax of [kw * 0.212, kw * 0.255, kw * 0.298]) {
      addBox(deck, kw * 0.036, capH, kd * 0.11, ax, capY, wellZ + kd * 0.38, keyCharcoalMat, false, false);
    }

    // Subtle slim top-right metallic strip + Easy-Switch (1 / 2 / 3) white LED dots + green battery LED
    addBox(deck, w * 0.26, 0.0014, d * 0.045, w * 0.33, topY + 0.0008, -d * 0.435, brushedStripMat, false, false);
    for (const lx of [w * 0.22, w * 0.255, w * 0.29]) {
      addBox(deck, 0.0032, 0.0018, 0.0032, lx, topY + 0.0012, -d * 0.435, whiteLedMat, false, false);
    }
    addBox(deck, 0.0042, 0.0018, 0.0026, w * 0.435, topY + 0.0012, -d * 0.435, greenLedMat, false, false);

    g.add(deck);
    addContactShadow(g, w * 1.08, d * 1.14, 0.18, 0, 0, 0.0012);
    return;
  }

  const chassisMat = makeMat(baseColor ?? '#1D2026', 0.5, 0);
  const keyDarkMat = makeMat('#2B3038', 0.5, 0);
  const keyModMat = makeMat('#353B45', 0.5, 0);
  const escMat = makeMat('#A84B45', 0.5, 0);
  const footMat = makeMat('#111317', 0.5, 0);
  const badgeMat = makeMat('#23272F', 0.2, 0);
  const ledMat = makeMat('#4DA6FF', 0.25, 0, {
    emissive: new THREE.Color('#4DA6FF'),
    emissiveIntensity: 0.75,
  });

  // Underside 4 rubber anti-slip feet + 2 rear flip-out tilt stands (visible when spun 360° in Museum viewer!)
  for (const fx of [-w * 0.43, w * 0.43]) {
    addBox(g, 0.028, 0.003, 0.012, fx, 0.0015, d * 0.4, footMat, false, false);
    addBox(g, 0.024, 0.005, 0.014, fx, 0.0025, -d * 0.39, footMat, false, false);
    const stand = addBox(g, 0.016, 0.009, 0.024, fx * 0.86, 0.0075, -d * 0.36, chassisMat, false, false);
    stand.rotation.x = 0.22;
  }

  // Gently tilted ergonomic chassis deck (higher at rear -Z, front bottom edge clears y >= 0.002 cleanly!)
  const deck = new THREE.Group();
  const baseThick = Math.max(0.016, h * 0.58);
  deck.position.set(0, baseThick * 0.58 + 0.008, 0);
  deck.rotation.x = 0.075; // ~4.3° ergonomic Filco typing slope

  addRoundedBox(deck, w, baseThick, d, 0.007, 0, 0, 0, chassisMat, { bevel: 0.003, cast: false, receive: false });

  // Slim raised perimeter bezel framing the recessed keycap well
  const wellY = baseThick / 2 + 0.001;
  const kw = w * 0.94;
  const kd = d * 0.82;
  const wellZ = d * 0.03;
  const keyBed = new THREE.Mesh(
    new THREE.PlaneGeometry(kw, kd),
    makeMat('#ffffff', 0.6, 0, { map: getKeyboardTexture() }),
  );
  keyBed.rotation.x = -Math.PI / 2;
  keyBed.position.set(0, wellY + 0.001, wellZ);
  keyBed.receiveShadow = true;
  deck.add(keyBed);

  // Sculpted 3D raised keycap reliefs on signature mechanical keys so close-up 360° silhouette reads crisp!
  const capH = Math.max(0.0055, h * 0.2);
  const capY = wellY + capH / 2 + 0.0005;
  addBox(deck, kw * 0.044, capH, kd * 0.11, -kw * 0.46, capY, wellZ - kd * 0.4, escMat, false, false);
  addRoundedBox(deck, kw * 0.255, capH, kd * 0.115, 0.002, -kw * 0.145, capY, wellZ + kd * 0.38, keyDarkMat, {
    bevel: 0.0015,
    receive: false,
  });
  addBox(deck, kw * 0.082, capH, kd * 0.115, kw * 0.125, capY, wellZ + kd * 0.07, keyModMat, false, false);
  addBox(deck, kw * 0.036, capH, kd * 0.11, kw * 0.255, capY, wellZ + kd * 0.23, keyModMat, false, false);
  for (const ax of [kw * 0.212, kw * 0.255, kw * 0.298]) {
    addBox(deck, kw * 0.036, capH, kd * 0.11, ax, capY, wellZ + kd * 0.38, keyModMat, false, false);
  }

  // Glossy top-right Filco status strip + subtle Caps/Num blue LED indicators
  addBox(deck, w * 0.15, 0.003, d * 0.06, w * 0.39, wellY + 0.001, -d * 0.42, badgeMat, false, false);
  for (const lx of [w * 0.355, w * 0.39]) {
    addBox(deck, 0.0045, 0.0035, 0.0045, lx, wellY + 0.002, -d * 0.42, ledMat, false, false);
  }

  g.add(deck);
  addContactShadow(g, w * 1.12, d * 1.18, 0.2, 0, 0, 0.002);
}

/**
 * Logitech MX Master 3 sculpted ergonomic wireless mouse (front buttons -Z, palm hump +Z, left thumb wing -X):
 * Asymmetric contoured dome, flared left thumb shelf w/ grip ridges, brushed stainless-steel MagSpeed scroll wheel,
 * horizontal brushed-steel thumb wheel + Forward/Back buttons, and authentic underside PTFE skates & optical sensor!
 */
function buildMouse(g: THREE.Group, w: number, h: number, d: number, baseColor?: string): void {
  const bodyMat = makeMat(baseColor ?? '#2A2E35', 0.5, 0);
  const wingMat = makeMat('#23272E', 0.5, 0);
  const darkSlotMat = makeMat('#15181D', 0.5, 0);
  const skateMat = makeMat('#1B1E24', 0.5, 0);
  const steelMat = makeMat('#B8C0C8', 0.2, 1);

  // 1. Asymmetric sculpted ergonomic dome (higher arched palm hump biased slightly left-rear, tapering to front -Z)
  const domeGeo = new THREE.SphereGeometry(0.5, 22, 16);
  const pos = domeGeo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const vx = pos.getX(i); // -0.5..0.5
    const vy = pos.getY(i); // -0.5..0.5
    const vz = pos.getZ(i); // -0.5 (front) .. +0.5 (rear)

    // Flatten bottom cleanly at y = 0.004 while shaping ergonomic MX Master silhouette
    const frontTaper = vz < 0 ? 1 - Math.abs(vz) * 0.22 : 1 - Math.abs(vz) * 0.1;
    const rightSlope = vx > 0 ? 1 - vx * 0.28 : 1 + Math.abs(vx) * 0.08;
    const archFactor = Math.max(0.28, 1 - Math.pow((vz - 0.06) * 1.35, 2) * 0.62);

    const nx = vx * w * 0.84 * frontTaper + w * 0.05;
    const ny = vy >= 0 ? 0.004 + vy * 2 * (h - 0.004) * archFactor * rightSlope : 0.004;
    const nz = vz * d;
    pos.setXYZ(i, nx, ny, nz);
  }
  domeGeo.computeVertexNormals();
  const domeMesh = new THREE.Mesh(domeGeo, bodyMat);
  domeMesh.castShadow = false;
  domeMesh.receiveShadow = true;
  g.add(domeMesh);

  // 2. Signature flared left thumb-rest wing (-X) with subtle tactile contour ridges
  const wingW = w * 0.34;
  const wingH = h * 0.24;
  const wingD = d * 0.64;
  const wing = addRoundedBox(g, wingW, wingH, wingD, 0.012, -w * 0.34, wingH * 0.5 + 0.003, d * 0.04, wingMat, {
    bevel: 0.004,
  });
  wing.rotation.z = 0.22;
  for (let i = 0; i < 4; i++) {
    const gz = -d * 0.14 + i * (d * 0.095);
    addBox(g, 0.0025, 0.003, d * 0.055, -w * 0.44, wingH * 0.72 + 0.004, gz, darkSlotMat, false, true);
  }

  // 3. Flush L/R button split groove + recessed scroll channel + brushed-steel MagSpeed wheel + mode-shift button
  const splitSeam = addBox(g, 0.0022, 0.003, d * 0.22, w * 0.04, h * 0.56, -d * 0.30, darkSlotMat, false, true);
  splitSeam.rotation.x = 0.42;
  const scrollWell = addBox(g, 0.013, 0.006, d * 0.17, w * 0.04, h * 0.69, -d * 0.21, darkSlotMat, false, true);
  scrollWell.rotation.x = 0.32;

  const magWheel = addCyl(g, 0.0085, 0.0085, 0.0082, 16, w * 0.04, h * 0.75, -d * 0.22, steelMat, false, false);
  magWheel.rotation.z = Math.PI / 2;
  addRoundedBox(g, 0.006, 0.0045, 0.011, 0.002, w * 0.04, h * 0.87, -d * 0.10, darkSlotMat, { bevel: 0.001 });

  // 4. Signature horizontal brushed-steel thumb wheel + twin Forward/Back buttons along upper-left thumb ridge (-X)
  const thumbWheel = addCyl(g, 0.0065, 0.0065, 0.019, 12, -w * 0.34, h * 0.47, -d * 0.06, steelMat, false, false);
  thumbWheel.rotation.x = Math.PI / 2;
  thumbWheel.rotation.z = 0.18;
  addBox(g, 0.005, 0.006, 0.015, -w * 0.35, h * 0.36, -d * 0.11, darkSlotMat, false, true);
  addBox(g, 0.005, 0.006, 0.015, -w * 0.36, h * 0.36, 0.01, darkSlotMat, false, true);

  // 5. Underside PTFE glide skates + recessed Darkfield optical sensor ring (cleanly detailed for 360° Museum view!)
  addBox(g, w * 0.42, 0.0025, d * 0.14, w * 0.04, 0.0025, -d * 0.36, skateMat, false, true);
  addBox(g, w * 0.44, 0.0025, d * 0.14, w * 0.04, 0.0025, d * 0.36, skateMat, false, true);
  addBox(g, w * 0.16, 0.0025, d * 0.24, -w * 0.32, 0.0025, d * 0.05, skateMat, false, true);
  const sensorRing = new THREE.Mesh(new THREE.TorusGeometry(0.009, 0.0022, 6, 14), darkSlotMat);
  sensorRing.rotation.x = Math.PI / 2;
  sensorRing.position.set(w * 0.04, 0.003, 0);
  sensorRing.receiveShadow = true;
  g.add(sensorRing);

  addContactShadow(g, w * 1.18, d * 1.14, 0.22, 0, 0, 0.0015);
}

/**
 * Anker MagGo 10K Slim (A1664, 71 × 15 × 104 mm — ultra-slim Qi2 power bank WITHOUT screen or kickstand,
 * matching plrom note "没有上一个好用，我需要有支架的功能"):
 * Soft-touch matte liquid-silicone shell, curved satin-anodized perimeter metal band, clean Qi2 magnetic pad,
 * 4 micro white LED battery dots + flush side button + recessed USB-C port!
 */
function buildPowerBank(g: THREE.Group, w: number, h: number, d: number, baseColor?: string): void {
  const slimH = Math.min(h, 0.016);
  const bodyMat = makeMat(baseColor ?? '#EAECEB', 0.48, 0);
  const ringMat = makeMat('#9CA4AD', 0.45, 0);
  const metalTrimMat = makeMat('#CFD5DB', 0.26, 0.78);
  const portDarkMat = makeMat('#181C22', 0.5, 0);
  const ledWhiteMat = makeMat('#F2F6FA', 0.2, 0, {
    emissive: new THREE.Color('#E8F4FF'),
    emissiveIntensity: 0.85,
  });

  addRoundedBox(g, w, slimH, d, Math.min(w, d) * 0.19, 0, slimH / 2, 0, bodyMat, { bevel: 0.0035, cast: false });
  addRoundedBox(g, w + 0.0012, slimH * 0.44, d + 0.0012, Math.min(w, d) * 0.19, 0, slimH / 2, 0, metalTrimMat, {
    bevel: 0.0012,
    cast: false,
    receive: false,
  });

  const padR = Math.min(w, d) * 0.35;
  const magRing = new THREE.Mesh(new THREE.TorusGeometry(padR, 0.0018, 8, 28), ringMat);
  magRing.rotation.x = Math.PI / 2;
  magRing.position.set(0, slimH + 0.0006, -d * 0.08);
  magRing.receiveShadow = true;
  g.add(magRing);
  addBox(g, 0.004, 0.0014, padR * 0.5, 0, slimH + 0.0006, d * 0.32, ringMat, false, true);

  for (let i = 0; i < 4; i++) {
    const lz = -d * 0.18 + i * 0.0085;
    addBox(g, 0.0018, 0.0022, 0.0022, w / 2 + 0.0009, slimH * 0.5, lz, i < 3 ? ledWhiteMat : portDarkMat, false, false);
  }
  addRoundedBox(g, 0.0022, 0.0042, 0.011, 0.001, w / 2 + 0.0008, slimH * 0.5, d * 0.16, metalTrimMat, {
    bevel: 0.0005,
    cast: false,
  });

  addRoundedBox(g, 0.011, 0.0042, 0.003, 0.0015, 0, slimH * 0.5, d / 2 - 0.0002, portDarkMat, {
    bevel: 0.0004,
    cast: false,
  });

  addContactShadow(g, w * 1.14, d * 1.14, 0.16, 0, 0, 0.0012);
}

/**
 * Anker 140W 4-Port GaN Charger (A2697, 69 × 69 × 36 mm):
 * Iconic large glossy-black front color TFT smart wattage display (+Z) framed in anodized dark silver,
 * 3× USB-C + 1× USB-A ports lined cleanly along the brushed-silver side/lower port faceplate (+X),
 * and foldable satin-steel AC prongs tucked neatly on the rear (-Z) face!
 */
function buildCharger(g: THREE.Group, w: number, h: number, d: number, baseColor?: string): void {
  const bodyMat = makeMat(baseColor ?? '#555B64', 0.36, 0.32);
  const trimMat = makeMat('#C8CED6', 0.28, 0.78);
  const bezelMat = makeMat('#12151B', 0.16, 0.18);
  const portDarkMat = makeMat('#16191F', 0.5, 0);
  const usbATongueMat = makeMat('#3B92C8', 0.5, 0);
  const tftScreenMat = makeMat('#ffffff', 0.18, 0.06, {
    map: getAnkerDisplayTexture(),
    emissiveMap: getAnkerDisplayTexture(),
    emissive: new THREE.Color('#ffffff'),
    emissiveIntensity: 0.82,
  });

  addRoundedBox(g, w, h, d, Math.min(w, h) * 0.15, 0, h / 2, 0, bodyMat, { bevel: 0.0035, cast: false });

  addRoundedBox(g, w * 0.86, h * 0.86, 0.002, Math.min(w, h) * 0.11, 0, h / 2, d / 2 + 0.0005, bezelMat, {
    bevel: 0.0004,
    cast: false,
    receive: false,
  });
  const screenPlane = new THREE.Mesh(new THREE.PlaneGeometry(w * 0.78, h * 0.78), tftScreenMat);
  screenPlane.position.set(0, h / 2, d / 2 + 0.0026);
  g.add(screenPlane);

  addRoundedBox(g, 0.003, h * 0.86, d * 0.76, 0.004, w / 2 + 0.0006, h / 2, 0, trimMat, {
    bevel: 0.0008,
    cast: false,
    receive: false,
  });
  for (const py of [h * 0.78, h * 0.61, h * 0.44]) {
    addRoundedBox(g, 0.003, 0.0042, 0.011, 0.0016, w / 2 + 0.0016, py, 0, portDarkMat, {
      bevel: 0.0004,
      cast: false,
      receive: false,
    });
  }
  addBox(g, 0.003, 0.0068, 0.0145, w / 2 + 0.0016, h * 0.24, 0, portDarkMat, false, false);
  addBox(g, 0.0032, 0.0022, 0.0115, w / 2 + 0.0019, h * 0.252, 0, usbATongueMat, false, false);

  addBox(g, w * 0.44, h * 0.52, 0.003, 0, h * 0.5, -d / 2 - 0.0002, portDarkMat, false, false);
  for (const px of [-0.007, 0.007]) {
    addBox(g, 0.0026, h * 0.36, 0.006, px, h * 0.5, -d / 2 - 0.0026, trimMat, false, false);
  }

  addContactShadow(g, w * 1.18, Math.max(0.055, d * 1.35), 0.2, 0, 0, 0.0015);
}

export function buildFurniture(
  item: FurnitureConfig,
  parent: THREE.Group,
  options?: FurnitureBuildOptions,
): THREE.Group {
  const g = new THREE.Group();
  g.name = `furniture:${item.id}`;
  const { width: w, height: h, depth: d } = item;
  const baseColor = item.color;
  const accent = item.accent_color;

  switch (item.kind) {
    case 'blahaj':
      buildBlahaj(g, w, h, d, baseColor, accent);
      break;

    case 'bed':
      buildBed(g, w, h, d, baseColor, accent, options?.hasCustomBedding ?? false);
      break;

    case 'chair':
      buildErgonomicChair(g, w, h, d, baseColor, item.chair_style);
      break;

    case 'desk':
      buildDesk(g, w, h, d, baseColor, accent);
      break;

    case 'fridge':
      buildFridge(g, w, h, d, baseColor);
      break;

    case 'vacuum_dock':
      buildVacuumDock(g, w, h, d, baseColor);
      break;

    case 'kitchen_counter':
      buildKitchenCounter(g, w, h, d, baseColor);
      break;

    case 'display_cabinet':
      buildDisplayCabinet(g, w, h, d, baseColor);
      break;

    case 'scale':
      buildScale(g, w, h, d, baseColor);
      break;

    case 'console_xbox':
      buildXboxSeriesS(g, w, h, d, baseColor);
      break;

    case 'console_switch':
      buildNintendoSwitch(g, w, h, d, baseColor, accent);
      break;

    case 'keyboard':
      buildKeyboard(g, w, h, d, baseColor, item.keyboard_style);
      break;

    case 'mouse':
      buildMouse(g, w, h, d, baseColor);
      break;

    case 'power_bank':
      buildPowerBank(g, w, h, d, baseColor);
      break;

    case 'charger':
      buildCharger(g, w, h, d, baseColor);
      break;

    case 'sofa': {
      const fabricTex = getWovenMeshTexture();
      const fabricMat = makeMat(baseColor ?? '#6d706c', 0.94, 0.01, { map: fabricTex });
      const cushionMat = makeMat(accent ?? '#7b7e79', 0.92, 0.01, { map: fabricTex });
      const legMat = makeMat('#423830', 0.65);

      const legH = 0.09;
      for (const lx of [-w / 2 + 0.08, w / 2 - 0.08]) {
        for (const lz of [-d / 2 + 0.08, d / 2 - 0.08]) {
          addCyl(g, 0.024, 0.018, legH, 10, lx, legH / 2, lz, legMat);
        }
      }
      addRoundedBox(g, w, h * 0.28, d, 0.04, 0, legH + h * 0.14, 0, fabricMat, { bevel: 0.012, cast: true });
      addRoundedBox(g, w, h * 0.64, d * 0.24, 0.045, 0, legH + h * 0.48, -d / 2 + d * 0.12, fabricMat, {
        bevel: 0.014,
        cast: true,
      });
      addRoundedBox(g, 0.14, h * 0.48, d, 0.04, -w / 2 + 0.07, legH + h * 0.38, 0, fabricMat, { bevel: 0.012 });
      addRoundedBox(g, 0.14, h * 0.48, d, 0.04, w / 2 - 0.07, legH + h * 0.38, 0, fabricMat, { bevel: 0.012 });

      const seats = w > 1.7 ? 3 : 2;
      const sw = (w - 0.32) / seats;
      for (let i = 0; i < seats; i++) {
        const sx = -w / 2 + 0.16 + sw * (i + 0.5);
        addRoundedBox(g, sw - 0.03, h * 0.18, d * 0.72, 0.04, sx, legH + h * 0.37, d * 0.1, cushionMat, {
          bevel: 0.015,
        });
        addRoundedBox(g, sw - 0.04, h * 0.34, d * 0.16, 0.04, sx, legH + h * 0.58, -d * 0.28, cushionMat, {
          bevel: 0.014,
        });
      }
      addContactShadow(g, w * 1.12, d * 1.16, 0.3);
      break;
    }

    case 'pillow': {
      const pMat = makeMat(baseColor ?? '#d98a6c', 0.94);
      const geo = new THREE.SphereGeometry(0.5, 16, 12);
      const mesh = new THREE.Mesh(geo, pMat);
      mesh.scale.set(w, h, d);
      mesh.position.set(0, h * 0.45, 0);
      mesh.castShadow = false;
      mesh.receiveShadow = true;
      g.add(mesh);
      if (accent) {
        const band = new THREE.Mesh(new THREE.BoxGeometry(w * 0.96, h * 0.22, d * 0.96), makeMat(accent, 0.92));
        band.position.set(0, h * 0.45, 0);
        g.add(band);
      }
      addContactShadow(g, w * 0.95, d * 0.95, 0.16, 0, 0, 0.002);
      break;
    }

    case 'dakimakura': {
      // Sculpted plush 160×50cm 2WAY body pillow:
      // rounded-rectangle superellipse silhouette + soft corner dog-ears + gentle plush waist/end folds + perimeter piping seam!
      const dakiTex = getDakimakuraTexture(item.image_url, options?.onAssetLoad);
      const printMat = new THREE.MeshStandardMaterial({
        map: dakiTex,
        roughness: 0.9,
        metalness: 0.01,
      });
      const pipingMat = makeMat(baseColor ?? '#dfd7ea', 0.92, 0);

      const segX = 28;
      const segZ = 44;
      const buildPillowFace = (isTop: boolean): THREE.BufferGeometry => {
        const plane = new THREE.PlaneGeometry(1, 1, segX, segZ);
        plane.rotateX(-Math.PI / 2);
        const pos = plane.attributes.position;
        const uv = plane.attributes.uv;
        for (let i = 0; i < pos.count; i++) {
          const ux = pos.getX(i) * 2; // -1..+1
          const uz = pos.getZ(i) * 2; // -1..+1
          const ax = Math.abs(ux);
          const az = Math.abs(uz);

          // Soft pillow dog-ear flair at the 4 corners + subtle organic waist pinch near middle
          const cornerFlair = Math.pow(ax * az, 2.2) * 0.065;
          const waistPinch = -0.028 * Math.exp(-uz * uz * 5.2) * ax;
          const px = ux * (0.5 + cornerFlair + waistPinch) * w;
          const pz = uz * (0.5 + cornerFlair * 0.35) * d;

          // Plump superellipse pillow loft (smooth dome fading to stitched equator seam at perimeter)
          const edgeX = Math.max(0, 1 - Math.pow(ax, 3.1));
          const edgeZ = Math.max(0, 1 - Math.pow(az, 4.2));
          const loft = Math.pow(edgeX * edgeZ, 0.42);
          // Subtle soft cloth fold ripples along the body & corner creases
          const crease =
            0.032 * Math.sin(uz * 6.5 + ux * 1.6) * edgeX * edgeZ +
            0.025 * Math.cos(uz * 11.0 - ux * 2.1) * Math.pow(ax * az, 1.1) * loft;
          const halfH = h * (0.52 * loft + crease);
          const py = h * 0.48 + (isTop ? halfH : -halfH * 0.88);
          pos.setXYZ(i, px, Math.max(0.004, py), pz);

          if (isTop) {
            uv.setXY(i, THREE.MathUtils.clamp((ux + 1) * 0.5, 0.01, 0.99), THREE.MathUtils.clamp((1 - uz) * 0.5, 0.01, 0.99));
          } else {
            // Soft lavender woven cloth margin on underside
            uv.setXY(i, 0.03, 0.03);
          }
        }
        if (!isTop) {
          // Flip triangle winding for underside so normals point cleanly downward
          const idx = plane.getIndex();
          if (idx) {
            for (let k = 0; k < idx.count; k += 3) {
              const b = idx.getX(k + 1);
              const c = idx.getX(k + 2);
              idx.setX(k + 1, c);
              idx.setX(k + 2, b);
            }
            idx.needsUpdate = true;
          }
        }
        plane.computeVertexNormals();
        return plane;
      };

      const topMesh = new THREE.Mesh(buildPillowFace(true), printMat);
      topMesh.castShadow = true;
      topMesh.receiveShadow = true;
      g.add(topMesh);

      const botMesh = new THREE.Mesh(buildPillowFace(false), printMat);
      botMesh.castShadow = false;
      botMesh.receiveShadow = true;
      g.add(botMesh);

      // Continuous tailored piping seam tracing the perimeter equator of the pillowcase
      const seamPts: THREE.Vector3[] = [];
      const seamCount = 48;
      for (let i = 0; i < seamCount; i++) {
        const a = (i / seamCount) * Math.PI * 2;
        const ca = Math.cos(a);
        const sa = Math.sin(a);
        const ux = Math.sign(ca) * Math.pow(Math.abs(ca), 0.34);
        const uz = Math.sign(sa) * Math.pow(Math.abs(sa), 0.28);
        const cf = Math.pow(Math.abs(ux * uz), 2.2) * 0.065;
        const wp = -0.028 * Math.exp(-uz * uz * 5.2) * Math.abs(ux);
        seamPts.push(
          new THREE.Vector3(
            ux * (0.5 + cf + wp) * w,
            h * 0.48,
            uz * (0.5 + cf * 0.35) * d,
          ),
        );
      }
      const pipingCurve = new THREE.CatmullRomCurve3(seamPts, true);
      const piping = new THREE.Mesh(new THREE.TubeGeometry(pipingCurve, 64, 0.0055, 6, true), pipingMat);
      piping.castShadow = false;
      piping.receiveShadow = true;
      g.add(piping);

      addContactShadow(g, w * 1.02, d * 1.02, 0.2, 0, 0, 0.002);
      break;
    }

    case 'storage_corner': {
      const box1Mat = makeMat('#c8b08a', 0.9);
      const box2Mat = makeMat('#d4c19e', 0.9);
      const tapeMat = makeMat('#9c8664', 0.85);
      addBox(g, w * 0.56, h * 0.42, d * 0.62, -w * 0.16, h * 0.21, -d * 0.12, box1Mat, true, true);
      addBox(g, w * 0.5, h * 0.32, d * 0.54, -w * 0.16, h * 0.58, -d * 0.12, box2Mat, true, true);
      addBox(g, w * 0.51, 0.04, d * 0.1, -w * 0.16, h * 0.74, -d * 0.12, tapeMat, false, false);
      addRoundedBox(g, w * 0.46, h * 0.2, d * 0.36, 0.025, -w * 0.16, h * 0.84, -d * 0.12, makeMat('#2c3a4f', 0.68));
      const matRoll = addCyl(g, 0.068, 0.068, h * 0.78, 14, w * 0.24, h * 0.39, 0.06, makeMat('#767b82', 0.88));
      matRoll.rotation.z = 0.08;
      addBox(g, w * 0.36, h * 0.28, d * 0.36, w * 0.22, h * 0.14, d * 0.24, box1Mat);
      addContactShadow(g, w * 1.12, d * 1.12, 0.26);
      break;
    }

    case 'towel_rack': {
      addBox(g, w, 0.05, 0.025, 0, h * 0.45, 0.012, makeMat('#f2efe8', 0.5));
      addRoundedBox(g, w * 0.34, h * 0.82, 0.045, 0.014, -w * 0.22, 0, 0.036, makeMat(baseColor ?? '#f4f2ec', 0.94));
      addRoundedBox(g, w * 0.32, h * 0.72, 0.045, 0.014, w * 0.22, 0.04, 0.036, makeMat(accent ?? '#a3c98d', 0.94));
      break;
    }

    case 'plush': {
      const bodyMat = makeMat(baseColor ?? '#5b8399', 0.92);
      const bellyMat = makeMat(accent ?? '#f0e7d5', 0.92);
      const body = new THREE.Mesh(new THREE.SphereGeometry(0.5, 16, 12), bodyMat);
      body.scale.set(w, h, d);
      body.position.set(0, h * 0.48, 0);
      body.castShadow = true;
      g.add(body);
      const belly = new THREE.Mesh(new THREE.SphereGeometry(0.38, 14, 10), bellyMat);
      belly.scale.set(w * 0.75, h * 0.72, d * 0.55);
      belly.position.set(0, h * 0.46, d * 0.22);
      g.add(belly);
      for (const ex of [-w * 0.24, w * 0.24]) {
        const ear = new THREE.Mesh(new THREE.ConeGeometry(w * 0.14, h * 0.28, 6), bodyMat);
        ear.position.set(ex, h * 0.92, 0);
        ear.castShadow = false;
        g.add(ear);
      }
      addContactShadow(g, w * 0.9, d * 0.9, 0.18, 0, 0, 0.002);
      break;
    }

    case 'coffee_table': {
      const topMat = makeMat(baseColor ?? '#d5c1a3', 0.74);
      const legMat = makeMat(accent ?? '#9c8364', 0.76);
      addRoundedBox(g, w, 0.045, d, 0.035, 0, h - 0.022, 0, topMat, { bevel: 0.006, cast: true });
      addRoundedBox(g, w - 0.14, 0.025, d - 0.14, 0.025, 0, h * 0.34, 0, topMat);
      for (const lx of [-w / 2 + 0.07, w / 2 - 0.07]) {
        for (const lz of [-d / 2 + 0.07, d / 2 - 0.07]) {
          addCyl(g, 0.02, 0.016, h - 0.04, 10, lx, (h - 0.04) / 2, lz, legMat);
        }
      }
      addContactShadow(g, w * 1.1, d * 1.12, 0.24);
      break;
    }

    case 'tv_console': {
      const woodMat = makeMat(baseColor ?? '#b99c7a', 0.75);
      const doorMat = makeMat(accent ?? '#c8ae8d', 0.78);
      const legMat = makeMat('#3a332b', 0.6);
      addRoundedBox(g, w, h - 0.1, d, 0.016, 0, 0.1 + (h - 0.1) / 2, 0, woodMat, { cast: true });
      addBox(g, w * 0.31, h - 0.14, 0.02, -w * 0.33, 0.1 + (h - 0.1) / 2, d / 2 + 0.006, doorMat);
      addBox(g, w * 0.31, h - 0.14, 0.02, w * 0.33, 0.1 + (h - 0.1) / 2, d / 2 + 0.006, doorMat);
      for (const lx of [-w / 2 + 0.08, w / 2 - 0.08]) {
        for (const lz of [-d / 2 + 0.06, d / 2 - 0.06]) {
          addCyl(g, 0.02, 0.016, 0.1, 10, lx, 0.05, lz, legMat);
        }
      }
      addContactShadow(g, w * 1.08, d * 1.15, 0.26);
      break;
    }

    case 'wardrobe': {
      const bodyMat = makeMat(baseColor ?? '#e6e1d7', 0.82);
      const seamMat = makeMat('#b8b1a5', 0.7);
      addBox(g, w, h, d, 0, h / 2, 0, bodyMat, true, true);
      addBox(g, 0.015, h - 0.08, 0.015, 0, h / 2, d / 2 + 0.005, seamMat, false, false);
      addBox(g, 0.018, 0.24, 0.03, -0.06, h * 0.52, d / 2 + 0.015, seamMat, false, false);
      addBox(g, 0.018, 0.24, 0.03, 0.06, h * 0.52, d / 2 + 0.015, seamMat, false, false);
      addContactShadow(g, w * 1.1, d * 1.12, 0.28);
      break;
    }

    case 'shelf': {
      // Real entryway open 3-tier metal/melamine rack matched to IMG_4002.MOV frame_01.jpg & frame_02.jpg:
      // crisp white frame (#E8E9E7), clean flat top deck at y=h (for lamps/diffusers), rear arched rail
      // holding 2 white canvas tote bags above the top deck, Zeiss wipes + kraft organizer + mint lidded box + slippers!
      const frameMat = makeMat(baseColor ?? '#E8E9E7', 0.46, 0);
      const boardMat = makeMat('#EFF0EE', 0.48, 0);
      const toteMat = makeMat('#F1F0EC', 0.94, 0);
      const post = 0.022;
      const shelfT = 0.02;

      // 4 slender vertical white metal corner posts
      for (const px of [-w / 2 + post / 2, w / 2 - post / 2]) {
        for (const pz of [-d / 2 + post / 2, d / 2 - post / 2]) {
          addBox(g, post, h, post, px, h / 2, pz, frameMat, true, true);
        }
      }
      // 4 clean horizontal open shelf boards (bottom, lower-mid, upper-mid, top at exact y = h)
      const yBot = 0.07;
      const yLow = h * 0.36;
      const yUp = h * 0.67;
      const yTop = h - shelfT / 2;
      for (const sy of [yBot, yLow, yUp]) {
        addBox(g, w - post * 0.5, shelfT, d - post * 0.5, 0, sy, 0, boardMat, false, true);
      }
      addBox(g, w, shelfT, d, 0, yTop, 0, boardMat, true, true);
      // Slim rear & side stabilizer bars
      addBox(g, w - post, 0.014, 0.014, 0, yUp - 0.06, -d / 2 + post / 2, frameMat, false, false);
      addBox(g, w - post, 0.014, 0.014, 0, yLow - 0.06, -d / 2 + post / 2, frameMat, false, false);

      // Rear arched white coat/bag rail rising cleanly behind top deck so tote bags float ABOVE lamps (zero overlap!)
      const railZ = -d / 2 + 0.022;
      const archH = 0.62;
      const railTopY = h + archH;
      addCyl(g, 0.011, 0.011, archH, 10, -w * 0.42, h + archH / 2, railZ, frameMat, false, true);
      addCyl(g, 0.011, 0.011, archH, 10, w * 0.42, h + archH / 2, railZ, frameMat, false, true);
      const topBar = addCyl(g, 0.011, 0.011, w * 0.84, 10, 0, railTopY, railZ, frameMat, false, true);
      topBar.rotation.z = Math.PI / 2;

      // 2 crisp white canvas tote bags hanging from the rear upper rail (y = h+0.27 .. h+0.59, well above 20cm lamps!)
      const bagPositions = [
        { x: -w * 0.21, z: railZ + 0.028, rotY: 0.08, badge: '#3897C8' }, // cyan badge tote (frame_01)
        { x: w * 0.2, z: railZ + 0.036, rotY: -0.1, badge: '#C45A8E' }, // PyCon pixel tote (frame_02)
      ];
      for (const bag of bagPositions) {
        const bg = new THREE.Group();
        bg.position.set(bag.x, h + 0.4, bag.z);
        bg.rotation.y = bag.rotY;
        // Soft rectangular canvas pouch
        addRoundedBox(bg, 0.22, 0.25, 0.038, 0.012, 0, 0, 0, toteMat, { bevel: 0.006 });
        // Printed front badge graphic
        addBox(bg, 0.11, 0.075, 0.004, 0, -0.01, 0.02, makeMat(bag.badge, 0.88, 0), false, false);
        // Twin canvas shoulder straps looping cleanly up to the rail
        addBox(bg, 0.014, 0.11, 0.006, -0.042, 0.165, -0.006, toteMat, false, false);
        addBox(bg, 0.014, 0.11, 0.006, 0.042, 0.165, -0.006, toteMat, false, false);
        g.add(bg);
      }

      // Upper-mid shelf: crisp white Zeiss lens-wipes box (left) + warm kraft organizer box w/ green tape & black umbrella (right)
      const upSurface = yUp + shelfT / 2;
      addBox(g, 0.16, 0.125, 0.14, -w * 0.24, upSurface + 0.0625, 0.02, makeMat('#F3F4F6', 0.72, 0));
      addBox(g, 0.045, 0.028, 0.004, -w * 0.24, upSurface + 0.09, 0.092, makeMat('#2D579A', 0.65, 0), false, false);

      addBox(g, 0.21, 0.135, 0.17, w * 0.19, upSurface + 0.0675, 0.01, makeMat('#B9936A', 0.88, 0));
      addBox(g, 0.028, 0.136, 0.004, w * 0.19, upSurface + 0.068, 0.097, makeMat('#488B59', 0.72, 0), false, false);
      // Compact folded black umbrella peeking out of kraft box
      addCyl(g, 0.02, 0.018, 0.16, 8, w * 0.25, upSurface + 0.125, -0.02, makeMat('#24272c', 0.62, 0.1), false, false);

      // Lower-mid shelf: tidy mint-blue lidded box w/ orange latch (left) + frosted translucent storage bin (right)
      const lowSurface = yLow + shelfT / 2;
      addRoundedBox(g, 0.21, 0.155, 0.18, 0.022, -w * 0.21, lowSurface + 0.078, 0.01, makeMat('#B0D3CF', 0.45, 0), {
        bevel: 0.005,
      });
      addBox(g, 0.215, 0.026, 0.185, -w * 0.21, lowSurface + 0.145, 0.01, makeMat('#CBE2DF', 0.42, 0), false, false);
      addBox(g, 0.095, 0.02, 0.012, -w * 0.21, lowSurface + 0.142, 0.104, makeMat('#D87042', 0.5, 0), false, false);

      const binMat = new THREE.MeshStandardMaterial({
        color: '#D5E5E0',
        roughness: 0.32,
        metalness: 0,
        transparent: true,
        opacity: 0.58,
      });
      addRoundedBox(g, 0.2, 0.15, 0.18, 0.018, w * 0.21, lowSurface + 0.075, 0.01, binMat, { bevel: 0.004 });

      // Bottom shelf: neat pair of cozy cream slippers with brick-red knit straps (frame_01.jpg)
      const botSurface = yBot + shelfT / 2;
      for (const sx of [-0.08, 0.08]) {
        addRoundedBox(g, 0.1, 0.022, 0.22, 0.032, sx, botSurface + 0.011, 0.02, makeMat('#EBE6DC', 0.92, 0), {
          bevel: 0.004,
        });
        addRoundedBox(g, 0.096, 0.032, 0.09, 0.024, sx, botSurface + 0.032, 0.04, makeMat('#C6665C', 0.92, 0), {
          bevel: 0.004,
        });
      }

      addContactShadow(g, w * 1.12, d * 1.16, 0.24);
      break;
    }

    case 'nightstand': {
      const woodMat = makeMat(baseColor ?? '#cfbda3', 0.78);
      addRoundedBox(g, w, h * 0.78, d, 0.018, 0, h * 0.22 + h * 0.39, 0, woodMat, { cast: true });
      for (const lx of [-w / 2 + 0.04, w / 2 - 0.04]) {
        for (const lz of [-d / 2 + 0.04, d / 2 - 0.04]) {
          addCyl(g, 0.018, 0.014, h * 0.22, 10, lx, h * 0.11, lz, makeMat('#8d785e', 0.75));
        }
      }
      addBox(g, w * 0.35, 0.02, 0.03, 0, h * 0.72, d / 2 + 0.015, makeMat('#4f473e', 0.5));
      addContactShadow(g, w * 1.16, d * 1.16, 0.24);
      break;
    }

    case 'rug': {
      const rugMat = makeMat(baseColor ?? '#e5dfd3', 0.96, 0.01, { map: getWovenMeshTexture() });
      addRoundedBox(g, w, 0.014, d, Math.min(w, d) * 0.08, 0, 0.007, 0, rugMat, {
        bevel: 0.002,
        cast: false,
      });
      if (accent) {
        addBox(g, w - 0.16, 0.016, d - 0.16, 0, 0.008, 0, makeMat(accent, 0.96), false, true);
      }
      break;
    }

    case 'plant': {
      const potMat = makeMat(baseColor ?? '#c67d57', 0.82);
      const soilMat = makeMat('#4c3c2f', 0.95);
      const trunkMat = makeMat('#6b523d', 0.88);
      const leafMat = makeMat(accent ?? '#5c845d', 0.8);
      const potH = h * 0.34;
      const r = Math.min(w, d) * 0.38;
      addCyl(g, r, r * 0.76, potH, 16, 0, potH / 2, 0, potMat, true, true);
      addCyl(g, r * 0.92, r * 0.92, 0.02, 14, 0, potH - 0.01, 0, soilMat, false, false);

      // Sturdy woody trunk + angled branching stems connecting pot soil solidly into foliage puffs (zero floating!)
      const trunkH = h * 0.44;
      addCyl(g, r * 0.12, r * 0.18, trunkH, 8, 0, potH + trunkH * 0.45, 0, trunkMat);

      const offsets: [number, number, number, number][] = [
        [0, potH + h * 0.34, 0, r * 1.15],
        [-r * 0.46, potH + h * 0.26, r * 0.3, r * 0.85],
        [r * 0.48, potH + h * 0.28, -r * 0.26, r * 0.88],
        [0.04, potH + h * 0.48, -0.04, r * 0.78],
      ];
      const basePt = new THREE.Vector3(0, potH + h * 0.08, 0);
      for (const [lx, ly, lz, lr] of offsets) {
        const tip = new THREE.Vector3(lx, ly, lz);
        const dir = tip.clone().sub(basePt);
        const len = dir.length();
        if (len > 0.04) {
          const branch = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.06, r * 0.09, len, 6), trunkMat);
          branch.position.copy(basePt).addScaledVector(dir, 0.5);
          branch.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize());
          branch.castShadow = false;
          g.add(branch);
        }
        const leaf = new THREE.Mesh(new THREE.DodecahedronGeometry(lr, 1), leafMat);
        leaf.position.set(lx, ly, lz);
        leaf.castShadow = true;
        g.add(leaf);
      }
      addContactShadow(g, w * 1.1, d * 1.1, 0.26);
      break;
    }

    case 'washer': {
      const bodyMat = makeMat(baseColor ?? '#E4E8EA', 0.36, 0);
      if (item.washer_style === 'top') {
        // Top-loading pulsator washing machine matched to IMG_4002.MOV frame_11.jpg:
        // clean white vertical cabinet, sloped dark charcoal rear control bar with LEDs,
        // recessed brushed-stainless circular tub + central pulsator impeller visible beneath dark-smoked glass lid!
        const footMat = makeMat('#24272c', 0.5, 0);
        const consoleMat = makeMat('#22262C', 0.5, 0);
        const silverMat = makeMat('#C4C9CF', 0.3, 0.75);
        const tubMat = new THREE.MeshStandardMaterial({
          color: '#A8B0B8',
          roughness: 0.3,
          metalness: 0.85,
          side: THREE.DoubleSide,
        });
        const pulsatorMat = makeMat('#C2C8CE', 0.3, 0.75);
        const ribMat = makeMat('#929AA3', 0.3, 0.75);
        const seamMat = makeMat('#CED3D7', 0.4, 0);
        const lidGlassMat = new THREE.MeshStandardMaterial({
          color: '#262D36',
          roughness: 0.15,
          metalness: 0.05,
          transparent: true,
          opacity: 0.52,
          depthWrite: false,
        });
        const ledGreenMat = makeMat('#6EDB88', 0.25, 0, {
          emissive: new THREE.Color('#6EDB88'),
          emissiveIntensity: 0.65,
        });

        // 4 subtle leveling feet
        const footH = 0.024;
        for (const fx of [-w * 0.4, w * 0.4]) {
          for (const fz of [-d * 0.4, d * 0.4]) {
            addCyl(g, 0.022, 0.024, footH, 8, fx, footH / 2, fz, footMat, false, false);
          }
        }

        // Lower solid white cabinet + upper hollow perimeter walls framing the recessed stainless tub
        const tubDepth = 0.2;
        const deckY = h - 0.04;
        const lowerTop = deckY - tubDepth;
        const lowerH = Math.max(0.2, lowerTop - footH);
        addRoundedBox(g, w, lowerH, d, 0.022, 0, footH + lowerH / 2, 0, bodyMat, {
          bevel: 0.006,
          cast: true,
        });

        const wallT = 0.062;
        const upperMidY = lowerTop + tubDepth / 2;
        addBox(g, wallT, tubDepth, d, -w / 2 + wallT / 2, upperMidY, 0, bodyMat, false, true);
        addBox(g, wallT, tubDepth, d, w / 2 - wallT / 2, upperMidY, 0, bodyMat, false, true);
        addBox(g, w - wallT * 2, tubDepth, wallT, 0, upperMidY, d / 2 - wallT / 2, bodyMat, false, true);
        addBox(g, w - wallT * 2, tubDepth, d * 0.25, 0, upperMidY, -d / 2 + d * 0.125, bodyMat, false, true);

        // Subtle decorative front/side reveal seam
        addBox(g, w + 0.003, 0.004, d + 0.003, 0, deckY - 0.04, 0, seamMat, false, false);

        // Recessed brushed-stainless circular wash tub + bottom disc + central pulsator impeller & ribs
        const tubR = Math.min(w - wallT * 2.1, d * 0.66) * 0.48;
        const tubZ = d * 0.085;
        const tubFloorY = lowerTop + 0.012;
        const tubWall = new THREE.Mesh(
          new THREE.CylinderGeometry(tubR, tubR * 0.96, tubDepth - 0.025, 22, 1, true),
          tubMat,
        );
        tubWall.position.set(0, tubFloorY + (tubDepth - 0.025) / 2, tubZ);
        tubWall.receiveShadow = true;
        g.add(tubWall);
        addCyl(g, tubR * 0.96, tubR * 0.96, 0.01, 22, 0, tubFloorY, tubZ, tubMat, false, true);
        // Central raised pulsator impeller disc + 3 radial agitator fins
        addCyl(g, tubR * 0.56, tubR * 0.62, 0.022, 18, 0, tubFloorY + 0.014, tubZ, pulsatorMat, false, true);
        for (let i = 0; i < 3; i++) {
          const a = (i / 3) * Math.PI * 2;
          const rib = addBox(g, 0.014, 0.012, tubR * 0.48, Math.sin(a) * tubR * 0.26, tubFloorY + 0.028, tubZ + Math.cos(a) * tubR * 0.26, ribMat, false, false);
          rib.rotation.y = a;
        }
        // Clean white plastic balance rim collar around top of tub opening
        const balanceRim = new THREE.Mesh(new THREE.TorusGeometry(tubR + 0.012, 0.014, 8, 24), bodyMat);
        balanceRim.rotation.x = Math.PI / 2;
        balanceRim.position.set(0, deckY - 0.008, tubZ);
        g.add(balanceRim);

        // Sloped dark charcoal rear control console bar across top-back + silver buttons + LEDs
        const consoleD = d * 0.22;
        const consoleZ = -d / 2 + consoleD / 2 + 0.008;
        const consoleBody = addRoundedBox(g, w, 0.072, consoleD, 0.012, 0, deckY + 0.034, consoleZ, consoleMat, {
          bevel: 0.005,
        });
        consoleBody.rotation.x = 0.16;
        // Digital readout window + silver power/program buttons + glowing green LED
        addBox(g, 0.075, 0.02, 0.006, 0, deckY + 0.068, consoleZ + 0.016, makeMat('#111419', 0.5, 0), false, false);
        addCyl(g, 0.015, 0.015, 0.008, 12, -w * 0.26, deckY + 0.071, consoleZ + 0.012, silverMat, false, false);
        addCyl(g, 0.012, 0.012, 0.008, 12, w * 0.26, deckY + 0.071, consoleZ + 0.012, silverMat, false, false);
        for (const lx of [-0.07, -0.045, 0.055]) {
          addBox(g, 0.009, 0.005, 0.005, lx, deckY + 0.072, consoleZ + 0.018, ledGreenMat, false, false);
        }

        // Hinged top lid: sleek white outer bezel framing a dark-smoked translucent glass top viewport + front lift handle
        const lidZ0 = -d / 2 + consoleD + 0.012;
        const lidZ1 = d / 2 - 0.018;
        const lidD = lidZ1 - lidZ0;
        const lidZ = (lidZ0 + lidZ1) / 2;
        const lidY = deckY + 0.01;
        const lidW = w - 0.04;
        const rimT = 0.036;
        addBox(g, lidW, 0.014, rimT, 0, lidY, lidZ0 + rimT / 2, bodyMat, false, true);
        addBox(g, lidW, 0.014, rimT, 0, lidY, lidZ1 - rimT / 2, bodyMat, false, true);
        addBox(g, rimT, 0.014, lidD - rimT * 2, -lidW / 2 + rimT / 2, lidY, lidZ, bodyMat, false, true);
        addBox(g, rimT, 0.014, lidD - rimT * 2, lidW / 2 - rimT / 2, lidY, lidZ, bodyMat, false, true);

        const lidGlass = new THREE.Mesh(
          new THREE.PlaneGeometry(lidW - rimT * 1.9, lidD - rimT * 1.9),
          lidGlassMat,
        );
        lidGlass.rotation.x = -Math.PI / 2;
        lidGlass.position.set(0, lidY + 0.004, lidZ);
        g.add(lidGlass);
        // Slim silver-white front lift handle bar
        addRoundedBox(g, lidW * 0.34, 0.012, 0.018, 0.004, 0, lidY + 0.01, lidZ1 - 0.018, silverMat, {
          bevel: 0.002,
          cast: false,
        });

        addContactShadow(g, w * 1.16, d * 1.16, 0.28);
        break;
      }

      const drumRing = makeMat('#464a50', 0.36, 0.42);
      const glassMat = new THREE.MeshStandardMaterial({
        color: '#252d35',
        roughness: 0.1,
        metalness: 0.12,
        transparent: true,
        opacity: 0.84,
      });
      addRoundedBox(g, w, h, d, 0.022, 0, h / 2, 0, bodyMat, { bevel: 0.008, cast: true });
      addBox(g, w - 0.04, h * 0.14, 0.018, 0, h * 0.9, d / 2 + 0.004, makeMat('#dcd9d0', 0.48));
      addBox(g, w * 0.28, h * 0.06, 0.012, w * 0.22, h * 0.9, d / 2 + 0.01, makeMat('#24272c', 0.3), false, false);
      const dial = addCyl(g, 0.032, 0.032, 0.018, 16, 0, h * 0.9, d / 2 + 0.014, makeMat('#c4c8ce', 0.3, 0.55), false, false);
      dial.rotation.x = Math.PI / 2;
      const ring = new THREE.Mesh(new THREE.TorusGeometry(Math.min(w, h) * 0.27, 0.026, 12, 24), drumRing);
      ring.position.set(0, h * 0.45, d / 2 + 0.01);
      g.add(ring);
      const door = addCyl(g, Math.min(w, h) * 0.25, Math.min(w, h) * 0.25, 0.022, 22, 0, h * 0.45, d / 2 + 0.006, glassMat, false, false);
      door.rotation.x = Math.PI / 2;
      addContactShadow(g, w * 1.16, d * 1.16, 0.28);
      break;
    }

    case 'toilet': {
      const ceramic = makeMat(baseColor ?? '#f6f5f0', 0.24, 0.04);
      const accentM = makeMat('#e0ddd6', 0.35);
      addRoundedBox(g, w * 0.92, h * 0.95, d * 0.32, 0.035, 0, h * 0.48, -d * 0.32, ceramic, { bevel: 0.008, cast: true });
      addCyl(g, w * 0.36, w * 0.3, h * 0.48, 16, 0, h * 0.24, d * 0.12, ceramic);
      const bowl = addCyl(g, w * 0.46, w * 0.38, h * 0.16, 18, 0, h * 0.46, d * 0.14, ceramic);
      bowl.scale.set(1, 1, 1.25);
      const lid = addCyl(g, w * 0.44, w * 0.44, 0.03, 18, 0, h * 0.55, d * 0.14, accentM, false, false);
      lid.scale.set(1, 1, 1.22);
      addCyl(g, 0.022, 0.022, 0.008, 12, 0, h * 0.96, -d * 0.32, makeMat('#c2c6cc', 0.2, 0.8), false, false);
      addContactShadow(g, w * 1.18, d * 1.15, 0.25);
      break;
    }

    case 'vanity': {
      const cabMat = makeMat(baseColor ?? '#ddd6c7', 0.72);
      const topMat = makeMat('#f4f2ec', 0.28);
      const chromeMat = makeMat('#a8adb3', 0.2, 0.85);
      const mirrorMat = makeMat('#cfdce0', 0.08, 0.75);
      addBox(g, w, h * 0.75, d, 0, h * 0.375, 0, cabMat, true, true);
      addBox(g, w + 0.02, 0.06, d + 0.02, 0, h * 0.78, 0, topMat);
      addBox(g, w * 0.58, 0.02, d * 0.58, 0, h * 0.815, 0.02, makeMat('#e3e5e2', 0.3));
      addBox(g, 0.025, 0.14, 0.025, 0, h * 0.88, -d * 0.32, chromeMat);
      addBox(g, 0.025, 0.02, 0.11, 0, h * 0.94, -d * 0.27, chromeMat);
      const mirrorGroup = new THREE.Group();
      mirrorGroup.name = 'vanity:wall-mounted';
      mirrorGroup.userData.wallMounted = true;
      addBox(mirrorGroup, w * 0.86, 0.62, 0.025, 0, h + 0.46, -d / 2 + 0.03, makeMat('#3a352f', 0.5));
      addBox(mirrorGroup, w * 0.8, 0.56, 0.015, 0, h + 0.46, -d / 2 + 0.045, mirrorMat, false, false);
      g.add(mirrorGroup);
      addContactShadow(g, w * 1.12, d * 1.14, 0.24);
      break;
    }

    case 'shower': {
      const chromeMat = makeMat('#b8bec4', 0.2, 0.85);
      if (w <= 0.45) {
        // Compact wall-mounted shower kit without bulky glass booth (matched to IMG_4002.MOV frame_19.jpg!):
        // chrome riser + angled overhead showerhead + corner stainless wire basket holding teal & cream shampoo bottles
        const wallMount = new THREE.Group();
        wallMount.name = 'shower:wall-mounted';
        wallMount.userData.wallMounted = true;
        g.add(wallMount);

        const wallZ = -d / 2 + 0.035;
        const riserH = h * 0.58;
        addCyl(wallMount, 0.01, 0.01, riserH, 10, 0, h * 0.62, wallZ, chromeMat);
        // Mixer valve + handle
        addRoundedBox(wallMount, 0.14, 0.045, 0.055, 0.012, 0, h * 0.55, wallZ + 0.025, chromeMat, { bevel: 0.004 });
        // Angled overhead showerhead arm + round cream-faced rain/hand shower head
        const arm = addCyl(wallMount, 0.01, 0.01, 0.17, 10, 0, h * 0.92, wallZ + 0.075, chromeMat, false, false);
        arm.rotation.x = Math.PI * 0.34;
        const head = addCyl(wallMount, 0.058, 0.052, 0.018, 16, 0, h * 0.96, wallZ + 0.135, chromeMat, false, false);
        head.rotation.x = 0.5;
        const nozzleFace = addCyl(wallMount, 0.05, 0.05, 0.005, 14, 0, h * 0.952, wallZ + 0.14, makeMat('#eceae2', 0.5), false, false);
        nozzleFace.rotation.x = 0.5;

        // Corner stainless wire basket shelf at y = 0.68h holding teal & cream pump shampoo bottles!
        const shelfY = h * 0.68;
        const shelfZ = wallZ + 0.1;
        addRoundedBox(wallMount, w * 0.86, 0.014, 0.16, 0.03, 0, shelfY, shelfZ, chromeMat, { bevel: 0.002 });
        addRoundedBox(wallMount, w * 0.86, 0.01, 0.16, 0.03, 0, shelfY + 0.048, shelfZ, chromeMat, { bevel: 0.002 });
        // Tall teal-green pump shampoo bottle (left)
        addRoundedBox(wallMount, 0.076, 0.2, 0.058, 0.018, -w * 0.2, shelfY + 0.11, shelfZ, makeMat('#1ca37c', 0.42), {
          bevel: 0.005,
        });
        addCyl(wallMount, 0.01, 0.01, 0.038, 8, -w * 0.2, shelfY + 0.228, shelfZ, makeMat('#188a68', 0.45), false, false);
        // Cream-yellow pump conditioner bottle (right)
        addRoundedBox(wallMount, 0.072, 0.165, 0.055, 0.016, w * 0.2, shelfY + 0.092, shelfZ, makeMat('#ebe0bd', 0.48), {
          bevel: 0.005,
        });
        addCyl(wallMount, 0.009, 0.009, 0.034, 8, w * 0.2, shelfY + 0.19, shelfZ, makeMat('#f5f3ec', 0.45), false, false);
        break;
      }

      const trayMat = makeMat('#e8e6df', 0.55);
      const frameMat = makeMat('#2e2b27', 0.45, 0.35);
      const glassMat = new THREE.MeshStandardMaterial({
        color: '#d8e8ee',
        roughness: 0.1,
        transparent: true,
        opacity: 0.28,
      });
      addBox(g, w, 0.06, d, 0, 0.03, 0, trayMat, false, true);
      addBox(g, w * 0.68, h, 0.025, -w * 0.16, h / 2, d / 2 - 0.02, glassMat, false, false);
      addBox(g, w * 0.68, 0.035, 0.035, -w * 0.16, h, d / 2 - 0.02, frameMat);
      addBox(g, 0.035, h, 0.035, w * 0.18, h / 2, d / 2 - 0.02, frameMat);
      const riserZ = -d / 2 + 0.05;
      const headZ = -d / 2 + 0.18;
      const topPipeY = h * 0.92;
      addCyl(g, 0.012, 0.012, h * 0.76, 10, 0, h * 0.54, riserZ, chromeMat);
      addBox(g, 0.024, 0.024, 0.05, 0, h * 0.26, -d / 2 + 0.025, chromeMat, false, false);
      addBox(g, 0.024, 0.024, 0.05, 0, h * 0.86, -d / 2 + 0.025, chromeMat, false, false);
      const armLen = headZ - riserZ;
      const arm = addCyl(g, 0.011, 0.011, armLen, 10, 0, topPipeY, riserZ + armLen / 2, chromeMat, false, false);
      arm.rotation.x = Math.PI / 2;
      addCyl(g, 0.011, 0.011, 0.04, 10, 0, topPipeY - 0.018, headZ, chromeMat, false, false);
      addCyl(g, 0.08, 0.08, 0.016, 16, 0, topPipeY - 0.038, headZ, chromeMat, false, false);
      break;
    }

    case 'open_wardrobe': {
      const frameMat = makeMat(baseColor ?? '#f2f0eb', 0.55, 0.15);
      const rodMat = makeMat('#9da2a8', 0.3, 0.7);
      const t = 0.028;
      for (const px of [-w / 2 + t, w / 2 - t]) {
        for (const pz of [-d / 2 + t, d / 2 - t]) {
          addBox(g, t, h, t, px, h / 2, pz, frameMat);
        }
      }
      addBox(g, w, t, d, 0, h - t / 2, 0, frameMat, true, true);
      addBox(g, t, h, d, 0, h / 2, 0, frameMat, true, true);
      for (const sh of [0.16, 0.56, 0.96, 1.32]) {
        addBox(g, w / 2 - t, t, d - t, -w / 4, sh, 0, frameMat);
      }
      const foldColors = ['#464d56', '#d8d4ca', '#6f7e74'];
      for (let i = 0; i < 3; i++) {
        addRoundedBox(g, w * 0.36, 0.16, d * 0.65, 0.025, -w * 0.25, 0.66 + i * 0.38, 0, makeMat(foldColors[i], 0.9));
      }
      const rodY = h - 0.16;
      addCyl(g, 0.011, 0.011, w / 2 - 0.06, 10, w / 4, rodY, 0, rodMat, false, false).rotation.z = Math.PI / 2;

      // Hanging garments connected directly to the rod via visible hanger hooks & shoulders (zero floating!)
      const hangColors = ['#353c45', '#5c6670', '#a6a198', '#414952'];
      const garmH = h * 0.54;
      const garmTopY = rodY - 0.055;
      for (let i = 0; i < 4; i++) {
        const hx = 0.09 + i * (w * 0.1);
        // Hook gripping rod + triangular hanger shoulder frame
        addCyl(g, 0.005, 0.005, 0.065, 6, hx, rodY - 0.028, 0, rodMat, false, false);
        addBox(g, 0.012, 0.018, d * 0.66, hx, garmTopY + 0.005, 0, makeMat('#c8b79e', 0.7), false, false);
        addRoundedBox(g, 0.058, garmH, d * 0.72, 0.018, hx, garmTopY - garmH / 2, 0, makeMat(hangColors[i], 0.88));
      }
      addContactShadow(g, w * 1.1, d * 1.16, 0.24);
      break;
    }

    case 'shoe_rack': {
      const frameMat = makeMat(baseColor ?? '#f0eee9', 0.68);
      const t = 0.022;
      addBox(g, t, h, d, -w / 2 + t / 2, h / 2, 0, frameMat);
      addBox(g, t, h, d, w / 2 - t / 2, h / 2, 0, frameMat);
      addRoundedBox(g, w, 0.024, d, 0.008, 0, h - 0.012, 0, frameMat, { bevel: 0.003 });
      const tiers = 4;
      for (let i = 0; i < tiers; i++) {
        const sy = 0.1 + (i / tiers) * (h - 0.18);
        addBox(g, w - t * 2, 0.018, d - 0.02, 0, sy, 0, frameMat);
      }
      const tier3Y = 0.1 + (3 / tiers) * (h - 0.18);
      addRoundedBox(g, w * 0.32, 0.16, d * 0.64, 0.02, -w * 0.22, tier3Y + 0.09, 0, makeMat(accent ?? '#e0be4c', 0.85));
      addRoundedBox(g, w * 0.3, 0.13, d * 0.6, 0.016, w * 0.2, tier3Y + 0.075, 0, makeMat('#c9b292', 0.85));
      addRoundedBox(g, w * 0.26, 0.045, d * 0.56, 0.012, -w * 0.28, h + 0.022, 0, makeMat('#d8cbb6', 0.8), {
        bevel: 0.003,
      });
      addContactShadow(g, w * 1.12, d * 1.18, 0.24);
      break;
    }

    case 'drying_rack': {
      const poleMat = makeMat(baseColor ?? '#e8e6e1', 0.42, 0.38);
      const railY = h - 0.02;
      addCyl(g, 0.013, 0.013, h, 10, -w / 2 + 0.04, h / 2, 0, poleMat);
      addCyl(g, 0.013, 0.013, h, 10, w / 2 - 0.04, h / 2, 0, poleMat);
      addCyl(g, 0.013, 0.013, w, 10, 0, railY, 0, poleMat).rotation.z = Math.PI / 2;
      addBox(g, 0.03, 0.022, d, -w / 2 + 0.04, 0.015, 0, poleMat);
      addBox(g, 0.03, 0.022, d, w / 2 - 0.04, 0.015, 0, poleMat);

      // 2 draped garments wrapped cleanly OVER the top rail with rounded fold caps (zero floating!)
      const g1H = h * 0.46;
      const g1Mat = makeMat('#d5cfc4', 0.92);
      addCyl(g, 0.022, 0.022, 0.28, 10, -0.14, railY + 0.004, 0, g1Mat, false, false).rotation.z = Math.PI / 2;
      addRoundedBox(g, 0.28, g1H, 0.044, 0.012, -0.14, railY - g1H / 2, 0, g1Mat);

      const g2H = h * 0.42;
      const g2Mat = makeMat('#8d9aa3', 0.92);
      addCyl(g, 0.022, 0.022, 0.24, 10, 0.18, railY + 0.004, 0, g2Mat, false, false).rotation.z = Math.PI / 2;
      addRoundedBox(g, 0.24, g2H, 0.044, 0.012, 0.18, railY - g2H / 2, 0, g2Mat);

      addContactShadow(g, w * 1.08, d * 1.16, 0.18);
      break;
    }

    case 'curtain': {
      // Continuous wavy pleated curved curtain mesh (no stacked cylinder tubes!) supporting static open_ratio
      const fabMat = makeMat(baseColor ?? '#80878C', 0.96, 0, {
        map: getWovenMeshTexture(),
        side: THREE.DoubleSide,
      });
      const rodMat = makeMat('#DAD7D0', 0.42, 0.28);
      addCyl(g, 0.012, 0.012, w + 0.14, 10, 0, h, 0, rodMat, false, false).rotation.z = Math.PI / 2;

      const openRatio = THREE.MathUtils.clamp(item.open_ratio ?? 0, 0, 0.85);
      const addContinuousPleatedPanel = (xStart: number, panelW: number, gatherScale: number, phaseOffset: number) => {
        const segX = Math.max(16, Math.round(panelW * 26));
        const segY = 5;
        const pleats = Math.max(4, Math.round(panelW * 6.5 * gatherScale));
        const baseAmp = Math.min(d * 0.42, 0.046);
        const yBot = 0.02;
        const yTop = h - 0.008;

        const positions: number[] = [];
        const uvs: number[] = [];
        const indices: number[] = [];

        for (let iy = 0; iy <= segY; iy++) {
          const v = iy / segY; // 0 = hem, 1 = rod
          const py = yBot + v * (yTop - yBot);
          const amp = baseAmp * (0.76 + 0.28 * (1 - v));
          const billow = Math.sin(v * Math.PI) * 0.007;

          for (let ix = 0; ix <= segX; ix++) {
            const u = ix / segX;
            const px = xStart + u * panelW;
            const wave =
              Math.sin(u * Math.PI * 2 * pleats + phaseOffset) +
              0.22 * Math.sin(u * Math.PI * 4 * pleats + phaseOffset * 1.7 + 0.6);
            const pz = wave * amp + billow;
            positions.push(px, py, pz);
            uvs.push(u * Math.max(1, panelW * 2), v * 2);
          }
        }

        const stride = segX + 1;
        for (let iy = 0; iy < segY; iy++) {
          for (let ix = 0; ix < segX; ix++) {
            const a = iy * stride + ix;
            const b = a + 1;
            const c = a + stride;
            const dIdx = c + 1;
            indices.push(a, b, dIdx, a, dIdx, c);
          }
        }

        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
        geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
        geo.setIndex(indices);
        geo.computeVertexNormals();
        const mesh = new THREE.Mesh(geo, fabMat);
        mesh.castShadow = false;
        mesh.receiveShadow = true;
        g.add(mesh);
      };

      if (openRatio <= 0.05) {
        addContinuousPleatedPanel(-w / 2, w, 1, 0);
      } else {
        const panelW = Math.max(0.14, w * (1 - openRatio) * 0.5);
        addContinuousPleatedPanel(-w / 2, panelW, 1.35, 0);
        addContinuousPleatedPanel(w / 2 - panelW, panelW, 1.35, 1.4);
      }
      break;
    }

    case 'wall_poster': {
      const rodMat = makeMat('#eceae4', 0.5, 0);
      const artTex = getPosterTexture(
        item.image_url,
        baseColor ?? '#d8cde8',
        accent ?? '#59487a',
        options?.onAssetLoad,
      );
      const artMat = new THREE.MeshStandardMaterial({ map: artTex, roughness: 0.72, metalness: 0 });
      addCyl(g, 0.01, 0.01, w + 0.06, 10, 0, h / 2, 0.015, rodMat, false, false).rotation.z = Math.PI / 2;
      addCyl(g, 0.01, 0.01, w + 0.06, 10, 0, -h / 2, 0.015, rodMat, false, false).rotation.z = Math.PI / 2;
      const poster = new THREE.Mesh(new THREE.PlaneGeometry(w, h), artMat);
      poster.position.set(0, 0, 0.014);
      g.add(poster);
      // Clean matte-cream fabric backing for 360° Museum Turntable viewing
      const backing = new THREE.Mesh(new THREE.PlaneGeometry(w, h), makeMat('#EFECE5', 0.9, 0));
      backing.rotation.y = Math.PI;
      backing.position.set(0, 0, 0.0125);
      g.add(backing);
      break;
    }

    default: {
      addRoundedBox(g, w, h, d, 0.016, 0, h / 2, 0, makeMat(baseColor ?? '#d8d2c6', 0.82));
      if ((item.y ?? 0) <= 0.05) {
        addContactShadow(g, w * 1.12, d * 1.12, 0.22);
      }
      break;
    }
  }

  // Share book material palette & merge static same-material sub-parts inside each furniture item,
  // keeping `wallMounted` subtrees (range hood, mirrors, wall shower) isolated so they clip cleanly with their wall!
  const wallMountedSubtrees = g.children.filter((c) => c.userData?.wallMounted);
  mergeGroupByMaterial(g, wallMountedSubtrees);
  for (const wm of wallMountedSubtrees) {
    if (wm instanceof THREE.Group) {
      mergeGroupByMaterial(wm);
    }
  }

  g.position.set(item.x, item.y ?? 0, item.z);
  g.rotation.y = (item.rotation ?? 0) * DEG2RAD;
  tagTree(g, { category: 'furniture', id: item.id });
  parent.add(g);
  return g;
}
