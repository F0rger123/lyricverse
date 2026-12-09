import { memo, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { LibItem, LibRequest } from '@lyricverse/shared';
import { getState, link, playUri, queueAdd, setState, showToast, useApp, type LibSection } from '../lib/store';
import { haptic } from '../lib/haptics';
import { invalidate, openSection, popPage, pushPage, setQuery, useLibrary } from '../lib/library';
import { fmtTime } from '../lib/util';
import { TopBar } from '../components/Chrome';
import { IconBack, IconClose, IconPlay, IconQueue, IconSearch } from '../components/icons';

const SECTIONS: { id: Exclude<LibSection, 'search'>; label: string }[] = [
  { id: 'home', label: 'Home' },
  { id: 'playlists', label: 'Playlists' },
  { id: 'liked', label: 'Liked' },
  { id: 'recent', label: 'Recent' },
  { id: 'queue', label: 'Queue' },
];

/* ---------------- cover art ---------------- */
function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}
function initials(name: string): string {
  const w = name.replace(/[^\p{L}\p{N}\s]/gu, '').split(/\s+/).filter(Boolean);
  return (w.slice(0, 2).map((x) => x[0]).join('') || '♪').toUpperCase();
}

export const Cover = memo(function Cover({ url, name, size, round, className = '' }: { url: string | null; name: string; size: number; round?: boolean; className?: string }) {
  const [failed, setFailed] = useState(false);
  const h = hash(name);
  const style = { width: size, height: size, ['--r' as string]: round ? '50%' : `${Math.max(8, Math.round(size * 0.14))}px` };
  if (url && !failed)
    return (
      <span className={`cover-art ${className}`} style={style}>
        <img src={url} alt="" width={size} height={size} loading="lazy" decoding="async" onError={() => setFailed(true)} />
      </span>
    );
  return (
    <span className={`cover-art gen g${h % 6} ${className}`} style={{ ...style, ['--rot' as string]: `${h % 360}deg`, fontSize: Math.max(12, size * 0.36) }} aria-hidden>
      <span className="ini">{initials(name)}</span>
    </span>
  );
});

/* ---------------- skeletons / states ---------------- */
function SkRows({ n = 7 }: { n?: number }) {
  return (
    <div className="trk-list" aria-busy="true" aria-label="Loading">
      {Array.from({ length: n }, (_, i) => (
        <div className="trk sk-row" key={i} style={{ animationDelay: `${i * 60}ms` }}>
          <span className="sk" style={{ width: 48, height: 48, borderRadius: 10 }} />
          <span style={{ flex: 1, display: 'grid', gap: 7 }}>
            <span className="sk" style={{ height: 13, width: `${55 + ((i * 17) % 35)}%` }} />
            <span className="sk" style={{ height: 10, width: `${30 + ((i * 23) % 30)}%` }} />
          </span>
        </div>
      ))}
    </div>
  );
}
function SkGrid({ n = 6 }: { n?: number }) {
  return (
    <div className="cover-grid" aria-busy="true" aria-label="Loading">
      {Array.from({ length: n }, (_, i) => (
        <div key={i}>
          <span className="sk" style={{ display: 'block', aspectRatio: '1', borderRadius: 18 }} />
          <span className="sk" style={{ display: 'block', height: 12, width: '70%', marginTop: 10 }} />
        </div>
      ))}
    </div>
  );
}

function Empty({ title, sub, children }: { title: ReactNode; sub: string; children?: ReactNode }) {
  return (
    <div className="lib-empty">
      <div className="lib-empty-mark" aria-hidden>
        <i />
        <i />
        <i />
      </div>
      <h3 className="h2">{title}</h3>
      <p className="fine">{sub}</p>
      {children}
    </div>
  );
}

