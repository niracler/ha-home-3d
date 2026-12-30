import * as THREE from 'three';
import {
  createFeatheredAirflowTexture,
  createMusicNoteTexture,
  createSoftMistRingTexture,
} from './interactions.ts';

export interface EffectElement {
  mesh: THREE.Mesh;
  material: THREE.MeshBasicMaterial;
  basePosition: THREE.Vector3;
  phaseOffset: number;
  isRing?: boolean;
}

export interface DeviceEffectRig {
  kind: 'airflow' | 'fan_breeze' | 'updraft' | 'scent_mist' | 'music_notes';
  group: THREE.Group;
  elements: EffectElement[];
  active: boolean;
  speed: number;
  maxOpacity: number;
  travelDistance: number;
}

export interface SelectionFrameRig {
  group: THREE.Group;
  fillMesh: THREE.Mesh;
  fillMat: THREE.MeshBasicMaterial;
  cornerBars: THREE.Mesh[];
  cornerBarMat: THREE.MeshBasicMaterial;
  wireframe: THREE.LineSegments;
  wireMat: THREE.LineBasicMaterial;
}

export interface EffectTextureCache {
  airflow: THREE.CanvasTexture | null;
  mistRing: THREE.CanvasTexture | null;
  musicNotes: [THREE.CanvasTexture | null, THREE.CanvasTexture | null];
}

export interface EffectResourceSink {
  geometries: Set<THREE.BufferGeometry>;
  materials: Set<THREE.Material>;
  textures: EffectTextureCache;
}

export interface CreateDeviceEffectOptions {
  kind: DeviceEffectRig['kind'];
  node: THREE.Object3D;
  nodeBox: THREE.Box3;
  boxSize: THREE.Vector3;
  boxCenterWorld: THREE.Vector3;
  dioramaCenter: THREE.Vector3;
  clipPlane: THREE.Plane | null;
  resources: EffectResourceSink;
  colorHex?: number;
  maxOpacity?: number;
  louverPose?: { position: THREE.Vector3; rotationY: number } | null;
  rotorNode?: THREE.Object3D | null;
}

/**
 * Builds unit-cube (`[-0.5, 0.5]^3`) 8-corner architectural L-bracket line segments so hovered and
 * inspected 3D objects receive an unmistakable 3D frame without obscuring their interior silhouette.
 */
export function createCornerBracketBoxGeometry(armFraction = 0.24): THREE.BufferGeometry {
  const half = 0.5;
  const arm = Math.max(0.05, Math.min(0.45, armFraction));
  const positions: number[] = [];
  for (const sx of [-1, 1]) {
    for (const sy of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const cx = sx * half;
        const cy = sy * half;
        const cz = sz * half;
        positions.push(cx, cy, cz, cx - sx * arm, cy, cz);
        positions.push(cx, cy, cz, cx, cy - sy * arm, cz);
        positions.push(cx, cy, cz, cx, cy, cz - sz * arm);
      }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  return geo;
}

export function createSelectionFrameRig(
  scene: THREE.Scene,
  colorHex: number,
  isActive: boolean,
): SelectionFrameRig {
  const group = new THREE.Group();
  group.visible = false;
  group.userData.hakoniwaInternal = true;

  const makePlaneMat = (opacity: number) =>
    new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity,
      depthWrite: false,
      toneMapped: false,
      side: THREE.DoubleSide,
    });

  const fillGeo = new THREE.PlaneGeometry(1, 1);
  fillGeo.rotateX(-Math.PI / 2);
  const fillMat = makePlaneMat(isActive ? 0.16 : 0.11);
  const fillMesh = new THREE.Mesh(fillGeo, fillMat);
  fillMesh.renderOrder = isActive ? 5 : 3;
  fillMesh.userData.hakoniwaInternal = true;
  group.add(fillMesh);

  const cornerBarGeo = new THREE.PlaneGeometry(1, 1);
  cornerBarGeo.rotateX(-Math.PI / 2);
  const cornerBarMat = makePlaneMat(isActive ? 0.96 : 0.88);
  const cornerBars: THREE.Mesh[] = [];
  for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) {
    for (const axis of ['x', 'z'] as const) {
      const bar = new THREE.Mesh(cornerBarGeo, cornerBarMat);
      bar.userData = { sx, sz, axis, hakoniwaInternal: true };
      bar.renderOrder = isActive ? 6 : 4;
      group.add(bar);
      cornerBars.push(bar);
    }
  }

  const wireGeo = createCornerBracketBoxGeometry(0.28);
  const wireMat = new THREE.LineBasicMaterial({
    color: colorHex,
    transparent: true,
    opacity: isActive ? 0.95 : 0.85,
    depthWrite: false,
    toneMapped: false,
  });
  const wireframe = new THREE.LineSegments(wireGeo, wireMat);
  wireframe.renderOrder = isActive ? 7 : 5;
  wireframe.userData.hakoniwaInternal = true;
  group.add(wireframe);

  scene.add(group);
  return { group, fillMesh, fillMat, cornerBars, cornerBarMat, wireframe, wireMat };
}

