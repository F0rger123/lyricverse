/**
 * Album-tinted theme. Picks a readable accent from the cover palette and two tints for the
 * background aurora, then writes CSS custom properties (registered with @property so they animate).
 */
const LIME = '#d4f04c';

type RGB = [number, number, number];
function hex2rgb(h: string): RGB | null {
  const s = (h || '').replace('#', '').trim();
  const full = s.length === 3 ? s.split('').map((c) => c + c).join('') : s.slice(0, 6);
  const n = parseInt(full, 16);
  if (full.length !== 6 || !Number.isFinite(n)) return null;
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
const rgb2hex = ([r, g, b]: RGB) => '#' + [r, g, b].map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('');

function hsl([r, g, b]: RGB): [number, number, number] {
  r /= 255;
  g /= 255;
  b /= 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  let h = 0;
  let s = 0;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
    h *= 60;
  }
  return [h, s, l];
}
function fromHsl(h: number, s: number, l: number): RGB {
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = l - c / 2;
  const [r, g, b] = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
  return [(r + m) * 255, (g + m) * 255, (b + m) * 255];
}
function lum([r, g, b]: RGB): number {
  const f = (v: number) => {
    v /= 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}

export interface Theme {
  accent: string;
  accentInk: string;
  tintA: string;
  tintB: string;
  tintC: string;
}

export const BRAND_THEME: Theme = { accent: LIME, accentInk: '#1a0b3a', tintA: '#5a1fd1', tintB: '#ff4fa3', tintC: '#2a1670' };

export function themeFromPalette(palette: string[] | undefined | null): Theme {
  const cols = (palette ?? []).map(hex2rgb).filter((c): c is RGB => !!c);
  if (!cols.length) return BRAND_THEME;
  // Accent: the most colorful swatch, lifted until it reads on the dark base.
  // Colors come most-dominant first, so earlier swatches get a head start.
  const score = (h: [number, number, number], i: number) => h[1] * (0.4 + Math.min(h[2], 1 - h[2])) * (1 - i * 0.12);
  const ranked = cols
    .map((c, i) => ({ c, h: hsl(c), s: score(hsl(c), i) }))
    .sort((a, b) => b.s - a.s);
  const best = ranked[0];
  let [h, s, l] = best.h;
  if (s < 0.18) {
    // Grey cover: keep the brand lime as accent but tint from the cover.
    return { ...BRAND_THEME, tintA: rgb2hex(fromHsl(h, 0.2, 0.35)), tintB: rgb2hex(fromHsl((h + 40) % 360, 0.25, 0.3)) };
  }
  s = Math.max(s, 0.62);
  l = Math.max(0.6, Math.min(l, 0.74));
  const accentRgb = fromHsl(h, s, l);
  const accent = rgb2hex(accentRgb);
  const accentInk = lum(accentRgb) > 0.35 ? '#140a2a' : '#ffffff';
  const second = ranked[1]?.h ?? [(h + 60) % 360, 0.6, 0.4];
  const tintA = rgb2hex(fromHsl(h, Math.min(0.85, s), 0.36));
  const tintB = rgb2hex(fromHsl(second[0], Math.max(0.5, second[1]), 0.42));
  const tintC = rgb2hex(fromHsl((h + 200) % 360, 0.55, 0.22));
  return { accent, accentInk, tintA, tintB, tintC };
}

export function applyTheme(t: Theme): void {
  const r = document.documentElement.style;
  r.setProperty('--accent', t.accent);
  r.setProperty('--accent-ink', t.accentInk);
  r.setProperty('--tint-a', t.tintA);
  r.setProperty('--tint-b', t.tintB);
  r.setProperty('--tint-c', t.tintC);
}
