import * as THREE from 'three';
import type { PixelSpritePreset } from '../types';

type PixelArtDef = {
  palette: Record<string, string>;
  rows: string[];
};

const SPRITE_DEFS: Record<Exclude<PixelSpritePreset, 'custom'>, PixelArtDef> = {
  cat_sleep: {
    palette: {
      '.': 'transparent',
      k: '#2a2521',
      w: '#f4efe6',
      o: '#e09a5c',
      b: '#9c7858',
      p: '#e8a2a2',
      s: 'rgba(30,26,22,0.22)',
    },
    rows: [
      '................',
      '................',
      '................',
      '....kk....kk....',
      '...kwwk..kwwk...',
      '...kwwwwwwwwk...',
      '..kwwowwwwwwok..',
      '..kwwkwwwwwkwwk.',
      '..kwwwpwwwwwwwk.',
      '.kwwwwwwwwbwwwk.',
      '.kwwowwwwbbbwwk.',
      '.kwwwwwwwbbbwwk.',
      '..kwwwwwwwwwwkk.',
      '...kkkkkkkkkkk..',
      '....sssssssss...',
      '................',
    ],
  },
  shark_plush: {
    palette: {
      '.': 'transparent',
      k: '#23303d',
      b: '#6389a8',
      d: '#4b6e8c',
      w: '#eef2f5',
      p: '#d87a80',
      s: 'rgba(30,26,22,0.18)',
    },
    rows: [
      '................',
      '................',
      '.......kk.......',
      '......kddk......',
      '.....kddbk......',
      '.kk..kbbbk..kk..',
      'kbbkkbbbbbk.kdk.',
      '.kbbbbbbbbkkbbk.',
      '..kbbkbbbbbbbk..',
      '..kbbpwwwwbbbk..',
      '...kkwwwwwwbkk..',
      '.....kkkkkkk....',
      '.....sssssss....',
      '................',
      '................',
      '................',
    ],
  },
  snorlax_plush: {
    palette: {
      '.': 'transparent',
      k: '#1e2c33',
      t: '#46747e',
      d: '#355c66',
      c: '#efe6cf',
      s: 'rgba(30,26,22,0.22)',
    },
    rows: [
      '................',
      '....kk....kk....',
      '...kttk..kttk...',
      '...kttttttttk...',
      '..kttccccccctk..',
      '..ktckcccckctk..',
      '..ktccccccccctk.',
      '.ktttccccccctttk',
      '.kdtccccccccctdk',
      '.kdtccccccccctdk',
      '.kdtccccccccctdk',
      '..kttcccccccttk.',
      '..kccktttttkcck.',
      '..kkkk.kkk.kkkk.',
      '...sssssssssss..',
      '................',
    ],
  },
  pillow_cat: {
    palette: {
      '.': 'transparent',
      k: '#362f2a',
      c: '#f2e8d8',
      e: '#e8b3a6',
      b: '#d4c3aa',
      s: 'rgba(30,26,22,0.18)',
    },
    rows: [
      '................',
      '................',
      '...kk......kk...',
      '..kcek....keck..',
      '..kcckkkkkkcck..',
      '.kcccccccccccck.',
      '.kcckcccccckcck.',
      '.kccccceeecccck.',
      '.kcccccccccccck.',
      '.kbccccccccccb k'.replace(' ', ''),
      '..kbbccccccbbk..',
      '...kkkkkkkkkk...',
      '....ssssssss....',
      '................',
      '................',
      '................',
    ],
  },
  turntable: {
    palette: {
      '.': 'transparent',
      k: '#26211c',
      w: '#b88b5a',
      d: '#8c663e',
      v: '#2f2d2b',
      l: '#d96b43',
      g: '#c7c2b8',
      n: '#5c8f68',
    },
    rows: [
      '..........nn....',
      '..........n.....',
      '.........nn.....',
      '................',
      '..kkkkkkkkkkkk..',
      '.kwwwwwwwwwwwwk.',
      '.kwvvvvvvvwwggk.',
      '.kwvvllvvvwwgwk.',
      '.kwvvllvvvwwgwk.',
      '.kwvvvvvvvwwggk.',
      '.kddddddddddddk.',
      '.kddddddddddddk.',
      '..kkkkkkkkkkkk..',
      '................',
      '................',
      '................',
    ],
  },
  coffee_mug: {
    palette: {
      '.': 'transparent',
      k: '#2d2621',
      w: '#f4f0e8',
      c: '#6e4a32',
      g: '#c9c2b8',
      m: '#b7c7b0',
    },
    rows: [
      '................',
      '......g..g......',
      '.....g..g.......',
      '......g..g......',
      '................',
      '....kkkkkkkk....',
      '...kcccccccck...',
      '...kwwwwwwwwkkk.',
      '...kwwmmmmwwk.wk',
      '...kwwmmmmwwk.wk',
      '...kwwwwwwwwkkk.',
      '...kwwwwwwwwk...',
      '....kkkkkkkk....',
      '................',
      '................',
      '................',
    ],
  },
  plant_pixel: {
    palette: {
      '.': 'transparent',
      k: '#2a241f',
      g: '#5e8b61',
      l: '#7fb07c',
      d: '#436947',
      p: '#c97c56',
      b: '#a65e3c',
    },
    rows: [
      '................',
      '......kk........',
      '.....kllk..kk...',
      '....klggk.kllk..',
      '..kk.kggkkggk...',
      '.kllk.kdgddk....',
      '..kggkkddgk.....',
      '....kkddddk.....',
      '....kkkkkkkk....',
      '....kppppppk....',
      '.....kppbbk.....',
      '.....kppbbk.....',
      '......kkkk......',
      '................',
      '................',
      '................',
    ],
  },
  game_console: {
    palette: {
      '.': 'transparent',
      k: '#1f2228',
      g: '#383d47',
      s: '#66a8c7',
      b: '#8ecae6',
      r: '#e06b5c',
      y: '#e8c266',
    },
    rows: [
      '................',
      '................',
      '................',
      '................',
      '..kkkkkkkkkkkk..',
      '.kggssssssssggk.',
      '.kgkssbbbbssryk.',
      '.kggssssssssggk.',
      '.kggssssssssggk.',
      '.kggggggggggggk.',
      '..kkkkkkkkkkkk..',
      '................',
      '................',
      '................',
      '................',
      '................',
    ],
  },
  marisa_plush: {
    palette: {
      '.': 'transparent',
      k: '#1f1d20',
      h: '#2c2930',
      w: '#f7f4ee',
      y: '#edd072',
      d: '#d4b252',
      f: '#fae3cf',
      e: '#383238',
      b: '#e8a29e',
    },
    rows: [
      '......kkkk......',
      '.....khhhhk.....',
      '....khhhhhhk....',
      '...khhwwwwhhk...',
      '.kkhhhwwwwhhhkk.',
      'khhhhhhhhhhhhhhk',
      '.kkkkkyyyykkkkk.',
      '...kydyyyyydyk..',
      '..kyyffffffyyk..',
      '..kyefeffefeyk..',
      '..kyybfbbfbyyk..',
      '...kyyffffyyk...',
      '...kkykwwkykk...',
      '....khhwwhhk....',
      '....kkkkkkkk....',
      '................',
    ],
  },
};

