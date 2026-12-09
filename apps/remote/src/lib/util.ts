export const clamp = (v: number, a = 0, b = 1) => (v < a ? a : v > b ? b : v);

export function fmtTime(ms: number): string {
  if (!Number.isFinite(ms) || ms < 0) ms = 0;
  const s = Math.floor(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/** Compare "0.1.12" style versions. Returns 1 when a > b, -1 when a < b, 0 when equal. */
export function cmpVersion(a: string, b: string): number {
  const pa = String(a).replace(/^v/, '').split(/[.+-]/).map((n) => parseInt(n, 10) || 0);
  const pb = String(b).replace(/^v/, '').split(/[.+-]/).map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length, 3); i++) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (d) return d > 0 ? 1 : -1;
  }
  return 0;
}

export const isVersion = (v: unknown): v is string => typeof v === 'string' && /^v?\d+\.\d+\.\d+/.test(v);

/** Leading+trailing throttle. The latest args always get delivered. */
export function throttle<A extends unknown[]>(fn: (...a: A) => void, ms: number): ((...a: A) => void) & { flush(): void } {
  let last = 0;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let pending: A | null = null;
  const run = () => {
    timer = null;
    last = performance.now();
    if (pending) {
      const a = pending;
      pending = null;
      fn(...a);
    }
  };
  const t = ((...a: A) => {
    pending = a;
    const wait = ms - (performance.now() - last);
    if (wait <= 0 && !timer) run();
    else if (!timer) timer = setTimeout(run, Math.max(0, wait));
  }) as ((...a: A) => void) & { flush(): void };
  t.flush = () => {
    if (timer) clearTimeout(timer);
    run();
  };
  return t;
}

export function reducedMotion(): boolean {
  return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export const query = new URLSearchParams(typeof location !== 'undefined' ? location.search : '');

export const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
