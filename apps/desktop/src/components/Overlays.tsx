import { useEffect, useRef, useState, type ReactNode } from 'react';
import { dismissToast, useApp, type LyricStatus } from '../lib/store';
import { usePulse } from '../lib/hooks';
import { Icon } from './ui';

const CHIP: Partial<Record<LyricStatus, { text: string; sticky?: boolean }>> = {
  loading: { text: 'Finding lyrics', sticky: true },
  plain: { text: "Lyrics aren't synced for this song" },
  none: { text: 'No lyrics found, beat mode' },
  instrumental: { text: 'Instrumental, beat mode' },
  error: { text: 'Lyrics offline, beat mode' },
};

/** Small, unobtrusive status in the bottom-left corner. */
export function StatusChip() {
  const status = useApp((s) => s.lyricStatus);
  const playing = useApp((s) => s.np?.playing ?? true);
  const hasNp = useApp((s) => s.np !== null);
  const deck = useApp((s) => s.transport);
  const visuals = useApp((s) => s.settings.visualsOnly);
  const [visible, setVisible] = useState(false);
  // Visuals-only mode never shows lyrics, so lyric status would only be noise.
  const info = visuals ? undefined : CHIP[status];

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
    <div
      className={`chrome pointer-events-none fixed left-1/2 z-30 flex -translate-x-1/2 flex-col items-center gap-2 transition-[bottom] duration-500 ease-[cubic-bezier(.22,1,.36,1)] ${deck ? 'bottom-[172px]' : 'bottom-6'}`}
    >
      <Pill show={showPaused}>
        <Icon name="pause" size={12} stroke={3} /> Paused
      </Pill>
      <Pill show={visible && !!info}>
        {status === 'loading' ? (
          <span className="h-3 w-3 rounded-full border-2 border-ink/25 border-t-accent [animation:lv-spin_.8s_linear_infinite]" />
        ) : (
          <span className={`h-1.5 w-1.5 rounded-full ${status === 'error' ? 'bg-danger' : 'bg-accent'}`} />
        )}
        {info?.text}
      </Pill>
    </div>
  );
}

function Pill({ show, children }: { show: boolean; children: ReactNode }) {
  return (
    <div
      className={`flex items-center gap-2 rounded-full border border-line bg-panel/90 px-3.5 py-1.5 text-[12.5px] font-semibold text-ink/85 backdrop-blur-xl transition-all duration-500 ease-[cubic-bezier(.22,1,.36,1)] ${
        show ? 'translate-y-0 opacity-100' : 'pointer-events-none invisible translate-y-3 opacity-0'
      }`}
    >
      {children}
    </div>
  );
}

/** Slides in for a few seconds whenever the song changes. */
export function NowPlayingCard() {
  const np = useApp((s) => s.np);
  const deck = useApp((s) => s.transport);
  const key = np ? `${np.title}\u0001${np.artist}` : '';
  const [shownKey, setShownKey] = useState('');
  const [show, setShow] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const shown = show && !deck;
  // The cover pulse runs only while the card is on screen.
  usePulse(ref, shown);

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
  const c = np.palette[0] ?? '#213350';
  const c2 = np.palette[1] ?? '#18263b';
  return (
    <div
      ref={ref}
      className={`chrome pointer-events-none fixed right-8 bottom-8 z-30 flex max-w-[min(520px,60vw)] items-center gap-4 rounded-[24px] border border-white/10 bg-panel/90 p-3 pr-6 backdrop-blur-xl transition-all duration-700 ease-[cubic-bezier(.22,1,.36,1)] ${
        shown ? 'translate-x-0 opacity-100' : 'invisible translate-x-[30px] opacity-0'
      }`}
      style={{ boxShadow: '0 18px 44px -22px rgba(0,0,0,.7)' }}
    >
      <div className="relative h-[72px] w-[72px] flex-none overflow-hidden rounded-[16px]" style={{ background: `linear-gradient(135deg, ${c}, ${c2})`, transform: 'scale(calc(1 + var(--pulse) * 0.04))' }}>
        {np.artDataUrl ? (
          <img src={np.artDataUrl} alt="" className="h-full w-full object-cover" />
        ) : (
          <div className="grid h-full w-full place-items-center font-display text-[30px] font-black text-white/90 italic">{np.title.slice(0, 1)}</div>
        )}
      </div>
      <div className="min-w-0">
        <div className="mb-0.5 text-[10.5px] font-bold tracking-[0.2em] text-accent uppercase">Now playing{sourceLabel(np.source)}</div>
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
          className="pointer-events-auto flex min-w-[300px] max-w-[520px] items-center gap-3 rounded-[18px] border border-line bg-panel py-2.5 pr-2.5 pl-4 shadow-[0_20px_50px_-20px_rgba(0,0,0,0.9)] backdrop-blur-2xl [animation:lv-rise_.45s_var(--ease-spring)_both]"
        >
          <span
            className={`grid h-8 w-8 flex-none place-items-center rounded-full ${
              t.tone === 'good' ? 'bg-good/15 text-good' : t.tone === 'warn' ? 'bg-warn/15 text-warn' : 'bg-sky/15 text-sky'
            }`}
          >
            <Icon name={t.tone === 'good' ? 'check' : t.tone === 'warn' ? 'about' : 'spark'} size={16} stroke={2.4} />
          </span>
          <div className="min-w-0 flex-1">
            <div className="text-[14px] font-bold text-ink">{t.title}</div>
            {t.body && <div className="line-clamp-2 text-[12.5px] text-muted">{t.body}</div>}
          </div>
          {t.action && (
            <button
              onClick={() => {
                t.action!.run();
                dismissToast(t.id);
              }}
              className="rounded-xl bg-accent px-3 py-1.5 text-[13px] font-extrabold text-navy transition hover:brightness-105"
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
  const calm = useApp((s) => s.settings.calmFlashes);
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
      {/* Calm: a slow, dim wash instead of a bright full-screen flash. */}
      <div className={calm ? 'absolute inset-0 bg-navy/70 [animation:lv-wash_2.2s_ease-in-out_both]' : 'absolute inset-0 bg-accent [animation:lv-flash_1.4s_ease-out_both]'} />
      <div className="relative text-center [animation:lv-rise_.6s_var(--ease-spring)_both]">
        <div className="font-display text-[clamp(60px,9vw,180px)] leading-none font-black tracking-[-0.05em] text-ink italic [text-shadow:0_10px_60px_rgba(0,0,0,0.6)]">
          This one<span className="text-accent">.</span>
        </div>
        {device && <div className="mt-4 text-[clamp(16px,1.6vw,28px)] font-semibold text-ink/85">{device} is connected</div>}
      </div>
    </div>
  );
}