export function disposeSelectionFrameRig(rig: SelectionFrameRig): void {
  rig.group.removeFromParent();
  rig.fillMesh.geometry.dispose();
  rig.fillMat.dispose();
  rig.cornerBars[0]?.geometry.dispose();
  rig.cornerBarMat.dispose();
  rig.wireframe.geometry.dispose();
  rig.wireMat.dispose();
}

export function positionSelectionFrameOnBox(
  frame: SelectionFrameRig,
  box: THREE.Box3,
  accentHex: number,
  tmpCenter: THREE.Vector3,
  tmpSize: THREE.Vector3,
): void {
  if (box.isEmpty()) {
    frame.group.visible = false;
    return;
  }
  box.getCenter(tmpCenter);
  box.getSize(tmpSize);

  const pad = 0.065;
  const w = Math.max(0.26, tmpSize.x + pad * 2);
  const h = Math.max(0.20, tmpSize.y + pad * 1.6);
  const d = Math.max(0.26, tmpSize.z + pad * 2);
  const baseY = Math.max(0.014, box.min.y + 0.01);

  frame.fillMat.color.setHex(accentHex);
  frame.cornerBarMat.color.setHex(accentHex);
  frame.wireMat.color.setHex(accentHex);

  frame.group.position.set(tmpCenter.x, baseY, tmpCenter.z);
  frame.fillMesh.scale.set(w, 1, d);
  frame.fillMesh.position.set(0, 0, 0);

  const arm = THREE.MathUtils.clamp(Math.min(w, d) * 0.30, 0.075, 0.24);
  const thick = 0.028;
  const hw = w / 2;
  const hd = d / 2;
  for (const bar of frame.cornerBars) {
    const { sx, sz, axis } = bar.userData as { sx: number; sz: number; axis: 'x' | 'z' };
    if (axis === 'x') {
      bar.scale.set(arm, 1, thick);
      bar.position.set(sx * (hw - arm / 2), 0.002, sz * (hd - thick / 2));
    } else {
      bar.scale.set(thick, 1, arm);
      bar.position.set(sx * (hw - thick / 2), 0.002, sz * (hd - arm / 2));
    }
  }

  frame.wireframe.position.set(0, tmpCenter.y - baseY, 0);
  frame.wireframe.scale.set(w, h, d);
  frame.group.visible = true;
}

function ensureAirflowTexture(cache: EffectTextureCache): THREE.CanvasTexture | null {
  if (!cache.airflow) cache.airflow = createFeatheredAirflowTexture();
  return cache.airflow;
}

function ensureMistTexture(cache: EffectTextureCache): THREE.CanvasTexture | null {
  if (!cache.mistRing) cache.mistRing = createSoftMistRingTexture();
  return cache.mistRing;
}

function ensureMusicTextures(
  cache: EffectTextureCache,
): [THREE.CanvasTexture | null, THREE.CanvasTexture | null] {
  if (!cache.musicNotes[0]) {
    cache.musicNotes = [createMusicNoteTexture('♪'), createMusicNoteTexture('♫')];
  }
  return cache.musicNotes;
}

function addEffectSprite(
  group: THREE.Group,
  elements: EffectElement[],
  resources: EffectResourceSink,
  geo: THREE.BufferGeometry,
  map: THREE.CanvasTexture | null,
  colorHex: number,
  clipPlanes: THREE.Plane[],
  basePosition: THREE.Vector3,
  phaseOffset: number,
  opts?: { rotationX?: number; isRing?: boolean },
): void {
  const mat = new THREE.MeshBasicMaterial({
    map,
    color: colorHex,
    transparent: true,
    opacity: 0,
    toneMapped: false,
    side: THREE.DoubleSide,
    depthWrite: false,
    clippingPlanes: clipPlanes,
  });
  resources.materials.add(mat);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.copy(basePosition);
  if (opts?.rotationX !== undefined) {
    mesh.rotation.x = opts.rotationX;
  }
  mesh.userData.hakoniwaInternal = true;
  group.add(mesh);
  elements.push({ mesh, material: mat, basePosition, phaseOffset, isRing: opts?.isRing });
}

