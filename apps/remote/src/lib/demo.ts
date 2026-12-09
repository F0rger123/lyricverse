/**
 * Demo mode: lets someone look around before pairing. Everything is clearly labeled "Demo";
 * the "lyric" line only ever shows the style's own name, never made-up song lines.
 */
import { DEFAULT_SETTINGS, type LibItem, type LibRequest, type LibResult, type Preset } from '@lyricverse/shared';
import { getState, setState, emitBeat, EMPTY_LYRIC, showToast } from './store';
import { query } from './util';
import { allStyleInfos } from './stylesBridge';

const DEMO_PALETTE = ['#d4f04c', '#5a1fd1', '#ff4fa3', '#9b6bff', '#1a0b3a'];
const DURATION = 214000;
const BPM = 112;

let beatTimer: ReturnType<typeof setInterval> | null = null;
let word = 0;
let beatN = 0;

function styleName(): string {
  const s = getState();
  return s.styles.find((x) => x.id === s.settings.styleId)?.name ?? 'Poster';
}

function lineFor(): string {
  return `Demo preview of ${styleName()}`;
}

function pushLyric(): void {
  const line = lineFor();
  const n = line.split(/\s+/).length;
  setState({ lyric: { line, word: word % n, next: 'Pair your PC to see real lyrics', hasLyrics: true } });
}

export const demo = {
  start(): void {
    const styles = allStyleInfos();
    const s = getState();
    setState({
      demo: true,
      phase: 'main',
      status: 'idle',
      pcName: 'Demo',
      pcVersion: 'demo',
      styles,
      settings: { ...DEFAULT_SETTINGS, styleId: styles.find((x) => x.id === s.settings.styleId)?.id ?? styles[0]?.id ?? 'poster', presets: s.demo ? s.settings.presets : [] },
      volume: { master: 0.62, masterMuted: false, app: { name: 'Spotify', level: 0.8, muted: false } },
      nowPlaying: {
        source: 'spotify',
        sourceApp: 'Demo',
        title: 'Demo mode',
        artist: 'Not connected to a PC',
        album: 'Demo',
        durationMs: DURATION,
        positionMs: 72000,
        positionAt: Date.now(),
        playing: true,
        artDataUrl: null,
        palette: DEMO_PALETTE,
      },
      npLocalAt: Date.now(),
      spotify:
        query.get('spotify') === 'off'
          ? { configured: false, connected: false, user: null, premium: false, shuffle: false, repeat: 'off', liked: null }
          : { configured: true, connected: true, user: 'Demo listener', premium: query.get('premium') !== '0', shuffle: false, repeat: 'off', liked: false },
    });
    word = 0;
    pushLyric();
    if (beatTimer) clearInterval(beatTimer);
    beatTimer = setInterval(() => {
      const st = getState();
      if (!st.demo || !st.nowPlaying?.playing) return;
      beatN++;
      emitBeat(beatN % 4 === 0 ? 0.95 : 0.55);
      if (beatN % 2 === 0) {
        word++;
        pushLyric();
      }
      const np = st.nowPlaying;
      const pos = np.positionMs + (Date.now() - st.npLocalAt);
      if (pos > DURATION) setState({ nowPlaying: { ...np, positionMs: 0 }, npLocalAt: Date.now() });
    }, 60000 / BPM);
  },
  stop(): void {
    if (beatTimer) clearInterval(beatTimer);
    beatTimer = null;
    setState({ lyric: EMPTY_LYRIC });
  },
  transport(action: 'playpause' | 'next' | 'prev'): void {
    const st = getState();
    const np = st.nowPlaying;
    if (!np) return;
    const pos = np.playing ? np.positionMs + (Date.now() - st.npLocalAt) : np.positionMs;
    if (action === 'playpause') setState({ nowPlaying: { ...np, playing: !np.playing, positionMs: pos }, npLocalAt: Date.now() });
    else setState({ nowPlaying: { ...np, positionMs: 0, playing: true }, npLocalAt: Date.now() });
  },
  play(uri: string, contextUri?: string): void {
    const st = getState();
    if (st.spotify && !st.spotify.premium) {
      showToast('Playing a chosen song needs Spotify Premium. Play, pause and skip still work.', 'bad', 4200);
      return;
    }
    const t = ALL_TRACKS.find((x) => x.uri === uri);
    if (!t || !st.nowPlaying) return;
    setState({
      nowPlaying: { ...st.nowPlaying, title: t.name, artist: t.sub, durationMs: t.durationMs ?? DURATION, positionMs: 0, playing: true },
      npLocalAt: Date.now(),
      spotify: st.spotify ? { ...st.spotify, liked: LIKED.some((x) => x.uri === uri) } : null,
    });
    void contextUri;
  },
  queueAdd(uri: string): void {
    const t = ALL_TRACKS.find((x) => x.uri === uri);
    if (t && !queue.some((q) => q.uri === uri)) queue.push(t);
  },
  styleChanged(): void {
    word = 0;
    pushLyric();
  },
  preset(action: 'apply' | 'save' | 'delete', id?: string, name?: string): void {
    const st = getState();
    const s = st.settings;
    if (action === 'save') {
      const p: Preset = { id: `demo-${Date.now().toString(36)}`, name: name || 'My look', styleId: s.styleId, look: s.look, glow: s.glow };
      setState({ settings: { ...s, presets: [...s.presets, p] } });
    } else if (action === 'delete') {
      setState({ settings: { ...s, presets: s.presets.filter((p) => p.id !== id) } });
    } else {
      const p = s.presets.find((x) => x.id === id);
      if (p) setState({ settings: { ...s, styleId: p.styleId, look: p.look, glow: p.glow } });
    }
  },
};

