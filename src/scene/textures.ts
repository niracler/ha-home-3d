import * as THREE from 'three';
import type { FloorMaterialKind } from '../types';

const textureCache = new Map<FloorMaterialKind, THREE.CanvasTexture>();
let wallPanelTex: THREE.CanvasTexture | null = null;
let wallPanelNoAoTex: THREE.CanvasTexture | null = null;
let dakiDefaultTex: THREE.CanvasTexture | null = null;
let monitorMainTex: THREE.CanvasTexture | null = null;
let monitorSideTex: THREE.CanvasTexture | null = null;
let posterArtTex: THREE.CanvasTexture | null = null;
let contactShadowTex: THREE.CanvasTexture | null = null;
let wovenMeshTex: THREE.CanvasTexture | null = null;
let chairMeshTex: THREE.CanvasTexture | null = null;
let perforatedSteelTex: THREE.CanvasTexture | null = null;
let intakeLouverTex: THREE.CanvasTexture | null = null;
let perforatedVentTex: THREE.CanvasTexture | null = null;
let beddingTex: THREE.CanvasTexture | null = null;
let scaleGlassTex: THREE.CanvasTexture | null = null;
let blahajTex: THREE.CanvasTexture | null = null;

function markCached<T extends THREE.Texture>(tex: T): T {
  tex.userData = { ...tex.userData, cached: true };
  return tex;
}

export function getFloorTexture(kind: FloorMaterialKind): THREE.CanvasTexture {
  const existing = textureCache.get(kind);
  if (existing) return existing;

  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  if (kind === 'oak' || kind === 'walnut') {
    const isOak = kind === 'oak';
    ctx.fillStyle = isOak ? '#ddd1bd' : '#8a6f57';
    ctx.fillRect(0, 0, size, size);

    const planks = 8;
    const plankH = size / planks;
    const shades = isOak
      ? ['#dfd5c3', '#d7cbb6', '#e4dbc9', '#d4c6b0', '#dcd1be', '#e0d6c4']
      : ['#8e725a', '#82664f', '#967960', '#7c6049', '#886c54', '#92755c'];

    for (let i = 0; i < planks; i++) {
      const y = i * plankH;
      const splitX = ((i * 173 + 97) % (size - 120)) + 60;
      ctx.fillStyle = shades[i % shades.length];
      ctx.fillRect(0, y, splitX, plankH);
      ctx.fillStyle = shades[(i + 2) % shades.length];
      ctx.fillRect(splitX, y, size - splitX, plankH);

      // Subtle warm highlight bevel on top edge of each plank
      ctx.fillStyle = isOak ? 'rgba(255, 250, 240, 0.14)' : 'rgba(255, 238, 215, 0.06)';
      ctx.fillRect(0, y + 1.5, size, 2);

      // Fine organic wood grain fibers
      ctx.strokeStyle = isOak ? 'rgba(110, 90, 65, 0.06)' : 'rgba(40, 25, 15, 0.1)';
      ctx.lineWidth = 1;
      for (let g = 0; g < 7; g++) {
        const gy = y + (g + 0.5) * (plankH / 7);
        ctx.beginPath();
        ctx.moveTo(0, gy);
        ctx.bezierCurveTo(
          size * 0.32,
          gy + ((i + g) % 3) - 1,
          size * 0.68,
          gy - ((i + g) % 2),
          size,
          gy,
        );
        ctx.stroke();
      }

      // Crisp plank seams
      ctx.strokeStyle = isOak ? 'rgba(85, 70, 52, 0.15)' : 'rgba(35, 22, 14, 0.26)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(size, y);
      ctx.moveTo(splitX, y);
      ctx.lineTo(splitX, y + plankH);
      ctx.stroke();
    }
  } else if (kind === 'tile' || kind === 'balcony_tile') {
    const isBalcony = kind === 'balcony_tile';
    ctx.fillStyle = isBalcony ? '#c3bfb5' : '#d6d3cb';
    ctx.fillRect(0, 0, size, size);

    const cells = isBalcony ? 4 : 6;
    const step = size / cells;
    for (let r = 0; r < cells; r++) {
      for (let c = 0; c < cells; c++) {
        const delta = ((r * 7 + c * 13) % 5) - 2;
        const base = isBalcony ? 194 : 214;
        const v = base + delta * 2;
        ctx.fillStyle = `rgb(${v}, ${v - 2}, ${v - 7})`;
        ctx.fillRect(c * step + 2, r * step + 2, step - 4, step - 4);
        ctx.fillStyle = 'rgba(255,255,255,0.06)';
        ctx.fillRect(c * step + 3, r * step + 3, step - 6, 3);
      }
    }
    ctx.strokeStyle = isBalcony ? 'rgba(70, 68, 62, 0.26)' : 'rgba(90, 88, 82, 0.17)';
    ctx.lineWidth = 2;
    for (let i = 0; i <= cells; i++) {
      const p = i * step;
      ctx.beginPath();
      ctx.moveTo(p, 0);
      ctx.lineTo(p, size);
      ctx.moveTo(0, p);
      ctx.lineTo(size, p);
      ctx.stroke();
    }
  } else if (kind === 'tatami') {
    ctx.fillStyle = '#c8c8a8';
    ctx.fillRect(0, 0, size, size);
    ctx.strokeStyle = 'rgba(120, 122, 88, 0.16)';
    ctx.lineWidth = 1;
    for (let y = 0; y < size; y += 4) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(size, y);
      ctx.stroke();
    }
    ctx.strokeStyle = '#53584b';
    ctx.lineWidth = 10;
    ctx.strokeRect(5, 5, size - 10, size - 10);
  } else {
    ctx.fillStyle = '#ccc9c1';
    ctx.fillRect(0, 0, size, size);
    for (let i = 0; i < 600; i++) {
      const x = (i * 73) % size;
      const y = (i * 137) % size;
      ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.08)' : 'rgba(60,55,48,0.06)';
      ctx.fillRect(x, y, 6, 6);
    }
  }

  const tex = markCached(new THREE.CanvasTexture(canvas));
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  textureCache.set(kind, tex);
  return tex;
}

