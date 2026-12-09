/** Color math (OKLCH) and palette derivation. */
import type { LookSettings } from '@lyricverse/shared';
import type { Palette, StyleDef } from './types';

type RGB = [number, number, number];
type LCH = [number, number, number];

export function parseHex(hex: string): RGB {
  let s = (hex || '').trim().replace('#', '');
  if (s.length === 3 || s.length === 4) s = s.slice(0, 3).split('').map((c) => c + c).join('');
  const n = parseInt(s.slice(0, 6), 16);
  if (!Number.isFinite(n)) return [0, 0, 0];
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

export function toHex([r, g, b]: RGB): string {
  const c = (v: number) => Math.round(Math.min(1, Math.max(0, v)) * 255).toString(16).padStart(2, '0');
  return `#${c(r)}${c(g)}${c(b)}`;
}

const lin = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const gam = (v: number) => (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055);

export function rgbToOklch(rgb: RGB): LCH {
  const [r, g, b] = rgb.map(lin);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const L = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s;
  const A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const B = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  const C = Math.hypot(A, B);
  let H = (Math.atan2(B, A) * 180) / Math.PI;
  if (H < 0) H += 360;
  return [L, C, H];
}

function oklchToRgbRaw([L, C, H]: LCH): RGB {
  const hr = (H * Math.PI) / 180;
  const A = C * Math.cos(hr);
  const B = C * Math.sin(hr);
  const l = (L + 0.3963377774 * A + 0.2158037573 * B) ** 3;
  const m = (L - 0.1055613458 * A - 0.0638541728 * B) ** 3;
  const s = (L - 0.0894841775 * A - 1.291485548 * B) ** 3;
  return [
    gam(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s),
    gam(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s),
    gam(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s),
  ];
}

const inGamut = (c: RGB) => c.every((v) => v >= -0.001 && v <= 1.001);

/** OKLCH to RGB, reducing chroma until it fits sRGB. */
export function oklchToRgb(lch: LCH): RGB {
  let [L, C, H] = lch;
  L = Math.min(1, Math.max(0, L));
  let rgb = oklchToRgbRaw([L, C, H]);
  if (inGamut(rgb)) return rgb;
  let lo = 0;
  let hi = C;
  for (let i = 0; i < 18; i++) {
    const mid = (lo + hi) / 2;
    if (inGamut(oklchToRgbRaw([L, mid, H]))) lo = mid;
    else hi = mid;
  }
  rgb = oklchToRgbRaw([L, lo, H]);
  return rgb;
}

export const lch = (hex: string) => rgbToOklch(parseHex(hex));
export const fromLch = (L: number, C: number, H: number) => toHex(oklchToRgb([L, C, H]));

export function luminance(hex: string): number {
  const [r, g, b] = parseHex(hex).map(lin);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrast(a: string, b: string): number {
  const la = luminance(a);
  const lb = luminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

/** Move a color's lightness away from bg until contrast >= min. */
export function ensureContrast(fg: string, bg: string, min = 4.5): string {
  if (contrast(fg, bg) >= min) return fg;
  const [L, C, H] = lch(fg);
  const dark = luminance(bg) > 0.18;
  let out = fg;
  for (let i = 1; i <= 40; i++) {
    const nl = dark ? L - i * 0.025 : L + i * 0.025;
    out = fromLch(nl, C * (1 - i * 0.008), H);
    if (contrast(out, bg) >= min) return out;
  }
  return dark ? '#000000' : '#ffffff';
}

export function mixHex(a: string, b: string, t: number): string {
  const A = parseHex(a);
  const B = parseHex(b);
  return toHex([A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t, A[2] + (B[2] - A[2]) * t]);
}

export function rgba(hex: string, a: number): string {
  const [r, g, b] = parseHex(hex);
  return `rgba(${Math.round(r * 255)},${Math.round(g * 255)},${Math.round(b * 255)},${a})`;
}

const isHex = (s: unknown): s is string => typeof s === 'string' && /^#?[0-9a-f]{3,8}$/i.test(s.trim());

/** Five companion colors built from a base palette (hue rotations kept in the same mood). */
function companions(bg: string, fg: string, accent: string): string[] {
  const [, aC, aH] = lch(accent);
  const [bL, bC, bH] = lch(bg);
  const vivid = (h: number, l: number) => fromLch(l, Math.max(0.12, aC * 0.95), (h + 360) % 360);
  return [accent, vivid(aH + 48, 0.72), vivid(aH - 62, 0.62), fromLch(bL > 0.5 ? 0.45 : 0.55, Math.max(bC, 0.1), bH + 20), fg];
}

/** How a style uses color, read from its own swatch background. */
export type PaletteKind = 'field' | 'dark' | 'paper';

export function paletteKind(swatchBg: string): PaletteKind {
  const [L, C] = lch(swatchBg);
  if (C >= 0.09) return 'field';
  return L > 0.6 ? 'paper' : 'dark';
}

/** Fully saturated color at a lightness (chroma is clamped to the sRGB gamut). */
const vivid = (H: number, L: number, C = 0.34) => fromLch(L, C, ((H % 360) + 360) % 360);
const hueDist = (a: number, b: number) => {
  const d = Math.abs(a - b) % 360;
  return d > 180 ? 360 - d : d;
};

/**
 * Build a vivid, committed color system from album colors.
 * - Picks the most saturated album color (the dominant one gets a small bonus) as the hero hue,
 *   and the most different saturated hue as the partner.
 * - Pushes both to full saturation and sets lightness for contrast: no muddy mid-tone washes.
 * - `field`: the hero color IS the background (poster-style flat field), partner hue for text.
 *   `dark`: near-black tinted by the hero hue, white text, hero hue as a luminous accent.
 *   `paper`: paper lightly tinted by the hero hue, dark ink, hero hue as a legible ink accent.
 * Active text (fg, accent) always meets 4.5:1 against bg.
 */
export function albumPalette(fromAlbum: string[], kind: PaletteKind, styleAccent = '#d4f04c'): Palette {
  const cols = fromAlbum.filter(isHex).map((c) => (c.startsWith('#') ? c : `#${c}`));
  const L = cols.map(lch);
  // Score = how vivid the hue can be at the lightness this kind of style needs
  // (e.g. violet can't be vivid as a light accent on black, pink and lime can).
  const useL = kind === 'dark' ? 0.76 : kind === 'paper' ? 0.5 : null;
  const reach = (c: LCH) => (useL == null ? c[1] : Math.min(c[1] * 1.3, lch(vivid(c[2], useL))[1]));
  const score = (c: LCH, i: number) => reach(c) * (i === 0 ? 1.15 : 1) * (c[0] < 0.2 || c[0] > 0.95 ? 0.6 : 1);
  let hi = -1;
  L.forEach((c, i) => {
    if (hi < 0 || score(c, i) > score(L[hi], hi)) hi = i;
  });
  const hero = hi >= 0 ? L[hi] : null;
  // Monochrome (or missing) cover: a strict black/white system with the style's own accent.
  if (!hero || hero[1] < 0.04) {
    const [aL, aC, aH] = lch(styleAccent);
    if (kind === 'paper' || kind === 'field') {
      const bg = kind === 'paper' ? '#eeebe3' : '#f1f0ec';
      const accent = ensureContrast(fromLch(Math.min(aL, 0.55), Math.max(aC, 0.15), aH), bg, 4.5);
      return { bg, fg: '#141414', accent, colors: [accent, '#141414', '#8a8a8a', fromLch(0.8, 0.12, aH), '#ffffff'] };
    }
    const bg = '#0c0c0d';
    const accent = ensureContrast(fromLch(Math.max(aL, 0.78), Math.max(aC, 0.15), aH), bg, 4.5);
    return { bg, fg: '#f5f5f1', accent, colors: [accent, '#f5f5f1', '#8a8a8a', fromLch(0.6, 0.15, aH), '#ffffff'] };
  }
  const H = hero[2];
  // Partner: the saturated album hue furthest from the hero; else a split complement.
  let pH = (H + 150) % 360;
  let best = 0;
  L.forEach((c) => {
    const d = hueDist(c[2], H);
    const v = d * Math.min(c[1], 0.14);
    if (c[1] > 0.05 && d > 40 && v > best) {
      best = v;
      pH = c[2];
    }
  });
  // Third hue for extra colors.
  let tH = (H + 210) % 360;
  best = 0;
  L.forEach((c) => {
    const d = Math.min(hueDist(c[2], H), hueDist(c[2], pH));
    if (c[1] > 0.05 && d > 30 && d * c[1] > best) {
      best = d * c[1];
      tH = c[2];
    }
  });
  let bg: string;
  let fg: string;
  let accent: string;
  if (kind === 'field') {
    const bL = Math.min(0.86, Math.max(0.45, hero[0]));
    bg = vivid(H, bL);
    const lightBg = luminance(bg) > 0.2;
    fg = ensureContrast(vivid(pH, lightBg ? 0.3 : 0.94, lightBg ? 0.2 : 0.12), bg, 4.5);
    accent = ensureContrast(vivid(tH, lightBg ? 0.38 : 0.9), bg, 3);
  } else if (kind === 'dark') {
    bg = fromLch(0.15, 0.05, H);
    fg = fromLch(0.97, 0.015, H);
    accent = ensureContrast(vivid(H, 0.76), bg, 4.5);
  } else {
    // paper stays paper: warm cream with only a breath of the album hue (never lavender)
    bg = mixHex('#f0e9da', fromLch(0.94, 0.06, H), 0.28);
    fg = fromLch(0.21, 0.035, H);
    accent = ensureContrast(vivid(H, 0.5), bg, 4.5);
  }
  const lv = kind === 'paper' ? 0.6 : 0.74;
  const colors = [vivid(H, lv), vivid(pH, lv), vivid(tH, lv), ...L.filter((c) => c[1] > 0.05).map((c) => vivid(c[2], lv))];
  const uniq = [...new Set(colors)].slice(0, 5);
  while (uniq.length < 5) uniq.push(companions(bg, fg, accent)[uniq.length]);
  return { bg, fg, accent, colors: uniq };
}

export function computePalette(fromAlbum: string[], style: StyleDef, look: LookSettings, forceDark = false): Palette {
  const kind = paletteKind(style.swatch[0]);
  const swatchLight = luminance(style.swatch[0]) > 0.3;
  if (look.colorMode === 'custom' && look.customPalette?.every(isHex)) {
    const [bg, fg0, ac] = look.customPalette;
    const fg = ensureContrast(fg0, bg, 4.5);
    return { bg, fg, accent: ac, colors: companions(bg, fg, ac) };
  }
  if (look.colorMode === 'album' && fromAlbum.filter(isHex).length) {
    return albumPalette(fromAlbum, forceDark ? 'dark' : kind, style.swatch[2]);
  }
  let [bg, fg, accent] = style.swatch;
  if (forceDark && swatchLight) {
    const [, fC, fH] = lch(fg);
    const [, , aH] = lch(accent);
    bg = fromLch(0.16, 0.04, fH);
    fg = fromLch(0.95, 0.02, fH);
    accent = ensureContrast(fromLch(0.8, Math.max(0.12, fC), aH), bg, 4.5);
  }
  return { bg, fg, accent, colors: companions(bg, fg, accent) };
}

export function isLight(hex: string): boolean {
  return luminance(hex) > 0.3;
}
