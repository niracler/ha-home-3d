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
let lampGlowTex: THREE.CanvasTexture | null = null;
let sunbeamTex: THREE.CanvasTexture | null = null;
let wetMopTex: THREE.CanvasTexture | null = null;
let zzzTex: THREE.CanvasTexture | null = null;
let monitorPortraitTex: THREE.CanvasTexture | null = null;
let keyboardTex: THREE.CanvasTexture | null = null;
let woodCabinetTex: THREE.CanvasTexture | null = null;
let ankerDisplayTex: THREE.CanvasTexture | null = null;
let dehumidifierTopTex: THREE.CanvasTexture | null = null;
let airFryerWindowTex: THREE.CanvasTexture | null = null;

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
    ctx.fillStyle = isOak ? '#AC784D' : '#8a6f57';
    ctx.fillRect(0, 0, size, size);

    const planks = 8;
    const plankH = size / planks;
    const shades = isOak
      ? ['#AC784D', '#B68154', '#A87248', '#B98658', '#AF7D50', '#B48257']
      : ['#8e725a', '#82664f', '#967960', '#7c6049', '#886c54', '#92755c'];

    for (let i = 0; i < planks; i++) {
      const y = i * plankH;
      const split1 = ((i * 197 + 83) % (size - 160)) + 70;
      const hasSecond = i % 3 === 1 && split1 < size - 150;
      const split2 = hasSecond ? split1 + 110 + ((i * 53) % 60) : size;

      ctx.fillStyle = shades[i % shades.length];
      ctx.fillRect(0, y, split1, plankH);
      ctx.fillStyle = shades[(i + 2) % shades.length];
      ctx.fillRect(split1, y, split2 - split1, plankH);
      if (hasSecond && split2 < size) {
        ctx.fillStyle = shades[(i + 4) % shades.length];
        ctx.fillRect(split2, y, size - split2, plankH);
      }

      // Subtle warm plank top-edge highlight (0.07)
      ctx.fillStyle = isOak ? 'rgba(255, 246, 232, 0.07)' : 'rgba(255, 238, 215, 0.05)';
      ctx.fillRect(0, y + 1.5, size, 1.5);

      // Organic varied-length wood grain fibers (0.10 alpha, non-uniform waves)
      for (let g = 0; g < 9; g++) {
        const seed = i * 31 + g * 17;
        const gy = y + ((g + 0.4 + ((seed % 5) - 2) * 0.08) * plankH) / 9;
        const startX = (seed * 29) % 90;
        const span = size - startX - ((seed * 19) % 70);
        const wave1 = ((seed % 7) - 3) * 0.9;
        const wave2 = (((seed * 3) % 7) - 3) * 0.9;
        ctx.strokeStyle = isOak
          ? `rgba(82, 50, 26, ${0.075 + (g % 3) * 0.025})`
          : `rgba(40, 25, 15, ${0.09 + (g % 3) * 0.025})`;
        ctx.lineWidth = g % 4 === 0 ? 1.4 : 0.9;
        ctx.beginPath();
        ctx.moveTo(startX, gy);
        ctx.bezierCurveTo(
          startX + span * 0.33,
          gy + wave1,
          startX + span * 0.67,
          gy + wave2,
          startX + span,
          gy + wave1 * 0.4,
        );
        ctx.stroke();
      }

      // Crisp natural plank seams & staggered end joints
      ctx.strokeStyle = isOak ? 'rgba(66, 42, 24, 0.2)' : 'rgba(35, 22, 14, 0.26)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(size, y);
      ctx.moveTo(split1, y);
      ctx.lineTo(split1, y + plankH);
      if (hasSecond && split2 < size) {
        ctx.moveTo(split2, y);
        ctx.lineTo(split2, y + plankH);
      }
      ctx.stroke();
    }
  } else if (kind === 'slate') {
    // Bathroom matte waterproof slate-green floor (#626861 base, #5D625D / #686E67 subtle tonal slabs, #494F4A seams)
    ctx.fillStyle = '#626861';
    ctx.fillRect(0, 0, size, size);

    const cells = 3;
    const step = size / cells;
    const slateShades = ['#5D625D', '#626861', '#686E67', '#60665F', '#656B64'];
    for (let r = 0; r < cells; r++) {
      for (let c = 0; c < cells; c++) {
        ctx.fillStyle = slateShades[(r * 3 + c * 2) % slateShades.length];
        ctx.fillRect(c * step + 1.5, r * step + 1.5, step - 3, step - 3);
      }
    }
    // Fine waterproof micro-grain texture
    for (let i = 0; i < 700; i++) {
      const x = (i * 89) % size;
      const y = (i * 151) % size;
      ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.025)' : 'rgba(28,34,30,0.04)';
      ctx.fillRect(x, y, 4, 4);
    }
    ctx.strokeStyle = '#494F4A';
    ctx.lineWidth = 1.6;
    for (let i = 0; i <= cells; i++) {
      const p = i * step;
      ctx.beginPath();
      ctx.moveTo(p, 0);
      ctx.lineTo(p, size);
      ctx.moveTo(0, p);
      ctx.lineTo(size, p);
      ctx.stroke();
    }
  } else if (kind === 'balcony_tile') {
    // Cool outdoor balcony tile (#91999C base, #899194 / #99A0A2 square tiles, #737D80 grout)
    ctx.fillStyle = '#91999C';
    ctx.fillRect(0, 0, size, size);

    const cells = 4;
    const step = size / cells;
    const balShades = ['#899194', '#91999C', '#99A0A2', '#8D9598', '#959C9F'];
    for (let r = 0; r < cells; r++) {
      for (let c = 0; c < cells; c++) {
        ctx.fillStyle = balShades[(r * 5 + c * 3) % balShades.length];
        ctx.fillRect(c * step + 2, r * step + 2, step - 4, step - 4);
        ctx.fillStyle = 'rgba(255,255,255,0.045)';
        ctx.fillRect(c * step + 3, r * step + 3, step - 6, 2.5);
      }
    }
    ctx.strokeStyle = '#737D80';
    ctx.lineWidth = 2.4;
    for (let i = 0; i <= cells; i++) {
      const p = i * step;
      ctx.beginPath();
      ctx.moveTo(p, 0);
      ctx.lineTo(p, size);
      ctx.moveTo(0, p);
      ctx.lineTo(size, p);
      ctx.stroke();
    }
  } else if (kind === 'tile') {
    ctx.fillStyle = '#d6d3cb';
    ctx.fillRect(0, 0, size, size);

    const cells = 6;
    const step = size / cells;
    for (let r = 0; r < cells; r++) {
      for (let c = 0; c < cells; c++) {
        const delta = ((r * 7 + c * 13) % 5) - 2;
        const v = 214 + delta * 2;
        ctx.fillStyle = `rgb(${v}, ${v - 2}, ${v - 7})`;
        ctx.fillRect(c * step + 2, r * step + 2, step - 4, step - 4);
        ctx.fillStyle = 'rgba(255,255,255,0.06)';
        ctx.fillRect(c * step + 3, r * step + 3, step - 6, 3);
      }
    }
    ctx.strokeStyle = 'rgba(90, 88, 82, 0.17)';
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
  return new THREE.MeshStandardMaterial({
    map: tex,
    roughness,
    metalness: 0,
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
 * Neutral white wall panel texture (#FFFFFF base so material.color tints cleanly without double-warming).
 * Pass `withFootAo = false` for upper wall segments so no mid-air AO strip appears above openings.
 * Lower wall-foot AO gradient covers the bottom 62% (~17.5cm of the 28cm lower skirt), visibly rising
 * cleanly above the 7.8cm baseboard.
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
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, w, h);

  // Calm subtle vertical architectural wood-panel texture (low-frequency, zero busy striping)
  for (let i = 0; i < 4; i++) {
    ctx.fillStyle = i % 2 === 0 ? 'rgba(60, 50, 38, 0.014)' : 'rgba(255, 255, 255, 0.016)';
    ctx.fillRect(i * 64, 0, 64, h);
  }
  ctx.strokeStyle = 'rgba(58, 48, 36, 0.08)';
  ctx.lineWidth = 1.25;
  for (const jx of [64, 128, 192]) {
    ctx.beginPath();
    ctx.moveTo(jx, 0);
    ctx.lineTo(jx, h);
    ctx.stroke();
  }
  if (withFootAo) {
    // Wall-foot AO reaching ~17.5cm above floor (62% of the 28cm lower wall skirt, cleanly above 7.8cm baseboard)
    const baseAo = ctx.createLinearGradient(0, h * 0.36, 0, h);
    baseAo.addColorStop(0, 'rgba(34, 28, 22, 0)');
    baseAo.addColorStop(0.45, 'rgba(34, 28, 22, 0.055)');
    baseAo.addColorStop(0.75, 'rgba(30, 24, 18, 0.11)');
    baseAo.addColorStop(1, 'rgba(24, 19, 14, 0.16)');
    ctx.fillStyle = baseAo;
    ctx.fillRect(0, h * 0.36, w, h * 0.64);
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

interface AsyncImageTextureEntry {
  texture: THREE.CanvasTexture;
  loaded: boolean;
  pendingCallbacks: Array<() => void>;
}

/** Pixel-art Le Malin (恶毒) 1:1 dakimakura & wall-poster URL texture caches */
const posterUrlCache = new Map<string, AsyncImageTextureEntry>();
const dakiUrlCache = new Map<string, AsyncImageTextureEntry>();

/** Downsamples an Image into a crisp warm-paper harmonized pixel-art canvas WITHOUT mutating target dimensions (WebGL2 safe!) */
function pixelateImageIntoCanvas(
  img: HTMLImageElement,
  targetCanvas: HTMLCanvasElement,
  targetCols: number,
): void {
  const natW = Math.max(1, img.naturalWidth || img.width || 1);
  const natH = Math.max(1, img.naturalHeight || img.height || 1);
  const cols = Math.max(24, targetCols);
  const rows = Math.max(24, Math.min(144, Math.round(cols * (natH / natW))));

  const tmp = document.createElement('canvas');
  tmp.width = cols;
  tmp.height = rows;
  const tctx = tmp.getContext('2d', { willReadFrequently: true });
  if (!tctx) return;
  tctx.imageSmoothingEnabled = true;
  tctx.imageSmoothingQuality = 'high';
  tctx.clearRect(0, 0, cols, rows);
  tctx.drawImage(img, 0, 0, cols, rows);

  // Subtle warm-paper diorama harmonization: lift crushed pure blacks, soften harsh neon spikes,
  // and quantize slightly so photos blend organically with the miniature room & pixel Marisa!
  try {
    const imgData = tctx.getImageData(0, 0, cols, rows);
    const d = imgData.data;
    const levels = 20;
    for (let i = 0; i < d.length; i += 4) {
      if (d[i + 3] < 8) continue;
      let r = d[i];
      let g = d[i + 1];
      let b = d[i + 2];

      // Gentle desaturation toward warm paper luminance (~12%) so vivid anime prints feel printed on matte cloth
      const luma = 0.299 * r + 0.587 * g + 0.114 * b;
      r = r * 0.88 + (luma + 6) * 0.12;
      g = g * 0.88 + (luma + 3) * 0.12;
      b = b * 0.88 + (luma - 2) * 0.12;

      // Lift harsh near-black pixels to warm ink charcoal (#2a2523)
      r = 34 + (r / 255) * 214;
      g = 30 + (g / 255) * 216;
      b = 28 + (b / 255) * 214;

      // Soft pixel-art color quantization
      d[i] = Math.min(255, Math.max(0, Math.round((r / 255) * levels) * (255 / levels)));
      d[i + 1] = Math.min(255, Math.max(0, Math.round((g / 255) * levels) * (255 / levels)));
      d[i + 2] = Math.min(255, Math.max(0, Math.round((b / 255) * levels) * (255 / levels)));
    }
    tctx.putImageData(imgData, 0, 0);
  } catch {
    // Cross-origin tainted canvas fallback: keep crisp downsampled pixels cleanly
  }

  // Blit crisp nearest-neighbor onto the fixed-dimension GPU canvas so WebGL2 texture storage never mismatches!
  const ctx = targetCanvas.getContext('2d');
  if (!ctx) return;
  ctx.imageSmoothingEnabled = false;
  ctx.clearRect(0, 0, targetCanvas.width, targetCanvas.height);
  ctx.drawImage(tmp, 0, 0, cols, rows, 0, 0, targetCanvas.width, targetCanvas.height);
}

export function getDakimakuraTexture(customUrl?: string, onLoad?: () => void): THREE.Texture {
  const trimmed = customUrl?.trim();
  if (trimmed) {
    const cached = dakiUrlCache.get(trimmed);
    if (cached) {
      if (cached.loaded) {
        onLoad?.();
      } else if (onLoad) {
        cached.pendingCallbacks.push(onLoad);
      }
      return cached.texture;
    }
    const canvas = document.createElement('canvas');
    canvas.width = 48;
    canvas.height = 144;
    const tex = markCached(new THREE.CanvasTexture(canvas));
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.magFilter = THREE.NearestFilter;
    tex.minFilter = THREE.NearestFilter;
    tex.generateMipmaps = false;
    const entry: AsyncImageTextureEntry = {
      texture: tex,
      loaded: false,
      pendingCallbacks: onLoad ? [onLoad] : [],
    };
    dakiUrlCache.set(trimmed, entry);

    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      pixelateImageIntoCanvas(img, canvas, 48);
      tex.needsUpdate = true;
      entry.loaded = true;
      const cbs = entry.pendingCallbacks.splice(0);
      for (const cb of cbs) cb();
    };
    img.onerror = () => {
      entry.pendingCallbacks.length = 0;
      if (dakiUrlCache.get(trimmed) === entry) {
        dakiUrlCache.delete(trimmed);
      }
    };
    img.src = trimmed;
    return tex;
  }
  if (dakiDefaultTex) return dakiDefaultTex;

  const w = 48;
  const h = 144;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;

  const px = (x: number, y: number, col: string, rw = 1, rh = 1) => {
    ctx.fillStyle = col;
    ctx.fillRect(Math.round(x), Math.round(y), Math.round(rw), Math.round(rh));
  };
  const sym = (dx: number, y: number, col: string, rw = 1, rh = 1) => {
    // Symmetric draw around center x = 24
    px(24 - dx - rw, y, col, rw, rh);
    px(24 + dx, y, col, rw, rh);
  };

  // 1. Soft 2WAY lilac-cream backdrop + delicate woven pixel checker + inner stitched lace frame
  px(0, 0, '#f3eef8', w, h);
  for (let y = 0; y < h; y += 2) {
    for (let x = (y % 4 === 0 ? 0 : 1); x < w; x += 2) {
      px(x, y, '#ede6f5', 1, 1);
    }
  }
  // Soft inner frame border
  px(2, 2, '#d9cde8', w - 4, 1);
  px(2, h - 3, '#d9cde8', w - 4, 1);
  px(2, 2, '#d9cde8', 1, h - 4);
  px(w - 3, 2, '#d9cde8', 1, h - 4);
  // Subtle pink-lavender halo cushion behind Le Malin
  for (let y = 10; y <= 130; y++) {
    const t = (y - 70) / 62;
    const hw = Math.max(4, Math.round(18 * Math.sqrt(Math.max(0, 1 - t * t * 0.85))));
    px(24 - hw, y, '#f8f4fc', hw * 2, 1);
  }

  // 2. Flowing silver-lavender twin-tail hair (back layer fanned gently across pillow!)
  const hairBase = '#eae4f6';
  const hairShade = '#cfc5e3';
  const hairDeep = '#aba0c4';
  const hairHi = '#fbf9ff';
  const outline = '#5e526f';

  // Upper hair halo behind head
  for (let y = 11; y <= 38; y++) {
    const hw = y < 18 ? 7 + (y - 11) : y < 28 ? 14 : 14 - Math.floor((y - 28) * 0.35);
    px(24 - hw - 1, y, hairDeep, hw * 2 + 2, 1);
    px(24 - hw, y, hairBase, hw * 2, 1);
  }
  // Long draped twin tails sweeping past waist to mid-thigh
  for (let y = 26; y <= 98; y++) {
    const wave = Math.round(Math.sin((y - 26) * 0.12) * 1.4);
    const outer = y < 65 ? 16 + Math.floor((y - 26) / 14) : 18 - Math.floor((y - 65) / 8);
    const thick = y < 82 ? 5 : Math.max(2, 5 - Math.floor((y - 82) / 5));
    sym(outer - thick + wave, y, hairDeep, thick + 1, 1);
    sym(outer - thick + 1 + wave, y, hairBase, Math.max(1, thick - 1), 1);
    if (y % 4 < 2) sym(outer - thick + 2 + wave, y, hairShade, 1, 1);
  }
  // Side lock tips framing cheeks
  for (let y = 25; y <= 46; y++) {
    const drop = y > 39 ? Math.floor((y - 39) / 2) : 0;
    sym(7 + drop, y, hairShade, 3, 1);
    sym(7 + drop, y, hairBase, 2, 1);
  }

  // 3. Signature Gothic Navy Hair Ribbons + Golden Crown Hairpin
  sym(9, 17, '#272438', 5, 4);
  sym(13, 20, '#3a3552', 3, 4);
  sym(11, 18, '#d96b88', 2, 2); // tiny crimson knot center
  // Tiny gold tiara/crown hairclip at top center
  px(21, 11, '#d6a846', 6, 2);
  px(21, 10, '#f3d478', 1, 1);
  px(23, 9, '#f3d478', 2, 2);
  px(26, 10, '#f3d478', 1, 1);

  // 4. Cute Sleepy Face & Soft Bangs
  const skin = '#fde7da';
  const skinShade = '#f2cbb8';
  // Face oval (y = 20..36)
  for (let y = 20; y <= 36; y++) {
    const hw = y < 23 ? 6 + (y - 20) : y <= 31 ? 8 : Math.max(2, 8 - (y - 31));
    px(24 - hw, y, skin, hw * 2, 1);
  }
  // Chin & neck shadow
  px(21, 37, skinShade, 6, 2);
  px(22, 39, skin, 4, 3);
  // Soft curved bangs across forehead + hair highlight shimmer
  px(15, 14, hairHi, 18, 2);
  px(15, 16, hairBase, 18, 5);
  px(16, 21, hairBase, 4, 4);
  px(28, 21, hairBase, 4, 4);
  px(21, 21, hairBase, 6, 3);
  px(23, 24, hairShade, 2, 2);
  // Expressive sleepy-cute ruby/pink eyes (3×4 px each w/ lash & white catchlight!)
  sym(2, 26, '#392c3e', 4, 1); // upper lash
  sym(2, 27, '#b53d6a', 3, 3); // iris
  sym(3, 27, '#ffffff', 1, 1); // sparkle catchlight
  sym(2, 29, '#ea82a6', 2, 1); // lower iris glow
  // Soft pixel blush & tiny calm smile
  sym(5, 31, '#f7aebf', 2, 1);
  px(23, 33, '#c97b84', 2, 1);

  // 5. Gothic Navy & White Sailor Dress Bodice (y = 41..83)
  const navy = '#29273d';
  const navyHi = '#3d3a58';
  const dressWhite = '#faf8fe';
  const gold = '#e0b85c';
  const ribbonPink = '#dc5e82';

  // Shoulders & navy sailor collar
  px(14, 42, navy, 20, 4);
  px(15, 41, navyHi, 18, 1);
  px(16, 46, navy, 16, 20);
  // White V-plastron & gold trim
  for (let row = 0; row < 10; row++) {
    const hw = Math.max(1, 6 - Math.floor(row * 0.55));
    px(24 - hw, 42 + row, dressWhite, hw * 2, 1);
  }
  px(22, 46, ribbonPink, 4, 3);
  px(20, 47, '#ee7c9c', 2, 2);
  px(26, 47, '#ee7c9c', 2, 2);
  px(23, 49, ribbonPink, 2, 4);
  // Gold waist corset belt & buttons
  px(16, 62, gold, 16, 2);
  px(23, 55, gold, 2, 2);
  px(23, 59, gold, 2, 2);

  // Puff sleeves + cute curled arms/hands resting near collarbone
  sym(8, 44, navyHi, 5, 8);
  sym(9, 52, dressWhite, 4, 2);
  sym(6, 51, skin, 3, 5);
  sym(4, 48, skin, 3, 4); // cute hands tucked gently up near bow

  // Pleated flared gothic mini skirt (y = 64..84) + white lace hem
  for (let y = 64; y <= 82; y++) {
    const hw = 8 + Math.floor((y - 64) * 0.34);
    px(24 - hw, y, navy, hw * 2, 1);
    // Subtle skirt pleats
    for (let pxX = 24 - hw + 2; pxX < 24 + hw - 1; pxX += 4) {
      px(pxX, y, navyHi, 1, 1);
    }
  }
  px(11, 80, gold, 26, 1);
  for (let x = 10; x < 38; x++) {
    px(x, 83, x % 2 === 0 ? dressWhite : '#e4dcf0', 1, 2);
  }

  // 6. Soft Thighs + White Thigh-High Stockings w/ Dark Lace Garter Bands + Tiny Bows (y = 85..131)
  for (let y = 85; y <= 97; y++) {
    const xOff = y > 92 ? 1 : 0;
    sym(1 + xOff, y, skin, 7, 1);
    sym(1 + xOff, y, skinShade, 1, 1);
  }
  // Dark navy garter bands + tiny pink bow knots
  sym(2, 97, navy, 6, 3);
  sym(6, 98, ribbonPink, 2, 2);
  // Crisp white thigh-high stockings tapering cleanly to ankles & feet
  for (let y = 100; y <= 126; y++) {
    const wLeg = y < 114 ? 6 : y < 122 ? 5 : 4;
    const xIn = y < 114 ? 2 : 3;
    sym(xIn, y, '#f8f6fc', wLeg, 1);
    sym(xIn, y, '#dcd6ea', 1, 1);
  }
  // Cute dark Mary-Jane slippers / sock tips
  sym(2, 126, '#312c42', 5, 4);
  sym(3, 127, '#4c4566', 2, 1);
  sym(3, 125, gold, 3, 1);

  // Subtle silhouette outline accents at head crown & skirt corners for crisp readability
  px(16, 10, outline, 16, 1);

  // 7. Tiny pixel caption mark along bottom margin ("LE MALIN" subtle dot rhythm)
  const labelColor = '#9b8bb8';
  for (let i = 0; i < 8; i++) {
    px(13 + i * 3, 137, labelColor, 2, 1);
  }
  px(19, 139, '#d96b88', 10, 1);

  const tex = markCached(new THREE.CanvasTexture(canvas));
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  dakiDefaultTex = tex;
  return tex;
}

/** Soft radial warm/tintable glow halo texture for lamp wall bloom */
export function getLampGlowTexture(): THREE.CanvasTexture {
  if (lampGlowTex) return lampGlowTex;
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, size, size);

  const grad = ctx.createRadialGradient(size / 2, size / 2, size * 0.04, size / 2, size / 2, size * 0.5);
  grad.addColorStop(0, 'rgba(255, 255, 255, 0.95)');
  grad.addColorStop(0.28, 'rgba(255, 252, 245, 0.56)');
  grad.addColorStop(0.62, 'rgba(255, 246, 232, 0.18)');
  grad.addColorStop(1, 'rgba(255, 240, 220, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = markCached(new THREE.CanvasTexture(canvas));
  tex.colorSpace = THREE.SRGBColorSpace;
  lampGlowTex = tex;
  return tex;
}

/** Soft directional window sunbeam floor patch texture (fades out gently from window sill into room) */
export function getSunbeamTexture(): THREE.CanvasTexture {
  if (sunbeamTex) return sunbeamTex;
  const w = 128;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, w, h);

  // Longitudinal fade along V (0 = near window sill with soft feather, 1 = far end into room)
  const vGrad = ctx.createLinearGradient(0, 0, 0, h);
  vGrad.addColorStop(0, 'rgba(255, 246, 220, 0)');
  vGrad.addColorStop(0.06, 'rgba(255, 244, 214, 0.85)');
  vGrad.addColorStop(0.24, 'rgba(255, 240, 204, 0.72)');
  vGrad.addColorStop(0.72, 'rgba(255, 234, 190, 0.28)');
  vGrad.addColorStop(1, 'rgba(255, 230, 180, 0)');
  ctx.fillStyle = vGrad;
  ctx.fillRect(10, 0, w - 20, h);

  // Soft lateral feathering + subtle center window mullion bar shadow
  ctx.globalCompositeOperation = 'destination-in';
  const hGrad = ctx.createLinearGradient(0, 0, w, 0);
  hGrad.addColorStop(0, 'rgba(255,255,255,0)');
  hGrad.addColorStop(0.14, 'rgba(255,255,255,1)');
  hGrad.addColorStop(0.47, 'rgba(255,255,255,1)');
  hGrad.addColorStop(0.5, 'rgba(255,255,255,0.42)');
  hGrad.addColorStop(0.53, 'rgba(255,255,255,1)');
  hGrad.addColorStop(0.86, 'rgba(255,255,255,1)');
  hGrad.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = hGrad;
  ctx.fillRect(0, 0, w, h);
  ctx.globalCompositeOperation = 'source-over';

  const tex = markCached(new THREE.CanvasTexture(canvas));
  tex.colorSpace = THREE.SRGBColorSpace;
  sunbeamTex = tex;
  return tex;
}

/** Faint glossy wet-mop floor sheen oval texture for patrolling robot vacuum trail */
export function getWetMopTexture(): THREE.CanvasTexture {
  if (wetMopTex) return wetMopTex;
  const size = 96;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, size, size);

  const grad = ctx.createRadialGradient(size / 2, size / 2, size * 0.08, size / 2, size / 2, size * 0.46);
  grad.addColorStop(0, 'rgba(182, 224, 245, 0.72)');
  grad.addColorStop(0.55, 'rgba(196, 232, 248, 0.42)');
  grad.addColorStop(1, 'rgba(196, 232, 248, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = markCached(new THREE.CanvasTexture(canvas));
  tex.colorSpace = THREE.SRGBColorSpace;
  wetMopTex = tex;
  return tex;
}

/** Crisp tiny 'zZz' floating sleep badge texture for resident figurine */
export function getZzzSpriteTexture(): THREE.CanvasTexture {
  if (zzzTex) return zzzTex;
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 96;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, 128, 96);

  ctx.fillStyle = 'rgba(42, 46, 62, 0.78)';
  ctx.beginPath();
  ctx.roundRect(14, 16, 100, 56, 22);
  ctx.fill();
  ctx.strokeStyle = 'rgba(218, 226, 248, 0.55)';
  ctx.lineWidth = 3;
  ctx.stroke();

  ctx.fillStyle = '#f4f0e8';
  ctx.font = '700 26px -apple-system, BlinkMacSystemFont, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('zZz', 64, 46);

  const tex = markCached(new THREE.CanvasTexture(canvas));
  tex.colorSpace = THREE.SRGBColorSpace;
  zzzTex = tex;
  return tex;
}

/** Crisp procedural desktop monitor textures (Endfield 27" main + vertical portrait side screen) */
export function getMonitorTextures(): {
  main: THREE.CanvasTexture;
  side: THREE.CanvasTexture;
  portrait: THREE.CanvasTexture;
} {
  if (!monitorMainTex) {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 144;
    const ctx = c.getContext('2d')!;
    const g = ctx.createLinearGradient(0, 0, 256, 144);
    g.addColorStop(0, '#1d273b');
    g.addColorStop(0.55, '#324968');
    g.addColorStop(1, '#24354f');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 256, 144);
    ctx.fillStyle = 'rgba(155, 198, 232, 0.26)';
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
  if (!monitorPortraitTex) {
    // Tall 9:16 code/feed portrait monitor layout matching real IMG_4002.MOV vertical left LG screen
    const c = document.createElement('canvas');
    c.width = 144;
    c.height = 256;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = '#1b1f2c';
    ctx.fillRect(0, 0, 144, 256);
    // Top window chrome bar
    ctx.fillStyle = '#252b3d';
    ctx.fillRect(0, 0, 144, 18);
    ctx.fillStyle = '#e06c75';
    ctx.fillRect(8, 6, 6, 6);
    ctx.fillStyle = '#e5c07b';
    ctx.fillRect(18, 6, 6, 6);
    ctx.fillStyle = '#98c379';
    ctx.fillRect(28, 6, 6, 6);
    // Upper half: syntax-colored code editor lines
    const lineColors = ['#61afef', '#c678dd', '#98c379', '#e5c07b', '#abb2bf'];
    for (let i = 0; i < 12; i++) {
      const indent = (i % 3) * 10;
      const len = 36 + ((i * 29) % 72);
      ctx.fillStyle = lineColors[i % lineColors.length];
      ctx.fillRect(12 + indent, 28 + i * 9, len, 4);
    }
    // Lower half: bright pastel browser/feed cards
    ctx.fillStyle = '#f6f7fb';
    ctx.fillRect(8, 142, 128, 106);
    ctx.fillStyle = '#d96f98';
    ctx.fillRect(8, 142, 128, 14);
    const cardCols = ['#5874a8', '#e6b85c', '#6ea68a', '#9174b8'];
    for (let r = 0; r < 2; r++) {
      for (let col = 0; col < 2; col++) {
        ctx.fillStyle = cardCols[r * 2 + col];
        ctx.fillRect(14 + col * 60, 162 + r * 42, 54, 28);
        ctx.fillStyle = '#cfd4dc';
        ctx.fillRect(14 + col * 60, 193 + r * 42, 42, 4);
      }
    }
    monitorPortraitTex = markCached(new THREE.CanvasTexture(c));
    monitorPortraitTex.colorSpace = THREE.SRGBColorSpace;
  }
  return { main: monitorMainTex, side: monitorSideTex, portrait: monitorPortraitTex };
}

/** Procedural 256×96 mechanical keyboard keycap grid with crisp inter-key gaps (Filco full-size layout) */
export function getKeyboardTexture(): THREE.CanvasTexture {
  if (keyboardTex) return keyboardTex;
  const w = 256;
  const h = 96;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  // Recessed dark switch plate background
  ctx.fillStyle = '#14171c';
  ctx.fillRect(0, 0, w, h);

  const drawKey = (x: number, y: number, kw: number, kh: number, col = '#2c3038') => {
    ctx.fillStyle = col;
    ctx.fillRect(x, y, kw, kh);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
    ctx.fillRect(x + 1, y + 1, kw - 2, 1.5);
    ctx.fillStyle = 'rgba(0, 0, 0, 0.25)';
    ctx.fillRect(x + 1, y + kh - 2, kw - 2, 1.5);
  };

  // Row 0: Esc + F-keys + nav top
  drawKey(5, 6, 11, 10, '#a64d47');
  for (let i = 0; i < 12; i++) {
    const groupGap = Math.floor(i / 4) * 5;
    drawKey(24 + i * 12 + groupGap, 6, 10, 10, '#323740');
  }
  for (let i = 0; i < 3; i++) drawKey(214 + i * 12, 6, 10, 10, '#2a2e36');

  // Rows 1..4: Main alpha block
  const rows = [
    { y: 22, keys: 14, modStart: 0, modEnd: 13 },
    { y: 36, keys: 14, modStart: 0, modEnd: 13 },
    { y: 50, keys: 13, modStart: 0, modEnd: 12 },
    { y: 64, keys: 12, modStart: 0, modEnd: 11 },
  ];
  for (const r of rows) {
    const kw = (168 - (r.keys - 1) * 2) / r.keys;
    for (let i = 0; i < r.keys; i++) {
      const isMod = i === r.modStart || i === r.modEnd;
      drawKey(5 + i * (kw + 2), r.y, kw, 11, isMod ? '#353b45' : '#292d35');
    }
  }
  // Row 5: Modifiers + Spacebar
  drawKey(5, 78, 16, 11, '#353b45');
  drawKey(23, 78, 14, 11, '#353b45');
  drawKey(39, 78, 16, 11, '#353b45');
  drawKey(57, 78, 66, 11, '#2b3038');
  drawKey(125, 78, 14, 11, '#353b45');
  drawKey(141, 78, 14, 11, '#353b45');
  drawKey(157, 78, 16, 11, '#353b45');

  // Navigation cluster + Arrow keys
  for (let r = 0; r < 2; r++) {
    for (let c = 0; c < 3; c++) drawKey(178 + c * 11, 22 + r * 14, 9, 11, '#2e333c');
  }
  drawKey(189, 64, 9, 11, '#353b45');
  for (let c = 0; c < 3; c++) drawKey(178 + c * 11, 78, 9, 11, '#353b45');

  // Numpad cluster
  for (let r = 0; r < 5; r++) {
    for (let c = 0; c < 3; c++) drawKey(214 + c * 12, 22 + r * 14, 10, 11, '#2a2e36');
  }

  const tex = markCached(new THREE.CanvasTexture(canvas));
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  keyboardTex = tex;
  return tex;
}

/** Vertical warm oak grain texture (#BD9164 default via neutral white tint base or direct oak grain) for kitchen doors */
export function getWoodCabinetTexture(): THREE.CanvasTexture {
  if (woodCabinetTex) return woodCabinetTex;
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  // Neutral-light canvas with subtle vertical oak grain & stiles so material.color (#BD9164) tints accurately
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, size, size);

  const strips = 6;
  const sw = size / strips;
  for (let i = 0; i < strips; i++) {
    ctx.fillStyle = i % 2 === 0 ? 'rgba(92, 62, 34, 0.035)' : 'rgba(255, 250, 240, 0.025)';
    ctx.fillRect(i * sw, 0, sw, size);
  }
  // Fine vertical oak grain fibers
  for (let g = 0; g < 44; g++) {
    const gx = ((g * 37 + 11) % (size - 8)) + 4;
    const wave = ((g % 5) - 2) * 2.2;
    ctx.strokeStyle = `rgba(74, 46, 22, ${0.055 + (g % 3) * 0.025})`;
    ctx.lineWidth = g % 5 === 0 ? 1.5 : 0.9;
    ctx.beginPath();
    ctx.moveTo(gx, 0);
    ctx.bezierCurveTo(gx + wave, size * 0.35, gx - wave * 0.7, size * 0.7, gx + wave * 0.3, size);
    ctx.stroke();
  }

  const tex = markCached(new THREE.CanvasTexture(canvas));
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  woodCabinetTex = tex;
  return tex;
}