export function createFloorMaterial(kind: FloorMaterialKind, width: number, depth: number): THREE.MeshStandardMaterial {
  const base = getFloorTexture(kind);
  const tex = base.clone();
  tex.userData = { disposable: true };
  tex.needsUpdate = true;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  const scale = kind === 'oak' || kind === 'walnut' ? 0.55 : 0.7;
  tex.repeat.set(Math.max(1, width * scale), Math.max(1, depth * scale));
  return new THREE.MeshStandardMaterial({
    map: tex,
    roughness: kind === 'tile' ? 0.62 : 0.85,
    metalness: 0.02,
  });
}

/** Soft radial elliptical contact-shadow texture for Heyanpo-style grounded furniture & appliances */
export function getContactShadowTexture(): THREE.CanvasTexture {
  if (contactShadowTex) return contactShadowTex;
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, size, size);

  const grad = ctx.createRadialGradient(size / 2, size / 2, size * 0.06, size / 2, size / 2, size * 0.48);
  grad.addColorStop(0, 'rgba(24, 20, 16, 0.86)');
  grad.addColorStop(0.45, 'rgba(28, 23, 18, 0.56)');
  grad.addColorStop(0.75, 'rgba(32, 26, 20, 0.2)');
  grad.addColorStop(1, 'rgba(32, 26, 20, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = markCached(new THREE.CanvasTexture(canvas));
  tex.colorSpace = THREE.SRGBColorSpace;
  contactShadowTex = tex;
  return tex;
}

/**
 * Bright warm-ivory wall panel texture with subtle wood-grain joints.
 * Pass `withFootAo = false` for upper header segments above windows/doors so no
 * mid-air floor AO strip appears above openings.
 */
