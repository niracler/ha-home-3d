import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { getContactShadowTexture } from '../textures';

export const DEG2RAD = Math.PI / 180;

export function makeMat(
  color: string | number,
  roughness = 0.78,
  metalness = 0.05,
  extra?: Partial<THREE.MeshStandardMaterialParameters>,
): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    color,
    roughness,
    metalness,
    ...extra,
  });
}

export function addBox(
  parent: THREE.Object3D,
  w: number,
  h: number,
  d: number,
  x: number,
  y: number,
  z: number,
  mat: THREE.Material,
  cast = false,
  receive = true,
): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  mesh.position.set(x, y, z);
  mesh.castShadow = cast;
  mesh.receiveShadow = receive;
  parent.add(mesh);
  return mesh;
}

export function addCyl(
  parent: THREE.Object3D,
  radiusTop: number,
  radiusBottom: number,
  height: number,
  radialSegments: number,
  x: number,
  y: number,
  z: number,
  mat: THREE.Material,
  cast = false,
  receive = true,
): THREE.Mesh {
  const mesh = new THREE.Mesh(
    new THREE.CylinderGeometry(radiusTop, radiusBottom, height, radialSegments),
    mat,
  );
  mesh.position.set(x, y, z);
  mesh.castShadow = cast;
  mesh.receiveShadow = receive;
  parent.add(mesh);
  return mesh;
}

/**
 * Creates a rounded-corner vertical prism centered around (x, y, z) whose FINAL
 * beveled bounding box matches the exact nominal (w × h × d) dimensions with zero bloat.
 * Curve segments are capped at 3 for lightweight procedural triangle counts.
 */
export function addRoundedBox(
  parent: THREE.Object3D,
  w: number,
  h: number,
  d: number,
  radius: number,
  x: number,
  y: number,
  z: number,
  mat: THREE.Material,
  options?: {
    cast?: boolean;
    receive?: boolean;
    bevel?: number;
    curveSegments?: number;
  },
): THREE.Mesh {
  const rawBevel = options?.bevel ?? 0.008;
  const bevel = Math.min(rawBevel, h * 0.2, w * 0.18, d * 0.18);
  const bevelEnabled = bevel > 0.0005;
  const bevelSize = bevelEnabled ? bevel * 0.75 : 0;

  // Pre-subtract bevelSize * 2 so extruded + beveled outer bounds equal exact w × d
  const innerW = Math.max(0.004, w - bevelSize * 2);
  const innerD = Math.max(0.004, d - bevelSize * 2);
  const r = Math.min(Math.max(0.001, radius - bevelSize), innerW * 0.45, innerD * 0.45);
  const hw = innerW / 2;
  const hd = innerD / 2;

  const shape = new THREE.Shape();
  shape.moveTo(-hw + r, -hd);
  shape.lineTo(hw - r, -hd);
  shape.quadraticCurveTo(hw, -hd, hw, -hd + r);
  shape.lineTo(hw, hd - r);
  shape.quadraticCurveTo(hw, hd, hw - r, hd);
  shape.lineTo(-hw + r, hd);
  shape.quadraticCurveTo(-hw, hd, -hw, hd - r);
  shape.lineTo(-hw, -hd + r);
  shape.quadraticCurveTo(-hw, -hd, -hw + r, -hd);

  const depth = Math.max(0.004, h - (bevelEnabled ? bevel * 2 : 0));
  const curveSegments = Math.min(3, Math.max(2, options?.curveSegments ?? 3));
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled,
    bevelThickness: bevel,
    bevelSize,
    bevelSegments: 2,
    curveSegments,
  });
  // ExtrudeGeometry extrudes along +Z; rotate so extrusion runs vertically along +Y and center on Y=0
  geo.rotateX(-Math.PI / 2);
  geo.translate(0, -depth / 2, 0);

  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(x, y, z);
  mesh.castShadow = options?.cast ?? false;
  mesh.receiveShadow = options?.receive ?? true;
  parent.add(mesh);
  return mesh;
}

/**
 * Adds a soft Heyanpo-style contact shadow plane directly beneath floor-standing
 * furniture or appliances so nothing ever appears to float.
 * Raycasting is disabled so contact shadows never intercept pointer hits.
 */