/**
 * Unified data-driven factory for all 5 overview appliance visual effects (AC airflow, standing
 * fan breeze, purifier/dehumidifier updraft, diffuser mist, and speaker music notes).
 */
export function createDeviceEffectRig(opts: CreateDeviceEffectOptions): DeviceEffectRig {
  const { kind, node, nodeBox, boxSize, boxCenterWorld, dioramaCenter, clipPlane, resources } = opts;
  const group = new THREE.Group();
  group.userData.hakoniwaInternal = true;
  group.visible = false;

  const clipPlanes = clipPlane ? [clipPlane] : [];
  const elements: EffectElement[] = [];
  const trackGeo = (geo: THREE.BufferGeometry) => {
    resources.geometries.add(geo);
    return geo;
  };

  let speed = 0.68;
  let maxOpacity = opts.maxOpacity ?? 0.68;
  let travelDistance = 0.62;

  if (kind === 'airflow') {
    if (opts.louverPose) {
      group.position.copy(opts.louverPose.position);
      group.rotation.y = opts.louverPose.rotationY;
    } else {
      const inward = new THREE.Vector3(dioramaCenter.x - boxCenterWorld.x, 0, dioramaCenter.z - boxCenterWorld.z);
      if (inward.lengthSq() > 1e-4) inward.normalize();
      else inward.set(0, 0, 1);
      const offset = Math.min(boxSize.x, boxSize.z) * 0.5 + 0.04;
      const originWorld = new THREE.Vector3(
        boxCenterWorld.x + inward.x * offset,
        nodeBox.min.y + 0.02,
        boxCenterWorld.z + inward.z * offset,
      );
      group.position.copy(node.worldToLocal(originWorld));
      const localInward = inward.clone().applyQuaternion(node.getWorldQuaternion(new THREE.Quaternion()).invert());
      group.rotation.y = Math.atan2(localInward.x, localInward.z);
    }
    const span = Math.max(0.38, Math.max(boxSize.x, boxSize.z) * 0.78);
    const bladeGeo = trackGeo(new THREE.PlaneGeometry(0.16, 0.72));
    const tex = ensureAirflowTexture(resources.textures);
    for (let i = 0; i < 5; i++) {
      addEffectSprite(
        group, elements, resources, bladeGeo, tex, opts.colorHex ?? 0x4bd8ff, clipPlanes,
        new THREE.Vector3((i - 2) * (span * 0.22), -0.06, 0.10), i / 5, { rotationX: -0.82 },
      );
    }
    speed = 0.85;
    maxOpacity = opts.maxOpacity ?? 0.72;
    travelDistance = 0.78;
  } else if (kind === 'fan_breeze' && opts.rotorNode) {
    node.updateMatrixWorld(true);
    opts.rotorNode.updateMatrixWorld(true);
    const localRotor = node.worldToLocal(opts.rotorNode.getWorldPosition(new THREE.Vector3()));
    group.position.set(localRotor.x, localRotor.y, localRotor.z + 0.09);

    const wispGeo = trackGeo(new THREE.PlaneGeometry(0.13, 0.62));
    wispGeo.rotateX(Math.PI / 2);
    const ringGeo = trackGeo(new THREE.PlaneGeometry(0.36, 0.36));
    const airflowTex = ensureAirflowTexture(resources.textures);
    const mistTex = ensureMistTexture(resources.textures);
    for (let i = 0; i < 5; i++) {
      addEffectSprite(
        group, elements, resources, wispGeo, airflowTex, 0x7aefff, clipPlanes,
        new THREE.Vector3((i - 2) * 0.085, i % 2 === 0 ? 0.045 : -0.045, 0.06), i / 5,
      );
    }
    for (let r = 0; r < 2; r++) {
      addEffectSprite(
        group, elements, resources, ringGeo, mistTex, 0x8ef2ff, clipPlanes,
        new THREE.Vector3(0, 0, 0.06), r * 0.5, { isRing: true },
      );
    }
    speed = 0.96;
    maxOpacity = opts.maxOpacity ?? 0.68;
    travelDistance = 0.92;
  } else if (kind === 'updraft') {
    group.position.copy(node.worldToLocal(new THREE.Vector3(boxCenterWorld.x, nodeBox.max.y + 0.02, boxCenterWorld.z)));
    const wispGeo = trackGeo(new THREE.PlaneGeometry(0.13, 0.44));
    const ringGeo = trackGeo(new THREE.PlaneGeometry(0.36, 0.36));
    ringGeo.rotateX(-Math.PI / 2);
    const airflowTex = ensureAirflowTexture(resources.textures);
    const mistTex = ensureMistTexture(resources.textures);
    const color = opts.colorHex ?? 0x5ef2ad;
    const spread = Math.max(0.055, Math.min(boxSize.x, boxSize.z) * 0.28);
    for (let i = 0; i < 5; i++) {
      const angle = (i / 5) * Math.PI * 2;
      addEffectSprite(
        group, elements, resources, wispGeo, airflowTex, color, clipPlanes,
        new THREE.Vector3(Math.cos(angle) * spread, 0.06, Math.sin(angle) * spread), i / 5,
      );
    }
    for (let r = 0; r < 2; r++) {
      addEffectSprite(
        group, elements, resources, ringGeo, mistTex, color, clipPlanes,
        new THREE.Vector3(0, 0.04, 0), r * 0.5, { isRing: true },
      );
    }
    speed = 0.68;
    travelDistance = 0.62;
  } else if (kind === 'scent_mist') {
    group.position.copy(node.worldToLocal(new THREE.Vector3(boxCenterWorld.x, nodeBox.max.y + 0.02, boxCenterWorld.z)));
    const puffGeo = trackGeo(new THREE.PlaneGeometry(0.14, 0.14));
    const mistTex = ensureMistTexture(resources.textures);
    for (let i = 0; i < 4; i++) {
      addEffectSprite(
        group, elements, resources, puffGeo, mistTex, 0xffe094, clipPlanes,
        new THREE.Vector3((i - 1.5) * 0.024, 0.02, 0), i / 4,
      );
    }
    speed = 0.50;
    maxOpacity = 0.68;
    travelDistance = 0.52;
  } else if (kind === 'music_notes') {
    group.position.copy(node.worldToLocal(new THREE.Vector3(boxCenterWorld.x, nodeBox.max.y + 0.07, boxCenterWorld.z)));
    const noteGeo = trackGeo(new THREE.PlaneGeometry(0.20, 0.20));
    const notes = ensureMusicTextures(resources.textures);
    for (let i = 0; i < 3; i++) {
      addEffectSprite(
        group, elements, resources, noteGeo, notes[i % 2], 0xf07c3e, clipPlanes,
        new THREE.Vector3((i - 1) * 0.065, 0.03, 0), i / 3,
      );
    }
    speed = 0.48;
    maxOpacity = 0.94;
    travelDistance = 0.58;
  }

  node.add(group);
  return { kind, group, elements, active: false, speed, maxOpacity, travelDistance };
}

