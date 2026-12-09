import { useEffect, useRef, useState, type ReactNode } from 'react';
import { dismissToast, useApp, type LyricStatus } from '../lib/store';
import { usePulse } from '../lib/hooks';
import { Icon } from './ui';

const CHIP: Partial<Record<LyricStatus, { text: string; sticky?: boolean }>> = {
  loading: { text: 'Finding lyrics', sticky: true },
  plain: { text: 'Lyrics without timing, spacing them out' },
  none: { text: 'No lyrics found, beat mode' },
  instrumental: { text: 'Instrumental, beat mode' },
  error: { text: 'Lyrics offline, beat mode' },
};

/** Small, unobtrusive status in the bottom-left corner. */
export function StatusChip() {
  const status = useApp((s) => s.lyricStatus);
  const playing = useApp((s) => s.np?.playing ?? true);
  const hasNp = useApp((s) => s.np !== null);
  const [visible, setVisible] = useState(false);
  const info = CHIP[status];

  useEffect(() => {
    if (!info) {
      setVisible(false);
      return;
    }
    setVisible(true);
    if (info.sticky) return;
    const t = setTimeout(() => setVisible(false), 6000);
    return () => clearTimeout(t);
  }, [status, info]);

  if (!hasNp) return null;
  const showPaused = !playing;
  return (
    <div className="chrome pointer-events-none fixed bottom-6 left-1/2 z-30 flex -translate-x-1/2 flex-col items-center gap-2">
      <Pill show={showPaused}>
        <Icon name="pause" size={12} stroke={3} /> Paused
      </Pill>
      <Pill show={visible && !!info}>
        {status === 'loading' ? (
          <span className="h-3 w-3 rounded-full border-2 border-ink/25 border-t-lime [animation:lv-spin_.8s_linear_infinite]" />
        ) : (
          <span className={`h-1.5 w-1.5 rounded-full ${status === 'error' ? 'bg-[#ff8da0]' : 'bg-lime'}`} />
        )}
        {info?.text}
      </Pill>
    </div>
  );
}

function Pill({ show, children }: { show: boolean; children: ReactNode }) {
  return (
    <div
      className={`flex items-center gap-2 rounded-full border border-white/10 bg-black/45 px-3.5 py-1.5 text-[12.5px] font-semibold text-ink/85 backdrop-blur-xl transition-all duration-500 ease-[cubic-bezier(.22,1,.36,1)] ${
        show ? 'translate-y-0 opacity-100' : 'pointer-events-none translate-y-3 opacity-0'
      }`}
    >
      {children}
    </div>
  );
}

/** Slides in for a few seconds whenever the song changes. */
export function NowPlayingCard() {
  const np = useApp((s) => s.np);
  const key = np ? `${np.title}\u0001${np.artist}` : '';
  const [shownKey, setShownKey] = useState('');
  const [show, setShow] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  usePulse(ref);

  useEffect(() => {
    if (!key) {
      setShow(false);
      return;
    }
    setShownKey(key);
    setShow(true);
    const t = setTimeout(() => setShow(false), 6500);
    return () => clearTimeout(t);
  }, [key]);

  if (!np || shownKey !== key) return null;
  const c = np.palette[0] ?? '#5a1fd1';
  const c2 = np.palette[1] ?? '#d4f04c';
  return (
    <div
      ref={ref}
      className={`chrome pointer-events-none fixed right-8 bottom-8 z-30 flex max-w-[min(520px,60vw)] items-center gap-4 rounded-[24px] border border-white/10 bg-black/50 p-3 pr-6 backdrop-blur-2xl transition-all duration-700 ease-[cubic-bezier(.22,1,.36,1)] ${
        show ? 'translate-x-0 opacity-100' : 'translate-x-[30px] opacity-0'
      }`}
      style={{ boxShadow: `0 24px 60px -24px ${c}` }}
    >
      <div className="relative h-[72px] w-[72px] flex-none overflow-hidden rounded-[16px]" style={{ background: `linear-gradient(135deg, ${c}, ${c2})`, transform: 'scale(calc(1 + var(--pulse) * 0.04))' }}>
        {np.artDataUrl ? (
          <img src={np.artDataUrl} alt="" className="h-full w-full object-cover" />
        ) : (
          <div className="grid h-full w-full place-items-center font-display text-[30px] font-black text-white/90 italic">{np.title.slice(0, 1)}</div>
        )}
      </div>
      <div className="min-w-0">
        <div className="mb-0.5 text-[10.5px] font-bold tracking-[0.2em] text-lime uppercase">Now playing{sourceLabel(np.source)}</div>
        <div className="truncate font-display text-[22px] leading-tight font-extrabold tracking-[-0.02em]">{np.title}</div>
        <div className="truncate text-[14px] text-ink/70">{[np.artist, np.album].filter(Boolean).join(' · ')}</div>
      </div>
    </div>
  );
}