/** Crisp warm-paper pixel-art hanging wall scroll texture (auto-pixelates custom photos to unify diorama style!) */
export function getPosterTexture(
  customUrl?: string,
  primary = '#d8cde8',
  accent = '#59487a',
  onLoad?: () => void,
): THREE.Texture {
  const trimmed = customUrl?.trim();
  if (trimmed) {
    const cached = posterUrlCache.get(trimmed);
    if (cached) {
      if (cached.loaded) {
        onLoad?.();
      } else if (onLoad) {
        cached.pendingCallbacks.push(onLoad);
      }
      return cached.texture;
    }

    const canvas = document.createElement('canvas');
    canvas.width = 42;
    canvas.height = 60;
    const pctx = canvas.getContext('2d')!;
    pctx.fillStyle = primary;
    pctx.fillRect(0, 0, 42, 60);
    pctx.fillStyle = accent;
    pctx.fillRect(10, 14, 22, 32);

    const tex = markCached(new THREE.CanvasTexture(canvas));
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.magFilter = THREE.NearestFilter;
    tex.minFilter = THREE.NearestFilter;
    tex.generateMipmaps = false;
    const entry: AsyncImageTextureEntry = {
      texture: tex,
      loaded: false,
      pendingCallbacks: onLoad ? [onLoad] : [],
    };
    posterUrlCache.set(trimmed, entry);

    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      pixelateImageIntoCanvas(img, canvas, 42);
      tex.needsUpdate = true;
      entry.loaded = true;
      const cbs = entry.pendingCallbacks.splice(0);
      for (const cb of cbs) cb();
    };
    img.onerror = () => {
      entry.pendingCallbacks.length = 0;
      if (posterUrlCache.get(trimmed) === entry) {
        posterUrlCache.delete(trimmed);
      }
    };
    img.src = trimmed;
    return tex;
  }
  if (posterArtTex && primary === '#d8cde8' && accent === '#59487a') return posterArtTex;

  // Crisp 36×48 pixel-art anime wall scroll fallback (matches pixelated custom scrolls & Marisa!)
  const w = 36;
  const h = 48;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;

  const px = (x: number, y: number, col: string, rw = 1, rh = 1) => {
    ctx.fillStyle = col;
    ctx.fillRect(x, y, rw, rh);
  };
  // Soft dusk-lilac sky gradient bands + pixel stars
  px(0, 0, primary, w, 16);
  px(0, 16, '#e6dff0', w, 16);
  px(0, 32, '#f2edf7', w, 16);
  px(5, 6, '#fff8dc', 2, 2);
  px(28, 9, '#fff8dc', 1, 1);
  px(30, 14, '#fff8dc', 2, 2);
  // Subtle framed border
  px(1, 1, 'rgba(72, 58, 98, 0.22)', w - 2, 1);
  px(1, h - 2, 'rgba(72, 58, 98, 0.22)', w - 2, 1);
  px(1, 1, 'rgba(72, 58, 98, 0.22)', 1, h - 2);
  px(w - 2, 1, 'rgba(72, 58, 98, 0.22)', 1, h - 2);
  // Stylized pixel-art character bust silhouette
  px(10, 8, '#f0eaf9', 16, 14); // flowing silver hair
  px(8, 14, '#dcd2ee', 4, 16);
  px(24, 14, '#dcd2ee', 4, 16);
  px(13, 12, '#fde8db', 10, 9); // face
  px(13, 11, '#f0eaf9', 10, 3); // bangs
  px(15, 16, accent, 2, 2); // eyes
  px(19, 16, accent, 2, 2);
  px(14, 18, '#f3a4b8', 1, 1); // blush
  px(21, 18, '#f3a4b8', 1, 1);
  px(9, 24, accent, 18, 20); // cloak/dress
  px(13, 24, '#faf6ff', 10, 6); // collar
  px(15, 27, '#d9b566', 6, 2); // gold brooch
  px(11, 37, '#d9b566', 14, 1); // hem trim

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  if (primary === '#d8cde8' && accent === '#59487a') {
    markCached(tex);
    posterArtTex = tex;
  } else {
    tex.userData = { disposable: true };
  }
  return tex;
}

