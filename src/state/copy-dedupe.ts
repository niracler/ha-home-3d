/**
 * Single authoritative copy-deduplication & 4-category normalization module
 * shared across State 1 (Hover), State 2 (Light Control), and State 3 (3D Postcard).
 *
 * Field-aware rules prevent false positives (e.g., model "5" vs "6" or emoji remarks "🍓").
 */

export type MuseumCanonicalCategory = '藏品' | '数码' | '家电' | '家居';
export const MUSEUM_CANONICAL_CATEGORIES: readonly MuseumCanonicalCategory[] = [
  '藏品',
  '数码',
  '家电',
  '家居',
];

const BRAND_ALIAS_GROUPS: readonly (readonly string[])[] = [
  ['ikea', '宜家'],
  ['xiaomi', 'mijia', '小米', '米家'],
  ['apple', '苹果'],
  ['philips', '飞利浦'],
  ['haier', '海尔'],
  ['logitech', '罗技'],
  ['nintendo', '任天堂'],
  ['anker', '安克'],
  ['raspberry pi', '树莓派'],
  ['mlily', '梦百合'],
];

const MODEL_SYNONYM_PAIRS: readonly (readonly [RegExp, string])[] = [
  [/空净/g, '空气净化器'],
  [/扫拖机器人|扫拖/g, '扫地机'],
  [/ikea/gi, '宜家'],
  [/mijia|米家/gi, '小米'],
];