export function addContactShadow(
  parent: THREE.Object3D,
  width: number,
  depth: number,
  opacity = 0.28,
  offsetX = 0,
  offsetZ = 0,
  y = 0.004,
): THREE.Mesh {
  const tex = getContactShadowTexture();
  const mat = new THREE.MeshBasicMaterial({
    map: tex,
    transparent: true,
    opacity,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, depth), mat);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.set(offsetX, y, offsetZ);
  mesh.renderOrder = 1;
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  mesh.userData.isContactShadow = true;
  mesh.userData.isHitProxy = true;
  mesh.raycast = () => {};
  parent.add(mesh);
  return mesh;
}

export function tagTree(
  group: THREE.Object3D,
  meta: { category: 'furniture' | 'device' | 'sprite' | 'room' | 'wall'; id: string },
): void {
  group.userData = { ...group.userData, ...meta };
  group.traverse((child) => {
    child.userData = { ...child.userData, ...meta };
  });
}

function normalizeForBatch(
  geo: THREE.BufferGeometry,
  matrix: THREE.Matrix4,
  color?: THREE.Color,
): THREE.BufferGeometry {
  const out = geo.index ? geo.toNonIndexed() : geo.clone();
  out.applyMatrix4(matrix);
  if (!out.attributes.normal) {
    out.computeVertexNormals();
  }
  if (!out.attributes.uv) {
    const count = out.attributes.position.count;
    out.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
  }
  for (const key of Object.keys(out.attributes)) {
    if (key !== 'position' && key !== 'normal' && key !== 'uv') {
      out.deleteAttribute(key);
    }
  }
  if (color) {
    const count = out.attributes.position.count;
    const arr = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      arr[i * 3] = color.r;
      arr[i * 3 + 1] = color.g;
      arr[i * 3 + 2] = color.b;
    }
    out.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  }
  out.clearGroups();
  return out;
}

/**
 * Merges static sub-meshes inside a single furniture or device root group into minimal draw calls:
 * 1) Untextured, non-emissive opaque `MeshStandardMaterial` meshes are batched into vertex-colored
 *    merged meshes grouped by quantized (roughness, metalness, shadow flags) — collapsing multi-color
 *    props like anime figures, books, appliances, and PC internals from 40+ draw calls down to 2–4!
 * 2) Textured, emissive, or transparent non-animated meshes sharing identical material reference
 *    are also merged together.
 * Animated subtrees (`spinGroup`/`mistGroup`/`airflowGroup`), hit proxies, and contact shadows are untouched.
 */
