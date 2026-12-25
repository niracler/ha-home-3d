import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type {
  FloorMaterialKind,
  Home3DCardConfig,
  PixelSpriteConfig,
  RoomBounds,
  RoomConfig,
  WallConfig,
  WallOpening,
} from '../types';
import { getFloorTexture, getWallPanelTexture } from './textures';
import { getPixelSpriteTexture } from './pixel-sprites';
import { addBox, DEG2RAD, makeMat, tagTree } from './models/primitives';
import { buildFurniture } from './models/furniture';
import { buildDevice, type DeviceVisualHandle } from './models/devices';

export type { DeviceVisualHandle };

export interface DoorVisualHandle {
  entity?: string;
  pivot: THREE.Group;
  closedAngle: number;
  openAngle: number;
}

export interface WallCutawayHandle {
  id: string;
  isOuter: boolean;
  /** Midpoint of wall in XZ */
  midX: number;
  midZ: number;
  /** Outward unit normal in XZ (for outer walls, strictly points AWAY from the interior rooms) */
  normalX: number;
  normalZ: number;
  /** Adjacent room IDs (1 room for outer walls, 2 for interior partitions) */
  adjacentRoomIds: string[];
  fullHeight: number;
  cutawayHeight: number;
  /** Always-visible lower skirt (0..0.28m) */
  baseGroup: THREE.Group;
  /** Smoothly scaled upper wall (positioned at y = cutawayHeight, local y in [0, fullHeight - cutawayHeight]) */
  upperGroup: THREE.Group;
  /** Doors, windows, frames, glass inside upperGroup — hidden cleanly when open < 0.72 so they never look squashed */
  detailGroup: THREE.Group;
  /** Dark charcoal top cap at y = cutawayHeight shown when wall is lowered */
  cutawayCapMesh: THREE.Mesh;
  /** Solid meshes inside upperGroup (used for dynamic click wall-occlusion skipping + shadow toggling) */
  upperSolidMeshes: THREE.Mesh[];
  /** Wall-mounted items hidden when wall is lowered so nothing floats in mid-air */
  attachedObjects: THREE.Object3D[];
  /** Current animated openness 0 (cutaway skirt) .. 1 (full height) */
  currentOpen: number;
}

export interface BuiltSceneHandles {
  root: THREE.Group;
  interactiveObjects: THREE.Object3D[];
  deviceHandles: Map<string, DeviceVisualHandle>;
  doorHandles: DoorVisualHandle[];
  wallCutaways: WallCutawayHandle[];
  furnitureMeshes: Map<string, THREE.Group>;
  spriteMeshes: Map<string, THREE.Group>;
  roomCenterBounds: THREE.Box3;
  wallTopMaterials: THREE.MeshStandardMaterial[];
  wallSideMaterials: THREE.MeshStandardMaterial[];
  northMarkerMat?: THREE.MeshBasicMaterial;
}

const CUTAWAY_H = 0.28;

interface MergeBucket {
  geos: THREE.BufferGeometry[];
  mat: THREE.Material;
  castShadow: boolean;
  receiveShadow: boolean;
  name: string;
}

/**
 * Normalizes a geometry to non-indexed {position, normal, uv} attributes and bakes a transform
 * so `mergeGeometries` always succeeds cleanly with zero attribute mismatches or leaks.
 */
function prepareForMerge(
  src: THREE.BufferGeometry,
  matrix?: THREE.Matrix4,
): THREE.BufferGeometry {
  const geo = src.index ? src.toNonIndexed() : src.clone();
  src.dispose();
  if (matrix) {
    geo.applyMatrix4(matrix);
  }
  if (!geo.attributes.normal) {
    geo.computeVertexNormals();
  }
  if (!geo.attributes.uv) {
    const count = geo.attributes.position.count;
    geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
  }
  for (const key of Object.keys(geo.attributes)) {
    if (key !== 'position' && key !== 'normal' && key !== 'uv') {
      geo.deleteAttribute(key);
    }
  }
  geo.clearGroups();
  return geo;
}

function flushBucket(bucket: MergeBucket, parent: THREE.Object3D): THREE.Mesh | null {
  if (bucket.geos.length === 0) return null;
  const merged = mergeGeometries(bucket.geos, false);
  for (const g of bucket.geos) g.dispose();
  bucket.geos.length = 0;
  if (!merged) return null;
  const mesh = new THREE.Mesh(merged, bucket.mat);
  mesh.name = bucket.name;
  mesh.castShadow = bucket.castShadow;
  mesh.receiveShadow = bucket.receiveShadow;
  parent.add(mesh);
  return mesh;
}

/** Creates a BoxGeometry with baked world-scaled UVs on top/bottom or side faces. */
function makeBoxGeo(
  w: number,
  h: number,
  d: number,
  x: number,
  y: number,
  z: number,
  wallMatrix?: THREE.Matrix4,
  uvScale?: { u: number; v: number },
): THREE.BufferGeometry {
  const box = new THREE.BoxGeometry(w, h, d);
  const nonIndexed = box.toNonIndexed();
  box.dispose();
  if (uvScale) {
    const uv = nonIndexed.attributes.uv;
    for (let i = 0; i < uv.count; i++) {
      uv.setXY(i, uv.getX(i) * uvScale.u, uv.getY(i) * uvScale.v);
    }
  }
  nonIndexed.translate(x, y, z);
  return prepareForMerge(nonIndexed, wallMatrix);
}

function pointInBounds(x: number, z: number, b: RoomBounds, eps = 0.02): boolean {
  return x >= b.x - eps && x <= b.x + b.width + eps && z >= b.z - eps && z <= b.z + b.depth + eps;
}

