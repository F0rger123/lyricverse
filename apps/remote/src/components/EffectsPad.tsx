/**
 * Effects pad. Tap = flash at that spot, hold = freeze (let go = unfreeze),
 * two fingers = burst, swipe sideways = next/previous style. Ripples + haptics for everything.
 */
import { useRef, useState } from 'react';
import { fx, styleStep, getState } from '../lib/store';
import { haptic } from '../lib/haptics';
import { IconBurst, IconMoon, IconShake } from './icons';

interface Ripple {
  id: number;
  x: number;
  y: number;
  kind: 'ring' | 'fill' | 'burst';
}
interface Flash {
  id: number;
  text: string;
  dx: number;
}

let rid = 0;
const HOLD_MS = 380;

export function EffectsPad() {
  const ref = useRef<HTMLDivElement>(null);
  const [ripples, setRipples] = useState<Ripple[]>([]);
  const [flashes, setFlashes] = useState<Flash[]>([]);
  const [frozen, setFrozen] = useState(false);
  const [used, setUsed] = useState(false);
  const [blackout, setBlackout] = useState(false);
  const [shaking, setShaking] = useState(false);
  const pointers = useRef(new Map<number, { x: number; y: number; t: number }>());
  const gesture = useRef<{ multi: boolean; swiped: boolean; frozen: boolean; timer: ReturnType<typeof setTimeout> | null; startX: number; startY: number; t: number } | null>(null);

  const addRipple = (x: number, y: number, kind: Ripple['kind']) => {
    const id = ++rid;
    setRipples((r) => [...r.slice(-8), { id, x, y, kind }]);
    setTimeout(() => setRipples((r) => r.filter((q) => q.id !== id)), 800);
  };

  const local = (e: React.PointerEvent) => {
    const r = ref.current!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top, w: r.width, h: r.height };
  };

  const onDown = (e: React.PointerEvent<HTMLDivElement>) => {
    ref.current!.setPointerCapture(e.pointerId);
    setUsed(true);
    const p = local(e);
    pointers.current.set(e.pointerId, { x: p.x, y: p.y, t: performance.now() });
    if (pointers.current.size === 1) {
      const g = { multi: false, swiped: false, frozen: false, timer: null as ReturnType<typeof setTimeout> | null, startX: p.x, startY: p.y, t: performance.now() };
      g.timer = setTimeout(() => {
        if (!g.multi && !g.swiped) {
          g.frozen = true;
          setFrozen(true);
          haptic.heavy();
          fx('freeze');
          addRipple(g.startX, g.startY, 'fill');
        }
      }, HOLD_MS);
      gesture.current = g;
    } else if (gesture.current) {
      const g = gesture.current;
      if (!g.multi && !g.frozen) {
        g.multi = true;
        if (g.timer) clearTimeout(g.timer);
        const pts = [...pointers.current.values()];
        const cx = pts.reduce((a, q) => a + q.x, 0) / pts.length;
        const cy = pts.reduce((a, q) => a + q.y, 0) / pts.length;
        haptic.heavy();
        setTimeout(() => haptic.medium(), 70);
        fx('burst', cx / p.w, cy / p.h);
        addRipple(cx, cy, 'burst');
      }
    }
  };

  const onMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const g = gesture.current;
    if (!g || g.multi || g.frozen || g.swiped) return;
    const p = local(e);
    const dx = p.x - g.startX;
    const dy = p.y - g.startY;
    if (Math.abs(dx) > 56 && Math.abs(dx) > Math.abs(dy) * 1.4) {
      g.swiped = true;
      if (g.timer) clearTimeout(g.timer);
      const dir: 1 | -1 = dx < 0 ? 1 : -1;
      haptic.medium();
      styleStep(dir);
      const st = getState();
      const name = st.styles.find((s) => s.id === st.settings.styleId)?.name ?? (dir > 0 ? 'Next style' : 'Previous style');
      const id = ++rid;
      setFlashes((f) => [...f, { id, text: `${dir > 0 ? '←' : '→'} ${name}`, dx: dir > 0 ? -80 : 80 }]);
      setTimeout(() => setFlashes((f) => f.filter((q) => q.id !== id)), 850);
    }
  };

  const onUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const start = pointers.current.get(e.pointerId);
    pointers.current.delete(e.pointerId);
    const g = gesture.current;
    if (!g) return;
    if (pointers.current.size > 0) return; // wait for the last finger
    gesture.current = null;
    if (g.timer) clearTimeout(g.timer);
    if (g.frozen) {
      setFrozen(false);
      haptic.light();
      fx('unfreeze');
      return;
    }
    if (g.multi || g.swiped || !start) return;
    const p = local(e);
    haptic.medium();
    fx('flash', p.x / p.w, p.y / p.h);
    addRipple(p.x, p.y, 'ring');
    addRipple(p.x, p.y, 'fill');
  };

  const onCancel = (e: React.PointerEvent<HTMLDivElement>) => {
    pointers.current.delete(e.pointerId);
    const g = gesture.current;
    if (g?.timer) clearTimeout(g.timer);
    if (g?.frozen) {
      setFrozen(false);
      fx('unfreeze');
    }
    if (!pointers.current.size) gesture.current = null;
  };

  return (
    <div className={shaking ? 'shake-anim' : ''}>
      <div
        ref={ref}
        className={`pad ${used ? 'used' : ''} ${frozen ? 'frozen' : ''}`}
        role="application"
        aria-label="Effects pad. Tap to flash, hold to freeze, swipe to change style, two fingers for a burst."
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={onCancel}
        onContextMenu={(e) => e.preventDefault()}
      >
        <div className="hint">
          <div>
            <b>Effects pad</b>
            Tap to flash · Hold to freeze
            <br />
            Swipe for styles · Two fingers to burst
          </div>
        </div>
        {frozen && <span className="frozen-tag">FROZEN</span>}
        {ripples.map((r) => (
          <span key={r.id} className={`ripple ${r.kind === 'fill' ? 'fill' : r.kind === 'burst' ? 'burst' : ''}`} style={{ left: r.x, top: r.y }} />
        ))}
        {flashes.map((f) => (
          <span key={f.id} className="swipe-flash" style={{ ['--dx' as string]: `${f.dx}px` }}>
            {f.text}
          </span>
        ))}
      </div>
      <div className="fx-row">
        <button
          type="button"
          className="fx-btn"
          onClick={() => {
            haptic.heavy();
            setTimeout(() => haptic.medium(), 70);
            fx('burst', 0.5, 0.5);
            const r = ref.current?.getBoundingClientRect();
            if (r) addRipple(r.width / 2, r.height / 2, 'burst');
          }}
        >
          <IconBurst size={22} />
          Burst
        </button>
        <button
          type="button"
          className="fx-btn"
          onClick={() => {
            haptic.heavy();
            setTimeout(() => haptic.heavy(), 90);
            setTimeout(() => haptic.medium(), 180);
            fx('shake');
            setShaking(true);
            setTimeout(() => setShaking(false), 460);
          }}
        >
          <IconShake size={22} />
          Shake
        </button>
        <button
          type="button"
          className={`fx-btn ${blackout ? 'on' : ''}`}
          aria-pressed={blackout}
          onClick={() => {
            haptic.medium();
            fx('blackout');
            setBlackout((b) => !b);
          }}
        >
          <IconMoon size={22} />
          {blackout ? 'Lights on' : 'Blackout'}
        </button>
      </div>
    </div>
  );
}
