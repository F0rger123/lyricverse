/**
 * Rotary volume knob. Drag around it (relative rotation, so touching never jumps the level),
 * 270 degree sweep, glowing accent arc, haptic detent every 2%, a heavier bump at 0 and 100,
 * double tap to mute. Also works with arrow keys and the - / + buttons.
 */
import { useRef, useState } from 'react';
import type { VolumeTarget } from '@lyricverse/shared';
import { haptic } from '../lib/haptics';
import { setMuted, setVolume, patchSettings, useApp } from '../lib/store';
import { Seg } from './ui';
import { IconSpeaker } from './icons';

const SWEEP = 270;
const START = -135; // degrees, clockwise from 12 o'clock
const SIZE = 232;
const R = 104; // arc radius
const C = SIZE / 2;

function polar(deg: number, r = R): [number, number] {
  const a = ((deg - 90) * Math.PI) / 180;
  return [C + r * Math.cos(a), C + r * Math.sin(a)];
}
function arcPath(from: number, to: number, r = R): string {
  if (to - from < 0.01) to = from + 0.01;
  const [x1, y1] = polar(from, r);
  const [x2, y2] = polar(to, r);
  const large = to - from > 180 ? 1 : 0;
  return `M ${x1} ${y1} A ${r} ${r} 0 ${large} 1 ${x2} ${y2}`;
}