/** Anker A2697 140W 4-Port GaN Color TFT Smart Display texture (140W total + 3C1A live watt bars) */
export function getAnkerDisplayTexture(): THREE.CanvasTexture {
  if (ankerDisplayTex) return ankerDisplayTex;
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#0e1116';
  ctx.fillRect(0, 0, size, size);

  ctx.fillStyle = '#62d9c8';
  ctx.font = '700 18px -apple-system, BlinkMacSystemFont, sans-serif';
  ctx.fillText('TOTAL OUTPUT', 22, 34);
  ctx.fillStyle = '#4ad28d';
  ctx.beginPath();
  ctx.arc(226, 28, 7, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#f5f8fc';
  ctx.font = '700 58px -apple-system, BlinkMacSystemFont, sans-serif';
  ctx.fillText('140', 20, 96);
  ctx.fillStyle = '#62d9c8';
  ctx.font = '600 28px -apple-system, BlinkMacSystemFont, sans-serif';
  ctx.fillText('W', 132, 94);

  ctx.fillStyle = 'rgba(255,255,255,0.14)';
  ctx.fillRect(20, 112, 216, 2);

  const rows = [
    { label: 'C1', watts: '65W', pct: 0.82, color: '#4da8ff' },
    { label: 'C2', watts: '45W', pct: 0.62, color: '#58d6c2' },
    { label: 'C3', watts: '20W', pct: 0.34, color: '#f2b154' },
    { label: 'A1', watts: '10W', pct: 0.18, color: '#8f9aa8' },
  ];
  rows.forEach((r, idx) => {
    const y = 140 + idx * 28;
    ctx.fillStyle = '#b4c0ce';
    ctx.font = '600 16px ui-monospace, Menlo, monospace';
    ctx.fillText(r.label, 22, y);

    ctx.fillStyle = 'rgba(255,255,255,0.12)';
    ctx.fillRect(56, y - 12, 118, 12);
    ctx.fillStyle = r.color;
    ctx.fillRect(56, y - 12, Math.round(118 * r.pct), 12);

    ctx.fillStyle = '#e7edf4';
    ctx.font = '600 15px ui-monospace, Menlo, monospace';
    ctx.textAlign = 'right';
    ctx.fillText(r.watts, 234, y);
    ctx.textAlign = 'left';
  });

  const tex = markCached(new THREE.CanvasTexture(canvas));
  tex.colorSpace = THREE.SRGBColorSpace;
  ankerDisplayTex = tex;
  return tex;
}

/** Xiaomi Smart Dehumidifier 13L (DM-CS13BFA5A) top control dial & curved black digital humidity OLED */
export function getDehumidifierTopTexture(): THREE.CanvasTexture {
  if (dehumidifierTopTex) return dehumidifierTopTex;
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const cx = 128;
  const cy = 128;

  ctx.fillStyle = '#e6eaec';
  ctx.fillRect(0, 0, size, size);

  ctx.beginPath();
  ctx.arc(cx, cy, 122, 0, Math.PI * 2);
  ctx.fillStyle = '#dfe4e6';
  ctx.fill();

  ctx.beginPath();
  ctx.arc(cx, cy, 108, 0, Math.PI * 2);
  ctx.fillStyle = '#252930';
  ctx.fill();

  ctx.strokeStyle = '#dde2e5';
  ctx.lineWidth = 3.2;
  for (const r of [98, 86, 74]) {
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.stroke();
  }
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * 66, cy + Math.sin(a) * 66);
    ctx.lineTo(cx + Math.cos(a) * 108, cy + Math.sin(a) * 108);
    ctx.stroke();
  }

  ctx.beginPath();
  ctx.arc(cx, cy, 67, 0, Math.PI * 2);
  ctx.fillStyle = '#eceff1';
  ctx.fill();

  ctx.beginPath();
  ctx.arc(cx, cy, 63, Math.PI * 0.12, Math.PI * 0.88);
  ctx.closePath();
  ctx.fillStyle = '#14171d';
  ctx.fill();

  ctx.fillStyle = '#eef5fb';
  ctx.font = '700 28px ui-monospace, Menlo, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('52%', cx, cy + 44);
  ctx.fillStyle = '#62c4e2';
  ctx.beginPath();
  ctx.arc(cx - 28, cy + 28, 3.5, 0, Math.PI * 2);
  ctx.arc(cx + 28, cy + 28, 3.5, 0, Math.PI * 2);
  ctx.fill();

  const tex = markCached(new THREE.CanvasTexture(canvas));
  tex.colorSpace = THREE.SRGBColorSpace;
  dehumidifierTopTex = tex;
  return tex;
}

