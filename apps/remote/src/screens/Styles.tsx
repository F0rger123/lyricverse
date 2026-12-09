import { useMemo, useState } from 'react';
import type { StyleInfo, Vibe } from '@lyricverse/shared';
import { patchSettings, setStyle, useApp } from '../lib/store';
import { haptic } from '../lib/haptics';
import { TopBar } from '../components/Chrome';
import { StylePreview } from '../components/StylePreview';
import { Chips, OptRow, Seg, Slider } from '../components/ui';
import { IconHeart } from '../components/icons';
import { isBeatStyle, setVisualsOnly } from '../lib/modes';
import { FlashRow } from './Remote';

type Filter = 'all' | 'fav' | Vibe;

function StyleTile({ info, current, fav, text }: { info: StyleInfo; current: boolean; fav: boolean; text: string }) {
  const [pop, setPop] = useState(false);
  const s = useApp();
  return (
    <div className={`tile ${current ? 'cur' : ''}`}>
      <button
        type="button"
        style={{ display: 'block', width: '100%' }}
        aria-label={`Use ${info.name}`}
        aria-pressed={current}
        onClick={() => {
          if (current) return haptic.light();
          haptic.heavy();
          setStyle(info.id);
        }}
      >
        <StylePreview styleId={info.id} text={text} swatch={info.swatch} name={info.name} />
        {current && <span className="now-badge">On screen</span>}
      </button>
      <div className="meta">
        <div style={{ minWidth: 0 }}>
          <b>{info.name}</b>
          <small>{info.vibes.includes('none') ? ['visuals', ...info.vibes.filter((v) => v !== 'none')].join(' · ') : info.vibes.join(' · ')}</small>
        </div>
        <button
          type="button"
          className={`heart ${fav ? 'on' : ''} ${pop ? 'pop' : ''}`}
          aria-label={fav ? `Remove ${info.name} from favorites` : `Add ${info.name} to favorites`}
          aria-pressed={fav}
          onClick={() => {
            const favs = s.settings.favorites;
            if (fav) {
              haptic.light();
              patchSettings({ favorites: favs.filter((f) => f !== info.id) });
            } else {
              haptic.success();
              setPop(true);
              setTimeout(() => setPop(false), 460);
              patchSettings({ favorites: [...favs, info.id] });
            }
          }}
        >
          <IconHeart filled={fav} />
        </button>
      </div>
    </div>
  );
}

