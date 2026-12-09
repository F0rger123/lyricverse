import { useCallback, useEffect, useRef, useState, type MouseEvent as RMouseEvent } from 'react';
import type { LibItem, LibRequest, LibResult } from '@lyricverse/shared';
import { api, errText } from '../lib/backend';
import { spotifyNeedsReconnect } from '../lib/engine';
import { connectSpotify } from './panel/SpotifyTab';
import { openPanel, setLibrary, toast, useApp } from '../lib/store';
import { fmtTime, media } from './Transport';
import { Button, Icon } from './ui';

type Tab = 'home' | 'playlists' | 'liked' | 'recent' | 'queue' | 'search';
const TABS: { id: Tab; label: string; icon: string }[] = [
  { id: 'home', label: 'Home', icon: 'home' },
  { id: 'playlists', label: 'Playlists', icon: 'list' },
  { id: 'liked', label: 'Liked', icon: 'heart' },
  { id: 'recent', label: 'Recent', icon: 'clock' },
  { id: 'queue', label: 'Queue', icon: 'queue' },
  { id: 'search', label: 'Search', icon: 'search' },
];

const devTab = import.meta.env.DEV ? (new URLSearchParams(location.search).get('libtab') as Tab | null) : null;
const devQuery = import.meta.env.DEV ? new URLSearchParams(location.search).get('libq') : null;
const devOpen = import.meta.env.DEV ? new URLSearchParams(location.search).get('libopen') : null;

function baseReq(tab: Tab, q: string): LibRequest | null {
  switch (tab) {
    case 'search':
      return q.trim() ? { kind: 'search', q: q.trim() } : null;
    default:
      return { kind: tab };
  }
}

function withOffset(req: LibRequest, offset: number): LibRequest {
  if (req.kind === 'playlists' || req.kind === 'liked' || req.kind === 'playlist') return { ...req, offset };
  return req;
}

const premiumMsg = (m: string) => /premium/i.test(m);

function playItem(it: LibItem, contextUri?: string) {
  api.spotifyPlay(it.uri, contextUri).then(
    () => toast({ title: it.kind === 'track' ? `Playing ${it.name}` : `Playing ${it.name}`, body: it.sub, tone: 'good', ttl: 2200 }),
    (e) => {
      const m = errText(e);
      toast({ title: premiumMsg(m) ? 'Needs Spotify Premium' : 'Could not start that', body: m, tone: 'warn', ttl: 6000 });
    },
  );
}

function queueItem(it: LibItem) {
  api.spotifyQueue(it.uri).then(
    () => toast({ title: 'Added to queue', body: it.name, tone: 'good', ttl: 2000 }),
    (e) => {
      const m = errText(e);
      toast({ title: premiumMsg(m) ? 'Needs Spotify Premium' : 'Could not add to queue', body: m, tone: 'warn', ttl: 6000 });
    },
  );
}

/** Spotify library drawer (left side). Key L or the Library button on the playback deck. */
export function Library() {
  const open = useApp((s) => s.library);
  const [mounted, setMounted] = useState(open);
  const [shown, setShown] = useState(false);

  useEffect(() => {
    if (open) {
      setMounted(true);
      const r = requestAnimationFrame(() => requestAnimationFrame(() => setShown(true)));
      return () => cancelAnimationFrame(r);
    }
    setShown(false);
    const t = setTimeout(() => setMounted(false), 450);
    return () => clearTimeout(t);
  }, [open]);

  if (!mounted) return null;
  return (
    <div className="chrome fixed inset-0 z-40">
      <div className={`absolute inset-0 bg-navy/45 transition-opacity duration-500 ${shown ? 'opacity-100' : 'opacity-0'}`} onClick={() => setLibrary(false)} />
      <aside
        role="dialog"
        aria-label="Spotify library"
        className={`absolute top-0 bottom-0 left-0 flex w-[min(900px,100vw)] flex-col overflow-hidden border-r border-line bg-navy/[0.97] shadow-[24px_0_60px_-20px_rgba(0,0,0,0.6)] backdrop-blur-xl transition-transform duration-[520ms] ease-[cubic-bezier(.22,1,.36,1)] ${
          shown ? 'translate-x-0' : '-translate-x-[104%]'
        }`}
      >
        <LibraryBody />
      </aside>
    </div>
  );
}