/** Philips Air Fryer NA230 (6.2L) wide translucent front viewing window with warm internal cooking glow */
export function getAirFryerWindowTexture(): THREE.CanvasTexture {
  if (airFryerWindowTex) return airFryerWindowTex;
  const w = 256;
  const h = 128;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  const bg = ctx.createRadialGradient(w * 0.5, h * 0.45, 8, w * 0.5, h * 0.5, w * 0.56);
  bg.addColorStop(0, '#5a3f24');
  bg.addColorStop(0.6, '#2a221b');
  bg.addColorStop(1, '#121418');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  ctx.strokeStyle = 'rgba(220, 180, 125, 0.28)';
  ctx.lineWidth = 3;
  for (let x = 28; x < w - 24; x += 22) {
    ctx.beginPath();
    ctx.moveTo(x, h * 0.62);
    ctx.lineTo(x + 8, h * 0.92);
    ctx.stroke();
  }
  const sheen = ctx.createLinearGradient(0, 0, w * 0.6, h);
  sheen.addColorStop(0, 'rgba(255,255,255,0.14)');
  sheen.addColorStop(0.4, 'rgba(255,255,255,0.03)');
  sheen.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = sheen;
  ctx.fillRect(0, 0, w, h);

  const tex = markCached(new THREE.CanvasTexture(canvas));
  tex.colorSpace = THREE.SRGBColorSpace;
  airFryerWindowTex = tex;
  return tex;
}
