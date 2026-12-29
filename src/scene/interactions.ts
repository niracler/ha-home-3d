import * as THREE from 'three';
import type { InteractionEffect } from '../schema/diorama.ts';

interface RestTransform {
  position: THREE.Vector3;
  rotation: THREE.Euler;
  scale: THREE.Vector3;
}

interface FloatingParticle {
  mesh: THREE.Mesh;
  material: THREE.MeshBasicMaterial;
  velocity: THREE.Vector3;
  driftPhase: number;
  driftAmp: number;
  baseScale: number;
  growFactor: number;
  delay: number;
  life: number;
}

interface GlowHalo {
  mesh: THREE.Mesh;
  material: THREE.MeshBasicMaterial;
  maxOpacity: number;
  baseScale: number;
}

interface ActiveInteraction {
  id: string;
  target: THREE.Object3D;
  rest: RestTransform;
  effect: InteractionEffect;
  elapsed: number;
  duration: number;
  group: THREE.Group;
  particles: FloatingParticle[];
  geometries: THREE.BufferGeometry[];
  materials: THREE.Material[];
  halo: GlowHalo | null;
  beamGroup: THREE.Group | null;
  waveMesh: THREE.Mesh | null;
  waveBaseCenterX: number;
  waveSpan: number;
  secretBurst: boolean;
  inwardDir: THREE.Vector3;
}

export interface TriggerInteractionOptions {
  id: string;
  target: THREE.Object3D;
  effect: InteractionEffect;
  dioramaCenter: THREE.Vector3;
  reducedMotion: boolean;
  quotes?: readonly string[];
  linkedTarget?: THREE.Object3D | null;
  linkedId?: string;
}

export interface TriggerInteractionResult {
  bubbleText: string | null;
  secretTriggered: boolean;
}

const MARISA_DEFAULT_QUOTES = [
  'DA☆ZE！今天也要元气满满哦',
  '借走你的桌搭灵感啦 ☆',
  'Master Spark 准备就绪！',
];

const SLEEPY_QUOTES = [
  'z Z Z… 不要吵，再睡五分钟…',
  '摸鱼才是人生第一生产力… z Z',
];

function easeOutCubic(t: number): number {
  const k = 1 - Math.max(0, Math.min(1, t));
  return 1 - k * k * k;
}

function easeInOutSine(t: number): number {
  const k = Math.max(0, Math.min(1, t));
  return -(Math.cos(Math.PI * k) - 1) / 2;
}

/**
 * Generates a soft feathered silk-ribbon texture for refined AC / fan airflow wisps.
 */
export function createFeatheredAirflowTexture(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.clearRect(0, 0, 64, 128);
  const grad = ctx.createRadialGradient(32, 64, 2, 32, 64, 30);
  grad.addColorStop(0, 'rgba(255, 255, 255, 0.95)');
  grad.addColorStop(0.55, 'rgba(255, 255, 255, 0.42)');
  grad.addColorStop(1, 'rgba(255, 255, 255, 0)');
  ctx.save();
  ctx.scale(0.85, 1.9);
  ctx.translate(5, -28);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 128);
  ctx.restore();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Generates a soft translucent mist ring texture for purifiers and dehumidifiers.
 */