function ErrorState({ msg, retry }: { msg: string; retry(): void }) {
  return (
    <Empty title={<>Couldn't <em>load</em> that</>} sub={msg}>
      <button
        type="button"
        className="btn small"
        style={{ marginTop: 14 }}
        onClick={() => {
          haptic.medium();
          retry();
        }}
      >
        Try again
      </button>
    </Empty>
  );
}

/* ---------------- track row: tap plays, long-press or swipe left queues ---------------- */
const SWIPE_AT = 76;

function addToQueue(t: LibItem) {
  haptic.success();
  queueAdd(t.uri);
  invalidate('queue');
  showToast(`Added “${t.name}” to the queue`, 'good');
}

const TrackRow = memo(function TrackRow({ t, contextUri, index, playing }: { t: LibItem; contextUri?: string; index?: number; playing: boolean }) {
  const [dx, setDx] = useState(0);
  const [held, setHeld] = useState(false);
  const g = useRef<{ x: number; y: number; id: number; lock: 'h' | 'v' | null; done: boolean; armed: boolean; timer: ReturnType<typeof setTimeout> | null } | null>(null);

  const end = () => {
    const s = g.current;
    if (s?.timer) clearTimeout(s.timer);
    g.current = null;
    setDx(0);
    setHeld(false);
  };

  return (
    <div className={`trk-wrap ${dx < -8 ? 'swiping' : ''}`}>
      <div className={`trk-lane ${dx <= -SWIPE_AT ? 'armed' : ''}`} aria-hidden>
        <IconQueue size={20} />
        <span>Queue</span>
      </div>
      <div
        className={`trk ${playing ? 'now' : ''} ${held ? 'held' : ''} ${dx ? 'dragging' : ''}`}
        role="button"
        tabIndex={0}
        aria-label={`Play ${t.name} by ${t.sub}. Long press to add to queue.`}
        style={{ transform: dx ? `translateX(${dx}px)` : undefined }}
        onContextMenu={(e) => e.preventDefault()}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            haptic.medium();
            playUri(t.uri, contextUri);
          } else if (e.key === 'q') addToQueue(t);
        }}
        onPointerDown={(e) => {
          if (e.button !== 0) return;
          const st = { x: e.clientX, y: e.clientY, id: e.pointerId, lock: null as 'h' | 'v' | null, done: false, armed: false, timer: null as ReturnType<typeof setTimeout> | null };
          st.timer = setTimeout(() => {
            if (g.current !== st || st.lock) return;
            st.done = true;
            setHeld(true);
            addToQueue(t);
            setTimeout(() => setHeld(false), 380);
          }, 480);
          g.current = st;
        }}
        onPointerMove={(e) => {
          const st = g.current;
          if (!st || st.id !== e.pointerId || st.done) return;
          const ddx = e.clientX - st.x;
          const ddy = e.clientY - st.y;
          if (!st.lock && (Math.abs(ddx) > 9 || Math.abs(ddy) > 9)) {
            st.lock = Math.abs(ddx) > Math.abs(ddy) * 1.2 && ddx < 0 ? 'h' : 'v';
            if (st.timer) clearTimeout(st.timer);
            if (st.lock === 'h') (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
          }
          if (st.lock === 'h') {
            const v = Math.min(0, ddx);
            const d = v < -SWIPE_AT ? -SWIPE_AT + (v + SWIPE_AT) * 0.35 : v;
            if ((d <= -SWIPE_AT) !== st.armed) {
              st.armed = d <= -SWIPE_AT;
              haptic.tick();
            }
            setDx(d);
          }
        }}
        onPointerUp={() => {
          const st = g.current;
          if (!st) return;
          if (st.lock === 'h' && st.armed) addToQueue(t);
          else if (!st.lock && !st.done) {
            haptic.medium();
            playUri(t.uri, contextUri);
          }
          end();
        }}
        onPointerCancel={end}
      >
        {index !== undefined ? (
          <span className="trk-n tnum">{playing ? <Eq /> : index + 1}</span>
        ) : (
          <span className="trk-art">
            <Cover url={t.imageUrl} name={t.name} size={48} />
            {playing && (
              <span className="trk-eq">
                <Eq />
              </span>
            )}
          </span>
        )}
        <span className="trk-txt">
          <b>{t.name}</b>
          <small>{t.kind === 'track' ? t.sub : `${t.kind[0].toUpperCase()}${t.kind.slice(1)} · ${t.sub}`}</small>
        </span>
        {t.durationMs ? <span className="trk-dur tnum">{fmtTime(t.durationMs)}</span> : null}
      </div>
    </div>
  );
});