export function VolumeDial() {
  const s = useApp();
  const target: VolumeTarget = s.settings.volumeTarget === 'app' && s.volume.app ? 'app' : 'master';
  const level = target === 'app' && s.volume.app ? s.volume.app.level : s.volume.master;
  const muted = target === 'app' && s.volume.app ? s.volume.app.muted : s.volume.masterMuted;
  const appName = s.volume.app?.name || 'Music app';

  const ref = useRef<HTMLDivElement>(null);
  const drag = useRef<{ id: number; angle: number; value: number; moved: number; bucket: number } | null>(null);
  const lastTap = useRef(0);
  const [active, setActive] = useState(false);

  const angleOf = (e: React.PointerEvent) => {
    const r = ref.current!.getBoundingClientRect();
    const dx = e.clientX - (r.left + r.width / 2);
    const dy = e.clientY - (r.top + r.height / 2);
    return { a: (Math.atan2(dx, -dy) * 180) / Math.PI, dist: Math.hypot(dx, dy) };
  };

  const commit = (v: number) => {
    const d = drag.current;
    v = Math.max(0, Math.min(1, v));
    const bucket = Math.round(v * 50); // 2% detents
    if (d && bucket !== d.bucket) {
      if (bucket === 0 || bucket === 50) haptic.heavy();
      else haptic.tick();
      d.bucket = bucket;
    }
    setVolume(v, target);
  };

  const onDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const { a } = angleOf(e);
    ref.current!.setPointerCapture(e.pointerId);
    drag.current = { id: e.pointerId, angle: a, value: level, moved: 0, bucket: Math.round(level * 50) };
    setActive(true);
    haptic.selectionStart();
  };
  const onMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    const { a, dist } = angleOf(e);
    if (dist < 18) return; // too close to the center to read an angle
    let delta = a - d.angle;
    if (delta > 180) delta -= 360;
    if (delta < -180) delta += 360;
    d.angle = a;
    d.moved += Math.abs(delta);
    d.value = Math.max(0, Math.min(1, d.value + delta / SWEEP));
    commit(d.value);
  };
  const onUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    drag.current = null;
    setActive(false);
    haptic.selectionEnd();
    if (d && d.moved < 4) {
      const now = performance.now();
      if (now - lastTap.current < 320) {
        lastTap.current = 0;
        haptic.medium();
        setMuted(!muted, target);
      } else lastTap.current = now;
    }
    void e;
  };

  const step = (dir: 1 | -1) => {
    const v = Math.max(0, Math.min(1, Math.round((level + dir * 0.05) * 50) / 50));
    if (v === 0 || v === 1) haptic.heavy();
    else haptic.light();
    setVolume(v, target);
  };

  const shown = muted ? 0 : level;
  const end = START + SWEEP * shown;
  const pct = Math.round(level * 100);

  const ticks = [];
  for (let i = 0; i <= 50; i++) {
    const deg = START + (SWEEP * i) / 50;
    const major = i % 5 === 0;
    const [x1, y1] = polar(deg, R + 9);
    const [x2, y2] = polar(deg, R + (major ? 16 : 12));
    const lit = !muted && i / 50 <= level + 0.0001;
    ticks.push(
      <line key={i} x1={x1} y1={y1} x2={x2} y2={y2} stroke={lit ? 'var(--accent)' : 'rgba(243,239,255,0.18)'} strokeWidth={major ? 2.2 : 1.3} strokeLinecap="round" opacity={lit ? (major ? 1 : 0.7) : 1} />,
    );
  }

  return (
    <div className="dial-wrap">
      <div className="dial-row">
        <button type="button" className="dial-step" aria-label="Volume down" onClick={() => step(-1)}>
          −
        </button>
        <div
          ref={ref}
          className={`dial ${active ? 'active' : ''} ${muted ? 'muted' : ''}`}
          role="slider"
          tabIndex={0}
          aria-label={`${target === 'app' ? appName : 'Master'} volume`}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={pct}
          aria-valuetext={muted ? 'Muted' : `${pct}%`}
          onPointerDown={onDown}
          onPointerMove={onMove}
          onPointerUp={onUp}
          onPointerCancel={onUp}
          onKeyDown={(e) => {
            if (e.key === 'ArrowUp' || e.key === 'ArrowRight') step(1);
            else if (e.key === 'ArrowDown' || e.key === 'ArrowLeft') step(-1);
            else if (e.key === 'm' || e.key === 'Enter') setMuted(!muted, target);
            else return;
            e.preventDefault();
          }}
        >
          <svg viewBox={`0 0 ${SIZE} ${SIZE}`} width={SIZE} height={SIZE}>
            <defs>
              <filter id="dialGlow" x="-30%" y="-30%" width="160%" height="160%">
                <feGaussianBlur stdDeviation="5" result="b" />
                <feMerge>
                  <feMergeNode in="b" />
                  <feMergeNode in="SourceGraphic" />
                </feMerge>
              </filter>
            </defs>
            {ticks}
            <path d={arcPath(START, START + SWEEP)} stroke="rgba(243,239,255,0.08)" strokeWidth={8} fill="none" strokeLinecap="round" />
            {shown > 0.001 && <path d={arcPath(START, end)} stroke="var(--accent)" strokeWidth={8} fill="none" strokeLinecap="round" filter="url(#dialGlow)" />}
            {shown > 0.001 && (() => {
              const [x, y] = polar(end);
              return <circle cx={x} cy={y} r={7} fill="var(--ink)" stroke="var(--accent)" strokeWidth={3} />;
            })()}
          </svg>
          <div className="knob" style={{ transform: `rotate(${START + SWEEP * level}deg)`, transition: active ? 'none' : 'transform .45s var(--spring), box-shadow .3s' }}>
            <span className="notch" />
          </div>
          <div className="readout">
            <div>
              <b className="tnum">
                {muted ? 'Off' : pct}
                {!muted && <small>%</small>}
              </b>
              <span>{muted ? 'Muted · tap twice' : target === 'app' ? appName : 'Master'}</span>
            </div>
          </div>
        </div>
        <button type="button" className="dial-step" aria-label="Volume up" onClick={() => step(1)}>
          +
        </button>
      </div>
      <div style={{ display: 'flex', gap: 8, width: '100%', alignItems: 'center' }}>
        <Seg<VolumeTarget>
          label="Volume control"
          value={target}
          onChange={(v) => patchSettings({ volumeTarget: v })}
          options={[
            { id: 'master', label: 'Master' },
            { id: 'app', label: appName, disabled: !s.volume.app },
          ]}
        />
        <button
          type="button"
          className="icon-btn"
          aria-label={muted ? 'Unmute' : 'Mute'}
          style={muted ? { background: 'var(--ink)', color: '#1a0b3a' } : undefined}
          onClick={() => {
            haptic.medium();
            setMuted(!muted, target);
          }}
        >
          <IconSpeaker size={20} muted={muted} />
        </button>
      </div>
    </div>
  );
}