function findRoomAt(x: number, z: number, rooms: RoomConfig[]): string | null {
  for (const room of rooms) {
    if (pointInBounds(x, z, room.bounds)) return room.id;
    if (room.extra_bounds) {
      for (const eb of room.extra_bounds) {
        if (pointInBounds(x, z, eb)) return room.id;
      }
    }
  }
  return null;
}

function detectWallTopology(
  wall: WallConfig,
  rooms: RoomConfig[],
): { isOuter: boolean; normalX: number; normalZ: number; adjacentRoomIds: string[] } {
  const dx = wall.x2 - wall.x1;
  const dz = wall.z2 - wall.z1;
  const len = Math.max(0.001, Math.hypot(dx, dz));
  const nAx = -dz / len;
  const nAz = dx / len;
  const nBx = dz / len;
  const nBz = -dx / len;

  const roomsA = new Set<string>();
  const roomsB = new Set<string>();
  const probe = 0.35;

  for (const t of [0.1, 0.25, 0.5, 0.75, 0.9]) {
    const px = wall.x1 + dx * t;
    const pz = wall.z1 + dz * t;
    const rA = findRoomAt(px + nAx * probe, pz + nAz * probe, rooms);
    if (rA) roomsA.add(rA);
    const rB = findRoomAt(px + nBx * probe, pz + nBz * probe, rooms);
    if (rB) roomsB.add(rB);
  }

  if (roomsA.size > 0 && roomsB.size === 0) {
    return { isOuter: true, normalX: nBx, normalZ: nBz, adjacentRoomIds: [...roomsA] };
  }
  if (roomsB.size > 0 && roomsA.size === 0) {
    return { isOuter: true, normalX: nAx, normalZ: nAz, adjacentRoomIds: [...roomsB] };
  }
  if (roomsA.size > 0 && roomsB.size > 0) {
    return {
      isOuter: false,
      normalX: nAx,
      normalZ: nAz,
      adjacentRoomIds: [...new Set([...roomsA, ...roomsB])],
    };
  }
  return { isOuter: true, normalX: nAx, normalZ: nAz, adjacentRoomIds: [] };
}

function buildRoomsMerged(rooms: RoomConfig[], parent: THREE.Group): void {
  if (rooms.length === 0) return;

  const roomsGroup = new THREE.Group();
  roomsGroup.name = 'rooms:merged';

  const floorThickness = 0.08;
  const plinthBucket: MergeBucket = {
    geos: [],
    mat: makeMat('#2f2a24', 0.9, 0.02),
    castShadow: false,
    receiveShadow: true,
    name: 'rooms:plinths',
  };

  const floorBuckets = new Map<FloorMaterialKind, MergeBucket>();
  const getFloorBucket = (kind: FloorMaterialKind): MergeBucket => {
    let bucket = floorBuckets.get(kind);
    if (!bucket) {
      const tex = getFloorTexture(kind);
      bucket = {
        geos: [],
        mat: new THREE.MeshStandardMaterial({
          map: tex,
          roughness: kind === 'tile' ? 0.62 : 0.85,
          metalness: 0.02,
        }),
        castShadow: false,
        receiveShadow: true,
        name: `rooms:floor:${kind}`,
      };
      floorBuckets.set(kind, bucket);
    }
    return bucket;
  };

  for (const room of rooms) {
    const bucket = getFloorBucket(room.floor);
    const scale = room.floor === 'oak' || room.floor === 'walnut' ? 0.55 : 0.7;
    const zones = [room.bounds, ...(room.extra_bounds ?? [])];

    for (const b of zones) {
      const floorGeo = makeBoxGeo(
        b.width,
        floorThickness,
        b.depth,
        b.x + b.width / 2,
        -floorThickness / 2,
        b.z + b.depth / 2,
        undefined,
        { u: Math.max(1, b.width * scale), v: Math.max(1, b.depth * scale) },
      );
      bucket.geos.push(floorGeo);

      const plinthGeo = makeBoxGeo(
        b.width + 0.04,
        0.09,
        b.depth + 0.04,
        b.x + b.width / 2,
        -floorThickness - 0.045,
        b.z + b.depth / 2,
      );
      plinthBucket.geos.push(plinthGeo);
    }
  }

  for (const bucket of floorBuckets.values()) {
    flushBucket(bucket, roomsGroup);
  }
  flushBucket(plinthBucket, roomsGroup);

  tagTree(roomsGroup, { category: 'room', id: 'rooms' });
  parent.add(roomsGroup);
}

interface WallSharedMaterials {
  lowerWallMat: THREE.MeshStandardMaterial;
  upperWallMat: THREE.MeshStandardMaterial;
  topCapMat: THREE.MeshStandardMaterial;
  baseboardMat: THREE.MeshStandardMaterial;
  frameMat: THREE.MeshStandardMaterial;
  casingMat: THREE.MeshStandardMaterial;
  casingTrimMat: THREE.MeshStandardMaterial;
  sillMat: THREE.MeshStandardMaterial;
  railMat: THREE.MeshStandardMaterial;
  thresholdMat: THREE.MeshStandardMaterial;
  glassMat: THREE.MeshStandardMaterial;
  doorMat: THREE.MeshStandardMaterial;
  panelInsetMat: THREE.MeshStandardMaterial;
  handleMat: THREE.MeshStandardMaterial;
  arcMat: THREE.LineBasicMaterial;
}

