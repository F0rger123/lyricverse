import { useEffect, useMemo, useRef, useState } from 'react';
import { setLiked, setRepeat, setShuffle, styleStep, syncNudge, transport, useApp } from '../lib/store';
import { haptic } from '../lib/haptics';
import { previewPalette } from '../lib/stylesBridge';
import { TopBar, UpdateBanners } from '../components/Chrome';
import { SeekBar } from '../components/SeekBar';
import { VolumeDial } from '../components/VolumeDial';
import { EffectsPad } from '../components/EffectsPad';
import { StylePreview } from '../components/StylePreview';
import { OptRow, useBeatPulse } from '../components/ui';
import { IconBars, IconChevron, IconHeart, IconLyrics, IconNext, IconPause, IconPlay, IconPrev, IconRepeat, IconShuffle } from '../components/icons';
import { FLASH_WARNING, isBeatStyle, setFlashOnBeat, setVisualsOnly } from '../lib/modes';

const SOURCE_LABEL: Record<string, string> = { spotify: 'Spotify', apple: 'Apple Music', youtube: 'YouTube', browser: 'Browser', other: 'Playing' };

function NowPlaying() {
  const s = useApp();
  const np = s.nowPlaying;
  const artRef = useRef<HTMLDivElement>(null);
  useBeatPulse(artRef);
  const [, force] = useState(0);
  useEffect(() => {
    if (!s.skipAt) return;
    const t = setTimeout(() => force((x) => x + 1), 2600);
    return () => clearTimeout(t);
  }, [s.skipAt]);
  if (!np) {
    return (
      <div className="np">
        <div className="np-art" ref={artRef}>
          <div className="disc" />
          <div className="cover">
            <div className="gen-cover">
              <small>Waiting</small>
              <span>…</span>
            </div>
          </div>
        </div>
        <div className="np-meta">
          <h1 className="np-title">Nothing playing</h1>
          <div className="np-artist">Start a song on your PC</div>
        </div>
      </div>
    );
  }
  const skipping = s.skipAt > 0 && Date.now() - s.skipAt < 2500;
  const sp = s.spotify;
  const canLike = !!sp?.connected && np.source === 'spotify' && sp.liked !== null;
  return (
    <div className={`np ${skipping ? 'skipping' : ''}`}>
      <div className={`np-art ${np.playing ? 'playing' : ''}`} ref={artRef}>
        <div className="disc" />
        <div className="cover">
          {np.artDataUrl ? (
            <img src={np.artDataUrl} alt={`${np.album || np.title} cover`} />
          ) : (
            <div className="gen-cover">
              <small>{s.demo ? 'Demo' : 'No cover'}</small>
              <span>{np.title.split(/\s+/).slice(0, 2).join(' ')}</span>
            </div>
          )}
        </div>
      </div>
      <div className="np-meta">
        <h1 className="np-title">{np.title || 'Unknown song'}</h1>
        <div className="np-artist">{np.artist || 'Unknown artist'}</div>
        <div className="np-row">
          <span className="src-chip">
            {s.demo ? 'Demo' : SOURCE_LABEL[np.source] ?? 'Playing'}
            {np.playing ? '' : ' · paused'}
          </span>
          {canLike && <LikeButton on={!!sp?.liked} />}
        </div>
      </div>
    </div>
  );
}

function LikeButton({ on }: { on: boolean }) {
  const [pop, setPop] = useState(false);
  return (
    <button
      type="button"
      className={`heart ${on ? 'on' : ''} ${pop ? 'pop' : ''}`}
      aria-label={on ? 'Remove from Liked Songs' : 'Save to Liked Songs'}
      aria-pressed={on}
      onClick={() => {
        if (on) haptic.light();
        else haptic.success();
        setPop(!on);
        setTimeout(() => setPop(false), 460);
        setLiked(!on);
      }}
    >
      <IconHeart size={22} filled={on} />
    </button>
  );
}

/** "Words early / late": moves the lyric timing in 100 ms steps. */
function SyncNudge() {
  const off = useApp().settings.lyrics.offsetMs;
  const step = (d: number) => {
    const next = off + d;
    if (next === 0) haptic.medium();
    else haptic.tick();
    syncNudge(d);
  };
  const text = off === 0 ? 'In sync' : `${off > 0 ? '+' : '−'}${(Math.abs(off) / 1000).toFixed(1)} s`;
  return (
    <div className="sync" role="group" aria-label="Lyrics timing">
      <button type="button" onClick={() => step(-100)} aria-label="Words are late: show them 0.1 seconds earlier">
        <span aria-hidden>−</span> Earlier
      </button>
      <button
        type="button"
        className="sync-val"
        aria-label={`Lyrics timing ${off} milliseconds. Tap to reset.`}
        onClick={() => {
          if (!off) return;
          haptic.medium();
          syncNudge(-off);
        }}
      >
        <b className="tnum">{text}</b>
        <small>{off ? 'tap to reset' : 'lyrics timing'}</small>
      </button>
      <button type="button" onClick={() => step(100)} aria-label="Words are early: show them 0.1 seconds later">
        Later <span aria-hidden>+</span>
      </button>
    </div>
  );
}