interface View {
  req: LibRequest;
  /** Shown while loading a pushed page. */
  title: string;
  imageUrl?: string | null;
  sub?: string;
  uri?: string;
}

function LibraryBody() {
  const sp = useApp((s) => s.spotify);
  const [tab, setTab] = useState<Tab>(devTab ?? 'home');
  const [q, setQ] = useState(devQuery ?? '');
  const [dq, setDq] = useState(devQuery ?? '');
  const [stack, setStack] = useState<View[]>([]);
  const searchRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const t = setTimeout(() => setDq(q), 350);
    return () => clearTimeout(t);
  }, [q]);

  useEffect(() => {
    if (tab === 'search') searchRef.current?.focus();
  }, [tab]);

  // Dev: ?libopen=<playlist id> opens that playlist straight away.
  useEffect(() => {
    if (devOpen) setStack([{ req: { kind: 'playlist', id: devOpen }, title: 'Playlist' }]);
  }, []);

  const pushItem = (it: LibItem) => {
    if (it.kind === 'playlist') setStack((s) => [...s, { req: { kind: 'playlist', id: it.id }, title: it.name, imageUrl: it.imageUrl, sub: it.sub, uri: it.uri }]);
    else if (it.kind === 'album') setStack((s) => [...s, { req: { kind: 'album', id: it.id }, title: it.name, imageUrl: it.imageUrl, sub: it.sub, uri: it.uri }]);
    else playItem(it);
  };

  const view = stack[stack.length - 1];
  const req = view ? view.req : baseReq(tab, dq);
  const ready = !!sp?.connected;

  return (
    <>
      <header className="flex items-end justify-between gap-4 px-8 pt-7 pb-4">
        <div>
          <h2 className="font-display text-[40px] leading-[0.95] font-black tracking-[-0.035em]">
            Library<span className="text-accent">.</span>
          </h2>
          <p className="mt-1.5 text-[14px] text-muted">
            {ready ? (
              <>
                Spotify{sp.user ? ` · ${sp.user}` : ''} {!sp.premium && <span className="text-warn">· Free account</span>}
              </>
            ) : (
              'Your Spotify playlists and songs.'
            )}
          </p>
        </div>
        <button
          aria-label="Close library"
          onClick={() => setLibrary(false)}
          className="grid h-11 w-11 flex-none place-items-center rounded-full border border-line bg-panel text-ink transition hover:bg-raised"
        >
          <Icon name="close" size={18} stroke={2.2} />
        </button>
      </header>

      {ready && (
        <nav className="flex items-center gap-1.5 px-8 pb-4" aria-label="Library sections">
          {TABS.map((t) => {
            const on = t.id === tab && !view;
            return (
              <button
                key={t.id}
                onClick={() => {
                  setStack([]);
                  setTab(t.id);
                }}
                aria-pressed={on}
                className={`flex items-center gap-1.5 rounded-full px-3.5 py-2 text-[13px] font-bold transition ${
                  on ? 'bg-ink text-navy' : t.id === tab ? 'bg-raised text-ink' : 'text-muted hover:bg-panel hover:text-ink'
                }`}
              >
                <Icon name={t.icon} size={15} stroke={2.1} />
                {t.label}
              </button>
            );
          })}
        </nav>
      )}

      {ready && tab === 'search' && !view && (
        <div className="px-8 pb-4">
          <label className="flex items-center gap-3 rounded-2xl border border-line bg-panel px-4 py-3 focus-within:border-sky">
            <Icon name="search" size={18} className="text-muted" />
            <input
              ref={searchRef}
              value={q}
              onChange={(e) => setQ(e.currentTarget.value)}
              placeholder="Songs, artists, albums or playlists"
              aria-label="Search Spotify"
              className="min-w-0 flex-1 bg-transparent text-[15px] text-ink placeholder:text-muted/70 focus:outline-none focus-visible:outline-none"
            />
            {q && (
              <button aria-label="Clear search" onClick={() => setQ('')} className="text-muted hover:text-ink">
                <Icon name="close" size={15} stroke={2.2} />
              </button>
            )}
          </label>
        </div>
      )}

      {ready && !sp.premium && (
        <div className="mx-8 mb-4 flex items-center gap-3 rounded-2xl border border-warn/25 bg-warn/10 px-4 py-3 text-[13px] text-ink/90">
          <Icon name="about" size={18} className="flex-none text-warn" />
          Browsing works on a free account. Starting a song or adding to the queue from here needs Spotify Premium (a Spotify rule).
        </div>
      )}

      <div className="thin-scroll min-h-0 flex-1 overflow-y-auto px-8 pb-8">
        {sp === null ? (
          <Empty icon="spotify" title="Spotify isn't available in this version" body="It turns on by itself after the next Lyricverse update." />
        ) : !sp.connected ? (
          <Empty
            icon={spotifyNeedsReconnect(sp) ? 'refresh' : 'spotify'}
            title={spotifyNeedsReconnect(sp) ? 'Spotify needs you to sign in again' : 'Connect Spotify'}
            body={
              spotifyNeedsReconnect(sp)
                ? 'Spotify sign-ins expire after about six months. Reconnect once and your library comes back.'
                : 'Sign in once in your browser and your playlists, liked songs and queue show up here.'
            }
            action={
              sp.configured ? (
                <Button onClick={() => void connectSpotify()}>{spotifyNeedsReconnect(sp) ? 'Reconnect Spotify' : 'Connect Spotify'}</Button>
              ) : (
                <Button onClick={() => openPanel('spotify')}>Set up Spotify</Button>
              )
            }
          />
        ) : req ? (
          <Page key={JSON.stringify(req)} req={req} view={view} onBack={() => setStack((s) => s.slice(0, -1))} onOpen={pushItem} />
        ) : (
          <Empty icon="search" title="Search Spotify" body="Type a song, artist, album or playlist." />
        )}
      </div>

      <MiniDeck />
    </>
  );
}