function buildWallsWithCutaways(
  walls: WallConfig[],
  rooms: RoomConfig[],
  parent: THREE.Group,
  doorHandles: DoorVisualHandle[],
  wallCutaways: WallCutawayHandle[],
  wallTopMats: THREE.MeshStandardMaterial[],
  wallSideMats: THREE.MeshStandardMaterial[],
): void {
  if (walls.length === 0) return;

  const mats: WallSharedMaterials = {
    lowerWallMat: makeMat('#f3efe6', 0.84, 0.01, { map: getWallPanelTexture(true) }),
    upperWallMat: makeMat('#f3efe6', 0.84, 0.01, { map: getWallPanelTexture(false) }),
    topCapMat: makeMat('#24201c', 0.92, 0.02),
    baseboardMat: makeMat('#f7f5ef', 0.68, 0.02),
    frameMat: makeMat('#3a352f', 0.48, 0.22),
    casingMat: makeMat('#f5f2eb', 0.66, 0.02),
    casingTrimMat: makeMat('#ece7dd', 0.68, 0.02),
    sillMat: makeMat('#eee9df', 0.42, 0.04),
    railMat: makeMat('#35312c', 0.48, 0.38),
    thresholdMat: makeMat('#c4b9a6', 0.65, 0.04),
    glassMat: new THREE.MeshStandardMaterial({
      color: '#d8e6eb',
      roughness: 0.1,
      metalness: 0.08,
      transparent: true,
      opacity: 0.25,
      depthWrite: false,
    }),
    doorMat: makeMat('#cbbda8', 0.7, 0.04),
    panelInsetMat: makeMat('#bfb09a', 0.74, 0.03),
    handleMat: makeMat('#3a352f', 0.28, 0.72),
    arcMat: new THREE.LineBasicMaterial({
      color: '#6e685f',
      transparent: true,
      opacity: 0.42,
    }),
  };

  wallSideMats.push(mats.lowerWallMat, mats.upperWallMat);
  wallTopMats.push(mats.topCapMat);

  // Railings stay always up and merged into one lightweight group (exempt from wall cutaway)
  const railingGroup = new THREE.Group();
  railingGroup.name = 'walls:railings-merged';
  const railMetalBucket: MergeBucket = {
    geos: [],
    mat: mats.railMat,
    castShadow: false,
    receiveShadow: true,
    name: 'walls:railings-metal',
  };
  const railCurbBucket: MergeBucket = {
    geos: [],
    mat: mats.lowerWallMat,
    castShadow: true,
    receiveShadow: true,
    name: 'walls:railings-curb',
  };
  const railGlassBucket: MergeBucket = {
    geos: [],
    mat: mats.glassMat,
    castShadow: false,
    receiveShadow: false,
    name: 'walls:railings-glass',
  };

  for (const wall of walls) {
    const dx = wall.x2 - wall.x1;
    const dz = wall.z2 - wall.z1;
    const length = Math.hypot(dx, dz);
    if (length < 0.05) continue;

    const angle = Math.atan2(dz, dx);
    const height = wall.height ?? (wall.style === 'railing' ? 0.95 : 1.85);
    const thickness = wall.thickness ?? (wall.style === 'railing' ? 0.07 : 0.14);

    if (wall.style === 'railing') {
      const wallMatrix = new THREE.Matrix4()
        .makeTranslation(wall.x1, 0, wall.z1)
        .multiply(new THREE.Matrix4().makeRotationY(-angle));
      railMetalBucket.geos.push(makeBoxGeo(length, 0.048, thickness, length / 2, height - 0.024, 0, wallMatrix));
      railCurbBucket.geos.push(
        makeBoxGeo(length, 0.12, thickness + 0.02, length / 2, 0.06, 0, wallMatrix, {
          u: Math.max(0.5, length * 0.8),
          v: 1,
        }),
      );
      railGlassBucket.geos.push(
        makeBoxGeo(length - 0.08, height - 0.2, 0.02, length / 2, 0.12 + (height - 0.2) / 2, 0, wallMatrix),
      );
      const posts = Math.max(2, Math.round(length / 0.85));
      for (let i = 0; i <= posts; i++) {
        const px = (i / posts) * length;
        railMetalBucket.geos.push(makeBoxGeo(0.038, height, 0.048, px, height / 2, 0, wallMatrix));
      }
      continue;
    }

    const handle = buildCutawayWall(wall, length, angle, height, thickness, rooms, mats, doorHandles);
    parent.add(handle.wallGroup);
    wallCutaways.push(handle.cutaway);
  }

  const m1 = flushBucket(railMetalBucket, railingGroup);
  const m2 = flushBucket(railCurbBucket, railingGroup);
  const m3 = flushBucket(railGlassBucket, railingGroup);
  if (m1 || m2 || m3) {
    tagTree(railingGroup, { category: 'wall', id: 'railings' });
    parent.add(railingGroup);
  }
}