/**
 * Raycasts horizontal airflow/fan emitters against BVH-accelerated scene walls once at model load
 * so overview ribbons stop cleanly in front of adjacent partitions instead of piercing rooms.
 */
export function clampHorizontalEffectTravels(
  rigs: Iterable<{ bindingId: string; effectRig: DeviceEffectRig | null }>,
  pickableMeshes: readonly THREE.Mesh[],
  meshToBindingId: ReadonlyMap<THREE.Object3D, string>,
  raycaster: THREE.Raycaster,
): void {
  if (pickableMeshes.length === 0) return;
  const origin = new THREE.Vector3();
  const dir = new THREE.Vector3();
  const quat = new THREE.Quaternion();
  for (const { bindingId, effectRig: fx } of rigs) {
    if (!fx || (fx.kind !== 'fan_breeze' && fx.kind !== 'airflow')) continue;
    fx.group.updateMatrixWorld(true);
    fx.group.getWorldPosition(origin);
    fx.group.getWorldQuaternion(quat);
    dir.set(0, 0, 1).applyQuaternion(quat).normalize();
    if (fx.kind === 'airflow') {
      dir.y -= 0.45;
      dir.normalize();
    }
    raycaster.near = 0;
    raycaster.far = Infinity;
    raycaster.set(origin, dir);
    const hits = raycaster.intersectObjects(pickableMeshes as THREE.Mesh[], false);
    for (const hit of hits) {
      if (meshToBindingId.get(hit.object) === bindingId || hit.distance < 0.08) continue;
      const maxClear = Math.max(0.22, hit.distance - 0.14);
      if (maxClear < fx.travelDistance) fx.travelDistance = maxClear;
      break;
    }
  }
}