function Eq() {
  return (
    <span className="eq" aria-label="Playing now">
      <i />
      <i />
      <i />
    </span>
  );
}

/** Is this the song the PC is playing? (Now playing has no Spotify id, so match by name.) */
function useNowKey(): string {
  const np = useApp().nowPlaying;
  return np ? np.title.trim().toLowerCase() : '';
}

/* ---------------- collection tile ---------------- */
function Tile({ item, size, onOpen }: { item: LibItem; size?: number; onOpen(): void }) {
  return (
    <button
      type="button"
      className="ctile"
      style={size ? { width: size } : undefined}
      onClick={() => {
        haptic.light();
        onOpen();
      }}
    >
      <Cover url={item.imageUrl} name={item.name} size={size ?? 168} className="fluid" round={item.kind === 'artist'} />
      <b>{item.name}</b>
      <small>{item.sub}</small>
    </button>
  );
}

function openItem(item: LibItem) {
  if (item.kind === 'playlist' || item.kind === 'album') pushPage({ kind: item.kind, id: item.id, name: item.name, sub: item.sub, imageUrl: item.imageUrl });
  else if (item.kind === 'track') playUri(item.uri);
  else showToast('Artists can be played from the Spotify app on your PC.', 'info');
}

/* ---------------- infinite scroll sentinel ---------------- */
function MoreSentinel({ onMore, busy, done }: { onMore(): void; busy: boolean; done: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const fn = useRef(onMore);
  fn.current = onMore;
  useEffect(() => {
    const el = ref.current;
    if (!el || done || typeof IntersectionObserver === 'undefined') return;
    const io = new IntersectionObserver((es) => es.some((x) => x.isIntersecting) && fn.current(), { root: el.closest('.screen'), rootMargin: '600px 0px' });
    io.observe(el);
    return () => io.disconnect();
  }, [done]);
  if (done) return null;
  return <div ref={ref}>{busy && <SkRows n={3} />}</div>;
}

/* ---------------- views ---------------- */
function TrackList({ req, numbered, emptyTitle, emptySub }: { req: LibRequest; numbered?: boolean; emptyTitle: ReactNode; emptySub: string }) {
  const r = useLibrary(req);
  const now = useNowKey();
  if (r.loading && !r.result) return <SkRows />;
  if (r.error && !r.result) return <ErrorState msg={r.error} retry={r.retry} />;
  const items = r.result?.items ?? [];
  if (!items.length) return <Empty title={emptyTitle} sub={emptySub} />;
  return (
    <>
      <div className="trk-list">
        {items.map((t, i) =>
          t.kind === 'track' ? (
            <TrackRow key={`${t.uri}-${i}`} t={t} index={numbered ? i : undefined} contextUri={r.result?.contextUri} playing={!!now && t.name.trim().toLowerCase() === now} />
          ) : (
            <CollectionRow key={`${t.uri}-${i}`} item={t} />
          ),
        )}
      </div>
      <MoreSentinel onMore={r.more} busy={r.loadingMore} done={r.result?.next == null} />
    </>
  );
}

function CollectionRow({ item }: { item: LibItem }) {
  return (
    <button
      type="button"
      className="trk"
      onClick={() => {
        haptic.light();
        openItem(item);
      }}
    >
      <span className="trk-art">
        <Cover url={item.imageUrl} name={item.name} size={48} round={item.kind === 'artist'} />
      </span>
      <span className="trk-txt">
        <b>{item.name}</b>
        <small>
          {item.kind[0].toUpperCase() + item.kind.slice(1)} · {item.sub}
        </small>
      </span>
      <span className="trk-dur" aria-hidden>
        ›
      </span>
    </button>
  );
}

function HomeView() {
  const r = useLibrary({ kind: 'home' });
  const now = useNowKey();
  if (r.loading && !r.result)
    return (
      <>
        <div className="shelf">
          {Array.from({ length: 3 }, (_, i) => (
            <span key={i} className="sk" style={{ width: 150, height: 150, borderRadius: 20, flex: 'none' }} />
          ))}
        </div>
        <SkRows n={4} />
      </>
    );
  if (r.error && !r.result) return <ErrorState msg={r.error} retry={r.retry} />;
  const items = r.result?.items ?? [];
  const cols = items.filter((i) => i.kind !== 'track');
  const tracks = items.filter((i) => i.kind === 'track');
  if (!items.length) return <Empty title={<>A quiet <em>start</em></>} sub="Play a few songs in Spotify and your mixes show up here." />;
  return (
    <>
      {cols.length > 0 && (
        <>
          <h3 className="lib-h">
            Jump back <em>in</em>
          </h3>
          <div className="shelf">
            {cols.map((c) => (
              <Tile key={c.uri} item={c} size={150} onOpen={() => openItem(c)} />
            ))}
          </div>
        </>
      )}
      {tracks.length > 0 && (
        <>
          <h3 className="lib-h">
            Played <em>lately</em>
          </h3>
          <div className="trk-list">
            {tracks.map((t, i) => (
              <TrackRow key={`${t.uri}-${i}`} t={t} playing={!!now && t.name.trim().toLowerCase() === now} />
            ))}
          </div>
        </>
      )}
    </>
  );
}

function PlaylistsView() {
  const r = useLibrary({ kind: 'playlists' });
  if (r.loading && !r.result) return <SkGrid />;
  if (r.error && !r.result) return <ErrorState msg={r.error} retry={r.retry} />;
  const items = r.result?.items ?? [];
  if (!items.length) return <Empty title={<>No playlists <em>yet</em></>} sub="Playlists you make or follow in Spotify show up here." />;
  return (
    <>
      <div className="cover-grid">
        {items.map((p) => (
          <Tile key={p.uri} item={p} onOpen={() => openItem(p)} />
        ))}
      </div>
      <MoreSentinel onMore={r.more} busy={r.loadingMore} done={r.result?.next == null} />
    </>
  );
}

function SearchView({ q }: { q: string }) {
  const [deb, setDeb] = useState(q);
  useEffect(() => {
    const t = setTimeout(() => setDeb(q.trim()), 320);
    return () => clearTimeout(t);
  }, [q]);
  if (!deb) return <Empty title={<>Find <em>anything</em></>} sub="Songs, albums and playlists. Tap a song to play it on your PC." />;
  return <TrackList key={deb} req={{ kind: 'search', q: deb }} emptyTitle={<>No <em>matches</em></>} emptySub={`Nothing for “${deb}”. Try fewer words.`} />;
}

/* ---------------- playlist / album page with edge-swipe back ---------------- */
function PageView() {
  const { lib } = useApp();
  const page = lib.stack[lib.stack.length - 1];
  const req: LibRequest = page.kind === 'album' ? { kind: 'album', id: page.id } : { kind: 'playlist', id: page.id };
  const r = useLibrary(req);
  const [dx, setDx] = useState(0);
  const g = useRef<{ x: number; id: number } | null>(null);
  const contextUri = r.result?.contextUri ?? `spotify:${page.kind}:${page.id}`;

  return (
    <div
      className={`lib-page ${dx ? 'dragging' : ''}`}
      style={{ transform: dx ? `translateX(${dx}px)` : undefined, opacity: dx ? 1 - dx / 600 : undefined }}
      onPointerDown={(e) => {
        const left = (e.currentTarget as HTMLElement).getBoundingClientRect().left;
        if (e.clientX - left < 28) g.current = { x: e.clientX, id: e.pointerId };
      }}
      onPointerMove={(e) => {
        const st = g.current;
        if (!st || st.id !== e.pointerId) return;
        const d = Math.max(0, e.clientX - st.x);
        if (d > 10 && !dx) (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
        setDx(d);
      }}
      onPointerUp={() => {
        if (g.current && dx > 90) {
          haptic.light();
          popPage();
        }
        g.current = null;
        setDx(0);
      }}
      onPointerCancel={() => {
        g.current = null;
        setDx(0);
      }}
    >
      <div className="lib-hero">
        {page.imageUrl && <img className="lib-hero-bg" src={page.imageUrl} alt="" aria-hidden />}
        <button
          type="button"
          className="icon-btn lib-back"
          aria-label="Back"
          onClick={() => {
            haptic.light();
            popPage();
          }}
        >
          <IconBack size={20} />
        </button>
        <Cover url={page.imageUrl} name={page.name} size={172} className="hero-cover" />
        <div className="label" style={{ marginTop: 16 }}>
          {page.kind}
        </div>
        <h1 className="lib-title">{page.name}</h1>
        <p className="fine">{page.sub}</p>
        <div className="lib-actions">
          <button
            type="button"
            className="btn"
            onClick={() => {
              haptic.heavy();
              const first = r.result?.items.find((i) => i.kind === 'track');
              if (first) playUri(first.uri, contextUri);
              else playUri(contextUri);
            }}
          >
            <IconPlay size={22} /> Play
          </button>
        </div>
      </div>
      <TrackList req={req} numbered={page.kind === 'album'} emptyTitle={<>Nothing <em>here</em></>} emptySub="This one has no songs yet." />
    </div>
  );
}

/* ---------------- gates ---------------- */
function NotLinked() {
  const s = useApp();
  if (!s.demo && s.status !== 'connected') {
    return (
      <div className="lib-gate card">
        <Rings />
        <h2 className="h2" style={{ fontSize: 26 }}>
          Connect to your <em>PC</em> first
        </h2>
        <p className="fine">Your Spotify library comes from the Lyricverse app on your PC.</p>
        <button
          type="button"
          className="btn block"
          onClick={() => {
            haptic.medium();
            const pc = getState().pc;
            if (pc && s.status !== 'bad-pin') void link.connect(pc).catch(() => undefined);
            else setState({ phase: 'pair' });
          }}
        >
          {s.pc && s.status !== 'bad-pin' ? 'Reconnect' : 'Pair my PC'}
        </button>
      </div>
    );
  }
  const sp = s.spotify;
  const configured = !!sp?.configured;
  return (
    <div className="lib-gate card">
      <Rings />
      <div className="label">Spotify</div>
      <h2 className="h2" style={{ fontSize: 27 }}>
        Connect <em>Spotify</em> on your PC
      </h2>
      <p className="fine">One time, on the PC. Then your playlists, liked songs and queue show up right here.</p>
      <ol className="steps" style={{ textAlign: 'left', marginTop: 6 }}>
        <li>
          <span>
            On your PC open <b>Lyricverse</b>, then <b>Settings › Spotify</b>.
          </span>
        </li>
        <li>
          <span>{configured ? <>Tap <b>Connect</b> and sign in to Spotify.</> : <>Follow the short setup there, then tap <b>Connect</b>.</>}</span>
        </li>
        <li>
          <span>Come back here. It updates by itself.</span>
        </li>
      </ol>
      <p className="fine gate-note">Play, pause and skip on the Remote tab already work without this.</p>
    </div>
  );
}

function Rings() {
  return (
    <div className="rings" aria-hidden>
      <i />
      <i />
      <i />
      <span>
        <IconPlay size={26} style={{ marginLeft: 3 }} />
      </span>
    </div>
  );
}

/* ---------------- screen ---------------- */
export function LibraryScreen() {
  const s = useApp();
  const { lib } = s;
  const sp = s.spotify;
  const ready = (s.demo || s.status === 'connected') && !!sp?.connected;
  const [q, setQ] = useState(lib.q);
  const inputRef = useRef<HTMLInputElement>(null);

  // Scroll to the top when moving between pages.
  const depth = lib.stack.length;
  useEffect(() => {
    document.querySelector('.screen')?.scrollTo({ top: 0 });
  }, [depth, lib.section]);

  const sectionView = useMemo(() => {
    switch (lib.section) {
      case 'home':
        return <HomeView />;
      case 'playlists':
        return <PlaylistsView />;
      case 'liked':
        return <TrackList req={{ kind: 'liked' }} emptyTitle={<>No liked <em>songs</em></>} emptySub="Tap the heart on the Remote tab to save what's playing." />;
      case 'recent':
        return <TrackList req={{ kind: 'recent' }} emptyTitle={<>Nothing <em>recent</em></>} emptySub="Songs you play in Spotify show up here." />;
      case 'queue':
        invalidate('queue');
        return <TrackList key={`queue-${s.nowPlaying?.title ?? ''}`} req={{ kind: 'queue' }} emptyTitle={<>Queue is <em>empty</em></>} emptySub="Long-press a song, or swipe it left, to add it here." />;
      case 'search':
        return <SearchView q={lib.q} />;
    }
  }, [lib.section, lib.q, s.nowPlaying?.title]);

  if (!ready)
    return (
      <div className="stack">
        <TopBar />
        <div>
          <div className="label">Your music</div>
          <h1 className="h1">
            The <em>library</em>
          </h1>
        </div>
        <NotLinked />
      </div>
    );

  if (depth)
    return (
      <div className="stack">
        <PageView key={`${lib.stack[depth - 1].kind}:${lib.stack[depth - 1].id}`} />
      </div>
    );

  return (
    <div className="stack">
      <TopBar />
      <div>
        <div className="label">{sp?.user ? `Spotify · ${sp.user}` : 'Spotify'}</div>
        <h1 className="h1">
          Your <em>library</em>
        </h1>
      </div>

      <label className={`search ${lib.section === 'search' ? 'on' : ''}`}>
        <IconSearch size={20} />
        <input
          ref={inputRef}
          type="search"
          enterKeyHint="search"
          placeholder="Songs, albums, playlists"
          value={q}
          autoComplete="off"
          spellCheck={false}
          onChange={(e) => {
            setQ(e.target.value);
            setQuery(e.target.value);
          }}
          onFocus={() => lib.section !== 'search' && setQuery(q)}
          onKeyDown={(e) => e.key === 'Enter' && inputRef.current?.blur()}
        />
        {lib.section === 'search' && (
          <button
            type="button"
            aria-label="Close search"
            className="search-x"
            onClick={() => {
              haptic.light();
              setQ('');
              openSection('home');
            }}
          >
            <IconClose size={18} />
          </button>
        )}
      </label>

      {lib.section !== 'search' && (
        <div className="chips lib-chips" role="tablist" aria-label="Library sections">
          {SECTIONS.map((x) => (
            <button
              key={x.id}
              type="button"
              role="tab"
              aria-selected={x.id === lib.section}
              className={`chip ${x.id === lib.section ? 'on' : ''}`}
              onClick={() => {
                if (x.id === lib.section) return;
                haptic.tick();
                openSection(x.id);
              }}
            >
              {x.label}
            </button>
          ))}
        </div>
      )}

      {sp && !sp.premium && (
        <div className="msg info premium-note">Browsing works on any account. Playing a chosen song from here needs Spotify Premium.</div>
      )}

      <div key={lib.section} className="lib-body">
        {sectionView}
      </div>
    </div>
  );
}