function LyricLine() {
  const { lyric, nowPlaying, demo, settings } = useApp();
  if (settings.visualsOnly) {
    return (
      <p className="lyric empty visuals-note">
        <IconBars size={20} /> Visuals only{nowPlaying ? ', moving to the music' : ''}
      </p>
    );
  }
  if (!lyric.line) {
    const msg = !nowPlaying ? 'Lyrics show up here' : lyric.hasLyrics ? '♪' : 'No lyrics for this one, just the beat';
    return <p className="lyric empty">{msg}</p>;
  }
  const words = lyric.line.split(/\s+/).filter(Boolean);
  return (
    <div>
      <p className="lyric" aria-live="off">
        {words.map((w, i) => (
          <span key={`${lyric.line}-${i}`} className={`w ${i === lyric.word ? 'now' : i > lyric.word ? 'future' : ''}`}>
            {w}
          </span>
        ))}
      </p>
      {lyric.next && <p className="lyric-next">{demo ? lyric.next : `Next: ${lyric.next}`}</p>}
    </div>
  );
}

/** Big Lyrics / Visuals switch: words on the PC screen, or only scenes that move to the music. */
function ModeSwitch() {
  const v = useApp().settings.visualsOnly;
  return (
    <div className={`mode-switch ${v ? 'is-visuals' : ''}`} role="radiogroup" aria-label="Show lyrics or visuals only">
      <span className="mode-ind" aria-hidden />
      <button type="button" role="radio" aria-checked={!v} className={!v ? 'on' : ''} onClick={() => setVisualsOnly(false)}>
        <IconLyrics />
        <span>
          <b>Lyrics</b>
          <small>Words on screen</small>
        </span>
      </button>
      <button type="button" role="radio" aria-checked={v} className={v ? 'on' : ''} onClick={() => setVisualsOnly(true)}>
        <IconBars />
        <span>
          <b>Visuals</b>
          <small>Just the music</small>
        </span>
      </button>
    </div>
  );
}

/** "Flash on the beat" (calm flashes off). Warns once about flashing lights. */
export function FlashRow() {
  const calm = useApp().settings.calmFlashes;
  return <OptRow title="Flash on the beat" sub={calm ? 'Off: beat hits are gentle pulses.' : FLASH_WARNING} on={!calm} onChange={setFlashOnBeat} />;
}

const REPEAT_NEXT = { off: 'context', context: 'track', track: 'off' } as const;
const REPEAT_LABEL = { off: 'Repeat is off', context: 'Repeating the playlist', track: 'Repeating this song' } as const;

function Transport() {
  const s = useApp();
  const np = s.nowPlaying;
  const sp = s.spotify;
  const extras = !!sp?.connected;
  const playRef = useRef<HTMLButtonElement>(null);
  useBeatPulse(playRef, 0.9);
  return (
    <div className={`transport ${extras ? 'has-extras' : ''}`}>
      {extras && (
        <button
          type="button"
          className={`mini ${sp!.shuffle ? 'on' : ''}`}
          aria-label={sp!.shuffle ? 'Shuffle is on' : 'Shuffle is off'}
          aria-pressed={sp!.shuffle}
          onClick={() => {
            haptic.tick();
            setShuffle(!sp!.shuffle);
          }}
        >
          <IconShuffle />
        </button>
      )}
      <button
        type="button"
        className="side"
        aria-label="Previous song"
        onClick={() => {
          haptic.medium();
          transport('prev');
        }}
      >
        <IconPrev />
      </button>
      <button
        ref={playRef}
        type="button"
        className="play"
        aria-label={np?.playing ? 'Pause' : 'Play'}
        onClick={() => {
          haptic.heavy();
          transport('playpause');
        }}
      >
        {np?.playing ? <IconPause size={34} /> : <IconPlay size={34} style={{ marginLeft: 4 }} />}
      </button>
      <button
        type="button"
        className="side"
        aria-label="Next song"
        onClick={() => {
          haptic.medium();
          transport('next');
        }}
      >
        <IconNext />
      </button>
      {extras && (
        <button
          type="button"
          className={`mini ${sp!.repeat !== 'off' ? 'on' : ''}`}
          aria-label={REPEAT_LABEL[sp!.repeat]}
          onClick={() => {
            haptic.tick();
            setRepeat(REPEAT_NEXT[sp!.repeat]);
          }}
        >
          <IconRepeat one={sp!.repeat === 'track'} />
        </button>
      )}
    </div>
  );
}