export function createSoftMistRingTexture(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.clearRect(0, 0, 128, 128);
  const grad = ctx.createRadialGradient(64, 64, 26, 64, 64, 60);
  grad.addColorStop(0, 'rgba(255, 255, 255, 0)');
  grad.addColorStop(0.45, 'rgba(255, 255, 255, 0.12)');
  grad.addColorStop(0.72, 'rgba(255, 255, 255, 0.85)');
  grad.addColorStop(0.88, 'rgba(255, 255, 255, 0.28)');
  grad.addColorStop(1, 'rgba(255, 255, 255, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Generates a crisp floating musical-note texture for active media players (`heyanpo.com`-inspired).
 */
export function createMusicNoteTexture(glyph: '♪' | '♫'): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.clearRect(0, 0, 64, 64);
  ctx.font = '700 42px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.shadowColor = 'rgba(255, 212, 150, 0.65)';
  ctx.shadowBlur = 8;
  ctx.fillStyle = '#fff5e4';
  ctx.fillText(glyph, 32, 34);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Coordinates one-shot procedural 3D micro-animations (character easter eggs, physical feedback,
 * linked cross-room reactions) with zero permanent transform drift and strict resource disposal.
 */
export class InteractionEffectManager {
  readonly root: THREE.Group;
  private readonly activeById = new Map<string, ActiveInteraction>();
  private readonly tapCounts = new Map<string, { count: number; lastMs: number }>();
  private readonly delayedTimers = new Set<number>();
  private readonly textures = new Map<string, THREE.CanvasTexture>();
  private readonly sharedQuadGeo: THREE.PlaneGeometry;
  private readonly warmupGroup: THREE.Group;
  private readonly warmupMaterials: THREE.Material[] = [];
  private warmedUp = false;
  private readonly onWakeup?: () => void;

  constructor(scene: THREE.Scene, onWakeup?: () => void) {
    this.onWakeup = onWakeup;
    this.root = new THREE.Group();
    this.root.name = 'HakoniwaInteractionEffects';
    this.root.userData.hakoniwaInternal = true;
    scene.add(this.root);
    this.sharedQuadGeo = new THREE.PlaneGeometry(1, 1);
    this.warmupGroup = new THREE.Group();
    this.warmupGroup.name = 'HakoniwaInteractionWarmup';
    this.warmupGroup.userData.hakoniwaInternal = true;
    this.root.add(this.warmupGroup);
  }

  /**
   * Mounts tiny persistent zero-opacity template meshes for every shader variant used by click
   * halos, particles, and additive beams BEFORE `renderer.compile()` runs on load, and retains
   * them until `dispose()` so Three.js never evicts or synchronously recompiles those programs on
   * the first or subsequent clicks.
   */
  prewarm(): void {
    if (this.warmedUp) return;
    this.warmedUp = true;
    const glowTex = this.getParticleTexture('glow_dot');
    const variants: THREE.MeshBasicMaterial[] = [
      new THREE.MeshBasicMaterial({
        map: glowTex,
        color: 0xffffff,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
      new THREE.MeshBasicMaterial({
        map: glowTex,
        color: 0xffffff,
        transparent: true,
        opacity: 0,
        blending: THREE.NormalBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
      new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    ];

    for (const mat of variants) {
      this.warmupMaterials.push(mat);
      const mesh = new THREE.Mesh(this.sharedQuadGeo, mat);
      mesh.scale.setScalar(0.0001);
      mesh.frustumCulled = false;
      mesh.userData.hakoniwaInternal = true;
      this.warmupGroup.add(mesh);
    }
  }

  hasActiveAnimations(): boolean {
    return this.activeById.size > 0;
  }

  private captureRestTransform(target: THREE.Object3D): RestTransform {
    return {
      position: target.position.clone(),
      rotation: target.rotation.clone(),
      scale: target.scale.clone(),
    };
  }

  private getCachedTexture(key: string, draw: (ctx: CanvasRenderingContext2D) => void): THREE.CanvasTexture | null {
    const existing = this.textures.get(key);
    if (existing) return existing;
    if (typeof document === 'undefined') return null;

    const canvas = document.createElement('canvas');
    canvas.width = 64;
    canvas.height = 64;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.clearRect(0, 0, 64, 64);
    draw(ctx);

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    this.textures.set(key, tex);
    return tex;
  }

  private getParticleTexture(kind: string): THREE.CanvasTexture | null {
    switch (kind) {
      case 'bubble':
        return this.getCachedTexture('bubble', (ctx) => {
          const grad = ctx.createRadialGradient(24, 24, 4, 32, 32, 24);
          grad.addColorStop(0, 'rgba(255, 255, 255, 0.85)');
          grad.addColorStop(0.55, 'rgba(130, 210, 255, 0.35)');
          grad.addColorStop(0.88, 'rgba(155, 224, 255, 0.78)');
          grad.addColorStop(1, 'rgba(155, 224, 255, 0)');
          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.arc(32, 32, 24, 0, Math.PI * 2);
          ctx.fill();
        });
      case 'soap':
        return this.getCachedTexture('soap', (ctx) => {
          const grad = ctx.createRadialGradient(23, 22, 3, 32, 32, 24);
          grad.addColorStop(0, 'rgba(255, 255, 255, 0.92)');
          grad.addColorStop(0.55, 'rgba(210, 238, 255, 0.28)');
          grad.addColorStop(0.86, 'rgba(235, 220, 255, 0.75)');
          grad.addColorStop(1, 'rgba(255, 255, 255, 0)');
          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.arc(32, 32, 24, 0, Math.PI * 2);
          ctx.fill();
        });
      case 'steam':
        return this.getCachedTexture('steam', (ctx) => {
          const grad = ctx.createRadialGradient(32, 32, 4, 32, 32, 28);
          grad.addColorStop(0, 'rgba(255, 252, 246, 0.72)');
          grad.addColorStop(0.5, 'rgba(255, 250, 242, 0.32)');
          grad.addColorStop(1, 'rgba(255, 250, 242, 0)');
          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.arc(32, 32, 28, 0, Math.PI * 2);
          ctx.fill();
        });
      case 'star':
        return this.getCachedTexture('star', (ctx) => {
          ctx.font = '700 44px -apple-system, sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.shadowColor = 'rgba(255, 206, 74, 0.8)';
          ctx.shadowBlur = 8;
          ctx.fillStyle = '#ffe169';
          ctx.fillText('★', 32, 34);
        });
      case 'sleep_z':
        return this.getCachedTexture('sleep_z', (ctx) => {
          ctx.font = '800 38px ui-monospace, SFMono-Regular, monospace';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.shadowColor = 'rgba(182, 162, 238, 0.65)';
          ctx.shadowBlur = 6;
          ctx.fillStyle = '#e8e0ff';
          ctx.fillText('Z', 32, 34);
        });
      case 'chess':
        return this.getCachedTexture('chess', (ctx) => {
          ctx.fillStyle = 'rgba(255, 226, 244, 0.92)';
          ctx.shadowColor = 'rgba(130, 198, 255, 0.85)';
          ctx.shadowBlur = 8;
          ctx.save();
          ctx.translate(32, 32);
          ctx.rotate(Math.PI / 4);
          ctx.fillRect(-13, -13, 26, 26);
          ctx.restore();
        });
      case 'starlight':
        return this.getCachedTexture('starlight', (ctx) => {
          ctx.font = '700 44px -apple-system, sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.shadowColor = 'rgba(176, 132, 255, 0.9)';
          ctx.shadowBlur = 10;
          ctx.fillStyle = '#e6d4ff';
          ctx.fillText('✦', 32, 34);
        });
      case 'paw':
        return this.getCachedTexture('paw', (ctx) => {
          ctx.fillStyle = 'rgba(255, 212, 228, 0.92)';
          ctx.shadowColor = 'rgba(255, 178, 208, 0.7)';
          ctx.shadowBlur = 6;
          ctx.beginPath();
          ctx.ellipse(32, 39, 11, 9, 0, 0, Math.PI * 2);
          ctx.fill();
          for (const [x, y] of [
            [18, 26],
            [27, 19],
            [37, 19],
            [46, 26],
          ] as const) {
            ctx.beginPath();
            ctx.arc(x, y, 5, 0, Math.PI * 2);
            ctx.fill();
          }
        });
      case 'bolt':
        return this.getCachedTexture('bolt', (ctx) => {
          ctx.font = '700 42px -apple-system, sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.shadowColor = 'rgba(110, 214, 255, 0.85)';
          ctx.shadowBlur = 8;
          ctx.fillStyle = '#9ee9ff';
          ctx.fillText('⚡', 32, 34);
        });
      case 'note':
        return this.getCachedTexture('note', (ctx) => {
          ctx.font = '700 40px -apple-system, sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.shadowColor = 'rgba(255, 204, 134, 0.8)';
          ctx.shadowBlur = 8;
          ctx.fillStyle = '#fff0d6';
          ctx.fillText('♪', 32, 34);
        });
      default:
        return this.getCachedTexture('glow_dot', (ctx) => {
          const grad = ctx.createRadialGradient(32, 32, 2, 32, 32, 24);
          grad.addColorStop(0, 'rgba(255, 250, 236, 0.95)');
          grad.addColorStop(0.5, 'rgba(255, 224, 172, 0.45)');
          grad.addColorStop(1, 'rgba(255, 224, 172, 0)');
          ctx.fillStyle = grad;
          ctx.fillRect(0, 0, 64, 64);
        });
    }
  }

  private cleanupInteraction(id: string): void {
    const active = this.activeById.get(id);
    if (!active) return;
    active.target.position.copy(active.rest.position);
    active.target.rotation.copy(active.rest.rotation);
    active.target.scale.copy(active.rest.scale);
    active.group.removeFromParent();
    for (const geo of active.geometries) geo.dispose();
    for (const mat of active.materials) mat.dispose();
    this.activeById.delete(id);
  }

  /**
   * Spawns a billboarded additive soft halo sprite instead of a dynamic `THREE.PointLight`,
   * guaranteeing zero WebGL `NUM_POINT_LIGHTS` shader recompilation stalls on click.
   */
  private spawnGlowHalo(
    active: ActiveInteraction,
    position: THREE.Vector3,
    colorHex: number,
    baseScale: number,
    maxOpacity = 0.58,
  ): void {
    const mat = new THREE.MeshBasicMaterial({
      map: this.getParticleTexture('glow_dot'),
      color: colorHex,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    active.materials.push(mat);
    const mesh = new THREE.Mesh(this.sharedQuadGeo, mat);
    mesh.position.copy(position);
    mesh.scale.setScalar(baseScale);
    mesh.userData.hakoniwaInternal = true;
    active.group.add(mesh);
    active.halo = { mesh, material: mat, maxOpacity, baseScale };
  }

  private spawnParticles(
    active: ActiveInteraction,
    origin: THREE.Vector3,
    kind: string,
    count: number,
    options: {
      spreadX?: number;
      spreadZ?: number;
      baseScale?: number;
      riseSpeed?: number;
      color?: number;
      life?: number;
      stagger?: number;
    } = {},
  ): void {
    const tex = this.getParticleTexture(kind);
    const spreadX = options.spreadX ?? 0.24;
    const spreadZ = options.spreadZ ?? 0.24;
    const baseScale = options.baseScale ?? 0.14;
    const riseSpeed = options.riseSpeed ?? 0.34;
    const life = options.life ?? 1.15;
    const stagger = options.stagger ?? 0.1;

    for (let i = 0; i < count; i++) {
      const mat = new THREE.MeshBasicMaterial({
        map: tex,
        color: options.color ?? 0xffffff,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      active.materials.push(mat);
      const mesh = new THREE.Mesh(this.sharedQuadGeo, mat);
      const angle = (i / Math.max(1, count)) * Math.PI * 2 + 0.4;
      const radial = count === 1 ? 0 : 0.35 + ((i % 3) * 0.28);
      mesh.position.set(
        origin.x + Math.cos(angle) * spreadX * radial,
        origin.y,
        origin.z + Math.sin(angle) * spreadZ * radial,
      );
      mesh.scale.setScalar(baseScale);
      mesh.userData.hakoniwaInternal = true;
      active.group.add(mesh);

      active.particles.push({
        mesh,
        material: mat,
        velocity: new THREE.Vector3(
          Math.cos(angle) * 0.08,
          riseSpeed * (0.85 + (i % 3) * 0.14),
          Math.sin(angle) * 0.08,
        ),
        driftPhase: i * 1.35,
        driftAmp: 0.04,
        baseScale,
        growFactor: 0.4,
        delay: i * stagger,
        life,
      });
    }
  }

  trigger(opts: TriggerInteractionOptions): TriggerInteractionResult {
    const { id, target, effect, dioramaCenter, reducedMotion, quotes, linkedTarget, linkedId } = opts;
    if (effect === 'none') {
      return { bubbleText: null, secretTriggered: false };
    }

    const now = performance.now();
    const prevTap = this.tapCounts.get(id);
    const streak = prevTap && now - prevTap.lastMs <= 3000 ? prevTap.count + 1 : 1;
    this.tapCounts.set(id, { count: streak, lastMs: now });

    // Clean up any active animation on the same id or underlying target object first so we always
    // capture the target's live authoritative transform (e.g. an HA-opened door) without drift.
    this.cleanupInteraction(id);
    for (const [activeId, activeItem] of [...this.activeById.entries()]) {
      if (activeItem.target === target) {
        this.cleanupInteraction(activeId);
      }
    }
    const rest = this.captureRestTransform(target);

    target.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(target);
    const center = box.isEmpty()
      ? target.getWorldPosition(new THREE.Vector3())
      : box.getCenter(new THREE.Vector3());
    const size = box.isEmpty() ? new THREE.Vector3(0.3, 0.3, 0.3) : box.getSize(new THREE.Vector3());
    const topPos = new THREE.Vector3(center.x, box.isEmpty() ? center.y + 0.18 : box.max.y + 0.05, center.z);
    const inwardDir = new THREE.Vector3(dioramaCenter.x - center.x, 0, dioramaCenter.z - center.z);
    if (inwardDir.lengthSq() > 1e-4) {
      inwardDir.normalize();
    } else {
      inwardDir.set(0, 0, -1);
    }

    const secretBurst = effect === 'marisa' && streak >= 3;
    if (secretBurst) {
      this.tapCounts.set(id, { count: 0, lastMs: now });
    }

    const durationMap: Record<InteractionEffect, number> = {
      none: 0,
      pulse: 1.05,
      spin: 0.95,
      blink: 0.9,
      waves: 1.25,
      knock: 0.72,
      marisa: secretBurst ? 1.55 : 1.25,
      shark_wiggle: 1.15,
      sleepy_pillow: 1.55,
      scroll_chess: 2.2,
      scroll_starlight: 2.2,
      scroll_cat: 2.2,
      switch_dock: 0.92,
      key_wave: 0.85,
      mouse_glide: 0.78,
      mag_snap: 0.68,
      fridge_peek: 1.55,
      steam_puff: 1.65,
      washer_bubbles: 1.45,
      memory_foam: 1.15,
    };

    const group = new THREE.Group();
    group.userData.hakoniwaInternal = true;
    this.root.add(group);

    const active: ActiveInteraction = {
      id,
      target,
      rest,
      effect,
      elapsed: 0,
      duration: reducedMotion ? Math.min(0.9, durationMap[effect]) : durationMap[effect],
      group,
      particles: [],
      geometries: [],
      materials: [],
      halo: null,
      beamGroup: null,
      waveMesh: null,
      waveBaseCenterX: center.x,
      waveSpan: Math.max(size.x, size.z, 0.3),
      secretBurst,
      inwardDir,
    };

    let bubbleText: string | null = null;

    if (effect === 'marisa') {
      const pool = quotes && quotes.length > 0 ? quotes : MARISA_DEFAULT_QUOTES;
      bubbleText = secretBurst ? '恋符「Master Spark」!! ★' : pool[(streak - 1) % pool.length] ?? pool[0]!;
      this.spawnGlowHalo(
        active,
        center.clone().addScaledVector(inwardDir, 0.14).add(new THREE.Vector3(0, 0.08, 0)),
        secretBurst ? 0xffe478 : 0xffd268,
        secretBurst ? 0.92 : 0.56,
        secretBurst ? 0.72 : 0.48,
      );

      if (!reducedMotion) {
        this.spawnParticles(active, topPos, 'star', secretBurst ? 10 : 5, {
          spreadX: secretBurst ? 0.45 : 0.25,
          spreadZ: secretBurst ? 0.45 : 0.25,
          baseScale: secretBurst ? 0.16 : 0.13,
          riseSpeed: secretBurst ? 0.52 : 0.36,
          life: secretBurst ? 1.3 : 1.05,
          stagger: 0.06,
        });

        if (secretBurst) {
          // Tasteful miniature rainbow pixel Master Spark beam shooting gently inward.
          const beamGroup = new THREE.Group();
          beamGroup.position.copy(center).add(new THREE.Vector3(0, 0.08, 0));
          const yaw = Math.atan2(inwardDir.x, inwardDir.z);
          beamGroup.rotation.y = yaw;
          const beamColors = [0xff6b8b, 0xffd166, 0x70e0a8, 0x72b6ff, 0xffffff];
          const beamRadii = [0.16, 0.125, 0.095, 0.068, 0.042];
          for (let i = 0; i < beamColors.length; i++) {
            const len = 1.65;
            const cylGeo = new THREE.CylinderGeometry(beamRadii[i] * 1.45, beamRadii[i] * 0.45, len, 14, 1, true);
            cylGeo.rotateX(Math.PI / 2);
            cylGeo.translate(0, 0, len * 0.5 + 0.08);
            active.geometries.push(cylGeo);
            const mat = new THREE.MeshBasicMaterial({
              color: beamColors[i],
              transparent: true,
              opacity: 0,
              blending: THREE.AdditiveBlending,
              side: THREE.DoubleSide,
              depthWrite: false,
            });
            active.materials.push(mat);
            const beamMesh = new THREE.Mesh(cylGeo, mat);
            beamMesh.userData.hakoniwaInternal = true;
            beamGroup.add(beamMesh);
          }
          group.add(beamGroup);
          active.beamGroup = beamGroup;
        }
      }
    } else if (effect === 'shark_wiggle') {
      if (!reducedMotion) {
        this.spawnParticles(active, topPos, 'bubble', 4, {
          spreadX: 0.32,
          spreadZ: 0.28,
          baseScale: 0.11,
          riseSpeed: 0.32,
          life: 1.05,
          stagger: 0.09,
        });
      }
      // Cross-room linked echo (e.g., tapping desk mini Blahaj wakes bedroom big Blahaj!)
      if (linkedTarget && linkedId) {
        const timerId = window.setTimeout(() => {
          this.delayedTimers.delete(timerId);
          this.trigger({
            id: `${linkedId}:echo`,
            target: linkedTarget,
            effect: 'shark_wiggle',
            dioramaCenter,
            reducedMotion,
          });
          this.onWakeup?.();
        }, 180);
        this.delayedTimers.add(timerId);
      }
    } else if (effect === 'sleepy_pillow') {
      if (streak >= 2) {
        const pool = quotes && quotes.length > 0 ? quotes : SLEEPY_QUOTES;
        bubbleText = pool[(streak - 2) % pool.length] ?? SLEEPY_QUOTES[0]!;
      }
      if (!reducedMotion) {
        this.spawnParticles(active, topPos, 'sleep_z', 3, {
          spreadX: 0.22,
          spreadZ: 0.18,
          baseScale: 0.13,
          riseSpeed: 0.26,
          life: 1.35,
          stagger: 0.2,
        });
      }
    } else if (effect === 'scroll_chess' || effect === 'scroll_starlight' || effect === 'scroll_cat') {
      const tint = effect === 'scroll_chess' ? 0xc2e0ff : effect === 'scroll_starlight' ? 0xc69eff : 0xffc6dc;
      const particleKind =
        effect === 'scroll_chess' ? 'chess' : effect === 'scroll_starlight' ? 'starlight' : 'paw';
      this.spawnGlowHalo(
        active,
        center.clone().addScaledVector(inwardDir, 0.16).add(new THREE.Vector3(0, 0.06, 0)),
        tint,
        0.78,
        0.46,
      );
      if (!reducedMotion) {
        this.spawnParticles(active, center.clone().addScaledVector(inwardDir, 0.1), particleKind, 4, {
          spreadX: 0.28,
          spreadZ: 0.28,
          baseScale: 0.11,
          riseSpeed: 0.22,
          life: 1.65,
          stagger: 0.14,
        });
      }
    } else if (effect === 'switch_dock') {
      bubbleText = quotes?.[0] ?? 'Pokopia 启动！';
      this.spawnGlowHalo(active, topPos.clone().add(new THREE.Vector3(0, 0.06, 0)), 0x58c4ff, 0.48, 0.52);
    } else if (effect === 'key_wave') {
      const waveGeo = new THREE.PlaneGeometry(0.12, Math.max(0.11, Math.min(size.x, size.z) + 0.02));
      waveGeo.rotateX(-Math.PI / 2);
      active.geometries.push(waveGeo);
      const waveMat = new THREE.MeshBasicMaterial({
        map: this.getParticleTexture('glow_dot'),
        color: 0xfff3de,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      active.materials.push(waveMat);
      const waveMesh = new THREE.Mesh(waveGeo, waveMat);
      waveMesh.position.set(center.x, box.max.y + 0.012, center.z);
      waveMesh.userData.hakoniwaInternal = true;
      group.add(waveMesh);
      active.waveMesh = waveMesh;
      active.waveSpan = Math.max(0.36, size.x);
    } else if (effect === 'mouse_glide') {
      this.spawnGlowHalo(active, topPos, 0xdbe8ff, 0.34, 0.42);
    } else if (effect === 'mag_snap') {
      this.spawnGlowHalo(active, topPos, 0x66d2ff, 0.36, 0.55);
    } else if (effect === 'fridge_peek') {
      this.spawnGlowHalo(
        active,
        center.clone().addScaledVector(inwardDir, size.x * 0.42 + 0.1),
        0xe0f2ff,
        0.72,
        0.54,
      );
    } else if (effect === 'steam_puff') {
      this.spawnGlowHalo(active, topPos.clone().add(new THREE.Vector3(0, 0.04, 0)), 0xffb366, 0.52, 0.42);
      if (!reducedMotion) {
        this.spawnParticles(active, topPos.clone().add(new THREE.Vector3(0, 0.04, 0)), 'steam', 5, {
          spreadX: 0.24,
          spreadZ: 0.35,
          baseScale: 0.18,
          riseSpeed: 0.3,
          life: 1.45,
          stagger: 0.14,
        });
      }
    } else if (effect === 'washer_bubbles') {
      if (!reducedMotion) {
        this.spawnParticles(active, topPos, 'soap', 5, {
          spreadX: 0.26,
          spreadZ: 0.26,
          baseScale: 0.11,
          riseSpeed: 0.34,
          life: 1.25,
          stagger: 0.12,
        });
      }
    } else if (effect === 'waves') {
      this.spawnGlowHalo(active, topPos.clone().add(new THREE.Vector3(0, 0.04, 0)), 0xffbe7b, 0.48, 0.48);
      if (!reducedMotion) {
        this.spawnParticles(active, topPos, 'note', 3, {
          spreadX: 0.18,
          spreadZ: 0.18,
          baseScale: 0.13,
          riseSpeed: 0.34,
          life: 1.1,
          stagger: 0.14,
        });
      }
    } else if (effect === 'blink') {
      this.spawnGlowHalo(active, topPos, 0x6fe89a, 0.38, 0.58);
    } else if (effect === 'pulse') {
      const isBolt = id.includes('charger');
      this.spawnGlowHalo(
        active,
        topPos.clone().add(new THREE.Vector3(0, 0.04, 0)),
        isBolt ? 0x7fd8ff : 0xb59aff,
        0.54,
        0.48,
      );
      if (isBolt && !reducedMotion) {
        this.spawnParticles(active, topPos, 'bolt', 2, {
          spreadX: 0.1,
          spreadZ: 0.1,
          baseScale: 0.12,
          riseSpeed: 0.32,
          life: 0.9,
          stagger: 0.12,
        });
      }
    }

    if (bubbleText === null && quotes && quotes.length > 0) {
      bubbleText = quotes[(streak - 1) % quotes.length] ?? quotes[0] ?? null;
    }

    this.activeById.set(id, active);
    return { bubbleText, secretTriggered: secretBurst };
  }

  update(dtSec: number, camera: THREE.Camera, reducedMotion: boolean): boolean {
    if (this.activeById.size === 0) return false;
    const finishedIds: string[] = [];

    for (const [id, active] of this.activeById) {
      active.elapsed += dtSec;
      const t = Math.min(1, active.elapsed / Math.max(0.01, active.duration));
      const { target, rest, effect } = active;

      if (!reducedMotion) {
        switch (effect) {
          case 'marisa': {
            if (active.secretBurst) {
              // 0..0.22 charge hover -> 0.22..0.85 rainbow Master Spark -> 0.85..1 settle
              const hop = Math.sin(t * Math.PI) * 0.16;
              target.position.set(rest.position.x, rest.position.y + hop, rest.position.z);
              target.rotation.y = rest.rotation.y + Math.sin(t * Math.PI * 3) * 0.18;
              if (active.beamGroup) {
                const beamT = Math.max(0, Math.min(1, (t - 0.18) / 0.72));
                const envelope = beamT <= 0 || beamT >= 1 ? 0 : Math.sin(beamT * Math.PI);
                const widthScale = 0.65 + envelope * 0.65;
                active.beamGroup.scale.set(widthScale, widthScale, 0.15 + easeOutCubic(beamT) * 0.95);
                active.beamGroup.children.forEach((child, idx) => {
                  const mesh = child as THREE.Mesh;
                  const mat = mesh.material as THREE.MeshBasicMaterial;
                  mat.opacity = envelope * (idx === 4 ? 0.78 : 0.32);
                });
              }
            } else {
              const hop = Math.sin(t * Math.PI) * 0.14;
              target.position.set(rest.position.x, rest.position.y + hop, rest.position.z);
              target.rotation.y = rest.rotation.y + easeInOutSine(t) * Math.PI * 2;
            }
            break;
          }
          case 'shark_wiggle': {
            const damp = Math.exp(-t * 3.1);
            const hop = Math.sin(Math.min(1, t * 1.45) * Math.PI) * 0.095;
            target.position.set(rest.position.x, rest.position.y + hop, rest.position.z);
            target.rotation.y = rest.rotation.y + Math.sin(t * Math.PI * 6) * 0.24 * damp;
            target.rotation.z = rest.rotation.z + Math.sin(t * Math.PI * 4) * 0.14 * damp;
            break;
          }
          case 'sleepy_pillow': {
            const squish = Math.sin(t * Math.PI * 2) * Math.exp(-t * 2.8) * 0.14;
            target.scale.set(
              rest.scale.x * (1 + squish * 0.45),
              rest.scale.y * (1 - squish),
              rest.scale.z * (1 + squish * 0.45),
            );
            break;
          }
          case 'scroll_chess':
          case 'scroll_starlight':
          case 'scroll_cat': {
            const damp = Math.exp(-t * 2.4);
            target.rotation.x = rest.rotation.x + Math.sin(t * Math.PI * 4) * 0.055 * damp;
            break;
          }
          case 'switch_dock': {
            const lift =
              t < 0.35
                ? easeOutCubic(t / 0.35)
                : t < 0.65
                  ? 1
                  : 1 - easeInOutSine((t - 0.65) / 0.35);
            target.position.set(rest.position.x, rest.position.y + lift * 0.075, rest.position.z);
            break;
          }
          case 'key_wave': {
            if (active.waveMesh) {
              const mat = active.waveMesh.material as THREE.MeshBasicMaterial;
              mat.opacity = Math.sin(t * Math.PI) * 0.72;
              const offset = (t - 0.5) * active.waveSpan;
              active.waveMesh.position.x = active.waveBaseCenterX + offset;
            }
            break;
          }
          case 'mouse_glide': {
            const arc = Math.sin(t * Math.PI);
            target.position.set(
              rest.position.x + Math.sin(t * Math.PI * 2) * 0.032,
              rest.position.y,
              rest.position.z - arc * 0.03,
            );
            target.rotation.y = rest.rotation.y + Math.sin(t * Math.PI * 2) * 0.16;
            break;
          }
          case 'mag_snap': {
            const pop = t < 0.45 ? Math.sin((t / 0.45) * Math.PI) * 0.028 : 0;
            const settle = t >= 0.45 ? Math.sin(((t - 0.45) / 0.55) * Math.PI * 2) * 0.04 * (1 - t) : 0;
            target.position.set(rest.position.x, rest.position.y + pop, rest.position.z);
            target.scale.set(rest.scale.x * (1 + settle), rest.scale.y * (1 - settle), rest.scale.z * (1 + settle));
            break;
          }
          case 'fridge_peek': {
            const open =
              t < 0.25
                ? easeOutCubic(t / 0.25)
                : t < 0.72
                  ? 1
                  : 1 - easeInOutSine((t - 0.72) / 0.28);
            target.rotation.y = rest.rotation.y - open * 0.09;
            break;
          }
          case 'washer_bubbles': {
            const shake = Math.sin(t * Math.PI * 16) * (1 - t) * 0.006;
            target.position.set(rest.position.x + shake, rest.position.y, rest.position.z);
            break;
          }
          case 'spin': {
            target.rotation.y = rest.rotation.y + easeInOutSine(t) * Math.PI * 2;
            break;
          }
          case 'memory_foam': {
            const sink = t < 0.3 ? easeOutCubic(t / 0.3) : 1 - easeInOutSine((t - 0.3) / 0.7);
            target.scale.set(rest.scale.x, rest.scale.y * (1 - sink * 0.08), rest.scale.z);
            break;
          }
          case 'knock': {
            const knock1 = t < 0.35 ? Math.sin((t / 0.35) * Math.PI) : 0;
            const knock2 = t >= 0.42 && t < 0.78 ? Math.sin(((t - 0.42) / 0.36) * Math.PI) : 0;
            target.rotation.y = rest.rotation.y + (knock1 + knock2) * 0.045;
            break;
          }
          default:
            break;
        }
      }

      if (active.halo) {
        if (reducedMotion) {
          active.halo.material.opacity = active.halo.maxOpacity * 0.72;
          active.halo.mesh.scale.setScalar(active.halo.baseScale);
        } else {
          const pulse =
            effect === 'blink'
              ? Math.max(0, Math.sin(t * Math.PI * 4))
              : Math.sin(t * Math.PI);
          active.halo.material.opacity = pulse * active.halo.maxOpacity;
          active.halo.mesh.scale.setScalar(active.halo.baseScale * (0.85 + pulse * 0.25));
        }
        active.halo.mesh.quaternion.copy(camera.quaternion);
      }

      for (const p of active.particles) {
        const localT = (active.elapsed - p.delay) / p.life;
        if (localT <= 0 || localT >= 1) {
          p.material.opacity = 0;
          continue;
        }
        p.mesh.position.x += (p.velocity.x + Math.sin(active.elapsed * 4.5 + p.driftPhase) * p.driftAmp) * dtSec;
        p.mesh.position.y += p.velocity.y * dtSec;
        p.mesh.position.z += p.velocity.z * dtSec;
        p.mesh.quaternion.copy(camera.quaternion);
        const s = p.baseScale * (0.75 + localT * p.growFactor);
        p.mesh.scale.setScalar(s);
        p.material.opacity = Math.sin(localT * Math.PI) * 0.92;
      }

      if (t >= 1) {
        finishedIds.push(id);
      }
    }

    for (const id of finishedIds) {
      this.cleanupInteraction(id);
    }

    return this.activeById.size > 0;
  }

  clearAll(): void {
    for (const timerId of this.delayedTimers) {
      window.clearTimeout(timerId);
    }
    this.delayedTimers.clear();
    for (const id of [...this.activeById.keys()]) {
      this.cleanupInteraction(id);
    }
    this.tapCounts.clear();
  }

  dispose(): void {
    this.clearAll();
    this.warmupGroup.clear();
    for (const mat of this.warmupMaterials) {
      mat.dispose();
    }
    this.warmupMaterials.length = 0;
    this.warmedUp = false;
    this.sharedQuadGeo.dispose();
    for (const tex of this.textures.values()) {
      tex.dispose();
    }
    this.textures.clear();
    this.root.removeFromParent();
  }
}