function buildCutawayWall(
  wall: WallConfig,
  length: number,
  angle: number,
  fullHeight: number,
  thickness: number,
  rooms: RoomConfig[],
  mats: WallSharedMaterials,
  doorHandles: DoorVisualHandle[],
): { wallGroup: THREE.Group; cutaway: WallCutawayHandle } {
  const cutawayHeight = Math.min(CUTAWAY_H, Math.max(0.12, fullHeight * 0.4));
  const topo = detectWallTopology(wall, rooms);

  const wallGroup = new THREE.Group();
  wallGroup.name = `wall:${wall.id}`;
  wallGroup.position.set(wall.x1, 0, wall.z1);
  wallGroup.rotation.y = -angle;

  const baseGroup = new THREE.Group();
  baseGroup.name = `wall-base:${wall.id}`;
  wallGroup.add(baseGroup);

  const upperGroup = new THREE.Group();
  upperGroup.name = `wall-upper:${wall.id}`;
  upperGroup.position.y = cutawayHeight;
  wallGroup.add(upperGroup);

  const detailGroup = new THREE.Group();
  detailGroup.name = `wall-detail:${wall.id}`;
  upperGroup.add(detailGroup);

  // Per-wall buckets (reusing shared materials so material count & draw calls stay lean)
  const baseBodyBucket: MergeBucket = {
    geos: [],
    mat: mats.lowerWallMat,
    castShadow: true,
    receiveShadow: true,
    name: `wall:${wall.id}:base-body`,
  };
  const baseTrimBucket: MergeBucket = {
    geos: [],
    mat: mats.baseboardMat,
    castShadow: false,
    receiveShadow: true,
    name: `wall:${wall.id}:baseboard`,
  };
  const thresholdBucket: MergeBucket = {
    geos: [],
    mat: mats.thresholdMat,
    castShadow: false,
    receiveShadow: true,
    name: `wall:${wall.id}:threshold`,
  };
  const cutawayCapBucket: MergeBucket = {
    geos: [],
    mat: mats.topCapMat,
    castShadow: false,
    receiveShadow: false,
    name: `wall:${wall.id}:cutaway-cap`,
  };

  const upperBodyBucket: MergeBucket = {
    geos: [],
    mat: mats.upperWallMat,
    castShadow: true,
    receiveShadow: true,
    name: `wall:${wall.id}:upper-body`,
  };
  const upperTopCapBucket: MergeBucket = {
    geos: [],
    mat: mats.topCapMat,
    castShadow: false,
    receiveShadow: false,
    name: `wall:${wall.id}:upper-cap`,
  };

  // Detail buckets inside detailGroup (local Y shifted by -cutawayHeight)
  const frameBucket: MergeBucket = {
    geos: [],
    mat: mats.frameMat,
    castShadow: false,
    receiveShadow: true,
    name: `wall:${wall.id}:frames`,
  };
  const casingBucket: MergeBucket = {
    geos: [],
    mat: mats.casingMat,
    castShadow: false,
    receiveShadow: true,
    name: `wall:${wall.id}:casings`,
  };
  const doorCasingBucket: MergeBucket = {
    geos: [],
    mat: mats.casingTrimMat,
    castShadow: false,
    receiveShadow: true,
    name: `wall:${wall.id}:door-casings`,
  };
  const sillBucket: MergeBucket = {
    geos: [],
    mat: mats.sillMat,
    castShadow: false,
    receiveShadow: true,
    name: `wall:${wall.id}:sills`,
  };
  const glassBucket: MergeBucket = {
    geos: [],
    mat: mats.glassMat,
    castShadow: false,
    receiveShadow: false,
    name: `wall:${wall.id}:glass`,
  };

  const arcVertices: number[] = [];

  /** Splits any solid wall band [yBottom, yTop] cleanly at `cutawayHeight` into baseGroup & upperGroup */
  const addSplitWallSegment = (
    start: number,
    end: number,
    yBottom: number,
    yTop: number,
    hasTopCap: boolean,
  ) => {
    const segW = end - start;
    if (segW <= 0.01 || yTop - yBottom <= 0.01) return;
    const cx = start + segW / 2;

    // 1. Lower skirt portion [yBottom .. min(yTop, cutawayHeight)] -> baseGroup
    if (yBottom < cutawayHeight) {
      const bTop = Math.min(yTop, cutawayHeight);
      const bH = bTop - yBottom;
      if (bH > 0.005) {
        baseBodyBucket.geos.push(
          makeBoxGeo(segW, bH, thickness, cx, yBottom + bH / 2, 0, undefined, {
            u: Math.max(0.5, segW * 0.8),
            v: 1,
          }),
        );
        if (yBottom <= 0.01 && bH >= 0.1) {
          baseTrimBucket.geos.push(makeBoxGeo(segW, 0.078, thickness + 0.016, cx, 0.039, 0));
        }
        // Dark charcoal cap on top of every 0.28m solid skirt segment (revealed when upper wall lowers)
        if (bTop >= cutawayHeight - 0.005) {
          cutawayCapBucket.geos.push(
            makeBoxGeo(segW + 0.002, 0.006, thickness + 0.002, cx, cutawayHeight + 0.003, 0),
          );
        }
      }
    }

    // 2. Upper wall portion [max(yBottom, cutawayHeight) .. yTop] -> upperGroup (local Y shifted by -cutawayHeight)
    if (yTop > cutawayHeight) {
      const uBot = Math.max(yBottom, cutawayHeight);
      const uH = yTop - uBot;
      if (uH > 0.005) {
        const localMidY = uBot - cutawayHeight + uH / 2;
        upperBodyBucket.geos.push(
          makeBoxGeo(segW, uH, thickness, cx, localMidY, 0, undefined, {
            u: Math.max(0.5, segW * 0.8),
            v: 1,
          }),
        );
        if (hasTopCap) {
          const localTopY = yTop - cutawayHeight;
          upperTopCapBucket.geos.push(
            makeBoxGeo(segW + 0.002, 0.006, thickness + 0.002, cx, localTopY + 0.003, 0),
          );
        }
      }
    }
  };

  if (wall.style === 'glass') {
    // Low frame curb in baseGroup, upper glass/frame in detailGroup
    frameBucket.geos.push(
      makeBoxGeo(length, 0.06, thickness, length / 2, fullHeight - 0.03 - cutawayHeight, 0),
      makeBoxGeo(0.05, fullHeight - cutawayHeight, thickness, 0.025, (fullHeight - cutawayHeight) / 2, 0),
      makeBoxGeo(0.05, fullHeight - cutawayHeight, thickness, length - 0.025, (fullHeight - cutawayHeight) / 2, 0),
    );
    glassBucket.geos.push(
      makeBoxGeo(
        length - 0.08,
        Math.max(0.1, fullHeight - cutawayHeight - 0.08),
        0.025,
        length / 2,
        (fullHeight - cutawayHeight) / 2,
        0,
      ),
    );
    baseBodyBucket.geos.push(makeBoxGeo(length, 0.05, thickness, length / 2, 0.025, 0));
    cutawayCapBucket.geos.push(makeBoxGeo(length + 0.002, 0.006, thickness + 0.002, length / 2, 0.053, 0));
  } else {
    const openings = [...(wall.openings ?? [])].sort((a, b) => a.offset - b.offset);
    let cursor = 0;

    for (const op of openings) {
      const opStart = Math.max(0, op.offset - op.width / 2);
      const opEnd = Math.min(length, op.offset + op.width / 2);
      if (opStart > cursor) {
        addSplitWallSegment(cursor, opStart, 0, fullHeight, true);
      }

      buildCutawayOpening(
        wall,
        op,
        opStart,
        opEnd,
        fullHeight,
        cutawayHeight,
        thickness,
        addSplitWallSegment,
        {
          frameBucket,
          casingBucket,
          doorCasingBucket,
          sillBucket,
          thresholdBucket,
          glassBucket,
          detailGroup,
          mats,
          doorHandles,
          arcVertices,
        },
      );
      cursor = Math.max(cursor, opEnd);
    }

    if (cursor < length) {
      addSplitWallSegment(cursor, length, 0, fullHeight, true);
    }
  }

  // Flush baseGroup meshes
  flushBucket(baseBodyBucket, baseGroup);
  flushBucket(baseTrimBucket, baseGroup);
  flushBucket(thresholdBucket, baseGroup);

  // Cutaway cap mesh (always created even if a wall is 100% doorway, so engine can toggle `.visible` cleanly)
  let cutawayCapMesh = flushBucket(cutawayCapBucket, baseGroup);
  if (!cutawayCapMesh) {
    cutawayCapMesh = new THREE.Mesh(new THREE.BufferGeometry(), mats.topCapMat);
    cutawayCapMesh.name = `wall:${wall.id}:cutaway-cap`;
    baseGroup.add(cutawayCapMesh);
  }
  cutawayCapMesh.visible = false;

  if (arcVertices.length > 0) {
    const arcGeo = new THREE.BufferGeometry();
    arcGeo.setAttribute('position', new THREE.Float32BufferAttribute(arcVertices, 3));
    const arcs = new THREE.LineSegments(arcGeo, mats.arcMat);
    arcs.name = `wall:${wall.id}:door-arcs`;
    arcs.raycast = () => {};
    baseGroup.add(arcs);
  }

  // Flush upperGroup meshes + track every opaque solid mesh for dynamic occlusion & shadow toggling
  const upperSolidMeshes: THREE.Mesh[] = [];
  const collectSolid = (m: THREE.Mesh | null) => {
    if (m) upperSolidMeshes.push(m);
  };

  collectSolid(flushBucket(upperBodyBucket, upperGroup));
  collectSolid(flushBucket(upperTopCapBucket, upperGroup));
  collectSolid(flushBucket(frameBucket, detailGroup));
  collectSolid(flushBucket(casingBucket, detailGroup));
  collectSolid(flushBucket(doorCasingBucket, detailGroup));
  collectSolid(flushBucket(sillBucket, detailGroup));
  flushBucket(glassBucket, detailGroup);

  // Include opaque hinged door leaves (inside detailGroup) in upperSolidMeshes
  detailGroup.traverse((child) => {
    if (child instanceof THREE.Mesh && !upperSolidMeshes.includes(child)) {
      const childMats = Array.isArray(child.material) ? child.material : [child.material];
      if (!childMats.every((m) => m && m.transparent)) {
        upperSolidMeshes.push(child);
      }
    }
  });

  tagTree(wallGroup, { category: 'wall', id: wall.id });

  const cutaway: WallCutawayHandle = {
    id: wall.id,
    isOuter: topo.isOuter,
    midX: (wall.x1 + wall.x2) / 2,
    midZ: (wall.z1 + wall.z2) / 2,
    normalX: topo.normalX,
    normalZ: topo.normalZ,
    adjacentRoomIds: topo.adjacentRoomIds,
    fullHeight,
    cutawayHeight,
    baseGroup,
    upperGroup,
    detailGroup,
    cutawayCapMesh,
    upperSolidMeshes,
    attachedObjects: [],
    currentOpen: 1,
  };

  return { wallGroup, cutaway };
}

