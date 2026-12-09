import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { haptic } from '../lib/haptics';
import { onBeat } from '../lib/store';
import { reducedMotion } from '../lib/util';

/* ---------------- Toggle row ---------------- */
export function Toggle({ on, onChange, label }: { on: boolean; onChange(v: boolean): void; label: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      className={`toggle ${on ? 'on' : ''}`}
      onClick={() => {
        haptic.impact(on ? 'light' : 'medium');
        onChange(!on);
      }}
    />
  );
}

export function OptRow({ title, sub, on, onChange }: { title: string; sub?: string; on: boolean; onChange(v: boolean): void }) {
  return (
    <div className="opt">
      <div className="txt">
        <b>{title}</b>
        {sub && <small>{sub}</small>}
      </div>
      <Toggle on={on} onChange={onChange} label={title} />
    </div>
  );
}

/* ---------------- Slider ---------------- */
export function Slider({
  name,
  value,
  min = 0,
  max = 1,
  step = 0.01,
  ticks = 20,
  format = (v) => `${Math.round(((v - min) / (max - min)) * 100)}`,
  onChange,
  className,
}: {
  name: string;
  value: number;
  min?: number;
  max?: number;
  step?: number;
  /** Haptic detents across the range. */
  ticks?: number;
  format?: (v: number) => string;
  onChange(v: number): void;
  className?: string;
}) {
  const lastBucket = useRef<number | null>(null);
  const pct = ((value - min) / (max - min)) * 100;
  return (
    <label className="slider">
      <span className="name">{name}</span>
      <output>{format(value)}</output>
      <input
        type="range"
        className={className}
        min={min}
        max={max}
        step={step}
        value={value}
        aria-label={name}
        style={{ ['--v' as string]: `${pct}%` }}
        onPointerDown={() => {
          lastBucket.current = Math.round(((value - min) / (max - min)) * ticks);
          haptic.selectionStart();
        }}
        onPointerUp={() => haptic.selectionEnd()}
        onChange={(e) => {
          const v = Number(e.target.value);
          const b = Math.round(((v - min) / (max - min)) * ticks);
          if (b !== lastBucket.current) {
            lastBucket.current = b;
            if (v <= min || v >= max) haptic.medium();
            else haptic.tick();
          }
          onChange(v);
        }}
      />
    </label>
  );
}

/* ---------------- Segmented control ---------------- */
export function Seg<T extends string>({ value, options, onChange, label }: { value: T; options: { id: T; label: string; disabled?: boolean }[]; onChange(v: T): void; label: string }) {
  const i = Math.max(0, options.findIndex((o) => o.id === value));
  return (
    <div className="seg" role="radiogroup" aria-label={label}>
      <span className="ind" style={{ width: `calc((100% - 8px) / ${options.length})`, transform: `translateX(${i * 100}%)` }} />
      {options.map((o) => (
        <button
          key={o.id}
          type="button"
          role="radio"
          aria-checked={o.id === value}
          disabled={o.disabled}
          className={o.id === value ? 'on' : ''}
          onClick={() => {
            if (o.id !== value) {
              haptic.tick();
              onChange(o.id);
            }
          }}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

/* ---------------- Chips ---------------- */
export function Chips<T extends string>({ value, options, onChange, grid, label }: { value: T; options: { id: T; label: ReactNode; count?: number }[]; onChange(v: T): void; grid?: 'three' | 'four'; label: string }) {
  return (
    <div className={grid ? `chip-grid ${grid === 'three' ? 'three' : ''}` : 'chips'} role="radiogroup" aria-label={label}>
      {options.map((o) => (
        <button
          key={o.id}
          type="button"
          role="radio"
          aria-checked={o.id === value}
          className={`chip ${o.id === value ? 'on' : ''}`}
          onClick={() => {
            if (o.id !== value) {
              haptic.light();
              onChange(o.id);
            }
          }}
        >
          {o.label}
          {o.count !== undefined && <span className="count">{o.count}</span>}
        </button>
      ))}
    </div>
  );
}

/* ---------------- Section title ---------------- */
export function Section({ n, title, children, right }: { n?: string; title: ReactNode; children: ReactNode; right?: ReactNode }) {
  return (
    <section className="card">
      <div className="card-head">
        <h2 className="h2">
          {n && <span style={{ fontStyle: 'italic', fontWeight: 300, color: 'var(--accent)', marginRight: 8 }}>{n}</span>}
          {title}
        </h2>
        {right}
      </div>
      {children}
    </section>
  );
}

/* ---------------- Visible-in-viewport hook ---------------- */
export function useVisible<T extends Element>(rootMargin = '120px'): [React.RefObject<T | null>, boolean] {
  const ref = useRef<T | null>(null);
  const [vis, setVis] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === 'undefined') {
      setVis(true);
      return;
    }
    const io = new IntersectionObserver((es) => setVis(es.some((e) => e.isIntersecting)), { rootMargin });
    io.observe(el);
    return () => io.disconnect();
  }, [rootMargin]);
  return [ref, vis];
}

/* ---------------- Beat pulse: writes --pulse on an element, decaying ---------------- */
export function useBeatPulse<T extends HTMLElement>(ref: React.RefObject<T | null>, gain = 1): void {
  useLayoutEffect(() => {
    if (reducedMotion()) return;
    let p = 0;
    let raf = 0;
    let last = performance.now();
    const loop = (now: number) => {
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      p *= Math.exp(-dt * 6);
      if (ref.current) ref.current.style.setProperty('--pulse', p.toFixed(3));
      raf = p > 0.004 ? requestAnimationFrame(loop) : 0;
      if (!raf && ref.current) ref.current.style.setProperty('--pulse', '0');
    };
    const off = onBeat((s) => {
      p = Math.min(1, Math.max(p, s * gain));
      if (!raf) {
        last = performance.now();
        raf = requestAnimationFrame(loop);
      }
    });
    return () => {
      off();
      cancelAnimationFrame(raf);
    };
  }, [ref, gain]);
}