function stripPunct(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[\s·\-_/()（）【】[\]:：,，。!！?？~～"“”'‘’]+/g, '')
    .trim();
}

function normalizeModelText(raw: string): string {
  let s = raw.toLowerCase();
  for (const [re, rep] of MODEL_SYNONYM_PAIRS) {
    s = s.replace(re, rep);
  }
  return s.replace(/[\s·\-_/()（）【】[\]:：,，。!！?？~～]+/g, ' ').trim();
}

function extractModelNumbers(raw: string): string[] {
  const matches = raw.toLowerCase().match(/\d+(?:\.\d+)?[a-z%°]*/g);
  return matches ? Array.from(new Set(matches)) : [];
}

function extractNumericBase(token: string): string {
  const m = token.match(/^\d+(?:\.\d+)?/);
  return m ? m[0] : token;
}

function extractTokens(raw: string): string[] {
  const norm = normalizeModelText(raw);
  const tokens: string[] = [];
  for (const part of norm.split(/\s+/)) {
    if (!part) continue;
    const ascii = part.match(/[a-z0-9åäö]+/g);
    if (ascii) tokens.push(...ascii);
    const cjk = part.replace(/[^\u4e00-\u9fff]/g, '');
    if (cjk.length === 1) {
      tokens.push(cjk);
    } else if (cjk.length >= 2) {
      for (let i = 0; i < cjk.length - 1; i++) {
        tokens.push(cjk.slice(i, i + 2));
      }
    }
  }
  return tokens;
}

/** Brand-specific redundancy check using explicit alias pairs (never mangles prose). */
export function isRedundantBrand(reference: string, brand: string | undefined): boolean {
  if (!brand) return true;
  const bTrim = brand.trim();
  if (!bTrim) return true;
  const refFlat = stripPunct(reference);
  const bFlat = stripPunct(bTrim);
  if (!bFlat || refFlat.includes(bFlat)) return true;

  for (const group of BRAND_ALIAS_GROUPS) {
    const bMatch = group.some((alias) => bFlat === stripPunct(alias) || bFlat.includes(stripPunct(alias)));
    if (bMatch && group.some((alias) => refFlat.includes(stripPunct(alias)))) {
      return true;
    }
  }
  return false;
}

/**
 * Model / legacy note redundancy check:
 * - Preserves ANY numeric/version difference (e.g. "空气净化器 5" vs "空气净化器 6" is NEVER redundant!)
 * - Preserves symbol/emoji-only notes with 0 lexical tokens (e.g. "🍓")
 */
export function isRedundantModelOrNote(reference: string, candidate: string | undefined): boolean {
  if (!candidate) return true;
  const trimmed = candidate.trim();
  if (!trimmed) return true;

  // Complete numeric/version guard MUST run before substring fallbacks
  // so differing numbers like "5" vs "15" or "v2" vs "v12" are never swallowed.
  const refNums = new Set(extractModelNumbers(reference));
  const refBaseNums = new Set(Array.from(refNums, extractNumericBase));
  const candNums = extractModelNumbers(trimmed);
  for (const num of candNums) {
    if (refNums.has(num)) continue;
    if (/^\d+(?:\.\d+)?$/.test(num) && refBaseNums.has(num)) continue;
    return false;
  }

  const refFlat = stripPunct(reference);
  const candFlat = stripPunct(trimmed);
  if (candFlat && refFlat.includes(candFlat)) return true;

  const refModelFlat = normalizeModelText(reference).replace(/\s+/g, '');
  const candModelFlat = normalizeModelText(trimmed).replace(/\s+/g, '');
  if (candModelFlat && refModelFlat.includes(candModelFlat)) return true;

  const candTokens = extractTokens(trimmed);
  // If no alphanumeric/CJK tokens exist (e.g. "🍓"), do NOT falsely swallow the remark!
  if (candTokens.length === 0) return false;

  const refTokenSet = new Set(extractTokens(reference));
  let covered = 0;
  for (const tok of candTokens) {
    const isNumericToken = /^\d/.test(tok);
    if (refTokenSet.has(tok) || (!isNumericToken && refModelFlat.includes(tok))) {
      covered++;
    }
  }
  return covered / candTokens.length >= 0.85;
}

/** Exact/normalized check for personal comments (conservative — preserves author prose!). */
export function pickUniqueComment(
  title: string,
  museumComment?: string,
  legacyNote?: string,
): string | undefined {
  if (museumComment) {
    const trimmed = museumComment.trim();
    if (trimmed && stripPunct(trimmed) !== stripPunct(title)) {
      return trimmed;
    }
  }
  if (legacyNote && !isRedundantModelOrNote(title, legacyNote)) {
    return legacyNote.trim();
  }
  return undefined;
}

/** Builds a crisp, repetition-free subtitle (`brand · model · room`) with zero echo against `title`. */
export function formatUniqueSubtitle(
  title: string,
  brand?: string,
  model?: string,
  room?: string,
): string | undefined {
  const parts: string[] = [];
  const b = brand?.trim();
  const m = model?.trim();
  const modelCoversBrand = Boolean(b && m && isRedundantBrand(m, b));

  if (b && !modelCoversBrand && !isRedundantBrand(title, b)) {
    parts.push(b);
  }
  if (m && !isRedundantModelOrNote(title, m)) {
    const coveredByBrand = b && !modelCoversBrand ? isRedundantModelOrNote(`${title} ${b}`, m) : false;
    if (!coveredByBrand) {
      parts.push(m);
    }
  }
  if (room && !isRedundantBrand(title, room)) {
    parts.push(room);
  }
  return parts.length > 0 ? parts.join(' · ') : undefined;
}

export function normalizeMuseumCategory(
  raw: string | undefined,
  fallback: MuseumCanonicalCategory,
): MuseumCanonicalCategory {
  const t = raw?.trim();
  if (!t) return fallback;
  if (t === '藏品' || t === '数码' || t === '家电' || t === '家居') return t;
  if (/二次元|挂画|收藏|藏品|抱枕|鲨鱼|手办/.test(t)) return '藏品';
  if (/桌搭|主机|外设|游戏|充电|音频|数码|娱乐/.test(t)) return '数码';
  if (/照明|灯|温湿度|空气|清洁|厨房|家电|风扇|香氛|抽湿/.test(t)) return '家电';
  if (/睡眠|卧室|健康|桌椅|家居|床|椅|秤/.test(t)) return '家居';
  return fallback;
}
