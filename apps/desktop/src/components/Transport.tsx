import { useEffect, useRef, useState, type PointerEvent as RPointerEvent, type ReactNode } from 'react';
import type { SpotifyStatus } from '@lyricverse/shared';
import { api, errText, type MediaAction } from '../lib/backend';
import { engine } from '../lib/engine';
import { getState, setLibrary, setState, toast, useApp } from '../lib/store';
import { setFlashOnBeat, setVisualsOnly } from '../lib/modes';
import { Icon } from './ui';

const IDLE_MS = 2000;
const forceShow = import.meta.env.DEV && new URLSearchParams(location.search).has('transport');

export function fmtTime(ms: number): string {
  if (!Number.isFinite(ms) || ms < 0) ms = 0;
  const s = Math.floor(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

export function media(action: MediaAction) {
  api.mediaCommand(action).catch((e) => toast({ title: 'The player did not respond', body: errText(e), tone: 'warn' }));
}

function spotifyCall(p: Promise<unknown>, what: string) {
  p.catch((e) => {
    const msg = errText(e);
    toast({ title: /premium/i.test(msg) ? 'Needs Spotify Premium' : `Could not ${what}`, body: msg, tone: 'warn' });
  });
}

const nextRepeat: Record<SpotifyStatus['repeat'], SpotifyStatus['repeat']> = { off: 'context', context: 'track', track: 'off' };

/**
 * Playback deck over the stage: shows on mouse movement, hides after 2 s still.
 * Prev / play-pause / next, seek, and (with Spotify linked) shuffle, repeat and like.
 */
export function Transport() {
  const np = useApp((s) => s.np);
  const panel = useApp((s) => s.panel);
  const library = useApp((s) => s.library);
  const spotify = useApp((s) => s.spotify);
  const visuals = useApp((s) => s.settings.visualsOnly);
  const calm = useApp((s) => s.settings.calmFlashes);
  const [moving, setMoving] = useState(forceShow);
  const [hover, setHover] = useState(false);
  const [dragging, setDragging] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (forceShow) return;
    const onMove = () => {
      setMoving(true);
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => setMoving(false), IDLE_MS);
    };
    const onLeave = () => setMoving(false);
    window.addEventListener('mousemove', onMove);
    window.addEventListener('pointerdown', onMove);
    document.addEventListener('mouseleave', onLeave);
    return () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('pointerdown', onMove);
      document.removeEventListener('mouseleave', onLeave);
      if (timer.current) clearTimeout(timer.current);
    };
  }, []);

  const visible = !!np && !panel && !library && (moving || hover || dragging);
  useEffect(() => {
    if (getState().transport !== visible) setState({ transport: visible });
  }, [visible]);

  if (!np) return null;
  const linked = !!spotify?.connected;
  const art0 = np.palette[0] ?? '#213350';

  return (
    <div
      className={`chrome fixed bottom-7 left-1/2 z-30 w-[min(940px,calc(100vw-48px))] -translate-x-1/2 transition-all duration-500 ease-[cubic-bezier(.22,1,.36,1)] ${
        visible ? 'translate-y-0 opacity-100' : 'pointer-events-none invisible translate-y-6 opacity-0'
      }`}
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
      role="region"
      aria-label="Playback controls"
    >
      <div
        className="relative overflow-hidden rounded-[26px] border border-line bg-panel/[0.92] px-5 pt-4 pb-3.5 backdrop-blur-xl"
        style={{ boxShadow: '0 18px 50px -20px rgba(0,0,0,.75)' }}
      >
        <div className="relative grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-5">
          {/* now playing */}
          <div className="flex min-w-0 items-center gap-3.5">
            <div className="relative h-14 w-14 flex-none overflow-hidden rounded-[14px] shadow-[0_8px_24px_-8px_rgba(0,0,0,.8)]" style={{ background: art0 }}>
              {np.artDataUrl ? (
                <img src={np.artDataUrl} alt="" className="h-full w-full object-cover" />
              ) : (
                <div className="grid h-full w-full place-items-center font-display text-[24px] font-black text-white/90 italic">{np.title.slice(0, 1)}</div>
              )}
            </div>
            <div className="min-w-0">
              <div className="truncate font-display text-[19px] leading-tight font-extrabold tracking-[-0.02em] italic">{np.title || 'Unknown song'}</div>
              <div className="truncate text-[13px] text-ink/60">{np.artist}</div>
            </div>
            {linked && spotify.liked !== null && (
              <DeckBtn
                label={spotify.liked ? 'Remove from Liked Songs' : 'Save to Liked Songs'}
                active={!!spotify.liked}
                onClick={() => spotifyCall(api.spotifyLike(!spotify.liked), 'update Liked Songs')}
              >
                <Icon name="heart" size={18} stroke={2} filled={!!spotify.liked} className={spotify.liked ? 'text-accent' : ''} />
              </DeckBtn>
            )}
          </div>

          {/* transport */}
          <div className="flex items-center gap-1.5">
            {linked && (
              <DeckBtn label={spotify.shuffle ? 'Shuffle: on' : 'Shuffle: off'} active={spotify.shuffle} onClick={() => spotifyCall(api.spotifyShuffle(!spotify.shuffle), 'change shuffle')}>
                <Icon name="shuffle" size={18} stroke={2} />
              </DeckBtn>
            )}
            <DeckBtn label="Previous song (Ctrl+Left)" onClick={() => media('prev')}>
              <Icon name="prev" size={21} stroke={2} filled />
            </DeckBtn>
            <button
              aria-label={np.playing ? 'Pause (Space)' : 'Play (Space)'}
              title={np.playing ? 'Pause (Space)' : 'Play (Space)'}
              onClick={() => media('playpause')}
              className="mx-1.5 grid h-[58px] w-[58px] place-items-center rounded-full bg-accent text-navy shadow-[0_6px_18px_-8px_rgba(0,0,0,0.6)] transition-transform duration-200 ease-[cubic-bezier(.2,1.4,.4,1)] hover:scale-[1.06] active:scale-95"
            >
              {np.playing ? <Icon name="pause" size={24} stroke={3.2} /> : <Icon name="play" size={24} stroke={1} filled className="translate-x-[1.5px]" />}
            </button>
            <DeckBtn label="Next song (Ctrl+Right)" onClick={() => media('next')}>
              <Icon name="next" size={21} stroke={2} filled />
            </DeckBtn>
            {linked && (
              <DeckBtn
                label={`Repeat: ${spotify.repeat === 'off' ? 'off' : spotify.repeat === 'track' ? 'this song' : 'on'}`}
                active={spotify.repeat !== 'off'}
                onClick={() => spotifyCall(api.spotifyRepeat(nextRepeat[spotify.repeat]), 'change repeat')}
              >
                <span className="relative">
                  <Icon name="repeat" size={18} stroke={2} />
                  {spotify.repeat === 'track' && <span className="absolute -top-1.5 -right-2 grid h-3.5 w-3.5 place-items-center rounded-full bg-accent font-mono text-[9px] font-bold text-navy">1</span>}
                </span>
              </DeckBtn>
            )}
          </div>

          {/* right */}
          <div className="flex items-center justify-end gap-1.5">
            <ModeSwitch visuals={visuals} />
            {visuals && (
              <DeckBtn label={calm ? 'Flash on the beat: off' : 'Flash on the beat: on'} active={!calm} onClick={() => setFlashOnBeat(calm)}>
                <Icon name="bolt" size={18} stroke={2} filled={!calm} />
              </DeckBtn>
            )}
            <DeckBtn label="Library (L)" onClick={() => setLibrary(true)}>
              <Icon name="library" size={19} stroke={2.1} />
            </DeckBtn>
          </div>
        </div>

        <SeekBar durationMs={np.durationMs} onDrag={setDragging} active={visible} />
      </div>
    </div>
  );
}