const spriteTexCache = new Map<string, THREE.Texture>();
const textureLoader = new THREE.TextureLoader();

export function getPixelSpriteTexture(
  preset: PixelSpritePreset = 'cat_sleep',
  imageUrl?: string,
  onLoad?: () => void,
): THREE.Texture {
  if (imageUrl && (preset === 'custom' || imageUrl.trim().length > 0)) {
    // Load custom image URLs as disposable textures (not permanently pinned in global cache)
    // so rebuilds/unmounts free GPU memory and transient load errors recover cleanly.
    const url = imageUrl.trim();
    const tex = textureLoader.load(
      url,
      () => {
        onLoad?.();
      },
      undefined,
      () => {
        tex.dispose();
      },
    );
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.magFilter = THREE.NearestFilter;
    tex.minFilter = THREE.LinearFilter;
    tex.userData = { disposable: true };
    return tex;
  }

  const safePreset: Exclude<PixelSpritePreset, 'custom'> =
    preset === 'custom' ? 'cat_sleep' : preset;
  const key = `preset:${safePreset}`;
  const cached = spriteTexCache.get(key);
  if (cached) return cached;

  const def = SPRITE_DEFS[safePreset];
  const scale = 8;
  const grid = 16;
  const canvas = document.createElement('canvas');
  canvas.width = grid * scale;
  canvas.height = grid * scale;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  for (let y = 0; y < def.rows.length; y++) {
    const row = def.rows[y];
    for (let x = 0; x < row.length; x++) {
      const ch = row[x];
      const color = def.palette[ch];
      if (!color || color === 'transparent') continue;
      ctx.fillStyle = color;
      ctx.fillRect(x * scale, y * scale, scale, scale);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.userData = { cached: true };
  spriteTexCache.set(key, tex);
  return tex;
}

export const PIXEL_PRESET_LABELS: Record<Exclude<PixelSpritePreset, 'custom'>, string> = {
  cat_sleep: '打盹小猫',
  shark_plush: '宜家鲨鱼',
  snorlax_plush: '卡比兽玩偶',
  marisa_plush: '魔理沙玩偶',
  pillow_cat: '猫耳抱枕',
  turntable: '黑胶唱机',
  coffee_mug: '热咖啡杯',
  plant_pixel: '像素绿植',
  game_console: '掌机',
};