interface CutawayOpeningCtx {
  frameBucket: MergeBucket;
  casingBucket: MergeBucket;
  doorCasingBucket: MergeBucket;
  sillBucket: MergeBucket;
  thresholdBucket: MergeBucket;
  glassBucket: MergeBucket;
  detailGroup: THREE.Group;
  mats: WallSharedMaterials;
  doorHandles: DoorVisualHandle[];
  arcVertices: number[];
}

function buildCutawayOpening(
  wall: WallConfig,
  op: WallOpening,
  opStart: number,
  opEnd: number,
  wallHeight: number,
  cutawayHeight: number,
  thickness: number,
  addSplitWallSegment: (s: number, e: number, yb: number, yt: number, topCap: boolean) => void,
  ctx: CutawayOpeningCtx,
): void {
  const width = opEnd - opStart;
  const center = (opStart + opEnd) / 2;
  const dy = -cutawayHeight;

  if (op.type === 'window') {
    const sill = op.sill ?? 0.72;
    const winH = Math.min(op.height ?? 0.95, wallHeight - sill - 0.1);
    const topY = sill + winH;
    addSplitWallSegment(opStart, opEnd, 0, sill, false);
    addSplitWallSegment(opStart, opEnd, topY, wallHeight, true);

    ctx.sillBucket.geos.push(
      makeBoxGeo(width + 0.08, 0.036, thickness + 0.068, center, sill + 0.012 + dy, 0),
    );
    ctx.casingBucket.geos.push(
      makeBoxGeo(width + 0.05, 0.03, thickness + 0.028, center, topY + 0.012 + dy, 0),
      makeBoxGeo(0.028, winH + 0.02, thickness + 0.024, opStart - 0.012, sill + winH / 2 + dy, 0),
      makeBoxGeo(0.028, winH + 0.02, thickness + 0.024, opEnd + 0.012, sill + winH / 2 + dy, 0),
    );

    const sashD = thickness * 0.64;
    ctx.frameBucket.geos.push(
      makeBoxGeo(width, 0.04, sashD, center, sill + 0.04 + dy, 0),
      makeBoxGeo(width, 0.04, sashD, center, topY - 0.02 + dy, 0),
      makeBoxGeo(0.038, winH, sashD, opStart + 0.019, sill + winH / 2 + dy, 0),
      makeBoxGeo(0.038, winH, sashD, opEnd - 0.019, sill + winH / 2 + dy, 0),
      makeBoxGeo(0.028, winH - 0.04, sashD * 0.72, center, sill + winH / 2 + dy, 0),
    );
    ctx.glassBucket.geos.push(
      makeBoxGeo(width - 0.06, winH - 0.06, 0.018, center, sill + winH / 2 + dy, 0),
    );
    return;
  }

  const openH = Math.min(op.height ?? 1.72, wallHeight - 0.08);
  addSplitWallSegment(opStart, opEnd, openH, wallHeight, true);

  if (op.type === 'arch') {
    ctx.casingBucket.geos.push(
      makeBoxGeo(0.032, openH, thickness + 0.022, opStart + 0.012, openH / 2 + dy, 0),
      makeBoxGeo(0.032, openH, thickness + 0.022, opEnd - 0.012, openH / 2 + dy, 0),
      makeBoxGeo(width + 0.04, 0.036, thickness + 0.022, center, openH - 0.012 + dy, 0),
    );
    return;
  }

  if (op.type === 'sliding_door') {
    ctx.thresholdBucket.geos.push(makeBoxGeo(width, 0.014, thickness + 0.01, center, 0.007, 0));
    ctx.frameBucket.geos.push(
      makeBoxGeo(width, 0.045, thickness + 0.022, center, openH - 0.02 + dy, 0),
      makeBoxGeo(0.04, openH, thickness + 0.016, opStart + 0.02, openH / 2 + dy, 0),
      makeBoxGeo(0.04, openH, thickness + 0.016, opEnd - 0.02, openH / 2 + dy, 0),
    );
    const panelW = width * 0.52;
    ctx.glassBucket.geos.push(
      makeBoxGeo(panelW, openH - 0.06, 0.024, opStart + panelW / 2 + 0.02, openH / 2 + dy, -0.022),
      makeBoxGeo(panelW, openH - 0.06, 0.024, opEnd - panelW / 2 - 0.02, openH / 2 + dy, 0.022),
    );
    ctx.frameBucket.geos.push(
      makeBoxGeo(0.03, openH - 0.06, 0.034, opStart + panelW, openH / 2 + dy, -0.022),
      makeBoxGeo(0.03, openH - 0.06, 0.034, opEnd - panelW, openH / 2 + dy, 0.022),
    );
    return;
  }

  // Standard hinged door: threshold & floor swing arc stay in baseGroup; casings & animated door pivot in detailGroup
  ctx.thresholdBucket.geos.push(makeBoxGeo(width - 0.02, 0.01, thickness + 0.006, center, 0.005, 0));
  ctx.doorCasingBucket.geos.push(
    makeBoxGeo(0.034, openH, thickness + 0.026, opStart + 0.01, openH / 2 + dy, 0),
    makeBoxGeo(0.034, openH, thickness + 0.026, opEnd - 0.01, openH / 2 + dy, 0),
    makeBoxGeo(width + 0.048, 0.04, thickness + 0.026, center, openH - 0.008 + dy, 0),
  );

  const swing = op.swing ?? 'in-left';
  const hingeOnRight = swing.endsWith('right');
  const swingDir = swing.startsWith('in') ? 1 : -1;
  const hingeX = hingeOnRight ? opEnd - 0.026 : opStart + 0.026;
  const leafW = Math.max(0.4, width - 0.052);
  const dirSign = hingeOnRight ? -1 : 1;
  const leafH = openH - 0.035;

  // Pivot sits inside detailGroup (which is at y = cutawayHeight), so shift pivot Y by -cutawayHeight.
  // Merge the static leaf + recessed panels + lever handles via 3 minimal meshes (leaf casts shadow, trim/handles merged).
  const pivot = new THREE.Group();
  pivot.name = `door:${wall.id}:${Math.round(op.offset * 100)}`;
  pivot.position.set(hingeX, dy, 0);

  const leafX = (dirSign * leafW) / 2;
  const leafY = leafH / 2 + 0.006;
  addBox(pivot, leafW, leafH, 0.04, leafX, leafY, 0, ctx.mats.doorMat, true, true);

  const panelGeos = [
    makeBoxGeo(leafW * 0.72, leafH * 0.38, 0.044, leafX, leafY + leafH * 0.18, 0),
    makeBoxGeo(leafW * 0.72, leafH * 0.3, 0.044, leafX, leafY - leafH * 0.22, 0),
  ];
  const mergedPanels = mergeGeometries(panelGeos, false);
  for (const g of panelGeos) g.dispose();
  if (mergedPanels) {
    const panelMesh = new THREE.Mesh(mergedPanels, ctx.mats.panelInsetMat);
    panelMesh.castShadow = false;
    panelMesh.receiveShadow = false;
    pivot.add(panelMesh);
  }

  const hx = leafX + dirSign * (leafW * 0.38);
  const hy = leafY + 0.02;
  const rosette = new THREE.CylinderGeometry(0.018, 0.018, 0.054, 10);
  rosette.rotateX(Math.PI / 2);
  rosette.translate(hx, hy, 0);
  const handleGeos = [
    prepareForMerge(rosette),
    makeBoxGeo(0.088, 0.016, 0.016, hx - dirSign * 0.032, hy, 0.034),
    makeBoxGeo(0.088, 0.016, 0.016, hx - dirSign * 0.032, hy, -0.034),
  ];
  const mergedHandle = mergeGeometries(handleGeos, false);
  for (const g of handleGeos) g.dispose();
  if (mergedHandle) {
    const handleMesh = new THREE.Mesh(mergedHandle, ctx.mats.handleMat);
    handleMesh.castShadow = false;
    handleMesh.receiveShadow = false;
    pivot.add(handleMesh);
  }

  const closedAngle = op.entity ? 0 : -swingDir * dirSign * 0.22;
  const openAngle = -swingDir * dirSign * 1.15;
  pivot.rotation.y = closedAngle;
  ctx.detailGroup.add(pivot);

  ctx.doorHandles.push({
    entity: op.entity,
    pivot,
    closedAngle,
    openAngle,
  });

  // Architectural floor swing arc stays on floor inside baseGroup (wall-local coordinates)
  const steps = 16;
  let prevX = 0;
  let prevZ = 0;
  for (let i = 0; i <= steps; i++) {
    const t = (i / steps) * (Math.PI / 2);
    const px = hingeX + dirSign * Math.cos(t) * leafW;
    const pz = swingDir * Math.sin(t) * leafW;
    if (i > 0) {
      ctx.arcVertices.push(prevX, 0.012, prevZ, px, 0.012, pz);
    }
    prevX = px;
    prevZ = pz;
  }
}