export function mergeGroupByMaterial(
  root: THREE.Group,
  excludeSubtrees?: Iterable<THREE.Object3D | undefined>,
  excludeMaterials?: Iterable<THREE.Material | undefined>,
): void {
  const excluded = new Set<THREE.Object3D>();
  if (excludeSubtrees) {
    for (const obj of excludeSubtrees) {
      if (obj) excluded.add(obj);
    }
  }
  const protectedMats = new Set<THREE.Material>();
  if (excludeMaterials) {
    for (const mat of excludeMaterials) {
      if (mat) protectedMats.add(mat);
    }
  }

  root.updateMatrixWorld(true);
  const invRoot = root.matrixWorld.clone().invert();

  const matIds = new WeakMap<THREE.Material, number>();
  let nextMatId = 1;
  const getMatId = (mat: THREE.Material): number => {
    let id = matIds.get(mat);
    if (!id) {
      id = nextMatId++;
      matIds.set(mat, id);
    }
    return id;
  };

  interface Batch {
    vertexColor: boolean;
    mat: THREE.Material;
    roughness?: number;
    metalness?: number;
    castShadow: boolean;
    receiveShadow: boolean;
    renderOrder: number;
    meshes: THREE.Mesh[];
  }
  const batches = new Map<string, Batch>();

  const isPlainColorStandard = (mat: THREE.Material): mat is THREE.MeshStandardMaterial => {
    if (!(mat instanceof THREE.MeshStandardMaterial)) return false;
    if (protectedMats.has(mat)) return false;
    if (mat.transparent || mat.alphaTest > 0) return false;
    if (mat.map || mat.emissiveMap || mat.normalMap || mat.roughnessMap || mat.metalnessMap || mat.alphaMap) {
      return false;
    }
    if (mat.emissiveIntensity > 0 && mat.emissive.getHex() !== 0) return false;
    if (mat.side !== THREE.FrontSide) return false;
    return true;
  };

  const walk = (node: THREE.Object3D): void => {
    if (excluded.has(node)) return;
    if (node instanceof THREE.Mesh) {
      if (
        !node.userData?.isHitProxy &&
        !node.userData?.isContactShadow &&
        !Array.isArray(node.material) &&
        node.material &&
        node.material.visible !== false &&
        node.geometry
      ) {
        if (isPlainColorStandard(node.material)) {
          // Quantize roughness into 3 visual bands (glossy <=0.35, satin <=0.65, matte >0.65)
          // and metalness into 2 bands (dielectric vs metallic) for aggressive draw-call batching
          const rq = node.material.roughness <= 0.35 ? 0.25 : node.material.roughness <= 0.65 ? 0.52 : 0.86;
          const mq = node.material.metalness >= 0.3 ? 0.5 : 0.05;
          const key = `vc:${rq.toFixed(2)}:${mq.toFixed(2)}:${node.castShadow ? 1 : 0}:${node.receiveShadow ? 1 : 0}:${node.renderOrder}`;
          let batch = batches.get(key);
          if (!batch) {
            batch = {
              vertexColor: true,
              mat: node.material,
              roughness: rq,
              metalness: mq,
              castShadow: node.castShadow,
              receiveShadow: node.receiveShadow,
              renderOrder: node.renderOrder,
              meshes: [],
            };
            batches.set(key, batch);
          }
          batch.meshes.push(node);
        } else if (!node.material.transparent) {
          const key = `mat:${getMatId(node.material)}:${node.castShadow ? 1 : 0}:${node.receiveShadow ? 1 : 0}:${node.renderOrder}`;
          let batch = batches.get(key);
          if (!batch) {
            batch = {
              vertexColor: false,
              mat: node.material,
              castShadow: node.castShadow,
              receiveShadow: node.receiveShadow,
              renderOrder: node.renderOrder,
              meshes: [],
            };
            batches.set(key, batch);
          }
          batch.meshes.push(node);
        } else if (!protectedMats.has(node.material)) {
          // Safe to merge same-material static transparent parts (e.g. PC glass panes / glass edge lines / cabinet shelves)
          const key = `tr:${getMatId(node.material)}:${node.renderOrder}`;
          let batch = batches.get(key);
          if (!batch) {
            batch = {
              vertexColor: false,
              mat: node.material,
              castShadow: false,
              receiveShadow: false,
              renderOrder: node.renderOrder,
              meshes: [],
            };
            batches.set(key, batch);
          }
          batch.meshes.push(node);
        }
      }
    }
    for (const child of [...node.children]) {
      walk(child);
    }
  };
  walk(root);

  const relMatrix = new THREE.Matrix4();
  const toDisposeGeos = new Set<THREE.BufferGeometry>();
  const toDisposeMats = new Set<THREE.Material>();

  for (const batch of batches.values()) {
    if (batch.meshes.length < 2) continue;
    const geos: THREE.BufferGeometry[] = [];
    for (const mesh of batch.meshes) {
      relMatrix.multiplyMatrices(invRoot, mesh.matrixWorld);
      const col = batch.vertexColor ? (mesh.material as THREE.MeshStandardMaterial).color : undefined;
      geos.push(normalizeForBatch(mesh.geometry, relMatrix, col));
    }
    const merged = mergeGeometries(geos, false);
    for (const g of geos) g.dispose();
    if (!merged) continue;

    for (const mesh of batch.meshes) {
      toDisposeGeos.add(mesh.geometry);
      if (batch.vertexColor && !Array.isArray(mesh.material)) {
        toDisposeMats.add(mesh.material);
      }
      mesh.parent?.remove(mesh);
    }

    const finalMat = batch.vertexColor
      ? new THREE.MeshStandardMaterial({
          color: '#ffffff',
          vertexColors: true,
          roughness: batch.roughness ?? 0.6,
          metalness: batch.metalness ?? 0.05,
        })
      : batch.mat;

    const combined = new THREE.Mesh(merged, finalMat);
    combined.castShadow = batch.castShadow;
    combined.receiveShadow = batch.receiveShadow;
    combined.renderOrder = batch.renderOrder;
    root.add(combined);
  }

  const stillReferencedGeos = new Set<THREE.BufferGeometry>();
  const stillReferencedMats = new Set<THREE.Material>();
  root.traverse((c) => {
    if (c instanceof THREE.Mesh) {
      if (c.geometry) stillReferencedGeos.add(c.geometry);
      const mats = Array.isArray(c.material) ? c.material : [c.material];
      for (const m of mats) if (m) stillReferencedMats.add(m);
    }
  });
  for (const geo of toDisposeGeos) {
    if (!stillReferencedGeos.has(geo)) geo.dispose();
  }
  for (const mat of toDisposeMats) {
    if (!stillReferencedMats.has(mat)) mat.dispose();
  }
}