function StyleCarousel() {
  const s = useApp();
  const visuals = s.settings.visualsOnly;
  // Visuals-only mode: the card cycles the beat-only scenes ('auto' = picked by mood on the PC).
  const list = useMemo(() => (visuals ? s.styles.filter(isBeatStyle) : s.styles), [visuals, s.styles]);
  const auto = visuals && s.settings.noLyricsStyle === 'auto';
  const idx = Math.max(0, list.findIndex((x) => x.id === (visuals ? s.settings.noLyricsStyle : s.settings.styleId)));
  const cur = list[idx];
  const [dx, setDx] = useState(0);
  const [dragging, setDragging] = useState(false);
  const start = useRef<{ x: number; y: number; id: number; locked: boolean | null } | null>(null);
  const text = s.lyric.line || (s.demo ? `Demo · ${cur?.name ?? 'Style'}` : cur?.name ?? 'Lyricverse');
  const pal = useMemo(
    () => (cur && s.nowPlaying?.palette?.length ? previewPalette(cur.id, s.nowPlaying.palette, s.settings.look) : undefined),
    [cur, s.nowPlaying?.palette, s.settings.look],
  );

  const step = (dir: 1 | -1) => {
    haptic.medium();
    styleStep(dir);
  };

  // Dots: a window of 7 around the current style.
  const n = list.length;
  const win = Math.min(7, n);
  const first = Math.max(0, Math.min(n - win, idx - 3));

  return (
    <section className="card tight style-card">
      <div className="card-head" style={{ padding: '2px 4px 0' }}>
        <div>
          <div className="label">{visuals ? (auto ? `Visuals · ${n} scenes` : `Visual · ${n ? idx + 1 : 0} of ${n}`) : `Style · ${n ? idx + 1 : 0} of ${n}`}</div>
          <h2 className="h2" style={{ fontSize: 22 }}>
            {auto ? 'Auto · by mood' : cur?.name ?? '—'}
          </h2>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <button type="button" className="icon-btn" aria-label="Previous style" onClick={() => step(-1)}>
            <IconChevron dir="left" />
          </button>
          <button type="button" className="icon-btn" aria-label="Next style" onClick={() => step(1)}>
            <IconChevron />
          </button>
        </div>
      </div>
      <div
        className={`slide-track ${dragging ? 'dragging' : ''}`}
        style={{ transform: `translateX(${dx}px) rotate(${dx / 60}deg)`, opacity: 1 - Math.min(0.5, Math.abs(dx) / 400) }}
        onPointerDown={(e) => {
          start.current = { x: e.clientX, y: e.clientY, id: e.pointerId, locked: null };
        }}
        onPointerMove={(e) => {
          const st = start.current;
          if (!st || st.id !== e.pointerId) return;
          const ddx = e.clientX - st.x;
          const ddy = e.clientY - st.y;
          if (st.locked === null && (Math.abs(ddx) > 8 || Math.abs(ddy) > 8)) {
            st.locked = Math.abs(ddx) > Math.abs(ddy);
            if (st.locked) {
              (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
              setDragging(true);
              haptic.selectionStart();
            }
          }
          if (st.locked) setDx(ddx);
        }}
        onPointerUp={() => {
          const st = start.current;
          start.current = null;
          if (st?.locked) {
            setDragging(false);
            if (Math.abs(dx) > 70) step(dx < 0 ? 1 : -1);
            else haptic.selectionEnd();
          }
          setDx(0);
        }}
        onPointerCancel={() => {
          start.current = null;
          setDragging(false);
          setDx(0);
        }}
      >
        {cur ? (
          <StylePreview styleId={cur.id} text={text} palette={pal} swatch={cur.swatch} name={cur.name} lazy={false} tag={s.demo ? 'Demo' : 'Live'} />
        ) : (
          <div className="preview" />
        )}
      </div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', margin: '10px 4px 2px' }}>
        <span className="fine">{visuals ? 'Swipe the card to change visuals' : 'Swipe the card to change style'}</span>
        <div className="dots" aria-hidden>
          {Array.from({ length: win }, (_, i) => (
            <i key={first + i} className={first + i === idx ? 'on' : ''} />
          ))}
        </div>
      </div>
    </section>
  );
}

export function RemoteScreen() {
  const visuals = useApp().settings.visualsOnly;
  return (
    <div className="stack">
      <TopBar />
      <UpdateBanners />
      <section className="card stack" style={{ gap: 14 }}>
        <NowPlaying />
        <LyricLine />
        <SeekBar />
        <Transport />
        <ModeSwitch />
        {visuals ? <FlashRow /> : <SyncNudge />}
      </section>
      <section className="card">
        <div className="card-head">
          <h2 className="h2">
            Volume <em>dial</em>
          </h2>
          <span className="fine">Turn it · double tap mutes</span>
        </div>
        <VolumeDial />
      </section>
      <StyleCarousel />
      <section className="card tight">
        <EffectsPad />
      </section>
    </div>
  );
}