export function StylesScreen() {
  const s = useApp();
  const [filter, setFilter] = useState<Filter>('all');
  const st = s.settings;
  const favs = st.favorites;
  const list = s.styles;

  const counts = useMemo(() => {
    const c = { all: list.length, fav: 0, hype: 0, chill: 0, paper: 0, none: 0 };
    for (const x of list) {
      if (favs.includes(x.id)) c.fav++;
      for (const v of x.vibes) c[v]++;
    }
    return c;
  }, [list, favs]);

  const shown = list.filter((x) => (filter === 'all' ? true : filter === 'fav' ? favs.includes(x.id) : x.vibes.includes(filter)));
  const text = s.lyric.line || (s.demo ? 'Demo' : 'Lyricverse');
  const visuals = st.visualsOnly;
  const isCurrent = (x: StyleInfo) => (visuals ? x.id === st.noLyricsStyle : x.id === st.styleId);
  const beatShown = shown.filter(isBeatStyle);
  const lyricShown = shown.filter((x) => !isBeatStyle(x));
  const grid = (items: StyleInfo[]) => (
    <div className="style-grid">
      {items.map((x) => (
        <StyleTile key={x.id} info={x} current={isCurrent(x)} fav={favs.includes(x.id)} text={visuals || isBeatStyle(x) ? x.name : text} />
      ))}
    </div>
  );
  const visualsBlock = beatShown.length > 0 && (
    <>
      <div className="vis-head">
        <div>
          <div className="label">{beatShown.length} scenes · no words</div>
          <h2 className="h2">
            <em>Visuals</em>
          </h2>
        </div>
      </div>
      <section className="card" style={{ paddingTop: 6, paddingBottom: 6 }}>
        <OptRow
          title="Pick visuals by mood"
          sub={st.noLyricsStyle === 'auto' ? 'A new scene for each song that fits its energy.' : 'Off: the scene you picked stays for every song.'}
          on={st.noLyricsStyle === 'auto'}
          onChange={(v) => patchSettings({ noLyricsStyle: v ? 'auto' : beatShown[0].id })}
        />
      </section>
      {grid(beatShown)}
    </>
  );
  const lyricBlock = lyricShown.length > 0 && (
    <>
      {beatShown.length > 0 && (
        <div className="vis-head">
          <div>
            <div className="label">{visuals ? 'Tap one to show lyrics again' : `${lyricShown.length} styles`}</div>
            <h2 className="h2">
              Lyric <em>styles</em>
            </h2>
          </div>
        </div>
      )}
      {grid(lyricShown)}
    </>
  );

  return (
    <div className="stack">
      <TopBar />
      <div>
        <div className="label">{list.length} styles</div>
        <h1 className="h1">
          Pick a <em>look</em>
        </h1>
      </div>
      <section className="card stack" style={{ gap: 4 }}>
        <Seg<'lyrics' | 'visuals'>
          label="Show lyrics or visuals only"
          value={visuals ? 'visuals' : 'lyrics'}
          onChange={(v) => setVisualsOnly(v === 'visuals')}
          options={[
            { id: 'lyrics', label: 'Show lyrics' },
            { id: 'visuals', label: 'Visuals only' },
          ]}
        />
        {visuals && <FlashRow />}
      </section>
      <Chips<Filter>
        label="Filter styles"
        value={filter}
        onChange={setFilter}
        options={[
          { id: 'all', label: 'All', count: counts.all },
          { id: 'fav', label: 'Favorites', count: counts.fav },
          { id: 'hype', label: 'Hype', count: counts.hype },
          { id: 'chill', label: 'Chill', count: counts.chill },
          { id: 'paper', label: 'Paper', count: counts.paper },
          { id: 'none', label: 'Visuals', count: counts.none },
        ]}
      />
      <section className="card" style={{ paddingTop: 6, paddingBottom: 6 }}>
        <OptRow title="Match the song's mood" sub="Loud, fast songs get hype styles. Slow songs get calm ones." on={st.matchMood} onChange={(v) => patchSettings({ matchMood: v })} />
        <OptRow
          title="Change style by itself"
          sub={st.autoCycle.favoritesOnly ? 'Picks from your favorites.' : 'Picks from every style.'}
          on={st.autoCycle.enabled}
          onChange={(v) => patchSettings({ autoCycle: { enabled: v } })}
        />
        {st.autoCycle.enabled && (
          <div style={{ padding: '4px 0 10px', display: 'grid', gap: 10 }}>
            <Seg<'song' | 'interval'>
              label="When to change"
              value={st.autoCycle.mode}
              onChange={(v) => patchSettings({ autoCycle: { mode: v } })}
              options={[
                { id: 'song', label: 'Every song' },
                { id: 'interval', label: 'On a timer' },
              ]}
            />
            {st.autoCycle.mode === 'interval' && (
              <Slider
                name="Every"
                value={st.autoCycle.intervalSec}
                min={10}
                max={300}
                step={5}
                ticks={58}
                format={(v) => (v >= 60 ? `${Math.floor(v / 60)}m ${String(v % 60).padStart(2, '0')}s` : `${v}s`)}
                onChange={(v) => patchSettings({ autoCycle: { intervalSec: v } })}
              />
            )}
            <OptRow title="Favorites only" on={st.autoCycle.favoritesOnly} onChange={(v) => patchSettings({ autoCycle: { favoritesOnly: v } })} />
          </div>
        )}
      </section>
      {shown.length === 0 ? (
        <p className="lead" style={{ textAlign: 'center', padding: '30px 10px' }}>
          {filter === 'fav' ? 'Tap the heart on any style to add it here.' : 'No styles here yet.'}
        </p>
      ) : visuals ? (
        <>
          {visualsBlock}
          {lyricBlock}
        </>
      ) : (
        <>
          {lyricBlock}
          {visualsBlock}
        </>
      )}
    </div>
  );
}