export function getWallPanelTexture(withFootAo = true): THREE.CanvasTexture {
  if (withFootAo && wallPanelTex) return wallPanelTex;
  if (!withFootAo && wallPanelNoAoTex) return wallPanelNoAoTex;

  const w = 256;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#f8f5ee';
  ctx.fillRect(0, 0, w, h);

  // Subtle vertical interior paneling texture
  for (let x = 0; x < w; x += 6) {
    ctx.fillStyle = x % 12 === 0 ? 'rgba(130, 114, 88, 0.022)' : 'rgba(255, 253, 248, 0.03)';
    ctx.fillRect(x, 0, 3, h);
  }
  ctx.strokeStyle = 'rgba(116, 102, 82, 0.095)';
  ctx.lineWidth = 1.25;
  for (const jx of [64, 128, 192]) {
    ctx.beginPath();
    ctx.moveTo(jx, 0);
    ctx.lineTo(jx, h);
    ctx.stroke();
  }
  if (withFootAo) {
    // Soft vertical wall-foot ambient occlusion gradient along lower ~12% (y = 0..0.18m)
    const baseAo = ctx.createLinearGradient(0, h * 0.82, 0, h);
    baseAo.addColorStop(0, 'rgba(42, 36, 28, 0)');
    baseAo.addColorStop(0.55, 'rgba(42, 36, 28, 0.045)');
    baseAo.addColorStop(1, 'rgba(34, 28, 22, 0.13)');
    ctx.fillStyle = baseAo;
    ctx.fillRect(0, h * 0.82, w, h * 0.18);
  }

  const tex = markCached(new THREE.CanvasTexture(canvas));
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  if (withFootAo) {
    wallPanelTex = tex;
  } else {
    wallPanelNoAoTex = tex;
  }
  return tex;
}

/** Fine woven acoustic/fabric mesh texture (HomePod mini, soft cushions) */
export function getWovenMeshTexture(): THREE.CanvasTexture {
  if (wovenMeshTex) return wovenMeshTex;
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#f0efec';
  ctx.fillRect(0, 0, size, size);

  const step = 8;
  for (let y = 0; y < size; y += step) {
    for (let x = 0; x < size; x += step) {
      const even = ((x / step + y / step) & 1) === 0;
      ctx.fillStyle = even ? 'rgba(55, 52, 48, 0.13)' : 'rgba(255, 255, 255, 0.18)';
      ctx.fillRect(x + 1, y + 1, step - 2, step - 2);
      ctx.fillStyle = 'rgba(30, 28, 26, 0.07)';
      ctx.fillRect(x + step / 2 - 1, y + step / 2 - 1, 2, 2);
    }
  }
  const tex = markCached(new THREE.CanvasTexture(canvas));
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(4, 3);
  tex.colorSpace = THREE.SRGBColorSpace;
  wovenMeshTex = tex;
  return tex;
}

/** Neutral bright breathable mesh texture tinted by material color (supports light-blue #95bddc & charcoal chairs) */
export function getChairMeshTexture(): THREE.CanvasTexture {
  if (chairMeshTex) return chairMeshTex;
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#f2f5f8';
  ctx.fillRect(0, 0, size, size);

  // Subtle woven mesh grid pores so tinted mesh color stays vibrant and breathable
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.45)';
  ctx.lineWidth = 2;
  for (let i = 0; i < size; i += 6) {
    ctx.beginPath();
    ctx.moveTo(0, i);
    ctx.lineTo(size, i);
    ctx.stroke();
  }
  ctx.strokeStyle = 'rgba(40, 56, 74, 0.2)';
  ctx.lineWidth = 1.4;
  for (let i = 0; i < size; i += 6) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, size);
    ctx.stroke();
  }
  for (let y = 3; y < size; y += 6) {
    for (let x = 3; x < size; x += 6) {
      ctx.fillStyle = 'rgba(30, 44, 60, 0.16)';
      ctx.fillRect(x - 1, y - 1, 2, 2);
    }
  }
  const tex = markCached(new THREE.CanvasTexture(canvas));
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 3);
  tex.colorSpace = THREE.SRGBColorSpace;
  chairMeshTex = tex;
  return tex;
}