/* ---------------- demo Spotify library (made-up names only) ---------------- */
const WORDS_A = ['Velvet', 'Neon', 'Paper', 'Static', 'Golden', 'Hollow', 'Midnight', 'Glass', 'Satellite', 'Lemon', 'Quiet', 'Electric', 'Silver', 'Wild', 'Polar', 'Cherry'];
const WORDS_B = ['Harbor', 'Comet', 'Lanterns', 'Weather', 'Echoes', 'Orchard', 'Signals', 'Avenue', 'Tides', 'Fever', 'Rooftops', 'Mirage', 'Parade', 'Static', 'Postcards', 'Engines'];
const ARTISTS = ['The Paper Kites Club', 'Mona Vale', 'Juniper Fox', 'Static Orchard', 'Kilo & The Moths', 'Ivy Larkspur', 'Neon Harbor', 'Ola Brightwater', 'The Velvet Committee', 'Sunny Mirage'];

let seed = 7;
const rnd = () => {
  seed = (seed * 16807) % 2147483647;
  return seed / 2147483647;
};
const pick = <T,>(a: T[]) => a[Math.floor(rnd() * a.length)];
const title = () => `${pick(WORDS_A)} ${pick(WORDS_B)}`;

function makeTracks(prefix: string, n: number): LibItem[] {
  return Array.from({ length: n }, (_, i) => ({
    uri: `spotify:track:${prefix}${i}`,
    kind: 'track' as const,
    id: `${prefix}${i}`,
    name: title(),
    sub: pick(ARTISTS),
    imageUrl: null,
    durationMs: 140000 + Math.floor(rnd() * 140000),
  }));
}
const PLAYLIST_NAMES = ['Late Night Drive', 'Sunday Kitchen', 'Gym Hype Mix', 'Rainy Window', 'Road Trip 2026', 'Focus Fuel', 'Karaoke Night', 'Throwback Thursdays', 'Garage Jams', 'Slow Mornings', 'Party Starters', 'Dinner Party', 'Summer Rooftop', 'Deep Cuts', 'Indie Discoveries', 'Chill Beats', 'Workout Pump', 'Study Session', 'Golden Hour', 'Cozy Covers', 'Wedding Dance Floor', 'Lo-fi Lounge', 'Sing in the Shower', 'Feel Good Friday'];
const PL_SIZE = (i: number) => 18 + ((i * 11) % 50);
const PLAYLISTS: LibItem[] = PLAYLIST_NAMES.map((name, i) => ({ uri: `spotify:playlist:p${i}`, kind: 'playlist', id: `p${i}`, name, sub: `${PL_SIZE(i)} songs · Demo listener`, imageUrl: null }));
const ALBUMS: LibItem[] = Array.from({ length: 6 }, (_, i) => ({ uri: `spotify:album:a${i}`, kind: 'album', id: `a${i}`, name: title(), sub: ARTISTS[i], imageUrl: null }));
const PL_TRACKS = new Map<string, LibItem[]>(PLAYLISTS.map((p, i) => [p.id, makeTracks(`${p.id}t`, PL_SIZE(i))]));
const AL_TRACKS = new Map<string, LibItem[]>(ALBUMS.map((a) => [a.id, makeTracks(`${a.id}t`, 11).map((t) => ({ ...t, sub: a.sub }))]));
const LIKED = makeTracks('l', 64);
const RECENT = makeTracks('r', 14);
const queue: LibItem[] = makeTracks('q', 5);
const ALL_TRACKS = [...LIKED, ...RECENT, ...queue, ...[...PL_TRACKS.values()].flat(), ...[...AL_TRACKS.values()].flat()];

const PAGE = 20;
function page(title: string, all: LibItem[], offset = 0, contextUri?: string): LibResult {
  const items = all.slice(offset, offset + PAGE);
  return { title, items, next: offset + PAGE < all.length ? offset + PAGE : null, contextUri };
}

export function demoLibrary(req: LibRequest): Promise<LibResult> {
  const wait = 260 + Math.random() * 380;
  return new Promise((ok, fail) => {
    setTimeout(() => {
      switch (req.kind) {
        case 'home':
          return ok({ title: 'Home', items: [...PLAYLISTS.slice(0, 6), ...ALBUMS.slice(0, 2), ...RECENT.slice(0, 6)], next: null });
        case 'playlists':
          return ok(page('Playlists', PLAYLISTS, req.offset));
        case 'playlist': {
          const p = PLAYLISTS.find((x) => x.id === req.id);
          return p ? ok(page(p.name, PL_TRACKS.get(p.id) ?? [], req.offset, p.uri)) : fail(new Error('Playlist not found'));
        }
        case 'album': {
          const a = ALBUMS.find((x) => x.id === req.id);
          return a ? ok({ title: a.name, items: AL_TRACKS.get(a.id) ?? [], next: null, contextUri: a.uri }) : fail(new Error('Album not found'));
        }
        case 'liked':
          return ok(page('Liked Songs', LIKED, req.offset));
        case 'recent':
          return ok({ title: 'Recently played', items: RECENT, next: null });
        case 'queue':
          return ok({ title: 'Up next', items: [...queue], next: null });
        case 'search': {
          const q = req.q.trim().toLowerCase();
          const hits = [...PLAYLISTS, ...ALBUMS, ...ALL_TRACKS].filter((x) => x.name.toLowerCase().includes(q) || x.sub.toLowerCase().includes(q));
          const uniq = [...new Map(hits.map((h) => [h.name + h.kind, h])).values()];
          return ok({ title: `Search: ${req.q}`, items: uniq.slice(0, 30), next: null });
        }
      }
    }, wait);
  });
}
