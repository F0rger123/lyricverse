import { useEffect, useRef, useState } from 'react';
import { currentPosition, seek, useApp } from '../lib/store';
import { haptic } from '../lib/haptics';
import { fmtTime } from '../lib/util';

export function SeekBar() {
  const s = useApp();
  const np = s.nowPlaying;
  const dur = np?.durationMs ?? 0;
  const [pos, setPos] = useState(0);
  const [drag, setDrag] = useState<number | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  const lastTick = useRef(-1);

  useEffect(() => {
    let raf = 0;
    let last = 0;
    const loop = (t: number) => {
      if (t - last > 250) {
        last = t;
        setPos(currentPosition());
      }
      raf = requestAnimationFrame(loop);
    };
    setPos(currentPosition());
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [np, s.npLocalAt]);

  const at = (clientX: number) => {
    const r = ref.current!.getBoundingClientRect();
    return Math.max(0, Math.min(1, (clientX - r.left) / r.width)) * dur;
  };

  const shown = drag ?? pos;
  const frac = dur ? Math.max(0, Math.min(1, shown / dur)) : 0;

  return (
    <div>
      <div
        ref={ref}
        className={`seek ${drag !== null ? 'drag' : ''}`}
        role="slider"
        tabIndex={0}
        aria-label="Song position"
        aria-valuemin={0}
        aria-valuemax={Math.round(dur / 1000)}
        aria-valuenow={Math.round(shown / 1000)}
        aria-valuetext={`${fmtTime(shown)} of ${fmtTime(dur)}`}
        onPointerDown={(e) => {
          if (!dur) return;
          ref.current!.setPointerCapture(e.pointerId);
          const v = at(e.clientX);
          lastTick.current = Math.floor(v / 10000);
          setDrag(v);
          haptic.selectionStart();
        }}
        onPointerMove={(e) => {
          if (drag === null) return;
          const v = at(e.clientX);
          const b = Math.floor(v / 10000);
          if (b !== lastTick.current) {
            lastTick.current = b;
            haptic.tick();
          }
          setDrag(v);
        }}
        onPointerUp={() => {
          if (drag === null) return;
          seek(drag);
          haptic.medium();
          setDrag(null);
        }}
        onPointerCancel={() => setDrag(null)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowRight') seek(Math.min(dur, pos + 5000));
          else if (e.key === 'ArrowLeft') seek(Math.max(0, pos - 5000));
        }}
      >
        <div className="track">
          <div className="fill" style={{ width: `${frac * 100}%` }} />
        </div>
        <div className="thumb" style={{ left: `${frac * 100}%` }} />
        {drag !== null && (
          <div className="seek-bubble tnum" style={{ left: `${frac * 100}%` }}>
            {fmtTime(drag)}
          </div>
        )}
      </div>
      <div className="seek-times tnum">
        <span>{fmtTime(shown)}</span>
        <span>-{fmtTime(Math.max(0, dur - shown))}</span>
      </div>
    </div>
  );
}