/**
 * Steps all active overview device effects in lockstep with `effectClockSec`.
 */
export function stepDeviceEffects(
  rigs: Iterable<DeviceEffectRig | null>,
  effectClockSec: number,
  camera: THREE.Camera,
  reducedMotion: boolean,
  tmpParentQuat: THREE.Quaternion,
): boolean {
  let anyActive = false;
  for (const fx of rigs) {
    if (!fx || !fx.active) continue;
    if (!reducedMotion) anyActive = true;
    const travel = fx.travelDistance;

    for (const el of fx.elements) {
      const p = reducedMotion
        ? 0.38 + el.phaseOffset * 0.28
        : (effectClockSec * fx.speed + el.phaseOffset) % 1;
      const alpha = reducedMotion
        ? fx.maxOpacity * 0.72
        : Math.sin(p * Math.PI) * fx.maxOpacity;
      el.material.opacity = alpha;
      const phaseAngle = p * Math.PI * 2 + el.phaseOffset * 6.28;

      if (fx.kind === 'airflow') {
        el.mesh.position.set(
          el.basePosition.x + Math.sin(phaseAngle) * 0.04,
          el.basePosition.y - p * (travel * 0.72),
          el.basePosition.z + p * travel,
        );
        const s = 0.76 + p * 0.52;
        el.mesh.scale.set(s, s, 1);
      } else if (fx.kind === 'fan_breeze') {
        if (el.isRing) {
          el.material.opacity = alpha * 0.82;
          el.mesh.position.set(el.basePosition.x, el.basePosition.y, el.basePosition.z + p * (travel * 0.88));
          el.mesh.scale.setScalar(0.42 + p * 0.92);
        } else {
          const lengthScale = Math.min(1, travel / 0.62);
          el.mesh.position.set(
            el.basePosition.x + Math.sin(phaseAngle) * 0.032,
            el.basePosition.y,
            el.basePosition.z + p * travel,
          );
          el.mesh.scale.set(0.75 + p * 0.45, 1, (0.72 + p * 0.58) * lengthScale);
        }
      } else if (fx.kind === 'updraft') {
        if (el.isRing) {
          el.material.opacity = alpha * 0.80;
          el.mesh.position.set(el.basePosition.x, el.basePosition.y + p * 0.56, el.basePosition.z);
          const s = 0.52 + p * 1.12;
          el.mesh.scale.set(s, 1, s);
        } else {
          el.mesh.position.set(
            el.basePosition.x + Math.sin(phaseAngle) * 0.032,
            el.basePosition.y + p * 0.62,
            el.basePosition.z,
          );
          fx.group.getWorldQuaternion(tmpParentQuat).invert().multiply(camera.quaternion);
          el.mesh.quaternion.copy(tmpParentQuat);
          const s = 0.78 + p * 0.52;
          el.mesh.scale.set(s, s, 1);
        }
      } else if (fx.kind === 'scent_mist') {
        el.mesh.position.set(
          el.basePosition.x + Math.sin(p * Math.PI * 2.5 + el.phaseOffset * 6.28) * 0.055,
          el.basePosition.y + p * 0.52,
          el.basePosition.z + Math.cos(phaseAngle) * 0.038,
        );
        fx.group.getWorldQuaternion(tmpParentQuat).invert().multiply(camera.quaternion);
        el.mesh.quaternion.copy(tmpParentQuat);
        el.mesh.scale.setScalar(0.72 + p * 1.15);
      } else if (fx.kind === 'music_notes') {
        el.mesh.position.set(
          el.basePosition.x + Math.sin(phaseAngle) * 0.085,
          el.basePosition.y + p * 0.58,
          el.basePosition.z,
        );
        fx.group.getWorldQuaternion(tmpParentQuat).invert().multiply(camera.quaternion);
        el.mesh.quaternion.copy(tmpParentQuat);
        el.mesh.scale.setScalar(0.80 + p * 0.42);
      }
    }
  }
  return anyActive;
}