function attachWallMountedObjects(
  config: Home3DCardConfig,
  wallCutaways: WallCutawayHandle[],
  furnitureMeshes: Map<string, THREE.Group>,
  deviceHandles: Map<string, DeviceVisualHandle>,
  spriteMeshes: Map<string, THREE.Group>,
): void {
  if (wallCutaways.length === 0) return;
  const wallById = new Map(config.walls.map((w) => [w.id, w]));

  const findNearestWall = (x: number, z: number): WallCutawayHandle | null => {
    let best: WallCutawayHandle | null = null;
    let bestDist = 0.28;
    for (const handle of wallCutaways) {
      const w = wallById.get(handle.id);
      if (!w) continue;
      const dx = w.x2 - w.x1;
      const dz = w.z2 - w.z1;
      const lenSq = dx * dx + dz * dz;
      if (lenSq < 0.001) continue;
      const t = ((x - w.x1) * dx + (z - w.z1) * dz) / lenSq;
      if (t < -0.08 || t > 1.08) continue;
      const tClamped = THREE.MathUtils.clamp(t, 0, 1);
      const qx = w.x1 + dx * tClamped;
      const qz = w.z1 + dz * tClamped;
      const perpDist = Math.hypot(x - qx, z - qz);
      if (perpDist <= bestDist) {
        bestDist = perpDist;
        best = handle;
      }
    }
    return best;
  };

  for (const item of config.furniture) {
    if (item.kind !== 'wall_poster' && item.kind !== 'curtain' && item.kind !== 'towel_rack') continue;
    const mesh = furnitureMeshes.get(item.id);
    if (!mesh) continue;
    const target = findNearestWall(item.x, item.z);
    if (target) target.attachedObjects.push(mesh);
  }

  for (const dev of config.devices) {
    const isWallDevice =
      dev.kind === 'ac' ||
      dev.kind === 'door_sensor' ||
      (dev.kind === 'donut_lamp' && (dev.y ?? 0) >= 0.8);
    if (!isWallDevice) continue;
    const handle = deviceHandles.get(dev.id);
    if (!handle) continue;
    const target = findNearestWall(dev.x, dev.z);
    if (target) target.attachedObjects.push(handle.root);
  }

  for (const sprite of config.sprites ?? []) {
    if ((sprite.y ?? 0) < 1.1) continue;
    const mesh = spriteMeshes.get(sprite.id);
    if (!mesh) continue;
    const target = findNearestWall(sprite.x, sprite.z);
    if (target) target.attachedObjects.push(mesh);
  }
}