/** Lyrics / Visuals switch (V). */
function ModeSwitch({ visuals }: { visuals: boolean }) {
  return (
    <div role="radiogroup" aria-label="Lyrics or visuals only (V)" title="Lyrics or visuals only (V)" className="relative flex flex-none rounded-full border border-white/12 bg-black/30 p-1">
      <span
        aria-hidden
        className={`absolute top-1 bottom-1 left-1 w-[calc(50%-4px)] rounded-full bg-accent shadow-[0_4px_14px_-6px_rgba(0,0,0,0.7)] transition-transform duration-300 ease-[cubic-bezier(.2,1.4,.4,1)] ${
          visuals ? 'translate-x-full' : ''
        }`}
      />
      {(['lyrics', 'visuals'] as const).map((m) => {
        const on = (m === 'visuals') === visuals;
        return (
          <button
            key={m}
            role="radio"
            aria-checked={on}
            onClick={() => setVisualsOnly(m === 'visuals')}
            className={`relative z-10 flex w-[86px] items-center justify-center gap-1.5 rounded-full py-1.5 text-[13px] font-extrabold transition-colors duration-200 ${
              on ? 'text-navy' : 'text-ink/70 hover:text-ink'
            }`}
          >
            <Icon name={m === 'visuals' ? 'bars' : 'lyrics'} size={15} stroke={2.3} />
            {m === 'visuals' ? 'Visuals' : 'Lyrics'}
          </button>
        );
      })}
    </div>
  );
}

