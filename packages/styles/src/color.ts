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

/**
 * Derive a palette from album colors.
 * `light`: build a light background (for styles whose identity is a bright page).
 */
export function albumPalette(fromAlbum: string[], light: boolean, bgChroma = 0.05): Palette {
  const cols = fromAlbum.filter(isHex).map((c) => (c.startsWith('#') ? c : `#${c}`));
  if (!cols.length) return { bg: light ? '#efe9dc' : '#120f18', fg: light ? '#1b1820' : '#f3efff', accent: light ? '#5a1fd1' : '#d4f04c', colors: [] };
  const L = cols.map(lch);
  // Most saturated color for the accent, most dominant (first) for the background hue.
  let vi = 0;
  L.forEach((c, i) => {
    if (c[1] * (0.6 + 0.4 * (1 - Math.abs(c[0] - 0.65))) > L[vi][1] * (0.6 + 0.4 * (1 - Math.abs(L[vi][0] - 0.65)))) vi = i;
  });
  const dom = L[0];
  const domH = dom[1] < 0.03 ? L[vi][2] : dom[2];
  const domC = Math.max(dom[1], L[vi][1] * 0.5);
  let bg: string;
  let fg: string;
  if (light) {
    bg = bgChroma > 0.1 ? fromLch(0.87, Math.min(bgChroma * 0.85, Math.max(domC, L[vi][1] * 0.75)), L[vi][1] > 0.1 ? L[vi][2] : domH) : fromLch(0.93, Math.min(Math.max(0.02, bgChroma * 0.85), domC * 0.9 + 0.02), domH);
    fg = fromLch(0.22, Math.min(0.09, domC * 0.8 + 0.02), domH);
  } else {
    bg = fromLch(0.17, Math.min(Math.max(0.03, bgChroma * 0.5), domC * 0.6), domH);
    fg = fromLch(0.96, Math.min(0.025, domC * 0.2), domH);
  }
  const [aL, aC, aH] = L[vi];
  let accent = fromLch(light ? Math.min(aL, 0.5) : Math.max(aL, 0.78), Math.max(aC, 0.12), aH);
  accent = ensureContrast(accent, bg, 4.5);
  fg = ensureContrast(fg, bg, 7);
  const colors = cols.slice(0, 5).map((c) => {
    const [cl, cc, ch] = lch(c);
    return fromLch(Math.min(0.85, Math.max(0.45, cl)), Math.max(cc, 0.08), ch);
  });
  while (colors.length < 5) colors.push(companions(bg, fg, accent)[colors.length]);
  return { bg, fg, accent, colors };
}

export function computePalette(fromAlbum: string[], style: StyleDef, look: LookSettings, forceDark = false): Palette {
  const swatchLight = luminance(style.swatch[0]) > 0.3;
  if (look.colorMode === 'custom' && look.customPalette?.every(isHex)) {
    const [bg, fg0, ac] = look.customPalette;
    const fg = ensureContrast(fg0, bg, 4.5);
    return { bg, fg, accent: ac, colors: companions(bg, fg, ac) };
  }
  if (look.colorMode === 'album' && fromAlbum.filter(isHex).length) {
    return albumPalette(fromAlbum, swatchLight && !forceDark, lch(style.swatch[0])[1]);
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