function buildPixelSprite(
  item: PixelSpriteConfig,
  parent: THREE.Group,
  onAssetLoad?: () => void,
): THREE.Group {
  const g = new THREE.Group();
  g.name = `sprite:${item.id}`;
  const tex = getPixelSpriteTexture(item.preset ?? 'cat_sleep', item.image_url, onAssetLoad);
  const mat = new THREE.SpriteMaterial({
    map: tex,
    transparent: true,
    alphaTest: 0.1,
    depthWrite: false,
  });
  const sprite = new THREE.Sprite(mat);
  const scale = item.scale ?? 0.52;
  sprite.scale.set(scale, scale, 1);
  sprite.position.set(0, scale * 0.5, 0);
  g.add(sprite);

  g.position.set(item.x, item.y ?? 0, item.z);
  tagTree(g, { category: 'sprite', id: item.id });
  parent.add(g);
  return g;
}

export function buildDollhouseScene(
  config: Home3DCardConfig,
  onAssetLoad?: () => void,
): BuiltSceneHandles {
  const root = new THREE.Group();
  root.name = 'dollhouse-root';

  const interactiveObjects: THREE.Object3D[] = [];
  const deviceHandles = new Map<string, DeviceVisualHandle>();
  const doorHandles: DoorVisualHandle[] = [];
  const wallCutaways: WallCutawayHandle[] = [];
  const furnitureMeshes = new Map<string, THREE.Group>();
  const spriteMeshes = new Map<string, THREE.Group>();
  const wallTopMaterials: THREE.MeshStandardMaterial[] = [];
  const wallSideMaterials: THREE.MeshStandardMaterial[] = [];

  buildRoomsMerged(config.rooms, root);
  buildWallsWithCutaways(
    config.walls,
    config.rooms,
    root,
    doorHandles,
    wallCutaways,
    wallTopMaterials,
    wallSideMaterials,
  );

  const customBeddingItems = config.furniture.filter(
    (f) => f.kind === 'pillow' || f.kind === 'dakimakura' || f.kind === 'blahaj' || f.kind === 'plush',
  );

  for (const item of config.furniture) {
    let hasCustomBedding = false;
    if (item.kind === 'bed' && customBeddingItems.length > 0) {
      const rad = -(item.rotation ?? 0) * DEG2RAD;
      const cos = Math.cos(rad);
      const sin = Math.sin(rad);
      const hw = item.width * 0.55;
      const hd = item.depth * 0.55;
      hasCustomBedding = customBeddingItems.some((b) => {
        const dx = b.x - item.x;
        const dz = b.z - item.z;
        const lx = dx * cos - dz * sin;
        const lz = dx * sin + dz * cos;
        return Math.abs(lx) <= hw && Math.abs(lz) <= hd;
      });
    }
    const mesh = buildFurniture(item, root, { hasCustomBedding, onAssetLoad });
    furnitureMeshes.set(item.id, mesh);
    interactiveObjects.push(mesh);
  }

  for (const sprite of config.sprites ?? []) {
    const mesh = buildPixelSprite(sprite, root, onAssetLoad);
    spriteMeshes.set(sprite.id, mesh);
    interactiveObjects.push(mesh);
  }

  for (const dev of config.devices) {
    const handle = buildDevice(dev, root);
    deviceHandles.set(dev.id, handle);
    interactiveObjects.push(handle.root);
  }

  attachWallMountedObjects(config, wallCutaways, furnitureMeshes, deviceHandles, spriteMeshes);

  const bounds = new THREE.Box3();
  if (config.rooms.length > 0) {
    for (const r of config.rooms) {
      for (const b of [r.bounds, ...(r.extra_bounds ?? [])]) {
        bounds.expandByPoint(new THREE.Vector3(b.x, 0, b.z));
        bounds.expandByPoint(new THREE.Vector3(b.x + b.width, 1.9, b.z + b.depth));
      }
    }
  } else {
    bounds.set(new THREE.Vector3(0, 0, 0), new THREE.Vector3(6, 2.4, 6));
  }

  // Minimal architectural True-North compass marker outside the north edge of the floorplan
  const northRad = (config.north_angle ?? 0) * DEG2RAD;
  const nx = Math.sin(northRad);
  const nz = -Math.cos(northRad);
  const bCenter = new THREE.Vector3();
  const bSize = new THREE.Vector3();
  bounds.getCenter(bCenter);
  bounds.getSize(bSize);
  const distOut = (Math.abs(nx) * bSize.x + Math.abs(nz) * bSize.z) / 2 + 0.58;

  const compassCanvas = document.createElement('canvas');
  compassCanvas.width = 192;
  compassCanvas.height = 192;
  const cctx = compassCanvas.getContext('2d')!;
  cctx.clearRect(0, 0, 192, 192);
  cctx.fillStyle = '#ffffff';
  cctx.strokeStyle = '#ffffff';
  cctx.beginPath();
  cctx.moveTo(96, 18);
  cctx.lineTo(116, 62);
  cctx.lineTo(96, 50);
  cctx.lineTo(76, 62);
  cctx.closePath();
  cctx.fill();
  cctx.lineWidth = 4;
  cctx.beginPath();
  cctx.moveTo(96, 52);
  cctx.lineTo(96, 92);
  cctx.stroke();
  cctx.font = '700 44px -apple-system, BlinkMacSystemFont, sans-serif';
  cctx.textAlign = 'center';
  cctx.textBaseline = 'middle';
  cctx.fillText('N', 96, 136);

  const compassTex = new THREE.CanvasTexture(compassCanvas);
  compassTex.colorSpace = THREE.SRGBColorSpace;
  compassTex.userData = { disposable: true };
  const northMarkerMat = new THREE.MeshBasicMaterial({
    map: compassTex,
    color: '#2d2924',
    transparent: true,
    opacity: 0.55,
    depthWrite: false,
  });
  const compassPlane = new THREE.Mesh(new THREE.PlaneGeometry(0.68, 0.68), northMarkerMat);
  compassPlane.rotation.order = 'YXZ';
  compassPlane.rotation.x = -Math.PI / 2;
  compassPlane.rotation.y = -northRad;
  compassPlane.position.set(bCenter.x + nx * distOut, 0.008, bCenter.z + nz * distOut);
  compassPlane.raycast = () => {};
  root.add(compassPlane);

  return {
    root,
    interactiveObjects,
    deviceHandles,
    doorHandles,
    wallCutaways,
    furnitureMeshes,
    spriteMeshes,
    roomCenterBounds: bounds,
    wallTopMaterials,
    wallSideMaterials,
    northMarkerMat,
  };
}

function disposeMaterial(mat: THREE.Material): void {
  const rec = mat as unknown as Record<string, unknown>;
  for (const key of ['map', 'emissiveMap', 'roughnessMap', 'metalnessMap', 'normalMap', 'alphaMap']) {
    const tex = rec[key];
    if (tex instanceof THREE.Texture && tex.userData?.disposable && !tex.userData?.cached) {
      tex.dispose();
    }
  }
  mat.dispose();
}

export function disposeObject3D(obj: THREE.Object3D): void {
  const geometries = new Set<THREE.BufferGeometry>();
  const materials = new Set<THREE.Material>();
  obj.traverse((child) => {
    if (
      child instanceof THREE.Mesh ||
      child instanceof THREE.Line ||
      child instanceof THREE.LineSegments ||
      child instanceof THREE.Sprite
    ) {
      if (child.geometry) geometries.add(child.geometry);
      const mats = Array.isArray(child.material) ? child.material : [child.material];
      for (const m of mats) {
        if (m) materials.add(m);
      }
    }
  });
  for (const geo of geometries) geo.dispose();
  for (const mat of materials) disposeMaterial(mat);
}