function DeckBtn({ label, onClick, children, active }: { label: string; onClick: () => void; children: ReactNode; active?: boolean }) {
  return (
    <button
      aria-label={label}
      title={label}
      onClick={onClick}
      aria-pressed={active}
      className={`relative grid h-10 w-10 flex-none place-items-center rounded-full transition-all duration-200 hover:bg-white/10 active:scale-90 ${active ? 'text-accent' : 'text-ink/80 hover:text-ink'}`}
    >
      {children}
      {active && <span className="absolute bottom-0.5 h-1 w-1 rounded-full bg-accent" />}
    </button>
  );
}

/**
 * Seek bar; the position is written straight to the DOM each frame (no React re-render),
 * and only while the deck is on screen. Only transforms change per frame (no layout), and the
 * time text only when the second changes.
 */
function SeekBar({ durationMs, onDrag, active }: { durationMs: number; onDrag: (v: boolean) => void; active: boolean }) {
  const fill = useRef<HTMLDivElement>(null);
  const knob = useRef<HTMLDivElement>(null);
  const cur = useRef<HTMLSpanElement>(null);
  const track = useRef<HTMLDivElement>(null);
  const drag = useRef<number | null>(null);
  const [hoverX, setHoverX] = useState<number | null>(null);

  useEffect(() => {
    if (!active && drag.current === null) return;
    let raf = 0;
    let text = '';
    const loop = () => {
      const d = durationMs;
      const pos = drag.current ?? engine.songPositionMs();
      const f = d > 0 ? Math.min(1, pos / d) : 0;
      if (fill.current) fill.current.style.transform = `scaleX(${f})`;
      if (knob.current && track.current) knob.current.style.setProperty('--x', `${f * track.current.clientWidth}px`);
      const t = fmtTime(pos);
      if (cur.current && t !== text) cur.current.textContent = text = t;
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [durationMs, active]);

  const at = (clientX: number) => {
    const r = track.current!.getBoundingClientRect();
    return Math.max(0, Math.min(1, (clientX - r.left) / r.width)) * durationMs;
  };
  const down = (e: RPointerEvent<HTMLDivElement>) => {
    if (durationMs <= 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = at(e.clientX);
    onDrag(true);
  };
  const move = (e: RPointerEvent<HTMLDivElement>) => {
    const r = track.current!.getBoundingClientRect();
    setHoverX(Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)));
    if (drag.current !== null) drag.current = at(e.clientX);
  };
  const up = () => {
    if (drag.current === null) return;
    const ms = Math.round(drag.current);
    drag.current = null;
    onDrag(false);
    api.mediaSeek(ms).catch((e) => toast({ title: 'Could not seek', body: errText(e), tone: 'warn' }));
  };

  return (
    <div className="relative mt-3 flex items-center gap-3 font-mono text-[11px] text-ink/55 tabular-nums">
      <span ref={cur} className="w-10 text-right">
        0:00
      </span>
      <div
        ref={track}
        role="slider"
        aria-label="Seek"
        aria-valuemin={0}
        aria-valuemax={Math.round(durationMs / 1000)}
        tabIndex={-1}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={up}
        onPointerLeave={() => setHoverX(null)}
        className="group relative h-5 flex-1 cursor-pointer touch-none"
      >
        <div className="absolute inset-x-0 top-1/2 h-[5px] -translate-y-1/2 overflow-hidden rounded-full bg-white/12 transition-[height] duration-200 group-hover:h-[7px]">
          <div ref={fill} className="h-full origin-left rounded-full bg-accent" style={{ transform: 'scaleX(0)' }} />
        </div>
        <div ref={knob} className="pointer-events-none absolute top-1/2 left-0 h-0 w-0" style={{ transform: 'translateX(var(--x, 0px))' }}>
          <div className="h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 scale-0 rounded-full bg-ink ring-[3px] ring-accent transition-transform duration-200 group-hover:scale-100" />
        </div>
        {hoverX !== null && durationMs > 0 && (
          <div className="pointer-events-none absolute -top-6 -translate-x-1/2 rounded-md bg-black/70 px-1.5 py-0.5 text-[10.5px] text-ink" style={{ left: `${hoverX * 100}%` }}>
            {fmtTime(hoverX * durationMs)}
          </div>
        )}
      </div>
      <span className="w-10">{durationMs > 0 ? fmtTime(durationMs) : '--:--'}</span>
    </div>
  );
}
