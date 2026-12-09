import { useRef } from 'react';
import { openPanel, useApp } from '../lib/store';
import { usePulse } from '../lib/hooks';
import { useQr } from './panel/PhoneTab';
import { Kbd } from './ui';

const SOURCES = [
  { name: 'Spotify', color: '#1ed760' },
  { name: 'Apple Music', color: '#fa2d48' },
  { name: 'YouTube', color: '#ff2a2a' },
];

/** Shown over the beat-only stage when nothing is playing. */
export function IdleScreen() {
  const pairing = useApp((s) => s.pairing);
  const phones = useApp((s) => s.phones);
  const ref = useRef<HTMLDivElement>(null);
  usePulse(ref);
  const qr = useQr(pairing?.deepLink, 240);

  return (
    <div ref={ref} className="chrome pointer-events-none absolute inset-0 z-10 overflow-hidden [animation:lv-fade_1.2s_ease-out_both]">
      {/* vignette so text reads over any scene */}
      <div className="absolute inset-0 bg-[radial-gradient(120%_90%_at_20%_60%,rgba(21,12,44,0.15),rgba(10,5,24,0.82)_75%)]" />
      <div className="absolute inset-y-0 left-0 w-[70%] bg-gradient-to-r from-[#0b0618]/80 to-transparent" />

      <div className="absolute top-[13vh] left-[7vw] flex items-center gap-3 text-[clamp(11px,0.9vw,16px)] font-bold tracking-[0.32em] text-ink/70 uppercase">
        <span className="relative flex h-2.5 w-2.5">
          <span className="absolute inset-0 animate-ping rounded-full bg-lime/70" />
          <span className="relative h-2.5 w-2.5 rounded-full bg-lime" />
        </span>
        Lyricverse is listening
      </div>

      <h1
        className="absolute top-[19vh] left-[6.4vw] origin-left font-display leading-[0.8] font-black tracking-[-0.055em] text-ink"
        style={{ fontSize: 'clamp(80px, 13.5vw, 300px)', transform: 'scale(calc(1 + var(--pulse) * 0.018))', fontVariationSettings: '"opsz" 144' }}
      >
        <span className="block">Play</span>
        <span
          className="block bg-[linear-gradient(100deg,#d4f04c_10%,#f3efff_35%,#d4f04c_55%,#ff4fa3_80%,#d4f04c)] bg-[length:200%_100%] bg-clip-text pr-[0.1em] text-transparent italic [animation:lv-shimmer_9s_linear_infinite]"
          style={{ marginLeft: '0.55em' }}
        >
          something.
        </span>
      </h1>

      <div className="absolute bottom-[14vh] left-[7vw] max-w-[min(46vw,760px)]">
        <p className="text-[clamp(16px,1.55vw,30px)] leading-snug font-medium text-ink/85">
          Play something on Spotify, Apple Music or YouTube. The words show up here, right on the beat.
        </p>
        <div className="mt-[2.2vh] flex flex-wrap gap-2.5">
          {SOURCES.map((s, i) => (
            <span
              key={s.name}
              className="flex items-center gap-2 rounded-full border border-white/12 bg-white/[0.06] px-4 py-2 text-[clamp(12px,0.95vw,18px)] font-semibold text-ink/90 backdrop-blur-md"
              style={{ animation: `lv-rise .7s ${0.5 + i * 0.12}s both var(--ease-out-quint)` }}
            >
              <span className="h-2.5 w-2.5 rounded-full" style={{ background: s.color, boxShadow: `0 0 12px ${s.color}` }} />
              {s.name}
            </span>
          ))}
        </div>
      </div>

      {/* pairing hint */}
      <div
        className="pointer-events-auto absolute right-[5vw] bottom-[12vh] flex items-center gap-5 rounded-[28px] border border-white/10 bg-[#150c2c]/70 p-4 pr-7 shadow-[0_30px_80px_-30px_rgba(90,31,209,0.9)] backdrop-blur-xl"
        style={{ animation: 'lv-rise .8s 0.9s both var(--ease-out-quint)' }}
      >
        <button
          onClick={() => openPanel('phone')}
          aria-label="Pair a phone"
          className="relative h-[clamp(96px,8vw,150px)] w-[clamp(96px,8vw,150px)] overflow-hidden rounded-2xl bg-white p-2 transition hover:scale-[1.03]"
        >
          {qr && <img src={qr} alt="" className="h-full w-full [image-rendering:pixelated]" />}
          <span className="pointer-events-none absolute inset-x-2 h-[2px] bg-lime shadow-[0_0_12px_#d4f04c] [animation:lv-scan_3s_ease-in-out_infinite]" />
        </button>
        <div>
          {phones.length > 0 ? (
            <>
              <div className="flex items-center gap-2 text-[13px] font-bold tracking-[0.14em] text-live uppercase">
                <span className="h-2 w-2 rounded-full bg-live shadow-[0_0_8px_#5dff9a]" /> Phone connected
              </div>
              <div className="mt-1 font-display text-[clamp(20px,1.6vw,30px)] font-black tracking-[-0.02em]">{phones[0].device}</div>
              <p className="mt-1 text-[13px] text-muted">Start a song from your phone or PC.</p>
            </>
          ) : (
            <>
              <div className="font-display text-[clamp(20px,1.6vw,30px)] leading-none font-black tracking-[-0.02em]">
                Use your phone as <span className="text-lime italic">the remote</span>
              </div>
              <p className="mt-2 text-[clamp(12px,0.9vw,16px)] text-muted">Scan with the phone camera, same Wi-Fi.</p>
              {pairing && (
                <div className="mt-3 flex items-center gap-2 text-[12px] font-bold tracking-[0.14em] text-muted uppercase">
                  PIN <span className="font-mono text-[18px] tracking-[0.2em] text-ink">{pairing.pin}</span>
                </div>
              )}
            </>
          )}
        </div>
      </div>

      <div className="absolute top-[13vh] right-[5vw] flex items-center gap-4 text-[13px] text-ink/55">
        <span className="flex items-center gap-2">
          <Kbd>S</Kbd> settings
        </span>
        <span className="flex items-center gap-2">
          <Kbd>P</Kbd> pair
        </span>
      </div>
    </div>
  );
}