/** Perforated light-grey steel mesh strip texture for IKEA UTESPELARE rear desk deck */
export function getPerforatedSteelTexture(): THREE.CanvasTexture {
  if (perforatedSteelTex) return perforatedSteelTex;
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#d3d7dd';
  ctx.fillRect(0, 0, size, size);

  ctx.fillStyle = '#7f8690';
  for (let y = 6; y < size; y += 12) {
    const offset = ((y / 12) & 1) * 6;
    for (let x = 6 + offset; x < size; x += 12) {
      ctx.beginPath();
      ctx.arc(x, y, 2.3, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  const tex = markCached(new THREE.CanvasTexture(canvas));
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(6, 1);
  tex.colorSpace = THREE.SRGBColorSpace;
  perforatedSteelTex = tex;
  return tex;
}

/** 360° wraparound lower micro-slot intake louver texture for Mijia Air Purifier 5 */
export function getIntakeLouverTexture(): THREE.CanvasTexture {
  if (intakeLouverTex) return intakeLouverTex;
  const w = 256;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#f4f3ef';
  ctx.fillRect(0, 0, w, h);

  // Crisp vertical micro-slot rows mimicking Mijia Air Purifier 5's clean lower grille
  const cols = 14;
  const gap = w / (cols + 1);
  ctx.fillStyle = '#2e3238';
  for (let i = 1; i <= cols; i++) {
    const cx = i * gap;
    // Upper half & lower half clean slotted bands
    ctx.beginPath();
    ctx.roundRect(cx - 2.8, 18, 5.6, 102, 2.8);
    ctx.roundRect(cx - 2.8, 134, 5.6, 102, 2.8);
    ctx.fill();
  }
  const tex = markCached(new THREE.CanvasTexture(canvas));
  tex.colorSpace = THREE.SRGBColorSpace;
  intakeLouverTex = tex;
  return tex;
}

/** Circular perforated dot-grid grille texture (Xbox Series S top vent & purifier fan cavity) */
export function getPerforatedVentTexture(): THREE.CanvasTexture {
  if (perforatedVentTex) return perforatedVentTex;
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#14161a';
  ctx.fillRect(0, 0, size, size);

  const cx = size / 2;
  const cy = size / 2;
  ctx.fillStyle = '#2d3139';
  for (let r = 8; r <= 56; r += 8.5) {
    const count = Math.max(6, Math.round((2 * Math.PI * r) / 8.5));
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2;
      ctx.beginPath();
      ctx.arc(cx + Math.cos(a) * r, cy + Math.sin(a) * r, 2.3, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.beginPath();
  ctx.arc(cx, cy, 3.0, 0, Math.PI * 2);
  ctx.fill();

  const tex = markCached(new THREE.CanvasTexture(canvas));
  tex.colorSpace = THREE.SRGBColorSpace;
  perforatedVentTex = tex;
  return tex;
}

/** Soft quilted duvet / fabric fold texture for richer Heyanpo-grade bedding */
export function getBeddingTexture(): THREE.CanvasTexture {
  if (beddingTex) return beddingTex;
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, size, size);

  for (let y = 0; y < size; y += 64) {
    const g = ctx.createLinearGradient(0, y, 0, y + 64);
    g.addColorStop(0, 'rgba(0,0,0,0.055)');
    g.addColorStop(0.24, 'rgba(255,255,255,0.03)');
    g.addColorStop(0.76, 'rgba(0,0,0,0.015)');
    g.addColorStop(1, 'rgba(0,0,0,0.06)');
    ctx.fillStyle = g;
    ctx.fillRect(0, y, size, 64);
  }
  ctx.strokeStyle = 'rgba(0, 0, 0, 0.045)';
  ctx.lineWidth = 1;
  ctx.setLineDash([4, 4]);
  for (let p = 32; p < size; p += 64) {
    ctx.beginPath();
    ctx.moveTo(0, p);
    ctx.lineTo(size, p);
    ctx.moveTo(p, 0);
    ctx.lineTo(p, size);
    ctx.stroke();
  }
  ctx.setLineDash([]);

  const tex = markCached(new THREE.CanvasTexture(canvas));
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 2);
  tex.colorSpace = THREE.SRGBColorSpace;
  beddingTex = tex;
  return tex;
}

/** Xiaomi 8-Electrode Body Scale tempered glass top with 4 sleek vertical ITO stripes + hidden LED bar */
export function getScaleGlassTexture(): THREE.CanvasTexture {
  if (scaleGlassTex) return scaleGlassTex;
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#f5f4f0';
  ctx.fillRect(0, 0, size, size);

  // 4 sleek vertical silver-grey ITO electrode stripes (signature Xiaomi 8-electrode look)
  ctx.fillStyle = '#cfd4da';
  const stripeXs = [18, 38, 78, 98];
  for (const sx of stripeXs) {
    ctx.beginPath();
    ctx.roundRect(sx, 28, 12, 84, 5);
    ctx.fill();
  }

  // Subtle center metallic accent line
  ctx.fillStyle = 'rgba(130, 138, 146, 0.16)';
  ctx.fillRect(63, 30, 2, 80);

  // Top-center hidden dark LED readout bar
  ctx.fillStyle = 'rgba(34, 38, 44, 0.28)';
  ctx.beginPath();
  ctx.roundRect(42, 10, 44, 11, 4);
  ctx.fill();

  const tex = markCached(new THREE.CanvasTexture(canvas));
  tex.colorSpace = THREE.SRGBColorSpace;
  scaleGlassTex = tex;
  return tex;
}

/**
 * Countershaded plush fleece texture for IKEA BLÅHAJ 100cm torso:
 * Maps cleanly onto Three.js SphereGeometry UV where canvas y=0 is dorsal (+Y) and y=H is ventral (-Y),
 * u=0.75 is snout (-Z), u=0.25 is tail (+Z), u=0 / 0.5 are flanks.
 */
export function getBlahajTexture(dorsalHex = '#5e7f9c', bellyHex = '#f2efe7'): THREE.CanvasTexture {
  const isDefault = dorsalHex === '#5e7f9c' && bellyHex === '#f2efe7';
  if (isDefault && blahajTex) return blahajTex;

  const w = 256;
  const h = 128;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  // Fill dorsal blue-grey across whole body
  ctx.fillStyle = dorsalHex;
  ctx.fillRect(0, 0, w, h);

  // Soft dorsal highlight along spine
  const spineGrad = ctx.createLinearGradient(0, 0, 0, h * 0.55);
  spineGrad.addColorStop(0, 'rgba(255, 255, 255, 0.08)');
  spineGrad.addColorStop(0.6, 'rgba(0, 0, 0, 0)');
  spineGrad.addColorStop(1, 'rgba(20, 32, 46, 0.08)');
  ctx.fillStyle = spineGrad;
  ctx.fillRect(0, 0, w, h * 0.58);

  // Crisp countershading cream-white belly curving gently along flanks, dipping below overhanging snout
  ctx.fillStyle = bellyHex;
  ctx.beginPath();
  ctx.moveTo(0, h);
  for (let x = 0; x <= w; x += 4) {
    const u = x / w;
    // u=0.75 is snout (-Z), u=0.25 is tail (+Z)
    const snoutWeight = Math.exp(-Math.pow(((u - 0.75 + 1.5) % 1 - 0.5) / 0.14, 2));
    const tailWeight = Math.exp(-Math.pow(((u - 0.25 + 1.5) % 1 - 0.5) / 0.14, 2));
    // Seam height in canvas Y (higher value = lower toward belly)
    const seamY = h * (0.53 + 0.11 * snoutWeight + 0.05 * tailWeight);
    ctx.lineTo(x, seamY);
  }
  ctx.lineTo(w, h);
  ctx.closePath();
  ctx.fill();

  // Subtle plush fleece micro-grain so surface reads soft & tactile
  for (let i = 0; i < 420; i++) {
    const px = (i * 59) % w;
    const py = (i * 37) % h;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.035)' : 'rgba(24,35,48,0.035)';
    ctx.fillRect(px, py, 3, 2);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  if (isDefault) {
    markCached(tex);
    blahajTex = tex;
  } else {
    tex.userData = { disposable: true };
  }
  return tex;
}

/** Stylized 1:1 Le Malin (恶毒) anime dakimakura print texture (silver-white/lavender hair, gothic navy/pink ribbon palette) */
const customImageLoader = new THREE.TextureLoader();

export function getDakimakuraTexture(customUrl?: string, onLoad?: () => void): THREE.Texture {
  if (customUrl && customUrl.trim().length > 0) {
    const tex = customImageLoader.load(
      customUrl.trim(),
      () => {
        onLoad?.();
      },
      undefined,
      () => {
        tex.dispose();
      },
    );
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.userData = { disposable: true };
    return tex;
  }
  if (dakiDefaultTex) return dakiDefaultTex;

  const w = 256;
  const h = 512;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, '#f5eff8');
  grad.addColorStop(0.5, '#f9f6fb');
  grad.addColorStop(1, '#ede5f5');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  ctx.strokeStyle = 'rgba(122, 98, 156, 0.25)';
  ctx.lineWidth = 4;
  ctx.strokeRect(10, 10, w - 20, h - 20);

  ctx.fillStyle = '#e7e2f2';
  ctx.beginPath();
  ctx.ellipse(w * 0.5, h * 0.24, 72, 95, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(w * 0.34, h * 0.44, 34, 110, -0.15, 0, Math.PI * 2);
  ctx.ellipse(w * 0.66, h * 0.44, 34, 110, 0.15, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#2b283a';
  ctx.beginPath();
  ctx.ellipse(w * 0.34, h * 0.16, 20, 11, -0.4, 0, Math.PI * 2);
  ctx.ellipse(w * 0.66, h * 0.16, 20, 11, 0.4, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#d9b566';
  ctx.fillRect(w * 0.44, h * 0.11, w * 0.12, 8);

  ctx.fillStyle = '#fdece2';
  ctx.beginPath();
  ctx.ellipse(w * 0.5, h * 0.23, 38, 42, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#ebe6f5';
  ctx.beginPath();
  ctx.moveTo(w * 0.33, h * 0.21);
  ctx.quadraticCurveTo(w * 0.5, h * 0.15, w * 0.67, h * 0.21);
  ctx.lineTo(w * 0.6, h * 0.24);
  ctx.lineTo(w * 0.5, h * 0.205);
  ctx.lineTo(w * 0.4, h * 0.24);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#b85c7a';
  ctx.beginPath();
  ctx.ellipse(w * 0.43, h * 0.245, 7, 5, 0, 0, Math.PI * 2);
  ctx.ellipse(w * 0.57, h * 0.245, 7, 5, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(235, 138, 160, 0.45)';
  ctx.beginPath();
  ctx.ellipse(w * 0.39, h * 0.265, 9, 4.5, 0, 0, Math.PI * 2);
  ctx.ellipse(w * 0.61, h * 0.265, 9, 4.5, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#2d2b3e';
  ctx.beginPath();
  ctx.roundRect(w * 0.29, h * 0.34, w * 0.42, h * 0.24, 24);
  ctx.fill();
  ctx.fillStyle = '#f7f4fb';
  ctx.beginPath();
  ctx.moveTo(w * 0.41, h * 0.34);
  ctx.lineTo(w * 0.59, h * 0.34);
  ctx.lineTo(w * 0.5, h * 0.44);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#d96b88';
  ctx.beginPath();
  ctx.ellipse(w * 0.5, h * 0.4, 14, 7, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#d9b566';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(w * 0.3, h * 0.55);
  ctx.lineTo(w * 0.7, h * 0.55);
  ctx.stroke();

  ctx.fillStyle = '#fdece2';
  ctx.beginPath();
  ctx.roundRect(w * 0.33, h * 0.58, 36, h * 0.14, 14);
  ctx.roundRect(w * 0.53, h * 0.58, 36, h * 0.14, 14);
  ctx.fill();
  ctx.fillStyle = '#f7f5fa';
  ctx.beginPath();
  ctx.roundRect(w * 0.33, h * 0.68, 34, h * 0.22, 12);
  ctx.roundRect(w * 0.53, h * 0.68, 34, h * 0.22, 12);
  ctx.fill();
  ctx.fillStyle = '#2d2b3e';
  ctx.fillRect(w * 0.33, h * 0.68, 34, 6);
  ctx.fillRect(w * 0.53, h * 0.68, 34, 6);

  ctx.fillStyle = 'rgba(105, 86, 138, 0.55)';
  ctx.font = '600 15px -apple-system, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('LE MALIN', w * 0.5, h - 22);

  const tex = markCached(new THREE.CanvasTexture(canvas));
  tex.colorSpace = THREE.SRGBColorSpace;
  dakiDefaultTex = tex;
  return tex;
}

/** Crisp procedural desktop monitor textures (Endfield blue game view + Bilibili cards view) */
export function getMonitorTextures(): { main: THREE.CanvasTexture; side: THREE.CanvasTexture } {
  if (!monitorMainTex) {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 144;
    const ctx = c.getContext('2d')!;
    const g = ctx.createLinearGradient(0, 0, 256, 144);
    g.addColorStop(0, '#1f2854');
    g.addColorStop(0.55, '#3b5699');
    g.addColorStop(1, '#263868');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 256, 144);
    ctx.fillStyle = 'rgba(130, 196, 255, 0.35)';
    ctx.beginPath();
    ctx.ellipse(128, 76, 48, 34, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#d9eeff';
    ctx.fillRect(122, 62, 10, 28);
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    for (let i = 0; i < 4; i++) ctx.fillRect(195 + i * 12, 10, 8, 8);
    ctx.fillStyle = 'rgba(255,255,255,0.45)';
    ctx.fillRect(12, 12, 42, 12);
    monitorMainTex = markCached(new THREE.CanvasTexture(c));
    monitorMainTex.colorSpace = THREE.SRGBColorSpace;
  }
  if (!monitorSideTex) {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 144;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = '#f8f9fc';
    ctx.fillRect(0, 0, 256, 144);
    ctx.fillStyle = '#d96f98';
    ctx.fillRect(0, 0, 256, 24);
    const colors = ['#5874a8', '#e6b85c', '#c96f7b', '#6ea68a', '#7c6fb0', '#d98a5c'];
    for (let r = 0; r < 2; r++) {
      for (let col = 0; col < 3; col++) {
        ctx.fillStyle = colors[(r * 3 + col) % colors.length];
        ctx.fillRect(12 + col * 80, 34 + r * 52, 70, 38);
        ctx.fillStyle = '#cfd4dc';
        ctx.fillRect(12 + col * 80, 75 + r * 52, 52, 5);
      }
    }
    monitorSideTex = markCached(new THREE.CanvasTexture(c));
    monitorSideTex.colorSpace = THREE.SRGBColorSpace;
  }
  return { main: monitorMainTex, side: monitorSideTex };
}

/** Stylized anime wall scroll texture */
export function getPosterTexture(
  customUrl?: string,
  primary = '#d8cde8',
  accent = '#59487a',
  onLoad?: () => void,
): THREE.Texture {
  if (customUrl && customUrl.trim().length > 0) {
    const tex = customImageLoader.load(
      customUrl.trim(),
      () => {
        onLoad?.();
      },
      undefined,
      () => {
        tex.dispose();
      },
    );
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.userData = { disposable: true };
    return tex;
  }
  if (posterArtTex && primary === '#d8cde8' && accent === '#59487a') return posterArtTex;

  const c = document.createElement('canvas');
  c.width = 192;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  const g = ctx.createLinearGradient(0, 0, 192, 256);
  g.addColorStop(0, primary);
  g.addColorStop(1, '#f4eff9');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 192, 256);

  ctx.fillStyle = accent;
  ctx.beginPath();
  ctx.ellipse(96, 150, 56, 86, 0.1, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#efe8f8';
  ctx.beginPath();
  ctx.arc(96, 78, 34, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#fbe9de';
  ctx.beginPath();
  ctx.arc(96, 82, 22, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#d9b566';
  ctx.fillRect(62, 132, 68, 8);
  ctx.strokeStyle = 'rgba(255,255,255,0.6)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(28, 210);
  ctx.quadraticCurveTo(96, 175, 164, 220);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  if (primary === '#d8cde8' && accent === '#59487a') {
    markCached(tex);
    posterArtTex = tex;
  } else {
    tex.userData = { disposable: true };
  }
  return tex;
}
