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
import {
  getFloorTexture,
  getSunbeamTexture,
  getWallPanelTexture,
  getWetMopTexture,
  getZzzSpriteTexture,
} from './textures';
import { getPixelSpriteTexture } from './pixel-sprites';
import { addBox, DEG2RAD, makeMat, tagTree } from './models/primitives';
import { buildDoorPosterSpecimen, buildFurniture } from './models/furniture';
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
  /** Exact wall segment endpoints in XZ for sightline cutaway checks */
  x1: number;
  z1: number;
  x2: number;
  z2: number;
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
  /** Upper wall positioned at y = cutawayHeight, sliced smoothly by `clipPlane` (never squashed via scale.y!) */
  upperGroup: THREE.Group;
  /** Doors, windows, frames, glass inside upperGroup — clipped smoothly by `clipPlane` alongside the wall */
  detailGroup: THREE.Group;
  /** Dark charcoal top cap at y = cutawayHeight revealed when wall settles low */
  cutawayCapMesh: THREE.Mesh;
  /** World-space horizontal GPU clipping plane (`y <= constant` kept) for crisp architectural section cuts */
  clipPlane: THREE.Plane;
  /** Solid meshes inside upperGroup (used for clipping-aware raycast occlusion & shadow toggling) */
  upperSolidMeshes: THREE.Mesh[];
  /** Interactive meshes clipped by `clipPlane` (door posters + attached wall objects) for clip-aware raycasting */
  clippedInteractiveMeshes: THREE.Object3D[];
  /** Wall-mounted items clipped by this wall's section plane */
  attachedObjects: THREE.Object3D[];
  /** Non-clippable sprites belonging to wall-mounted items, toggled cleanly as cutY passes anchorY */
  attachedSprites: Array<{ obj: THREE.Sprite; anchorY: number }>;
  /** Current animated openness 0 (cutaway skirt) .. 1 (full height) */
  currentOpen: number;
}

export interface SunbeamHandle {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  originX: number;
  originZ: number;
  width: number;
  /** Inward room normal (pointing INTO the room from the opening) */
  normalX: number;
  normalZ: number;
}

export interface VacuumTrailHandle {
  group: THREE.Group;
  segments: Array<{ mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial; age: number }>;
}

export interface AvatarVisualHandle {
  root: THREE.Group;
  bodyMesh: THREE.Mesh;
  zzzSprite: THREE.Sprite;
}