function sourceLabel(s: string) {
  const m: Record<string, string> = { spotify: ' on Spotify', apple: ' on Apple Music', youtube: ' on YouTube', browser: ' in your browser' };
  return m[s] ?? '';
}

export function Toasts() {
  const toasts = useApp((s) => s.toasts);
  return (
    <div className="chrome pointer-events-none fixed top-6 left-1/2 z-[60] flex -translate-x-1/2 flex-col items-center gap-2">
      {toasts.map((t) => (
        <div
          key={t.id}
          role="status"
          className="pointer-events-auto flex min-w-[300px] max-w-[520px] items-center gap-3 rounded-[20px] border border-white/10 bg-night/85 py-2.5 pr-2.5 pl-4 shadow-[0_20px_50px_-20px_rgba(0,0,0,0.9)] backdrop-blur-2xl [animation:lv-rise_.45s_var(--ease-spring)_both]"
        >
          <span
            className={`grid h-8 w-8 flex-none place-items-center rounded-full ${
              t.tone === 'good' ? 'bg-live/15 text-live' : t.tone === 'warn' ? 'bg-[#ff8da0]/15 text-[#ff8da0]' : 'bg-lime/15 text-lime'
            }`}
          >
            <Icon name={t.tone === 'good' ? 'check' : t.tone === 'warn' ? 'about' : 'spark'} size={16} stroke={2.4} />
          </span>
          <div className="min-w-0 flex-1">
            <div className="text-[14px] font-bold text-ink">{t.title}</div>
            {t.body && <div className="truncate text-[12.5px] text-muted">{t.body}</div>}
          </div>
          {t.action && (
            <button
              onClick={() => {
                t.action!.run();
                dismissToast(t.id);
              }}
              className="rounded-xl bg-lime px-3 py-1.5 text-[13px] font-extrabold text-night transition hover:brightness-105"
            >
              {t.action.label}
            </button>
          )}
          <button aria-label="Dismiss" onClick={() => dismissToast(t.id)} className="rounded-lg p-1.5 text-muted transition hover:text-ink">
            <Icon name="close" size={14} stroke={2.4} />
          </button>
        </div>
      ))}
    </div>
  );
}

/** Full-screen flash so you can tell which PC a phone is controlling. */
export function IdentifyFlash() {
  const n = useApp((s) => s.identify);
  const device = useApp((s) => s.phones[s.phones.length - 1]?.device);
  const [active, setActive] = useState(0);
  useEffect(() => {
    if (!n) return;
    setActive(n);
    const t = setTimeout(() => setActive(0), 2200);
    return () => clearTimeout(t);
  }, [n]);
  if (!active) return null;
  return (
    <div key={active} className="chrome pointer-events-none fixed inset-0 z-50 grid place-items-center">
      <div className="absolute inset-0 bg-lime [animation:lv-flash_1.4s_ease-out_both]" />
      <div className="relative text-center [animation:lv-rise_.6s_var(--ease-spring)_both]">
        <div className="font-display text-[clamp(60px,9vw,180px)] leading-none font-black tracking-[-0.05em] text-ink italic [text-shadow:0_10px_60px_rgba(0,0,0,0.6)]">
          This one<span className="text-lime">.</span>
        </div>
        {device && <div className="mt-4 text-[clamp(16px,1.6vw,28px)] font-semibold text-ink/85">{device} is connected</div>}
      </div>
    </div>
  );
}