/** Loads one library page (with paging) and renders it. */
function Page({ req, view, onBack, onOpen }: { req: LibRequest; view?: View; onBack: () => void; onOpen: (it: LibItem) => void }) {
  const [res, setRes] = useState<LibResult | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [more, setMore] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const sentinel = useRef<HTMLDivElement>(null);
  const loadingMore = useRef(false);
  // The request object is rebuilt on every parent render; key effects on its content.
  const reqKey = JSON.stringify(req);
  const reqRef = useRef(req);
  reqRef.current = req;

  useEffect(() => {
    let alive = true;
    setRes(null);
    setErr(null);
    api.spotifyLib(reqRef.current).then(
      (r) => alive && setRes(r),
      (e) => alive && setErr(errText(e)),
    );
    return () => {
      alive = false;
    };
  }, [reqKey, attempt]);

  const loadMore = useCallback(() => {
    if (!res || res.next === null || loadingMore.current) return;
    loadingMore.current = true;
    setMore(true);
    api.spotifyLib(withOffset(reqRef.current, res.next)).then(
      (r) => {
        setRes((cur) => (cur ? { ...cur, items: [...cur.items, ...r.items], next: r.next } : r));
        loadingMore.current = false;
        setMore(false);
      },
      (e) => {
        loadingMore.current = false;
        setMore(false);
        toast({ title: 'Could not load more', body: errText(e), tone: 'warn' });
      },
    );
  }, [res]);

  useEffect(() => {
    const el = sentinel.current;
    if (!el) return;
    const io = new IntersectionObserver((es) => es.some((e) => e.isIntersecting) && loadMore(), { rootMargin: '600px' });
    io.observe(el);
    return () => io.disconnect();
  }, [loadMore]);

  const ctx = res?.contextUri ?? view?.uri;
  const tracks = res?.items.filter((i) => i.kind === 'track') ?? [];
  const cards = res?.items.filter((i) => i.kind !== 'track') ?? [];
  const numbered = req.kind === 'playlist' || req.kind === 'album' || req.kind === 'queue';

  return (
    <div>
      {view && (
        <div className="mb-6 flex items-end gap-5">
          <div className="h-[132px] w-[132px] flex-none overflow-hidden rounded-[16px] bg-panel shadow-[0_14px_34px_-16px_rgba(0,0,0,0.8)]">
            {(view.imageUrl ?? res?.items[0]?.imageUrl) && <img src={view.imageUrl ?? res?.items[0]?.imageUrl ?? ''} alt="" className="h-full w-full object-cover" />}
          </div>
          <div className="min-w-0 flex-1 pb-1">
            <button onClick={onBack} className="mb-2 flex items-center gap-1.5 text-[12.5px] font-bold text-sky hover:underline">
              <Icon name="back" size={14} stroke={2.2} /> Back
            </button>
            <div className="text-[11px] font-bold tracking-[0.18em] text-muted uppercase">{req.kind === 'album' ? 'Album' : 'Playlist'}</div>
            <h3 className="truncate font-display text-[34px] leading-[1.02] font-black tracking-[-0.025em]">{res?.title ?? view.title}</h3>
            {view.sub && <div className="mt-1 text-[13.5px] text-muted">{view.sub}</div>}
          </div>
          {ctx && (
            <Button onClick={() => playItem({ uri: ctx, kind: req.kind === 'album' ? 'album' : 'playlist', id: '', name: res?.title ?? view.title, sub: view.sub ?? '', imageUrl: null })}>
              <Icon name="play" size={15} filled stroke={1} /> Play
            </Button>
          )}
        </div>
      )}

      {err ? (
        <Empty
          icon={/offline|reach|network|internet|connect/i.test(err) ? 'wifi' : 'about'}
          title={/offline|reach|network|internet/i.test(err) ? "Can't reach Spotify" : 'Something went wrong'}
          body={err}
          action={
            <Button variant="soft" onClick={() => setAttempt((a) => a + 1)}>
              <Icon name="refresh" size={14} stroke={2.2} /> Try again
            </Button>
          }
        />
      ) : !res ? (
        <Skeleton grid={req.kind === 'playlists' || req.kind === 'home'} />
      ) : !res.items.length ? (
        <Empty icon={req.kind === 'search' ? 'search' : 'list'} title={emptyTitle(req)} body={emptyBody(req)} />
      ) : (
        <>
          {cards.length > 0 && (
            <>
              {req.kind === 'home' && <Heading>Your playlists and albums</Heading>}
              {req.kind === 'search' && <Heading>Playlists, albums and artists</Heading>}
              <div className="grid grid-cols-[repeat(auto-fill,minmax(150px,1fr))] gap-4 pb-6">
                {cards.map((it) => (
                  <Card key={it.uri} it={it} onOpen={() => onOpen(it)} />
                ))}
              </div>
            </>
          )}
          {tracks.length > 0 && (
            <>
              {(req.kind === 'home' || (req.kind === 'search' && cards.length > 0)) && <Heading>{req.kind === 'home' ? 'Jump back in' : 'Songs'}</Heading>}
              {req.kind === 'queue' && <Heading>Up next</Heading>}
              <ul className="flex flex-col">
                {tracks.map((it, i) => (
                  <Row key={`${it.uri}-${i}`} it={it} n={numbered ? i + 1 : undefined} onPlay={() => playItem(it, ctx)} />
                ))}
              </ul>
            </>
          )}
          <div ref={sentinel} className="h-1" />
          {more && <div className="py-4 text-center text-[12.5px] text-muted">Loading more...</div>}
          {res.next === null && res.items.length > 20 && <div className="py-4 text-center text-[12px] text-muted/70">That's everything.</div>}
        </>
      )}
    </div>
  );
}

function emptyTitle(req: LibRequest) {
  switch (req.kind) {
    case 'liked':
      return 'No liked songs yet';
    case 'queue':
      return 'The queue is empty';
    case 'recent':
      return 'Nothing played recently';
    case 'search':
      return 'No matches';
    case 'playlists':
      return 'No playlists yet';
    default:
      return 'Nothing here yet';
  }
}
function emptyBody(req: LibRequest) {
  switch (req.kind) {
    case 'liked':
      return 'Tap the heart on the playback controls to save the song that is playing.';
    case 'queue':
      return 'Right-click a song, or use its + button, to play it next.';
    case 'search':
      return 'Try another spelling, or just the artist name.';
    default:
      return 'Play something in Spotify and it shows up here.';
  }
}

function Heading({ children }: { children: React.ReactNode }) {
  return <h4 className="mb-3 text-[11.5px] font-bold tracking-[0.18em] text-muted uppercase">{children}</h4>;
}

function Card({ it, onOpen }: { it: LibItem; onOpen: () => void }) {
  return (
    <button onClick={onOpen} title={it.kind === 'artist' ? `Play ${it.name}` : `Open ${it.name}`} className="group flex flex-col rounded-[18px] p-2 text-left transition hover:bg-panel">
      <div className={`relative aspect-square w-full overflow-hidden bg-panel shadow-[0_10px_24px_-14px_rgba(0,0,0,0.8)] ${it.kind === 'artist' ? 'rounded-full' : 'rounded-[14px]'}`}>
        {it.imageUrl ? <img src={it.imageUrl} alt="" loading="lazy" className="h-full w-full object-cover" /> : <div className="grid h-full w-full place-items-center text-muted"><Icon name="list" size={28} /></div>}
        <span className="absolute right-2 bottom-2 grid h-10 w-10 translate-y-2 place-items-center rounded-full bg-accent text-on-accent opacity-0 shadow-[0_6px_16px_-6px_rgba(0,0,0,0.6)] transition duration-200 group-hover:translate-y-0 group-hover:opacity-100">
          <Icon name={it.kind === 'artist' ? 'play' : 'right'} size={18} stroke={it.kind === 'artist' ? 1 : 2.4} filled={it.kind === 'artist'} />
        </span>
      </div>
      <div className="mt-2.5 truncate text-[14px] font-bold text-ink">{it.name}</div>
      <div className="truncate text-[12.5px] text-muted">{it.kind === 'album' ? `Album · ${it.sub}` : it.kind === 'artist' ? 'Artist' : it.sub}</div>
    </button>
  );
}

function Row({ it, n, onPlay }: { it: LibItem; n?: number; onPlay: () => void }) {
  const current = useApp((s) => !!s.np && s.np.title === it.name);
  const onCtx = (e: RMouseEvent) => {
    e.preventDefault();
    queueItem(it);
  };
  return (
    <li
      onDoubleClick={onPlay}
      onContextMenu={onCtx}
      className="group grid grid-cols-[28px_44px_minmax(0,1fr)_auto_auto] items-center gap-3 rounded-[14px] px-2 py-1.5 transition hover:bg-panel"
    >
      <button aria-label={`Play ${it.name}`} onClick={onPlay} className="grid h-7 w-7 place-items-center font-mono text-[12px] text-muted tabular-nums">
        <span className={`group-hover:hidden ${current ? 'text-accent' : ''}`}>{current ? <Icon name="spark" size={14} /> : (n ?? '')}</span>
        <Icon name="play" size={15} filled stroke={1} className="hidden text-ink group-hover:block" />
      </button>
      <div className="h-11 w-11 overflow-hidden rounded-[9px] bg-panel">{it.imageUrl && <img src={it.imageUrl} alt="" loading="lazy" className="h-full w-full object-cover" />}</div>
      <button onClick={onPlay} className="min-w-0 text-left">
        <div className={`truncate text-[14.5px] font-semibold ${current ? 'text-accent' : 'text-ink'}`}>{it.name}</div>
        <div className="truncate text-[12.5px] text-muted">{it.sub}</div>
      </button>
      <button
        aria-label={`Add ${it.name} to queue`}
        title="Add to queue (or right-click)"
        onClick={() => queueItem(it)}
        className="grid h-8 w-8 place-items-center rounded-full text-muted opacity-0 transition group-hover:opacity-100 hover:bg-raised hover:text-ink focus-visible:opacity-100"
      >
        <Icon name="plus" size={16} stroke={2.2} />
      </button>
      <span className="w-12 text-right font-mono text-[12px] text-muted tabular-nums">{it.durationMs ? fmtTime(it.durationMs) : ''}</span>
    </li>
  );
}

function Empty({ icon, title, body, action }: { icon: string; title: string; body: string; action?: React.ReactNode }) {
  return (
    <div className="mx-auto flex max-w-[440px] flex-col items-center py-16 text-center">
      <span className="mb-4 grid h-14 w-14 place-items-center rounded-2xl bg-panel text-sky">
        <Icon name={icon} size={26} stroke={1.9} />
      </span>
      <h3 className="font-display text-[24px] leading-tight font-bold tracking-[-0.015em]">{title}</h3>
      <p className="mt-2 text-[14px] leading-snug text-muted">{body}</p>
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

function Skeleton({ grid }: { grid: boolean }) {
  if (grid)
    return (
      <div className="grid grid-cols-[repeat(auto-fill,minmax(150px,1fr))] gap-4" aria-label="Loading">
        {Array.from({ length: 10 }, (_, i) => (
          <div key={i} className="p-2">
            <div className="aspect-square w-full animate-pulse rounded-[14px] bg-panel" />
            <div className="mt-3 h-3 w-3/4 animate-pulse rounded bg-panel" />
            <div className="mt-2 h-2.5 w-1/2 animate-pulse rounded bg-panel" />
          </div>
        ))}
      </div>
    );
  return (
    <div className="flex flex-col gap-1" aria-label="Loading">
      {Array.from({ length: 9 }, (_, i) => (
        <div key={i} className="flex items-center gap-3 px-2 py-1.5">
          <div className="h-11 w-11 animate-pulse rounded-[9px] bg-panel" />
          <div className="flex-1">
            <div className="h-3 w-1/2 animate-pulse rounded bg-panel" />
            <div className="mt-2 h-2.5 w-1/3 animate-pulse rounded bg-panel" />
          </div>
        </div>
      ))}
    </div>
  );
}

/** Small now-playing strip at the bottom of the drawer. */
function MiniDeck() {
  const np = useApp((s) => s.np);
  if (!np) return null;
  return (
    <div className="flex items-center gap-3 border-t border-line bg-panel px-8 py-3">
      <div className="h-10 w-10 flex-none overflow-hidden rounded-[9px] bg-raised">{np.artDataUrl && <img src={np.artDataUrl} alt="" className="h-full w-full object-cover" />}</div>
      <div className="min-w-0 flex-1">
        <div className="truncate text-[14px] font-bold">{np.title}</div>
        <div className="truncate text-[12.5px] text-muted">{np.artist}</div>
      </div>
      <button aria-label="Previous song" onClick={() => media('prev')} className="grid h-9 w-9 place-items-center rounded-full text-ink/80 hover:bg-raised hover:text-ink">
        <Icon name="prev" size={18} filled />
      </button>
      <button aria-label={np.playing ? 'Pause' : 'Play'} onClick={() => media('playpause')} className="grid h-11 w-11 place-items-center rounded-full bg-accent text-on-accent transition active:scale-95">
        {np.playing ? <Icon name="pause" size={19} stroke={3} /> : <Icon name="play" size={19} filled stroke={1} className="translate-x-px" />}
      </button>
      <button aria-label="Next song" onClick={() => media('next')} className="grid h-9 w-9 place-items-center rounded-full text-ink/80 hover:bg-raised hover:text-ink">
        <Icon name="next" size={18} filled />
      </button>
    </div>
  );
}
