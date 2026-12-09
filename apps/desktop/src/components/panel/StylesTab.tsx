import { useMemo, useState } from 'react';
import type { StyleInfo, Vibe } from '@lyricverse/shared';
import { engine } from '../../lib/engine';
import { useApp } from '../../lib/store';
import { updateSettings } from '../../lib/settings';
import { isBeatStyle } from '../../lib/mood';
import { FLASH_WARNING, setFlashOnBeat, setVisualsOnly } from '../../lib/modes';
import { Chip, Icon, Kbd, Section, Segmented, SliderField, Toggle } from '../ui';
import { LivePreview } from '../LivePreview';

type Filter = 'all' | 'fav' | Vibe;

const VIBE_LABEL: Record<Vibe, string> = { hype: 'Hype', chill: 'Chill', paper: 'Paper', none: 'Visuals' };
const VIBE_COLOR: Record<Vibe, string> = { hype: '#ff5a4e', chill: '#8ec5ff', paper: '#f4f1ec', none: '#a9b4c6' };

export function StylesTab() {
  const styleId = useApp((s) => s.settings.styleId);
  const favorites = useApp((s) => s.settings.favorites);
  const autoCycle = useApp((s) => s.settings.autoCycle);
  const matchMood = useApp((s) => s.settings.matchMood);
  const visuals = useApp((s) => s.settings.visualsOnly);
  const calm = useApp((s) => s.settings.calmFlashes);
  const noLyricsStyle = useApp((s) => s.settings.noLyricsStyle);
  const shownStyle = useApp((s) => s.shownStyle);
  const [filter, setFilter] = useState<Filter>('all');
  const [hover, setHover] = useState<string | null>(null);
  const styles = engine.styles;

  const shown = useMemo(() => {
    if (filter === 'all') return styles;
    if (filter === 'fav') return styles.filter((s) => favorites.includes(s.id));
    return styles.filter((s) => s.vibes.includes(filter));
  }, [filter, favorites, styles]);

  const vibes = useMemo(() => {
    const set = new Set<Vibe>();
    styles.forEach((s) => s.vibes.forEach((v) => set.add(v)));
    return (['hype', 'chill', 'paper', 'none'] as Vibe[]).filter((v) => set.has(v));
  }, [styles]);

  const toggleFav = (id: string) =>
    updateSettings((s) => ({ favorites: s.favorites.includes(id) ? s.favorites.filter((f) => f !== id) : [...s.favorites, id] }));

  // In visuals-only mode the hero shows the scene on screen; otherwise the lyric style.
  const current = styles.find((s) => s.id === (visuals ? shownStyle : styleId)) ?? styles.find((s) => s.id === styleId);
  const lyricShown = shown.filter((s) => !isBeatStyle(s));
  const beatShown = shown.filter(isBeatStyle);
  const isActive = (s: StyleInfo) => (visuals ? isBeatStyle(s) && (noLyricsStyle === 'auto' ? s.id === shownStyle : s.id === noLyricsStyle) : s.id === styleId);
  const grid = (list: StyleInfo[]) => (
    <div className="grid grid-cols-2 gap-3.5">
      {list.map((s, i) => (
        <StyleCard
          key={s.id}
          info={s}
          index={i}
          active={isActive(s)}
          fav={favorites.includes(s.id)}
          live={hover === s.id && s.id !== current?.id}
          onHover={(h) => setHover(h ? s.id : null)}
          onPick={() => engine.setStyle(s.id)}
          onFav={() => toggleFav(s.id)}
        />
      ))}
    </div>
  );
  const visualsSection = beatShown.length > 0 && (
    <section className="flex flex-col gap-3">
      <header className="flex items-end justify-between gap-3">
        <div>
          <h3 className="font-display text-[20px] leading-none font-black tracking-[-0.02em] italic">Visuals</h3>
          <p className="mt-1 text-[12.5px] text-muted">No words, just the music. Used in visuals-only mode and for songs without synced lyrics.</p>
        </div>
        <Toggle
          bare
          label="Pick visuals by mood"
          checked={noLyricsStyle === 'auto'}
          onChange={(v) => updateSettings({ noLyricsStyle: v ? 'auto' : current && isBeatStyle(current) ? current.id : beatShown[0].id })}
        />
      </header>
      <p className="-mt-1 text-[12px] text-muted">
        {noLyricsStyle === 'auto' ? 'Matching the mood of each song (switch on the right). Pick one to keep it.' : 'Kept for every song. Flip the switch to match the mood instead.'}
      </p>
      {grid(beatShown)}
    </section>
  );

  return (
    <div className="flex flex-col gap-5">
      <Section title="Mode" hint="Show the words, or just play visuals that move to the music.">
        <Segmented<'lyrics' | 'visuals'>
          label="Mode"
          cols={2}
          value={visuals ? 'visuals' : 'lyrics'}
          onChange={(v) => setVisualsOnly(v === 'visuals')}
          options={[
            { value: 'lyrics', label: 'Show lyrics' },
            { value: 'visuals', label: 'Visuals only' },
          ]}
        />
        {visuals && (
          <Toggle label="Flash on the beat" hint={calm ? 'Off: beat hits are gentle pulses.' : FLASH_WARNING} checked={!calm} onChange={(v) => setFlashOnBeat(v)} />
        )}
        <p className="text-[12px] text-muted">
          Shortcut: <Kbd>V</Kbd>
        </p>
      </Section>

      {current && (
        <div className="rise relative overflow-hidden rounded-[26px] border border-white/10 bg-black shadow-[0_30px_60px_-30px_rgba(0,0,0,0.8)]">
          <div className="relative aspect-[16/8]">
            <LivePreview styleId={current.id} />
            <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/90 via-black/35 to-transparent" />
            <div className="absolute inset-x-5 bottom-4 flex items-end justify-between gap-3">
              <div>
                <div className="mb-1 flex items-center gap-2 text-[11px] font-bold tracking-[0.18em] text-accent uppercase">
                  <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-accent" /> {visuals ? 'Visuals on screen now' : 'On screen now'}
                </div>
                <div className="font-display text-[30px] leading-none font-black tracking-[-0.03em] italic">{current.name}</div>
                <p className="mt-1.5 max-w-[46ch] text-[13px] text-ink/75">{current.description}</p>
              </div>
              <div className="flex gap-1.5">
                <RoundBtn label="Previous style" onClick={() => engine.step(-1)} icon="left" />
                <RoundBtn label="Next style" onClick={() => engine.step(1)} icon="right" />
              </div>
            </div>
          </div>
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        <Chip on={filter === 'all'} onClick={() => setFilter('all')}>
          All {styles.length}
        </Chip>
        <Chip on={filter === 'fav'} onClick={() => setFilter('fav')}>
          <span className="inline-flex items-center gap-1.5">
            <Icon name="heart" size={13} filled /> Favorites
          </span>
        </Chip>
        {vibes.map((v) => (
          <Chip key={v} on={filter === v} onClick={() => setFilter(v)}>
            {VIBE_LABEL[v]}
          </Chip>
        ))}
      </div>

      {styles.length === 0 && <p className="text-muted">The style engine did not load.</p>}
      {shown.length === 0 && styles.length > 0 && (
        <p className="rounded-2xl bg-white/5 p-4 text-[14px] text-muted">No styles here yet. Tap the heart on any style to add it to your favorites.</p>
      )}

      {visuals && visualsSection}
      {lyricShown.length > 0 && (
        <section className="flex flex-col gap-3">
          {beatShown.length > 0 && <h3 className="font-display text-[20px] leading-none font-black tracking-[-0.02em] italic">{visuals ? 'Lyric styles' : 'Lyrics'}</h3>}
          {visuals && <p className="-mt-1 text-[12.5px] text-muted">Picking one of these switches back to lyrics.</p>}
          {grid(lyricShown)}
        </section>
      )}
      {!visuals && visualsSection}

      <Section
        title="Auto-cycle"
        hint={visuals ? 'Let Lyricverse change the visuals for you.' : 'Let Lyricverse change the style for you.'}
        aside={<Toggle bare label="Auto-cycle" checked={autoCycle.enabled} onChange={(v) => updateSettings({ autoCycle: { enabled: v } })} />}
      >
        <div className={`flex flex-col gap-4 transition-opacity ${autoCycle.enabled ? '' : 'pointer-events-none opacity-40'}`}>
          <Segmented
            label="When to change"
            value={autoCycle.mode}
            onChange={(v) => updateSettings({ autoCycle: { mode: v } })}
            options={[
              { value: 'song', label: 'Every song' },
              { value: 'interval', label: 'On a timer' },
            ]}
          />
          {autoCycle.mode === 'interval' && (
            <SliderField
              label="Change every"
              value={autoCycle.intervalSec}
              min={10}
              max={300}
              step={5}
              format={(v) => (v >= 60 ? `${Math.floor(v / 60)}m ${v % 60 ? `${v % 60}s` : ''}` : `${v}s`)}
              onChange={(v) => updateSettings({ autoCycle: { intervalSec: v } })}
            />
          )}
          <Toggle label="Favorites only" hint="Only pick styles you have hearted." checked={autoCycle.favoritesOnly} onChange={(v) => updateSettings({ autoCycle: { favoritesOnly: v } })} />
          <Toggle
            label="Match the mood"
            hint="Loud, fast songs (over 115 BPM) get hype styles. Slow ones get calm styles."
            checked={matchMood}
            onChange={(v) => updateSettings({ matchMood: v })}
          />
        </div>
      </Section>
    </div>
  );
}

function RoundBtn({ icon, label, onClick }: { icon: string; label: string; onClick: () => void }) {
  return (
    <button
      aria-label={label}
      title={label}
      onClick={onClick}
      className="grid h-10 w-10 place-items-center rounded-full border border-white/15 bg-black/40 text-ink backdrop-blur-md transition hover:scale-105 hover:bg-accent hover:text-navy"
    >
      <Icon name={icon} size={18} stroke={2.4} />
    </button>
  );
}

function StyleCard({
  info,
  index,
  active,
  fav,
  live,
  onHover,
  onPick,
  onFav,
}: {
  info: StyleInfo;
  index: number;
  active: boolean;
  fav: boolean;
  live: boolean;
  onHover: (h: boolean) => void;
  onPick: () => void;
  onFav: () => void;
}) {
  const [bg, fg, accent] = info.swatch;
  return (
    <div
      className="rise group relative"
      style={{ animationDelay: `${Math.min(index, 16) * 28}ms` }}
      onMouseEnter={() => onHover(true)}
      onMouseLeave={() => onHover(false)}
    >
      <button
        onClick={onPick}
        aria-pressed={active}
        className={`relative block w-full overflow-hidden rounded-[18px] text-left transition-all duration-300 ease-[cubic-bezier(.2,1.4,.4,1)] group-hover:-translate-y-0.5 ${
          active ? 'ring-2 ring-accent ring-offset-2 ring-offset-navy' : 'ring-1 ring-white/10 group-hover:ring-white/30'
        }`}
        style={{ background: bg, boxShadow: `0 18px 36px -18px ${accent}66` }}
      >
        <div className="relative aspect-[16/10]">
          {/* Swatch scene: an abstract poster of the style's colors. */}
          <div className="absolute inset-0" style={{ background: `radial-gradient(90% 110% at 100% 0%, ${accent}66, transparent 62%), radial-gradient(60% 70% at 0% 100%, ${fg}22, transparent 70%)` }} />
          <div
            className="absolute top-1/2 right-3 -translate-y-1/2 font-display text-[64px] leading-none font-black tracking-[-0.06em] italic transition-transform duration-500 group-hover:scale-110 group-hover:-rotate-3"
            style={{ color: accent, textShadow: `0 8px 30px ${accent}55` }}
          >
            Aa
          </div>
          <div className="absolute top-3 left-3.5 flex gap-1">
            {active && (
              <span className="flex items-center gap-1 rounded-full bg-navy px-2 py-0.5 text-[10px] font-extrabold tracking-wide text-accent ring-1 ring-accent">
                <Icon name="check" size={11} stroke={3.2} /> ON
              </span>
            )}
            {info.vibes.map((v) => (
              <span key={v} className="rounded-full px-2 py-0.5 text-[10px] font-bold tracking-wide uppercase" style={{ background: VIBE_COLOR[v], color: '#0f1a2b' }}>
                {VIBE_LABEL[v]}
              </span>
            ))}
          </div>
          <div className="absolute right-20 bottom-3 left-3.5 font-display text-[21px] leading-[1.02] font-extrabold tracking-[-0.02em]" style={{ color: fg }}>
            {info.name}
          </div>
          {live && (
            <div className="absolute inset-0 animate-[lv-fade_.3s_ease-out]">
              <LivePreview styleId={info.id} />
            </div>
          )}
        </div>
      </button>
      <button
        onClick={onFav}
        aria-label={fav ? `Remove ${info.name} from favorites` : `Add ${info.name} to favorites`}
        aria-pressed={fav}
        className={`absolute top-2 right-2 z-10 grid h-8 w-8 place-items-center rounded-full backdrop-blur-md transition-all duration-300 ease-[cubic-bezier(.2,1.6,.4,1)] hover:scale-110 ${
          fav ? 'bg-accent text-white' : 'bg-black/35 text-white/80 opacity-70 group-hover:opacity-100'
        }`}
      >
        <Icon name="heart" size={15} filled={fav} stroke={2.2} />
      </button>
      <p className="mt-1.5 line-clamp-1 px-1 text-[12px] text-muted">{info.description}</p>
    </div>
  );
}
