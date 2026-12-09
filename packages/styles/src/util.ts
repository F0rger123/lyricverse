/** Small helpers shared by the stage and every style. */

export const FONT = {
  display: `'Fraunces Variable', Fraunces, Georgia, serif`,
  tall: `Anton, 'Archivo Black', Impact, sans-serif`,
  heavy: `'Archivo Black', Anton, sans-serif`,
  grotesk: `'Bricolage Grotesque Variable', 'Bricolage Grotesque', system-ui, sans-serif`,
  book: `'Newsreader Variable', Newsreader, Georgia, serif`,
  hand: `Caveat, 'Segoe Print', cursive`,
  mono: `'Space Mono', Consolas, monospace`,
  wide: `Unbounded, 'Archivo Black', sans-serif`,
} as const;

/** Deterministic 0..1 pseudo random from a number. */
export function hash(n: number): number {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
}

/** Hash for strings, 0..1. */
export function hashStr(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return ((h >>> 0) % 100000) / 100000;
}

export const clamp = (v: number, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const smooth = (t: number) => t * t * (3 - 2 * t);
/** Frame-rate independent exponential approach. */
export const approach = (cur: number, target: number, rate: number, dt: number) => cur + (target - cur) * (1 - Math.exp(-rate * dt));

export function h<K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, parent?: Element | null, text?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  if (parent) parent.appendChild(e);
  return e;
}

export function svg<K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string | number> = {}, parent?: Element | null): SVGElementTagNameMap[K] {
  const e = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const k in attrs) e.setAttribute(k, String(attrs[k]));
  if (parent) parent.appendChild(e);
  return e;
}

const injected = new Set<string>();
/** Add a <style> block once per id. */
export function injectCss(id: string, css: string): void {
  if (injected.has(id) || typeof document === 'undefined') return;
  injected.add(id);
  const s = document.createElement('style');
  s.dataset.lv = id;
  s.textContent = css;
  document.head.appendChild(s);
}

export function esc(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] as string);
}

/** Re-run a CSS animation class on an element. */
export function retrigger(el: Element, cls: string): void {
  el.classList.remove(cls);
  void (el as HTMLElement).offsetWidth;
  el.classList.add(cls);
}

export function reducedMotion(): boolean {
  return typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/**
 * Shrink an element's font-size (in units of --t, the text unit) until it fits its box.
 * `box` defaults to the element's parent. Returns the size used.
 */
export function fitText(el: HTMLElement, opts: { max: number; min?: number; box?: HTMLElement; w?: number; h?: number; unit?: string }): number {
  const box = opts.box ?? el.parentElement;
  const unit = opts.unit ?? 'var(--t)';
  const min = opts.min ?? 2;
  if (!box) return opts.max;
  const bw = (opts.w ?? 1) * box.clientWidth;
  const bh = (opts.h ?? 1) * box.clientHeight;
  if (bw <= 0 || bh <= 0) {
    el.style.fontSize = `calc(${opts.max} * ${unit})`;
    return opts.max;
  }
  let lo = min;
  let hi = opts.max;
  const fits = (s: number) => {
    el.style.fontSize = `calc(${s} * ${unit})`;
    return el.scrollWidth <= bw + 1 && el.offsetHeight <= bh + 1;
  };
  if (fits(hi)) return hi;
  for (let i = 0; i < 9; i++) {
    const mid = (lo + hi) / 2;
    if (fits(mid)) lo = mid;
    else hi = mid;
  }
  el.style.fontSize = `calc(${lo} * ${unit})`;
  return lo;
}

/** Fraunces with the big optical size, used by many styles. */
export const OPSZ = `font-variation-settings: "opsz" 144;`;

/** Split a string into words (keeps punctuation attached). */
export const words = (s: string) => s.split(/\s+/).filter(Boolean);

export function fmtTime(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/** SVG fractal noise as a data URL (for grain and paper textures). */
export function noiseUrl(freq = 0.9, size = 160, octaves = 3, alpha = 1): string {
  const s = `<svg xmlns='http://www.w3.org/2000/svg' width='${size}' height='${size}'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='${freq}' numOctaves='${octaves}' stitchTiles='stitch'/><feColorMatrix values='1 0 0 0 0 1 0 0 0 0 1 0 0 0 0 0 0 0 0 ${alpha}'/></filter><rect width='100%' height='100%' filter='url(%23n)'/></svg>`;
  return `url("data:image/svg+xml,${s.replace(/</g, '%3C').replace(/>/g, '%3E').replace(/#/g, '%23').replace(/"/g, "'")}")`;
}
