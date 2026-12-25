import * as THREE from 'three';
import type { FurnitureConfig } from '../../types';
import {
  getBeddingTexture,
  getBlahajTexture,
  getChairMeshTexture,
  getDakimakuraTexture,
  getPerforatedSteelTexture,
  getPerforatedVentTexture,
  getPosterTexture,
  getScaleGlassTexture,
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
  torso.castShadow = true;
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
  for (let gi = 0; gi < 5; gi++) {
    const gt = -0.46 + gi * 0.055;
    for (const side of [-1, 1] as const) {
      const pCurr = snapToTorso(gt, side, 0.04, 0.0015);
      const pPrev = snapToTorso(gt - 0.02, side, 0.04, 0.0015);
      const pNext = snapToTorso(gt + 0.02, side, 0.04, 0.0015);
      const slopeY = Math.atan2(pNext.x - pPrev.x, pNext.z - pPrev.z);

      const gill = addBox(
        sharkGroup,
        0.008,
        Math.max(0.026, h * 0.145),
        0.007,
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
  const dorsalGeo = new THREE.ExtrudeGeometry(dorsalShape, {
    depth: 0.016,
    bevelEnabled: true,
    bevelThickness: 0.005,
    bevelSize: 0.004,
    bevelSegments: 2,
    curveSegments: 3,
  });
  dorsalGeo.translate(0, 0, -0.008);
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
 * IKEA light-blue curved swivel chair silhouette (BLECKBERGET / FLINTAN inspired):
 * crisp white 5-star caster base + white gas column, thick rounded light-blue upholstered seat,
 * compact wrap-around curved mid-back shell (~0.84m, no tall gaming headrest), and slim white loop armrests.
 */
function buildIkeaSwivelChair(
  g: THREE.Group,
  w: number,
  h: number,
  d: number,
  baseColor: string,
): void {
  const whiteBaseMat = makeMat('#eef0f2', 0.42, 0.14);
  const wheelMat = makeMat('#3a3e45', 0.65, 0.1);
  const fabricMat = makeMat(baseColor, 0.88, 0.02, { map: getWovenMeshTexture() });
  const shellBackMat = makeMat('#e4e8ec', 0.46, 0.08);

  const midBackH = Math.min(h, 0.84);
  const seatY = midBackH * 0.54;

  // 1. Crisp white 5-star caster base + white gas-lift column
  const casterR = 0.024;
  const hubY = 0.1;
  const casterTopY = 0.064;
  const spokeRad = Math.max(w, d) * 0.41;
  const spokeDy = hubY - casterTopY;
  const spokeLen3D = Math.hypot(spokeRad, spokeDy) + 0.016;
  const spokePitch = Math.atan2(spokeDy, spokeRad);

  addCyl(g, 0.038, 0.042, 0.056, 12, 0, hubY, 0, whiteBaseMat);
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
      whiteBaseMat,
    );
    spoke.rotation.x = spokePitch;
    addCyl(arm, 0.017, 0.017, 0.018, 8, 0, casterTopY, spokeRad, whiteBaseMat, false, false);
    addCyl(arm, 0.009, 0.009, casterTopY - casterR, 8, 0, (casterTopY + casterR) / 2, spokeRad, whiteBaseMat, false, false);
    const wheel = addCyl(arm, casterR, casterR, 0.032, 10, 0, casterR, spokeRad, wheelMat);
    wheel.rotation.z = Math.PI / 2;
    g.add(arm);
  }

  // White gas-lift cylinder + compact under-seat plate
  const liftH = seatY - hubY - 0.04;
  addCyl(g, 0.025, 0.028, liftH, 12, 0, hubY + liftH / 2 + 0.01, 0, whiteBaseMat);
  addRoundedBox(g, w * 0.36, 0.04, d * 0.36, 0.02, 0, seatY - 0.048, -0.01, whiteBaseMat);

  // 2. Thick rounded light-blue upholstered seat cushion (casts shadow)
  const seatW = w * 0.86;
  const seatD = d * 0.8;
  addRoundedBox(g, seatW, 0.072, seatD, 0.09, 0, seatY, 0.02, fabricMat, {
    bevel: 0.018,
    cast: true,
  });

  // 3. Compact curved wrap-around light-blue shell backrest (mid-back height ~0.84m, NO headrest!)
  // Extrude a closed C-shaped curved arc horizontally so the backrest is a single solid watertight
  // manifold with zero paper-thin edges and cleanly faces front/back!
  const backH = midBackH - seatY - 0.015;
  const backRadius = seatW * 0.48;
  const backThick = 0.036;
  const halfAngle = Math.PI * 0.4; // 144° cozy wrap-around arc
  const backCenterZ = -seatD * 0.04;
  const segs = 12;

  const arcShape = new THREE.Shape();
  for (let i = 0; i <= segs; i++) {
    const a = -halfAngle + (i / segs) * (halfAngle * 2);
    const sx = Math.sin(a) * (backRadius + backThick);
    const sy = Math.cos(a) * (backRadius + backThick);
    if (i === 0) arcShape.moveTo(sx, sy);
    else arcShape.lineTo(sx, sy);
  }
  for (let i = segs; i >= 0; i--) {
    const a = -halfAngle + (i / segs) * (halfAngle * 2);
    const sx = Math.sin(a) * backRadius;
    const sy = Math.cos(a) * backRadius;
    arcShape.lineTo(sx, sy);
  }
  arcShape.closePath();

  const shellGeo = new THREE.ExtrudeGeometry(arcShape, {
    depth: Math.max(0.05, backH - 0.024),
    bevelEnabled: true,
    bevelThickness: 0.012,
    bevelSize: 0.008,
    bevelSegments: 2,
    curveSegments: 3,
  });
  // ExtrudeGeometry extrudes along +Z with shape +Y along +Y;
  // rotateX(-PI/2) puts extrusion upward (+Y) and maps shape +Y -> -Z (behind the seat!).
  shellGeo.rotateX(-Math.PI / 2);
  const backShell = new THREE.Mesh(shellGeo, fabricMat);
  backShell.position.set(0, seatY + 0.035, backCenterZ);
  backShell.castShadow = true;
  backShell.receiveShadow = true;
  g.add(backShell);

  // Clean white rear spine bracket connecting under-seat to back shell
  const rearZ = backCenterZ - backRadius - backThick;
  const spineLower = addBox(g, 0.056, 0.14, 0.026, 0, seatY - 0.015, rearZ + 0.055, shellBackMat);
  spineLower.rotation.x = 0.65;
  addBox(g, 0.052, backH * 0.56, 0.024, 0, seatY + backH * 0.3, rearZ - 0.006, shellBackMat);

  // 4. Slim white curved loop armrests flanking the seat
  const armTopY = seatY + 0.185;
  for (const side of [-1, 1] as const) {
    const ax = side * (seatW * 0.5 + 0.022);
    const loopPts = [
      new THREE.Vector3(side * (seatW * 0.36), seatY - 0.025, 0.06),
      new THREE.Vector3(ax, seatY + 0.01, 0.11),
      new THREE.Vector3(ax, armTopY, 0.12),
      new THREE.Vector3(ax, armTopY, -0.09),
      new THREE.Vector3(side * (backRadius * 0.94), armTopY - 0.015, backCenterZ - backRadius * 0.32),
    ];
    const loopMesh = new THREE.Mesh(
      new THREE.TubeGeometry(new THREE.CatmullRomCurve3(loopPts), 14, 0.013, 8, false),
      whiteBaseMat,
    );
    loopMesh.receiveShadow = true;
    g.add(loopMesh);
  }

  addContactShadow(g, w * 1.15, d * 1.15, 0.26);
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
): void {
  const chosenHex = baseColor ?? '#2b2f36';
  const c = new THREE.Color(chosenHex);
  const lum = 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
  const isLightOrPastelBlue = lum > 0.45 || (c.b > c.r * 1.18 && c.b > 0.45);
  if (isLightOrPastelBlue) {
    buildIkeaSwivelChair(g, w, h, d, chosenHex);
    return;
  }

  const meshColor = chosenHex;
  const frameMat = makeMat('#242931', 0.5, 0.2);
  const pistonMat = makeMat('#2d323b', 0.34, 0.62);
  const armPadMat = makeMat('#2e343e', 0.72, 0.06);
  const meshMat = makeMat(meshColor, 0.84, 0.03, {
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

/** Richer Heyanpo-grade bed with stitched duvet folds; omits redundant built-in pillows when custom bedding sits on top */
function buildBed(
  g: THREE.Group,
  w: number,
  h: number,
  d: number,
  baseColor?: string,
  accent?: string,
  hasCustomBedding = false,
): void {
  const frameMat = makeMat(baseColor ?? '#c8b69b', 0.78);
  const headboardTrimMat = makeMat('#b8a892', 0.72);
  const mattressMat = makeMat('#f5f2eb', 0.9);
  const duvetTex = getBeddingTexture();
  const duvetMat = makeMat(accent ?? '#9eae9e', 0.92, 0.01, { map: duvetTex });
  const cuffMat = makeMat('#ece7dd', 0.92, 0.01, { map: duvetTex });
  const pillowMat = makeMat('#f8f6f0', 0.92);

  addRoundedBox(g, w, h * 1.62, 0.09, 0.024, 0, h * 0.81, -d / 2 + 0.045, frameMat, { bevel: 0.01, cast: true });
  addBox(g, w - 0.08, h * 0.04, 0.015, 0, h * 1.48, -d / 2 + 0.092, headboardTrimMat, false, false);
  addRoundedBox(g, w, h * 0.34, d, 0.022, 0, h * 0.28, 0, frameMat, { bevel: 0.008, cast: true });
  for (const lx of [-w / 2 + 0.07, w / 2 - 0.07]) {
    for (const lz of [-d / 2 + 0.07, d / 2 - 0.07]) {
      addCyl(g, 0.028, 0.022, h * 0.18, 10, lx, h * 0.09, lz, makeMat('#5a4e42', 0.7));
    }
  }
  addRoundedBox(g, w - 0.08, h * 0.42, d - 0.12, 0.05, 0, h * 0.62, 0.03, mattressMat, {
    bevel: 0.018,
  });

  // Quilted duvet draped smoothly over lower 66%
  addRoundedBox(g, w - 0.01, h * 0.16, d * 0.65, 0.055, 0, h * 0.84, d * 0.165, duvetMat, {
    bevel: 0.02,
    cast: true,
  });
  const cuff = addRoundedBox(g, w - 0.02, h * 0.075, 0.18, 0.032, 0, h * 0.91, -d * 0.115, cuffMat, {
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
  const topColor = baseColor ?? '#f1f0ec';
  const topMat = makeMat(topColor, 0.68, 0.03);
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

/** Haier 123L Double-Door Mini Fridge (brushed silver-grey, 27% top freezer / 68% lower fridge, crisp recess grip) */
function buildFridge(g: THREE.Group, w: number, h: number, d: number, baseColor?: string): void {
  const bodyMat = makeMat(baseColor ?? '#cdd2d7', 0.32, 0.42);
  const sideMat = makeMat('#b8bec4', 0.4, 0.35);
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

/** Mijia Robot Vacuum 5 Omni Base Station (tall matte-white rounded tower + dark lower bay + ribbed ramp) */
function buildVacuumDock(g: THREE.Group, w: number, h: number, d: number, baseColor?: string): void {
  const whiteMat = makeMat(baseColor ?? '#f5f4f0', 0.42, 0.05);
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

/** Kitchen counter with stainless sink, Nongfu 4L jug, Philips Air Fryer, Mijia 3L Rice Cooker & slanted range hood */
function buildKitchenCounter(
  g: THREE.Group,
  w: number,
  h: number,
  d: number,
  baseColor?: string,
): void {
  const cabMat = makeMat(baseColor ?? '#e6e0d4', 0.76);
  const topMat = makeMat('#f2efe8', 0.34, 0.04);
  const sinkMat = makeMat('#b8bec4', 0.24, 0.72);
  const hoodMat = makeMat('#222529', 0.38, 0.38);
  const ductMat = makeMat('#bfc4c9', 0.28, 0.72);
  const seamMat = makeMat('#c8c1b4', 0.7);

  addBox(g, w * 0.96, 0.07, d * 0.88, 0, 0.035, -d * 0.04, makeMat('#5a544c', 0.85));
  addBox(g, w, h - 0.11, d, 0, 0.07 + (h - 0.11) / 2, 0, cabMat, true, true);
  addBox(g, 0.01, h - 0.14, 0.01, -w * 0.16, 0.07 + (h - 0.11) / 2, d / 2 + 0.003, seamMat, false, false);
  addBox(g, 0.01, h - 0.14, 0.01, w * 0.18, 0.07 + (h - 0.11) / 2, d / 2 + 0.003, seamMat, false, false);
  addBox(g, w + 0.02, 0.042, d + 0.02, 0, h - 0.021, 0, topMat);
  addBox(g, w + 0.01, 0.06, 0.016, 0, h + 0.03, -d / 2 + 0.008, topMat, false, true);

  addBox(g, w * 0.34, 0.016, d * 0.66, -w * 0.28, h + 0.004, 0.02, sinkMat, false, true);
  addBox(g, w * 0.3, 0.012, d * 0.58, -w * 0.28, h + 0.008, 0.02, makeMat('#8d949c', 0.35, 0.65), false, true);
  addCyl(g, 0.011, 0.014, 0.17, 10, -w * 0.28, h + 0.085, -d * 0.33, sinkMat);
  const spout = new THREE.Mesh(new THREE.TorusGeometry(0.055, 0.009, 8, 16, Math.PI), sinkMat);
  spout.rotation.y = Math.PI / 2;
  spout.position.set(-w * 0.28, h + 0.17, -d * 0.275);
  g.add(spout);

  const jugMat = new THREE.MeshStandardMaterial({
    color: '#e5f2f7',
    roughness: 0.14,
    transparent: true,
    opacity: 0.74,
  });
  addCyl(g, 0.065, 0.07, 0.21, 14, -w * 0.05, h + 0.105, 0.09, jugMat, false, false);
  addCyl(g, 0.022, 0.026, 0.035, 10, -w * 0.05, h + 0.225, 0.09, makeMat('#cf4436', 0.5), false, false);
  addCyl(g, 0.069, 0.069, 0.055, 14, -w * 0.05, h + 0.098, 0.09, makeMat('#cf4436', 0.58), false, false);

  const afX = w * 0.13;
  const afZ = -0.02;
  const afMat = makeMat('#1b1d21', 0.22, 0.22);
  const afGlassMat = makeMat('#111317', 0.12, 0.3);
  const afDotMat = makeMat('#f0f3f7', 0.2, 0, {
    emissive: new THREE.Color('#d9ecff'),
    emissiveIntensity: 0.45,
  });
  addRoundedBox(g, 0.22, 0.26, 0.24, 0.048, afX, h + 0.13, afZ, afMat, { bevel: 0.012 });
  const afPanel = addBox(g, 0.14, 0.055, 0.014, afX, h + 0.22, afZ + 0.112, afGlassMat, false, false);
  afPanel.rotation.x = -0.42;
  for (const dx of [-0.032, 0, 0.032]) {
    addBox(g, 0.012, 0.008, 0.006, afX + dx, h + 0.222, afZ + 0.12, afDotMat, false, false);
  }
  addBox(g, 0.222, 0.006, 0.242, afX, h + 0.11, afZ, makeMat('#3a3e45', 0.5), false, false);
  addBox(g, 0.026, 0.018, 0.042, afX, h + 0.095, afZ + 0.135, afMat);
  addBox(g, 0.026, 0.018, 0.042, afX, h + 0.032, afZ + 0.135, afMat);
  addBox(g, 0.028, 0.082, 0.022, afX, h + 0.064, afZ + 0.155, makeMat('#2e3238', 0.32, 0.25));

  const rcX = w * 0.36;
  const rcZ = 0.01;
  const rcMat = makeMat('#f7f6f2', 0.24, 0.06);
  addRoundedBox(g, 0.21, 0.175, 0.24, 0.042, rcX, h + 0.088, rcZ, rcMat, { bevel: 0.012 });
  addBox(g, 0.212, 0.005, 0.242, rcX, h + 0.126, rcZ, makeMat('#cfd2d6', 0.5), false, false);
  addRoundedBox(g, 0.13, 0.008, 0.04, 0.012, rcX, h + 0.177, rcZ + 0.062, afGlassMat, {
    bevel: 0.002,
    cast: false,
  });
  addCyl(g, 0.024, 0.024, 0.008, 14, rcX, h + 0.178, rcZ - 0.055, makeMat('#dcdad3', 0.4), false, false);
  addBox(g, 0.034, 0.014, 0.008, rcX, h + 0.126, rcZ + 0.122, makeMat('#d0d3d8', 0.35, 0.3), false, false);

  const hood = addRoundedBox(g, w * 0.56, 0.28, 0.26, 0.016, w * 0.16, h + 0.52, -d * 0.22, hoodMat, {
    bevel: 0.008,
    cast: true,
  });
  hood.rotation.x = 0.32;
  addCyl(g, 0.056, 0.056, 0.22, 14, w * 0.16, h + 0.76, -d * 0.29, ductMat);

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
  const bodyMat = makeMat(baseColor ?? '#f5f4f0', 0.3, 0.06);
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
  const whiteMat = makeMat(baseColor ?? '#f2f1ed', 0.44, 0.04);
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
      buildErgonomicChair(g, w, h, d, baseColor);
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
      // Single sculpted plump body pillow with direct top-down UV mapping (zero floating overlay!)
      const dakiTex = getDakimakuraTexture(item.image_url, options?.onAssetLoad);
      const printMat = new THREE.MeshStandardMaterial({
        map: dakiTex,
        roughness: 0.88,
        metalness: 0.02,
      });
      const sideTrimMat = makeMat(baseColor ?? '#ede7f4', 0.92);

      const geo = new THREE.SphereGeometry(0.5, 24, 18);
      const pos = geo.attributes.position;
      const uv = geo.attributes.uv;
      for (let i = 0; i < pos.count; i++) {
        const vx = pos.getX(i); // -0.5..+0.5
        const vy = pos.getY(i); // -0.5..+0.5
        const vz = pos.getZ(i); // -0.5..+0.5

        // Gently square-out horizontal footprint like a real plump 160×50cm pillowcase
        const sx = Math.sign(vx) * Math.pow(Math.abs(vx * 2), 0.86) * 0.5;
        const sz = Math.sign(vz) * Math.pow(Math.abs(vz * 2), 0.82) * 0.5;
        pos.setXYZ(i, sx * w, (vy + 0.5) * h, sz * d);

        if (vy >= -0.04) {
          // Map print directly onto the plump top face with soft border wrap
          const u = THREE.MathUtils.clamp(sx * 1.06 + 0.5, 0.01, 0.99);
          const v = THREE.MathUtils.clamp(0.5 - sz * 1.04, 0.01, 0.99);
          uv.setXY(i, u, v);
        } else {
          // Clean soft pastel fabric border on underside
          uv.setXY(i, 0.02, 0.02);
        }
      }
      geo.computeVertexNormals();
      const pillowMesh = new THREE.Mesh(geo, printMat);
      pillowMesh.castShadow = true;
      pillowMesh.receiveShadow = true;
      g.add(pillowMesh);

      // Subtle stitched end seam tabs integrated right into pillow tips
      addBox(g, w * 0.68, 0.014, 0.022, 0, h * 0.48, -d * 0.49, sideTrimMat, false, false);
      addBox(g, w * 0.68, 0.014, 0.022, 0, h * 0.48, d * 0.49, sideTrimMat, false, false);
      addContactShadow(g, w * 0.92, d * 0.96, 0.18, 0, 0, 0.002);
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
      const frameMat = makeMat(baseColor ?? '#ebe7df', 0.82);
      const t = 0.03;
      addBox(g, w, t, d, 0, t / 2, 0, frameMat);
      addBox(g, w, t, d, 0, h - t / 2, 0, frameMat);
      addBox(g, t, h, d, -w / 2 + t / 2, h / 2, 0, frameMat);
      addBox(g, t, h, d, w / 2 - t / 2, h / 2, 0, frameMat);
      const rows = Math.max(2, Math.round(h / 0.36));
      for (let r = 1; r < rows; r++) {
        addBox(g, w - t * 2, 0.022, d - 0.02, 0, (r / rows) * h, 0, frameMat);
      }
      const bookColors = ['#c96f53', '#607d8b', '#7f9975', '#d9b56c'];
      for (let i = 0; i < 4; i++) {
        addBox(
          g,
          0.04,
          0.19,
          d * 0.65,
          -w * 0.32 + i * 0.055,
          (1 / rows) * h + 0.105,
          0,
          makeMat(bookColors[i % bookColors.length], 0.85),
        );
      }
      addContactShadow(g, w * 1.12, d * 1.15, 0.24);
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
      const bodyMat = makeMat(baseColor ?? '#f0efe9', 0.4, 0.08);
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
      addBox(g, w * 0.86, 0.62, 0.025, 0, h + 0.46, -d / 2 + 0.03, makeMat('#3a352f', 0.5));
      addBox(g, w * 0.8, 0.56, 0.015, 0, h + 0.46, -d / 2 + 0.045, mirrorMat, false, false);
      addContactShadow(g, w * 1.12, d * 1.14, 0.24);
      break;
    }

    case 'shower': {
      const trayMat = makeMat('#e8e6df', 0.55);
      const frameMat = makeMat('#2e2b27', 0.45, 0.35);
      const glassMat = new THREE.MeshStandardMaterial({
        color: '#d8e8ee',
        roughness: 0.1,
        transparent: true,
        opacity: 0.28,
      });
      const chromeMat = makeMat('#b0b5ba', 0.2, 0.85);
      addBox(g, w, 0.06, d, 0, 0.03, 0, trayMat, false, true);
      addBox(g, w * 0.68, h, 0.025, -w * 0.16, h / 2, d / 2 - 0.02, glassMat, false, false);
      addBox(g, w * 0.68, 0.035, 0.035, -w * 0.16, h, d / 2 - 0.02, frameMat);
      addBox(g, 0.035, h, 0.035, w * 0.18, h / 2, d / 2 - 0.02, frameMat);
      // Riser pole + wall mounting brackets + horizontal elbow arm connecting solidly into rain showerhead!
      const riserZ = -d / 2 + 0.05;
      const headZ = -d / 2 + 0.18;
      const topPipeY = h * 0.92;
      addCyl(g, 0.012, 0.012, h * 0.76, 10, 0, h * 0.54, riserZ, chromeMat);
      addBox(g, 0.024, 0.024, 0.05, 0, h * 0.26, -d / 2 + 0.025, chromeMat, false, false);
      addBox(g, 0.024, 0.024, 0.05, 0, h * 0.86, -d / 2 + 0.025, chromeMat, false, false);
      // Horizontal elbow pipe + short drop neck connecting riser top directly into showerhead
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
      const fabMat = makeMat(baseColor ?? '#a4a9ae', 0.94, 0.01, { map: getWovenMeshTexture() });
      const rodMat = makeMat('#dad7d0', 0.4, 0.3);
      addCyl(g, 0.012, 0.012, w + 0.14, 10, 0, h, 0, rodMat, false, false).rotation.z = Math.PI / 2;
      const folds = Math.max(6, Math.round(w * 7));
      const foldR = Math.max(0.026, (w / folds) * 0.68);
      for (let i = 0; i < folds; i++) {
        const fx = -w / 2 + (i + 0.5) * (w / folds);
        const fz = Math.sin(i * 1.7) * (d * 0.22);
        const pleat = addCyl(g, foldR * 0.9, foldR, h, 8, fx, h / 2, fz, fabMat, false, true);
        pleat.scale.set(1, 1, Math.min(1.4, (d * 0.55) / foldR));
      }
      break;
    }

    case 'wall_poster': {
      const rodMat = makeMat('#eceae4', 0.5);
      const artTex = getPosterTexture(
        item.image_url,
        baseColor ?? '#d8cde8',
        accent ?? '#59487a',
        options?.onAssetLoad,
      );
      const artMat = new THREE.MeshStandardMaterial({ map: artTex, roughness: 0.72, metalness: 0.02 });
      addCyl(g, 0.01, 0.01, w + 0.06, 10, 0, h / 2, 0.015, rodMat, false, false).rotation.z = Math.PI / 2;
      addCyl(g, 0.01, 0.01, w + 0.06, 10, 0, -h / 2, 0.015, rodMat, false, false).rotation.z = Math.PI / 2;
      const poster = new THREE.Mesh(new THREE.PlaneGeometry(w, h), artMat);
      poster.position.set(0, 0, 0.014);
      g.add(poster);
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

  // Share book material palette & merge static same-material sub-parts inside each furniture item
  mergeGroupByMaterial(g);

  g.position.set(item.x, item.y ?? 0, item.z);
  g.rotation.y = (item.rotation ?? 0) * DEG2RAD;
  tagTree(g, { category: 'furniture', id: item.id });
  parent.add(g);
  return g;
}