export interface BuiltSceneHandles {
  root: THREE.Group;
  interactiveObjects: THREE.Object3D[];
  deviceHandles: Map<string, DeviceVisualHandle>;
  doorHandles: DoorVisualHandle[];
  wallCutaways: WallCutawayHandle[];
  furnitureMeshes: Map<string, THREE.Group>;
  spriteMeshes: Map<string, THREE.Group>;
  /** Clickable/hoverable hanging tapestry scrolls mounted on hinged doors, keyed by stable posterId */
  doorPosterMeshes: Map<string, THREE.Group>;
  roomCenterBounds: THREE.Box3;
  wallTopMaterials: THREE.MeshStandardMaterial[];
  wallSideMaterials: THREE.MeshStandardMaterial[];
  northMarkerMat?: THREE.MeshBasicMaterial;
  /** Dynamic floor sunbeam patches anchored to exterior/balcony windows & sliding doors */
  sunbeamMeshes: SunbeamHandle[];
  /** Reusable pool of translucent glossy wet-mop ovals trailed behind patrolling vacuum */
  vacuumTrail: VacuumTrailHandle;
  /** Minimalist architectural resident figurine driven by person/PC/time state */
  avatarHandle?: AvatarVisualHandle;
  /** Per-room thermal heatmap floor meshes & materials (hidden by default) */
  roomHeatmapOverlays: Map<string, THREE.Mesh[]>;
  roomHeatmapMaterials: Map<string, THREE.MeshBasicMaterial>;
  /** Balcony (or tile) floor material ref for wet glossy roughness modulation during rain */
  balconyFloorMaterial?: THREE.MeshStandardMaterial;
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

/** Creates a floor slab BoxGeometry with world-space (x, z) UVs so L-shaped `extra_bounds` never restart planks/tiles. */
function makeFloorBoxGeo(
  b: RoomBounds,
  floorThickness: number,
  uvScale: number,
): THREE.BufferGeometry {
  const box = new THREE.BoxGeometry(b.width, floorThickness, b.depth);
  const nonIndexed = box.toNonIndexed();
  box.dispose();
  nonIndexed.translate(b.x + b.width / 2, -floorThickness / 2, b.z + b.depth / 2);

  const pos = nonIndexed.attributes.position;
  const norm = nonIndexed.attributes.normal;
  const uv = nonIndexed.attributes.uv;
  for (let i = 0; i < pos.count; i++) {
    const ny = Math.abs(norm.getY(i));
    if (ny > 0.5) {
      uv.setXY(i, pos.getX(i) * uvScale, pos.getZ(i) * uvScale);
    } else {
      const nx = Math.abs(norm.getX(i));
      const u = nx > 0.5 ? pos.getZ(i) * uvScale : pos.getX(i) * uvScale;
      uv.setXY(i, u, pos.getY(i) * uvScale);
    }
  }
  return prepareForMerge(nonIndexed);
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

function buildRoomsMerged(
  rooms: RoomConfig[],
  parent: THREE.Group,
): { balconyFloorMaterial?: THREE.MeshStandardMaterial } {
  if (rooms.length === 0) return {};

  const roomsGroup = new THREE.Group();
  roomsGroup.name = 'rooms:merged';

  const floorThickness = 0.08;
  const plinthBucket: MergeBucket = {
    geos: [],
    mat: makeMat('#39342E', 0.88, 0),
    castShadow: false,
    receiveShadow: true,
    name: 'rooms:plinths',
  };

  const floorBuckets = new Map<FloorMaterialKind, MergeBucket>();
  const getFloorBucket = (kind: FloorMaterialKind): MergeBucket => {
    let bucket = floorBuckets.get(kind);
    if (!bucket) {
      const tex = getFloorTexture(kind);
      const roughness =
        kind === 'oak'
          ? 0.58
          : kind === 'walnut'
            ? 0.6
            : kind === 'slate'
              ? 0.66
              : kind === 'balcony_tile'
                ? 0.72
                : kind === 'tile'
                  ? 0.62
                  : 0.82;
      bucket = {
        geos: [],
        mat: new THREE.MeshStandardMaterial({
          map: tex,
          roughness,
          metalness: 0,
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
      const floorGeo = makeFloorBoxGeo(b, floorThickness, scale);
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

  // Strictly bind rain wetness ONLY to outdoor balcony_tile (never fall back to indoor tile!)
  const balconyMat = floorBuckets.get('balcony_tile')?.mat as THREE.MeshStandardMaterial | undefined;
  return { balconyFloorMaterial: balconyMat };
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
  frostedFrameMat: THREE.MeshStandardMaterial;
  frostedGlassMat: THREE.MeshStandardMaterial;
  arcMat: THREE.LineBasicMaterial;
}

function buildWallsWithCutaways(
  walls: WallConfig[],
  rooms: RoomConfig[],
  wallColor: string,
  parent: THREE.Group,
  doorHandles: DoorVisualHandle[],
  wallCutaways: WallCutawayHandle[],
  wallTopMats: THREE.MeshStandardMaterial[],
  wallSideMats: THREE.MeshStandardMaterial[],
  doorPosterMeshes: Map<string, THREE.Group>,
  interactiveObjects: THREE.Object3D[],
  onAssetLoad?: () => void,
): void {
  if (walls.length === 0) return;

  const mats: WallSharedMaterials = {
    lowerWallMat: makeMat(wallColor, 0.84, 0, { map: getWallPanelTexture(true) }),
    upperWallMat: makeMat(wallColor, 0.84, 0, { map: getWallPanelTexture(false) }),
    topCapMat: makeMat('#3D3833', 0.88, 0),
    baseboardMat: makeMat('#A78B6D', 0.74, 0),
    frameMat: makeMat('#3a352f', 0.48, 0.22),
    casingMat: makeMat('#E4DDD1', 0.64, 0),
    casingTrimMat: makeMat('#B49573', 0.68, 0),
    sillMat: makeMat('#E6E0D6', 0.44, 0),
    railMat: makeMat('#3c3935', 0.48, 0.36),
    thresholdMat: makeMat('#9A846B', 0.68, 0),
    glassMat: new THREE.MeshStandardMaterial({
      color: '#d8e6eb',
      roughness: 0.1,
      metalness: 0.08,
      transparent: true,
      opacity: 0.25,
      depthWrite: false,
    }),
    doorMat: makeMat('#A47C54', 0.64, 0),
    panelInsetMat: makeMat('#906B48', 0.68, 0),
    handleMat: makeMat('#3a352f', 0.28, 0.72),
    frostedFrameMat: makeMat('#E2E5E3', 0.48, 0.12),
    frostedGlassMat: new THREE.MeshStandardMaterial({
      color: '#87968E',
      roughness: 0.82,
      metalness: 0,
      transparent: true,
      opacity: 0.78,
      depthWrite: false,
    }),
    arcMat: new THREE.LineBasicMaterial({
      color: '#6e685f',
      transparent: true,
      opacity: 0.42,
    }),
  };

  wallSideMats.push(mats.lowerWallMat);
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

    const handle = buildCutawayWall(
      wall,
      length,
      angle,
      height,
      thickness,
      rooms,
      mats,
      wallTopMats,
      wallSideMats,
      doorHandles,
      doorPosterMeshes,
      interactiveObjects,
      onAssetLoad,
    );
    parent.add(handle.wallGroup);
    if (handle.cutaway) {
      wallCutaways.push(handle.cutaway);
    }
  }

  const m1 = flushBucket(railMetalBucket, railingGroup);
  const m2 = flushBucket(railCurbBucket, railingGroup);
  const m3 = flushBucket(railGlassBucket, railingGroup);
  if (m1 || m2 || m3) {
    tagTree(railingGroup, { category: 'wall', id: 'railings' });
    parent.add(railingGroup);
  }

  // Track which shared template materials are actually referenced by meshes (interior walls, base skirts, railings)
  // so interior walls still receive day/night wall tint updates and unused templates are disposed cleanly.
  const referencedMats = new Set<THREE.Material>();
  parent.traverse((node) => {
    if (node instanceof THREE.Mesh || node instanceof THREE.Line || node instanceof THREE.LineSegments) {
      const list = Array.isArray(node.material) ? node.material : [node.material];
      for (const m of list) {
        if (m) referencedMats.add(m);
      }
    }
  });
  if (referencedMats.has(mats.upperWallMat)) {
    wallSideMats.push(mats.upperWallMat);
  }
  for (const tmpl of Object.values(mats) as THREE.Material[]) {
    if (!referencedMats.has(tmpl)) {
      tmpl.dispose();
    }
  }
}

function applyClipPlaneToSubtree(
  root: THREE.Object3D,
  clipPlane: THREE.Plane,
  options: { sharedMaterials?: Set<THREE.Material>; doubleSideMat?: THREE.Material } = {},
): void {
  const clonedCache = new Map<THREE.Material, THREE.Material>();
  const patchMat = (m: THREE.Material): THREE.Material => {
    if (options.sharedMaterials?.has(m)) {
      let cloned = clonedCache.get(m);
      if (!cloned) {
        cloned = m.clone();
        cloned.clippingPlanes = [clipPlane];
        cloned.clipShadows = true;
        if (options.doubleSideMat && m === options.doubleSideMat) {
          cloned.side = THREE.DoubleSide;
          cloned.shadowSide = THREE.FrontSide;
        }
        clonedCache.set(m, cloned);
      }
      return cloned;
    }
    const existing = m.clippingPlanes ? [...m.clippingPlanes] : [];
    if (!existing.includes(clipPlane)) {
      existing.push(clipPlane);
      m.clippingPlanes = existing;
    }
    m.clipShadows = true;
    return m;
  };

  root.traverse((node) => {
    if (!(node instanceof THREE.Mesh || node instanceof THREE.Line || node instanceof THREE.LineSegments)) {
      return;
    }
    if (Array.isArray(node.material)) {
      node.material = node.material.map(patchMat);
    } else if (node.material) {
      node.material = patchMat(node.material);
    }
  });
}

function buildCutawayWall(
  wall: WallConfig,
  length: number,
  angle: number,
  fullHeight: number,
  thickness: number,
  rooms: RoomConfig[],
  mats: WallSharedMaterials,
  wallTopMats: THREE.MeshStandardMaterial[],
  wallSideMats: THREE.MeshStandardMaterial[],
  doorHandles: DoorVisualHandle[],
  doorPosterMeshes: Map<string, THREE.Group>,
  interactiveObjects: THREE.Object3D[],
  onAssetLoad?: () => void,
): { wallGroup: THREE.Group; cutaway: WallCutawayHandle | null } {
  const cutawayHeight = Math.min(CUTAWAY_H, Math.max(0.12, fullHeight * 0.4));
  const topo = detectWallTopology(wall, rooms);
  const clipPlane = new THREE.Plane(new THREE.Vector3(0, -1, 0), fullHeight + 0.06);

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
  const wallDoorPosters: Array<{ id: string; group: THREE.Group }> = [];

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
          doorPosterMeshes,
          interactiveObjects,
          wallDoorPosters,
          onAssetLoad,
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

  // Only outer perimeter walls participate in oblique-angle cutaway; interior partitions stay full-height architectural walls!
  let cutawayCapMesh: THREE.Mesh | null = null;
  if (topo.isOuter) {
    cutawayCapMesh = flushBucket(cutawayCapBucket, baseGroup);
    if (!cutawayCapMesh) {
      cutawayCapMesh = new THREE.Mesh(new THREE.BufferGeometry(), mats.topCapMat);
      cutawayCapMesh.name = `wall:${wall.id}:cutaway-cap`;
      baseGroup.add(cutawayCapMesh);
    }
    cutawayCapMesh.visible = false;
  } else {
    for (const g of cutawayCapBucket.geos) g.dispose();
  }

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

  const upperBodyMesh = flushBucket(upperBodyBucket, upperGroup);
  const upperTopCapMesh = flushBucket(upperTopCapBucket, upperGroup);
  collectSolid(upperBodyMesh);
  collectSolid(upperTopCapMesh);
  collectSolid(flushBucket(frameBucket, detailGroup));
  collectSolid(flushBucket(casingBucket, detailGroup));
  collectSolid(flushBucket(doorCasingBucket, detailGroup));
  collectSolid(flushBucket(sillBucket, detailGroup));
  flushBucket(glassBucket, detailGroup);

  if (topo.isOuter) {
    // Clone ONLY shared upper-wall template materials per outer wall and bind this wall's horizontal GPU section clipPlane
    // (DoubleSide + FrontSide shadowSide on upper wall body prevents hollow backface voids & shadow acne during slicing!)
    applyClipPlaneToSubtree(upperGroup, clipPlane, {
      sharedMaterials: new Set(Object.values(mats) as THREE.Material[]),
      doubleSideMat: mats.upperWallMat,
    });
    if (upperBodyMesh?.material instanceof THREE.MeshStandardMaterial) {
      wallSideMats.push(upperBodyMesh.material);
    }
    if (upperTopCapMesh?.material instanceof THREE.MeshStandardMaterial) {
      wallTopMats.push(upperTopCapMesh.material);
    }

    // Include opaque hinged door leaves (inside detailGroup) in upperSolidMeshes,
    // excluding door-mounted poster tapestries/hardware so they stay independent & non-occluding.
    detailGroup.traverse((child) => {
      if (child instanceof THREE.Mesh && !child.userData?.isDoorPoster && !upperSolidMeshes.includes(child)) {
        const childMats = Array.isArray(child.material) ? child.material : [child.material];
        if (!childMats.every((m) => m && m.transparent)) {
          upperSolidMeshes.push(child);
        }
      }
    });
  }

  tagTree(wallGroup, { category: 'wall', id: wall.id });

  // Restore `door_poster` identity on door-mounted scroll subtrees after `tagTree(wallGroup, ...)`
  // so picking, hover reticles, and `focusItem` identify them as clickable door posters instead of walls!
  const clippedInteractiveMeshes: THREE.Object3D[] = [];
  for (const { id: posterId, group: posterGroup } of wallDoorPosters) {
    posterGroup.userData = {
      ...posterGroup.userData,
      category: 'door_poster',
      id: posterId,
      isDoorPoster: true,
    };
    posterGroup.traverse((child) => {
      child.userData = {
        ...child.userData,
        category: 'door_poster',
        id: posterId,
        isDoorPoster: true,
      };
      if (topo.isOuter && child instanceof THREE.Mesh) {
        clippedInteractiveMeshes.push(child);
      }
    });
  }

  if (!topo.isOuter || !cutawayCapMesh) {
    return { wallGroup, cutaway: null };
  }

  const cutaway: WallCutawayHandle = {
    id: wall.id,
    isOuter: true,
    x1: wall.x1,
    z1: wall.z1,
    x2: wall.x2,
    z2: wall.z2,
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
    clipPlane,
    upperSolidMeshes,
    clippedInteractiveMeshes,
    attachedObjects: [],
    attachedSprites: [],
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
  doorPosterMeshes: Map<string, THREE.Group>;
  interactiveObjects: THREE.Object3D[];
  wallDoorPosters: Array<{ id: string; group: THREE.Group }>;
  onAssetLoad?: () => void;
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
  const pivot = new THREE.Group();
  pivot.name = `door:${wall.id}:${Math.round(op.offset * 100)}`;
  pivot.position.set(hingeX, dy, 0);

  const leafX = (dirSign * leafW) / 2;
  const leafY = leafH / 2 + 0.006;

  if (op.frosted) {
    // White aluminum frame + twin translucent frosted-glass panels (bathroom door per IMG_4002.MOV!)
    const fT = 0.046;
    const midRailH = 0.048;
    const frameGeos = [
      makeBoxGeo(leafW, fT, 0.036, leafX, leafY + leafH / 2 - fT / 2, 0),
      makeBoxGeo(leafW, fT * 1.4, 0.036, leafX, leafY - leafH / 2 + fT * 0.7, 0),
      makeBoxGeo(fT, leafH, 0.036, leafX - leafW / 2 + fT / 2, leafY, 0),
      makeBoxGeo(fT, leafH, 0.036, leafX + leafW / 2 - fT / 2, leafY, 0),
      makeBoxGeo(leafW - fT * 1.8, midRailH, 0.036, leafX, leafY - leafH * 0.04, 0),
    ];
    const mergedFrame = mergeGeometries(frameGeos, false);
    for (const fg of frameGeos) fg.dispose();
    if (mergedFrame) {
      const frameMesh = new THREE.Mesh(mergedFrame, ctx.mats.frostedFrameMat);
      frameMesh.castShadow = true;
      frameMesh.receiveShadow = true;
      pivot.add(frameMesh);
    }

    const paneW = Math.max(0.12, leafW - fT * 2);
    const upperPaneH = leafH * 0.48 - fT;
    const lowerPaneH = leafH * 0.42 - fT * 1.2;
    const glassGeos = [
      makeBoxGeo(paneW, upperPaneH, 0.014, leafX, leafY + leafH * 0.23, 0),
      makeBoxGeo(paneW, lowerPaneH, 0.014, leafX, leafY - leafH * 0.25, 0),
    ];
    const mergedGlass = mergeGeometries(glassGeos, false);
    for (const gg of glassGeos) gg.dispose();
    if (mergedGlass) {
      const glassMesh = new THREE.Mesh(mergedGlass, ctx.mats.frostedGlassMat);
      glassMesh.castShadow = false;
      glassMesh.receiveShadow = false;
      pivot.add(glassMesh);
    }
  } else {
    // Classic paneled wooden/painted door leaf + recessed panels
    const leafMat = op.door_color ? makeMat(op.door_color, 0.58, 0) : ctx.mats.doorMat;
    const panelMat = op.door_color
      ? makeMat(new THREE.Color(op.door_color).multiplyScalar(0.91).getHex(), 0.64, 0)
      : ctx.mats.panelInsetMat;

    addBox(pivot, leafW, leafH, 0.04, leafX, leafY, 0, leafMat, true, true);

    const panelGeos = [
      makeBoxGeo(leafW * 0.72, leafH * 0.38, 0.044, leafX, leafY + leafH * 0.18, 0),
      makeBoxGeo(leafW * 0.72, leafH * 0.3, 0.044, leafX, leafY - leafH * 0.22, 0),
    ];
    const mergedPanels = mergeGeometries(panelGeos, false);
    for (const g of panelGeos) g.dispose();
    if (mergedPanels) {
      const panelMesh = new THREE.Mesh(mergedPanels, panelMat);
      panelMesh.castShadow = false;
      panelMesh.receiveShadow = false;
      pivot.add(panelMesh);
    }
  }

  // Optional hanging tapestry scroll mounted directly inside door pivot (swings with door, clickable & hoverable!)
  if (op.poster) {
    const posterId = op.poster.id ?? `door_poster_${wall.id}_${Math.round(op.offset * 100)}`;
    const py = op.poster.y ?? 1.16;
    const isFront = op.poster.side === 'front';
    const zSign = isFront ? 1 : -1;

    const posterGroup = buildDoorPosterSpecimen(op.poster, ctx.onAssetLoad, false);
    posterGroup.name = `door-poster:${posterId}`;
    posterGroup.position.set(leafX, py, zSign * 0.025);
    posterGroup.rotation.y = isFront ? 0 : Math.PI;
    posterGroup.userData = { category: 'door_poster', id: posterId, isDoorPoster: true };
    posterGroup.traverse((child) => {
      child.userData = { ...child.userData, category: 'door_poster', id: posterId, isDoorPoster: true };
    });

    pivot.add(posterGroup);
    ctx.doorPosterMeshes.set(posterId, posterGroup);
    ctx.interactiveObjects.push(posterGroup);
    ctx.wallDoorPosters.push({ id: posterId, group: posterGroup });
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
  const cutawayById = new Map(wallCutaways.map((w) => [w.id, w]));

  // Find the true nearest non-railing wall across ALL walls first, and ONLY return a cutaway handle if that
  // nearest wall is an outer perimeter wall (so corner items on interior walls never cross-bind to an outer wall!).
  const findNearestWall = (x: number, z: number): WallCutawayHandle | null => {
    let bestWallId: string | null = null;
    let bestDist = 0.28;
    for (const w of config.walls) {
      if (w.style === 'railing') continue;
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
        bestWallId = w.id;
      }
    }
    return bestWallId ? cutawayById.get(bestWallId) ?? null : null;
  };

  const bindToWall = (target: WallCutawayHandle, rootObj: THREE.Object3D) => {
    target.attachedObjects.push(rootObj);
    // Patch materials in-place (preserving device emissiveMat/indicatorMat references!) to slice cleanly with wall
    applyClipPlaneToSubtree(rootObj, target.clipPlane);
    rootObj.updateWorldMatrix(true, true);
    const tmp = new THREE.Vector3();
    rootObj.traverse((child) => {
      if (child instanceof THREE.Mesh) {
        target.clippedInteractiveMeshes.push(child);
      } else if (child instanceof THREE.Sprite) {
        child.getWorldPosition(tmp);
        target.attachedSprites.push({ obj: child, anchorY: tmp.y });
      }
    });
  };

  const backAnchor = new THREE.Vector3();
  for (const item of config.furniture) {
    const mesh = furnitureMeshes.get(item.id);
    if (!mesh) continue;
    if (item.kind === 'wall_poster' || item.kind === 'curtain' || item.kind === 'towel_rack') {
      const target = findNearestWall(item.x, item.z);
      if (target) bindToWall(target, mesh);
      continue;
    }
    // Bind wall-mounted sub-parts (range hood, vanity/kitchen mirrors, wall shower kit) using the item's back edge!
    const wallMountedParts: THREE.Object3D[] = [];
    for (const child of mesh.children) {
      if (child.userData?.wallMounted) {
        wallMountedParts.push(child);
      }
    }
    if (wallMountedParts.length > 0) {
      mesh.updateWorldMatrix(true, false);
      backAnchor.set(0, 0, -item.depth * 0.5).applyMatrix4(mesh.matrixWorld);
      const target = findNearestWall(backAnchor.x, backAnchor.z) ?? findNearestWall(item.x, item.z);
      if (target) {
        for (const part of wallMountedParts) {
          bindToWall(target, part);
        }
      }
    }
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
    if (target) bindToWall(target, handle.root);
  }

  for (const sprite of config.sprites ?? []) {
    if ((sprite.y ?? 0) < 1.1) continue;
    const mesh = spriteMeshes.get(sprite.id);
    if (!mesh) continue;
    const target = findNearestWall(sprite.x, sprite.z);
    if (target) bindToWall(target, mesh);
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

const FLOOR_AO_FURNITURE = new Set([
  'bed',
  'desk',
  'sofa',
  'fridge',
  'washer',
  'kitchen_counter',
  'wardrobe',
  'open_wardrobe',
  'display_cabinet',
  'shelf',
  'toilet',
  'vanity',
  'tv_console',
  'vacuum_dock',
  'storage_corner',
]);

/**
 * Bakes ONE 512×512 static floor ambient-occlusion overlay covering `bounds`:
 * soft wall-base shadow bands along every wall + soft contact AO under major floor furniture.
 * Mounted as 1 draw call at y = 0.0045 (zero runtime GPU cost, fully disposed on cleanup).
 */
function buildBakedFloorAo(
  config: Home3DCardConfig,
  bounds: THREE.Box3,
  parent: THREE.Group,
): void {
  const minX = bounds.min.x;
  const maxX = bounds.max.x;
  const minZ = bounds.min.z;
  const maxZ = bounds.max.z;
  const spanX = Math.max(0.5, maxX - minX);
  const spanZ = Math.max(0.5, maxZ - minZ);

  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  ctx.clearRect(0, 0, size, size);
  const toPxX = (x: number) => ((x - minX) / spanX) * size;
  const toPxY = (z: number) => ((z - minZ) / spanZ) * size;
  const pxPerM = size / Math.max(spanX, spanZ);

  // Clip baked AO cleanly to interior room floor polygons so nothing bleeds outside apartment perimeter
  ctx.save();
  ctx.beginPath();
  for (const room of config.rooms) {
    for (const b of [room.bounds, ...(room.extra_bounds ?? [])]) {
      ctx.rect(toPxX(b.x), toPxY(b.z), (b.width / spanX) * size, (b.depth / spanZ) * size);
    }
  }
  ctx.clip();

  // 1. Soft multi-pass ambient occlusion gradient extending OUTSIDE actual wall thickness,
  // skipping floor-level doorway / sliding-door / arch spans so thresholds stay clean!
  ctx.lineCap = 'butt';
  for (const w of config.walls) {
    if (w.style === 'railing') continue;
    const dx = w.x2 - w.x1;
    const dz = w.z2 - w.z1;
    const len = Math.hypot(dx, dz);
    if (len < 0.05) continue;

    const thickness = w.thickness ?? 0.14;
    const floorOpenings = [...(w.openings ?? [])]
      .filter((op) => op.type !== 'window')
      .sort((a, b) => a.offset - b.offset);

    const solidSegments: Array<[number, number]> = [];
    let cursor = 0;
    for (const op of floorOpenings) {
      const opStart = Math.max(0, op.offset - op.width / 2);
      const opEnd = Math.min(len, op.offset + op.width / 2);
      if (opStart - cursor > 0.02) {
        solidSegments.push([cursor, opStart]);
      }
      cursor = Math.max(cursor, opEnd);
    }
    if (len - cursor > 0.02) {
      solidSegments.push([cursor, len]);
    }
    if (solidSegments.length === 0) continue;

    const wallPasses: Array<{ widthM: number; alpha: number }> = [
      { widthM: thickness + 0.32, alpha: 0.055 },
      { widthM: thickness + 0.16, alpha: 0.1 },
      { widthM: thickness + 0.06, alpha: 0.16 },
    ];
    for (const pass of wallPasses) {
      ctx.strokeStyle = `rgba(34, 28, 22, ${pass.alpha})`;
      ctx.lineWidth = Math.max(2, pass.widthM * pxPerM);
      for (const [s0, s1] of solidSegments) {
        const t0 = s0 / len;
        const t1 = s1 / len;
        ctx.beginPath();
        ctx.moveTo(toPxX(w.x1 + dx * t0), toPxY(w.z1 + dz * t0));
        ctx.lineTo(toPxX(w.x1 + dx * t1), toPxY(w.z1 + dz * t1));
        ctx.stroke();
      }
    }
  }

  // 2. Soft blurred contact shadows under major floor-standing furniture
  // Apply world-to-canvas scale before translating & rotating in world meters so rotated
  // footprints remain distortion-free on non-square apartment bounds!
  for (const f of config.furniture) {
    if ((f.y ?? 0) > 0.08 || !FLOOR_AO_FURNITURE.has(f.kind)) continue;
    ctx.save();
    ctx.scale(size / spanX, size / spanZ);
    ctx.translate(f.x - minX, f.z - minZ);
    ctx.rotate(-(f.rotation ?? 0) * DEG2RAD);
    for (const [scale, alpha] of [
      [1.22, 0.075],
      [1.06, 0.11],
      [0.92, 0.12],
    ] as const) {
      ctx.fillStyle = `rgba(28, 22, 16, ${alpha})`;
      const bw = f.width * scale;
      const bd = f.depth * scale;
      ctx.beginPath();
      if (typeof ctx.roundRect === 'function') {
        ctx.roundRect(-bw / 2, -bd / 2, bw, bd, Math.min(bw, bd) * 0.18);
      } else {
        ctx.rect(-bw / 2, -bd / 2, bw, bd);
      }
      ctx.fill();
    }
    ctx.restore();
  }
  ctx.restore();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.userData = { disposable: true };

  const mat = new THREE.MeshBasicMaterial({
    map: tex,
    transparent: true,
    opacity: 0.9,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const plane = new THREE.Mesh(new THREE.PlaneGeometry(spanX, spanZ), mat);
  plane.name = 'floor:baked-contact-ao';
  plane.rotation.x = -Math.PI / 2;
  plane.position.set((minX + maxX) / 2, 0.0045, (minZ + maxZ) / 2);
  plane.renderOrder = 1;
  plane.userData.isContactShadow = true;
  plane.userData.isHitProxy = true;
  plane.raycast = () => {};
  parent.add(plane);
}

/**
 * Creates soft warm translucent sunbeam floor patches for each exterior window or balcony sliding door.
 * Each patch pivots cleanly at its opening sill/threshold (`z` extending along +Z in local space)
 * so `lighting.ts` can orient & stretch it along the live solar direction on sunny days.
 */
function buildWindowSunbeams(
  config: Home3DCardConfig,
  parent: THREE.Group,
): SunbeamHandle[] {
  const handles: SunbeamHandle[] = [];
  const tex = getSunbeamTexture();
  const group = new THREE.Group();
  group.name = 'fx:sunbeams';

  for (const wall of config.walls) {
    if (!wall.openings || wall.openings.length === 0) continue;
    const dx = wall.x2 - wall.x1;
    const dz = wall.z2 - wall.z1;
    const len = Math.hypot(dx, dz);
    if (len < 0.05) continue;

    const topo = detectWallTopology(wall, config.rooms);
    // Eligible openings: exterior wall windows, or balcony sliding doors entering interior rooms
    let inX = -topo.normalX;
    let inZ = -topo.normalZ;
    if (!topo.isOuter) {
      // For interior balcony sliding door, find which side is the indoor living room vs balcony
      const midX = (wall.x1 + wall.x2) / 2;
      const midZ = (wall.z1 + wall.z2) / 2;
      const rA = findRoomAt(midX + topo.normalX * 0.4, midZ + topo.normalZ * 0.4, config.rooms);
      const rB = findRoomAt(midX - topo.normalX * 0.4, midZ - topo.normalZ * 0.4, config.rooms);
      const roomA = config.rooms.find((r) => r.id === rA);
      const roomB = config.rooms.find((r) => r.id === rB);
      const hasBalcony = roomA?.floor === 'balcony_tile' || roomB?.floor === 'balcony_tile';
      if (!hasBalcony) continue;
      if (roomA?.floor === 'balcony_tile') {
        inX = -topo.normalX;
        inZ = -topo.normalZ;
      } else {
        inX = topo.normalX;
        inZ = topo.normalZ;
      }
    }

    for (const op of wall.openings) {
      if (op.type !== 'window' && op.type !== 'sliding_door') continue;
      const t = THREE.MathUtils.clamp(op.offset / len, 0, 1);
      const ox = wall.x1 + dx * t;
      const oz = wall.z1 + dz * t;

      // Unit plane with origin at the window edge extending along +Z (0..1) so scaling Z stretches cleanly into room
      const geo = new THREE.PlaneGeometry(1, 1);
      geo.rotateX(-Math.PI / 2);
      geo.translate(0, 0, 0.5);

      const mat = new THREE.MeshBasicMaterial({
        map: tex,
        color: '#ffe9b8',
        transparent: true,
        opacity: 0,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.name = `sunbeam:${wall.id}:${Math.round(op.offset * 100)}`;
      mesh.position.set(ox + inX * 0.08, 0.007, oz + inZ * 0.08);
      mesh.scale.set(op.width * 0.92, 1, 1.35);
      mesh.rotation.y = Math.atan2(inX, inZ);
      mesh.renderOrder = 2;
      mesh.visible = false;
      mesh.userData.isHitProxy = true;
      mesh.raycast = () => {};
      group.add(mesh);

      handles.push({
        mesh,
        mat,
        originX: ox,
        originZ: oz,
        width: op.width,
        normalX: inX,
        normalZ: inZ,
      });
    }
  }

  if (handles.length > 0) {
    parent.add(group);
  }
  return handles;
}

/** Pool of 10 faint glossy wet-mop floor ovals hidden until robot vacuum is actively cleaning (0 draw calls when docked) */
function buildVacuumTrail(parent: THREE.Group): VacuumTrailHandle {
  const group = new THREE.Group();
  group.name = 'fx:vacuum-trail';
  const tex = getWetMopTexture();
  const segments: VacuumTrailHandle['segments'] = [];

  for (let i = 0; i < 10; i++) {
    const mat = new THREE.MeshBasicMaterial({
      map: tex,
      color: '#cbe8f8',
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(0.32, 0.24), mat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(0, 0.006, 0);
    mesh.visible = false;
    mesh.renderOrder = 1;
    mesh.userData.isHitProxy = true;
    mesh.raycast = () => {};
    group.add(mesh);
    segments.push({ mesh, mat, age: 1 });
  }
  parent.add(group);
  return { group, segments };
}

/**
 * Minimalist architectural resident status figurine (~0.36m tall, merged into 1 single draw call)
 * plus a crisp tiny `zZz` floating canvas sprite hidden unless sleeping.
 */
function buildResidentAvatar(parent: THREE.Group): AvatarVisualHandle {
  const root = new THREE.Group();
  root.name = 'resident:avatar';

  // Stylized warm matte wooden/ceramic pawn figurine: pedestal base + tapered torso + spherical head
  const baseGeo = new THREE.CylinderGeometry(0.068, 0.076, 0.022, 14);
  baseGeo.translate(0, 0.011, 0);
  const torsoGeo = new THREE.CylinderGeometry(0.036, 0.064, 0.21, 14);
  torsoGeo.translate(0, 0.126, 0);
  const neckGeo = new THREE.CylinderGeometry(0.02, 0.024, 0.024, 10);
  neckGeo.translate(0, 0.242, 0);
  const headGeo = new THREE.SphereGeometry(0.056, 14, 10);
  headGeo.translate(0, 0.304, 0);

  const parts = [
    prepareForMerge(baseGeo),
    prepareForMerge(torsoGeo),
    prepareForMerge(neckGeo),
    prepareForMerge(headGeo),
  ];
  const merged = mergeGeometries(parts, false) ?? new THREE.SphereGeometry(0.08, 10, 8);
  for (const p of parts) p.dispose();

  const bodyMat = makeMat('#e9d8c3', 0.62, 0.04);
  const bodyMesh = new THREE.Mesh(merged, bodyMat);
  bodyMesh.name = 'resident:avatar-body';
  bodyMesh.castShadow = true;
  bodyMesh.receiveShadow = true;
  bodyMesh.raycast = () => {};
  root.add(bodyMesh);

  const zzzMat = new THREE.SpriteMaterial({
    map: getZzzSpriteTexture(),
    transparent: true,
    depthWrite: false,
  });
  const zzzSprite = new THREE.Sprite(zzzMat);
  zzzSprite.name = 'resident:avatar-zzz';
  zzzSprite.scale.set(0.24, 0.18, 1);
  zzzSprite.position.set(0.08, 0.44, 0);
  zzzSprite.visible = false;
  zzzSprite.raycast = () => {};
  root.add(zzzSprite);

  root.visible = false;
  parent.add(root);
  return { root, bodyMesh, zzzSprite };
}

/** Per-room translucent floor thermal heatmap overlays (hidden until user enables heatmap in drawer) */
function buildRoomHeatmaps(
  rooms: RoomConfig[],
  parent: THREE.Group,
): {
  roomHeatmapOverlays: Map<string, THREE.Mesh[]>;
  roomHeatmapMaterials: Map<string, THREE.MeshBasicMaterial>;
} {
  const roomHeatmapOverlays = new Map<string, THREE.Mesh[]>();
  const roomHeatmapMaterials = new Map<string, THREE.MeshBasicMaterial>();
  const group = new THREE.Group();
  group.name = 'fx:room-heatmaps';

  for (const room of rooms) {
    const mat = new THREE.MeshBasicMaterial({
      color: '#7ec8a3',
      transparent: true,
      opacity: 0.28,
      depthWrite: false,
    });
    const meshes: THREE.Mesh[] = [];
    const zones = [room.bounds, ...(room.extra_bounds ?? [])];
    for (let i = 0; i < zones.length; i++) {
      const b = zones[i];
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(b.width, b.depth), mat);
      mesh.name = `heatmap:${room.id}:${i}`;
      mesh.rotation.x = -Math.PI / 2;
      mesh.position.set(b.x + b.width / 2, 0.009, b.z + b.depth / 2);
      mesh.visible = false;
      mesh.renderOrder = 2;
      mesh.userData.isHitProxy = true;
      mesh.raycast = () => {};
      group.add(mesh);
      meshes.push(mesh);
    }
    roomHeatmapOverlays.set(room.id, meshes);
    roomHeatmapMaterials.set(room.id, mat);
  }

  if (rooms.length > 0) {
    parent.add(group);
  }
  return { roomHeatmapOverlays, roomHeatmapMaterials };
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
  const doorPosterMeshes = new Map<string, THREE.Group>();
  const wallTopMaterials: THREE.MeshStandardMaterial[] = [];
  const wallSideMaterials: THREE.MeshStandardMaterial[] = [];

  const { balconyFloorMaterial } = buildRoomsMerged(config.rooms, root);
  buildWallsWithCutaways(
    config.walls,
    config.rooms,
    config.wall_color ?? '#DCCAB2',
    root,
    doorHandles,
    wallCutaways,
    wallTopMaterials,
    wallSideMaterials,
    doorPosterMeshes,
    interactiveObjects,
    onAssetLoad,
  );

  const customBeddingItems = config.furniture.filter(
    (f) => f.kind === 'pillow' || f.kind === 'dakimakura' || f.kind === 'blahaj' || f.kind === 'plush',
  );

  for (const item of config.furniture) {
    let hasCustomBedding = false;
    if (item.kind === 'bed' && customBeddingItems.length > 0) {
      // Inverse of Three.js Y-rotation (+rad): local = Ry(-rad) * worldOffset
      const rad = (item.rotation ?? 0) * DEG2RAD;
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

  // Blender/Heyanpo baked static floor AO + dynamic sunbeams + vacuum wet-mop trail + resident avatar + thermal heatmaps
  if (config.rooms.length > 0) {
    buildBakedFloorAo(config, bounds, root);
  }
  const sunbeamMeshes = buildWindowSunbeams(config, root);
  const vacuumTrail = buildVacuumTrail(root);
  const avatarHandle = config.show_avatar !== false ? buildResidentAvatar(root) : undefined;
  const { roomHeatmapOverlays, roomHeatmapMaterials } = buildRoomHeatmaps(config.rooms, root);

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
    doorPosterMeshes,
    roomCenterBounds: bounds,
    wallTopMaterials,
    wallSideMaterials,
    northMarkerMat,
    sunbeamMeshes,
    vacuumTrail,
    avatarHandle,
    roomHeatmapOverlays,
    roomHeatmapMaterials,
    balconyFloorMaterial,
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
