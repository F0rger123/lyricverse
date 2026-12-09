/**
 * DEV-ONLY mock backend for previewing the UI in a normal browser.
 * Loaded from backend.ts behind `import.meta.env.DEV`, so it is never part of a production build.
 * The sample lines below are placeholder text for the preview only; the real app never makes up lyrics.
 *
 * URL switches: ?idle=1 (nothing playing), ?nolyrics=1, ?phone=1 (fake phone connects after 2 s),
 * ?spotify=none|disconnected|expired|free (Spotify link state; default connected + Premium; none = no Client ID), ?liboffline (library calls fail),
 * ?slowlyrics (lyrics take 4 s, shows the beat scene meanwhile), ?plain=1 (only plain, untimed lyrics found).
 */
import type { AudioFrame, LibItem, LibRequest, LibResult, LyricsResult, NowPlaying, PairingInfo, SpotifyStatus, VolumeState } from '@lyricverse/shared';
import type { MockBackend } from './backend';

const SAMPLE_LINES = [
  'Preview mode is running',
  'every word lands on the beat',
  'the screen is breathing with the bass',
  'turn it up and watch it move',
  'this is only sample text',
  'play a real song to see real lyrics',
];

export function createMock(): MockBackend {
  const q = new URLSearchParams(location.search);
  const idle = q.has('idle');
  const noLyrics = q.has('nolyrics');
  const listeners = new Map<string, Set<(p: unknown) => void>>();
  const emit = (ev: string, p: unknown) => listeners.get(ev)?.forEach((cb) => cb(p));

  const startedAt = Date.now() - 4200;
  let trackNo = 0;
  const np: NowPlaying = {
    source: 'spotify',
    sourceApp: 'Spotify.exe',
    title: 'Preview',
    artist: 'Lyricverse dev mock',
    album: 'Sample',
    durationMs: 36000,
    positionMs: 4200,
    positionAt: Date.now(),
    playing: true,
    artDataUrl: null,
    palette: ['#5a1fd1', '#d4f04c', '#ff4fa3', '#150c2c', '#f3efff'],
  };
  let volume: VolumeState = { master: 0.62, masterMuted: false, app: { name: 'Spotify', level: 0.9, muted: false } };

  // Simulated loopback analysis: 124 bpm kick with some wobble.
  const bpm = 124;
  const beatMs = 60000 / bpm;
  let lastBeat = 0;
  setInterval(() => {
    const t = Date.now() - startedAt;
    const phase = (t % beatMs) / beatMs;
    const beat = t - lastBeat >= beatMs;
    if (beat) lastBeat = t - (t % beatMs);
    const kick = Math.exp(-phase * 6);
    const energy = 0.45 + 0.3 * kick + 0.08 * Math.sin(t / 900);
    const spectrum = Array.from({ length: 32 }, (_, i) =>
      Math.max(0, Math.min(1, (1 - i / 40) * (0.35 + 0.5 * kick * (i < 6 ? 1 : 0.4)) + 0.15 * Math.sin(t / 180 + i))),
    );
    const frame: AudioFrame = {
      energy,
      bass: 0.3 + 0.65 * kick,
      mid: 0.4 + 0.2 * Math.sin(t / 400),
      treble: 0.3 + 0.2 * Math.sin(t / 230),
      beat,
      beatStrength: beat ? 0.85 : 0,
      bpm,
      spectrum,
    };
    emit('audio:frame', frame);
  }, 16);

  // Loop the fake song so the preview never ends.
  setInterval(() => {
    const pos = np.positionMs + (Date.now() - np.positionAt);
    if (pos > np.durationMs) {
      np.positionMs = 0;
      np.positionAt = Date.now();
      emit('media:update', { ...np });
    }
  }, 500);

  if (!idle) setTimeout(() => emit('media:update', { ...np, positionMs: np.positionMs + (Date.now() - np.positionAt), positionAt: Date.now() }), 300);

  if (q.has('phone')) {
    setTimeout(() => emit('phone:connected', { clientId: 'mock-1', device: 'Pixel 9 (mock)' }), 2000);
  }

  // ---- Spotify fake ----
  const sp = q.get('spotify');
  // ?spotify=expired: linked before, sign-in has run out (shows "Reconnect").
  if (sp === 'expired') localStorage.setItem('lyricverse.spotifyWasLinked', '1');
  else if (sp === 'disconnected' || sp === 'none') localStorage.removeItem('lyricverse.spotifyWasLinked');
  const spotify: SpotifyStatus = {
    configured: sp !== 'none',
    connected: sp !== 'none' && sp !== 'disconnected' && sp !== 'expired',
    user: sp === 'none' || sp === 'disconnected' || sp === 'expired' ? null : 'Preview Listener',
    premium: sp !== 'free',
    shuffle: false,
    repeat: 'off',
    liked: false,
  };
  const pushSpotify = () => emit('spotify:status', { ...spotify });
  const libOffline = q.has('liboffline');

  const pairing: PairingInfo = {
    pcName: 'DESKTOP-PREVIEW',
    ips: ['192.168.1.24', '10.0.0.7'],
    port: 7531,
    pin: '482913',
    deepLink: 'lyricverse://pair?h=192.168.1.24&p=7531&k=482913&n=DESKTOP-PREVIEW',
  };

  return {
    listen(event, cb) {
      if (!listeners.has(event)) listeners.set(event, new Set());
      listeners.get(event)!.add(cb);
      return () => listeners.get(event)?.delete(cb);
    },
    async invoke(cmd, args) {
      switch (cmd) {
        case 'media_current':
          return idle ? null : { ...np, positionMs: np.positionMs + (Date.now() - np.positionAt), positionAt: Date.now() };
        case 'media_command': {
          const a = (args as { action: string }).action;
          const pos = np.positionMs + (np.playing ? Date.now() - np.positionAt : 0);
          np.positionMs = pos;
          np.positionAt = Date.now();
          if (a === 'playpause') np.playing = !np.playing;
          if (a === 'play') np.playing = true;
          if (a === 'pause') np.playing = false;
          if (a === 'next' || a === 'prev') {
            trackNo = (trackNo + (a === 'next' ? 1 : MOCK_TRACKS.length - 1)) % MOCK_TRACKS.length;
            const t = MOCK_TRACKS[trackNo];
            Object.assign(np, { title: t.name, artist: t.sub, positionMs: 0, playing: true });
          }
          emit('media:update', { ...np });
          return;
        }
        case 'media_seek':
          np.positionMs = (args as { ms: number }).ms;
          np.positionAt = Date.now();
          emit('media:update', { ...np });
          return;
        case 'volume_get':
          return volume;
        case 'volume_set':
          volume = { ...volume, master: (args as { level: number }).level };
          emit('volume:update', volume);
          return;
        case 'volume_mute':
          return;
        case 'phone_broadcast':
        case 'phone_send':
          return;
        case 'phone_clients':
          return [];
        case 'pairing_info':
          return pairing;
        case 'pairing_reset':
          pairing.pin = String(Math.floor(100000 + Math.random() * 899999));
          pairing.deepLink = pairing.deepLink.replace(/k=\d+/, `k=${pairing.pin}`);
          return { ...pairing };
        case 'lyrics_fetch': {
          await new Promise((r) => setTimeout(r, q.has('slowlyrics') ? 4000 : 400));
          if (noLyrics) return { synced: null, plain: null, instrumental: false, source: 'none', kind: 'none', cached: false } satisfies LyricsResult;
          if (q.get('plain') === '1') return { synced: null, plain: SAMPLE_LINES.join('\n'), instrumental: false, source: 'dev-mock', kind: 'plain', cached: false } satisfies LyricsResult;
          const lines = SAMPLE_LINES.map((text, i) => ({ timeMs: 1500 + i * 5500, text }));
          return { synced: lines, plain: null, instrumental: false, source: 'dev-mock', kind: 'synced', cached: false } satisfies LyricsResult;
        }
        case 'app_version':
          return '0.1.0-dev';
        case 'spotify_status':
          return { ...spotify };
        case 'spotify_set_client_id':
          spotify.configured = !!String((args as { clientId: string }).clientId ?? '').trim();
          pushSpotify();
          return;
        case 'spotify_connect':
          if (!spotify.configured) throw new Error('Add your Spotify Client ID first.');
          await new Promise((r) => setTimeout(r, 900));
          Object.assign(spotify, { connected: true, user: 'Preview Listener', premium: sp !== 'free' });
          pushSpotify();
          return;
        case 'spotify_disconnect':
          Object.assign(spotify, { connected: false, user: null });
          pushSpotify();
          return;
        case 'spotify_lib': {
          await new Promise((r) => setTimeout(r, 350));
          if (!spotify.connected) throw new Error('Spotify is not connected.');
          if (libOffline) throw new Error('Could not reach Spotify. Check the internet connection.');
          return mockLib((args as { req: LibRequest }).req);
        }
        case 'spotify_play': {
          if (!spotify.premium) throw new Error('Spotify Premium is required to start songs from Lyricverse.');
          const a = args as { uri: string };
          const t = MOCK_TRACKS.find((x) => x.uri === a.uri);
          if (t) {
            Object.assign(np, { title: t.name, artist: t.sub, positionMs: 0, positionAt: Date.now(), playing: true, durationMs: t.durationMs ?? 36000 });
            emit('media:update', { ...np });
          }
          return;
        }
        case 'spotify_queue':
          if (!spotify.premium) throw new Error('Spotify Premium is required to add to the queue.');
          return;
        case 'spotify_shuffle':
          spotify.shuffle = !!(args as { on: boolean }).on;
          pushSpotify();
          return;
        case 'spotify_repeat':
          spotify.repeat = (args as { mode: SpotifyStatus['repeat'] }).mode;
          pushSpotify();
          return;
        case 'spotify_like':
          spotify.liked = !!(args as { on: boolean }).on;
          pushSpotify();
          return;
        default:
          throw new Error(`mock: unknown command ${cmd}`);
      }
    },
  };
}

// ---------- fake Spotify library (dev preview only; made-up names) ----------

const COLORS = [
  ['#5a1fd1', '#ff4fa3'],
  ['#d4f04c', '#1e7a5a'],
  ['#ff7a3c', '#5a1fd1'],
  ['#3cc8ff', '#150c2c'],
  ['#ff4fa3', '#ffd23c'],
  ['#1ed7a0', '#2b1466'],
  ['#f3efff', '#5a1fd1'],
  ['#ffb648', '#c2185b'],
];

function art(seed: number, label: string): string {
  const [a, b] = COLORS[seed % COLORS.length];
  const svg = `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 120 120'><defs><linearGradient id='g' x1='0' y1='0' x2='1' y2='1'><stop offset='0' stop-color='${a}'/><stop offset='1' stop-color='${b}'/></linearGradient></defs><rect width='120' height='120' fill='url(#g)'/><circle cx='${30 + (seed * 17) % 60}' cy='${40 + (seed * 23) % 50}' r='${18 + (seed % 4) * 8}' fill='rgba(255,255,255,.18)'/><text x='10' y='108' font-family='Georgia' font-style='italic' font-weight='900' font-size='30' fill='rgba(0,0,0,.55)'>${label}</text></svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

const WORDS = ['Neon', 'Velvet', 'Midnight', 'Paper', 'Golden', 'Static', 'Ocean', 'Glass', 'Satellite', 'Honey', 'Ember', 'Echo', 'Lantern', 'Sugar', 'Thunder', 'Silver'];
const NOUNS = ['Hearts', 'Drive', 'Summer', 'Rooms', 'Lights', 'Season', 'Signals', 'Avenue', 'Dreams', 'Hours', 'Weather', 'Motel'];
const ARTISTS = ['The Preview Band', 'Mock Ensemble', 'Sample Rate', 'Dev Kids', 'Placeholder', 'Lorem & Ipsum'];

const name = (i: number) => `${WORDS[i % WORDS.length]} ${NOUNS[(i * 7) % NOUNS.length]}`;

const MOCK_TRACKS: LibItem[] = Array.from({ length: 140 }, (_, i) => ({
  uri: `spotify:track:mock${i}`,
  kind: 'track',
  id: `mock${i}`,
  name: name(i + 3),
  sub: ARTISTS[i % ARTISTS.length],
  imageUrl: art(i, ''),
  durationMs: 150000 + ((i * 37) % 120) * 1000,
}));

const PLAYLISTS: LibItem[] = Array.from({ length: 34 }, (_, i) => ({
  uri: `spotify:playlist:pl${i}`,
  kind: 'playlist',
  id: `pl${i}`,
  name: ['Late night drive', 'Kitchen dancing', 'Focus, no words', 'Sunday reset', 'Gym hype', 'Rainy window'][i] ?? name(i + 20),
  sub: `${12 + ((i * 13) % 80)} songs`,
  imageUrl: art(i + 2, ['LN', 'KD', 'FO', 'SR', 'GH', 'RW'][i] ?? ''),
}));

const ALBUMS: LibItem[] = Array.from({ length: 8 }, (_, i) => ({
  uri: `spotify:album:al${i}`,
  kind: 'album',
  id: `al${i}`,
  name: name(i + 50),
  sub: ARTISTS[(i + 2) % ARTISTS.length],
  imageUrl: art(i + 5, ''),
}));

const PAGE = 30;
function page(all: LibItem[], offset = 0, title = ''): LibResult {
  const items = all.slice(offset, offset + PAGE);
  return { title, items, next: offset + PAGE < all.length ? offset + PAGE : null };
}

function mockLib(req: LibRequest): LibResult {
  switch (req.kind) {
    case 'home':
      return { title: 'Home', items: [...PLAYLISTS.slice(0, 6), ...ALBUMS.slice(0, 4), ...MOCK_TRACKS.slice(0, 8)], next: null };
    case 'playlists':
      return page(PLAYLISTS, req.offset, 'Playlists');
    case 'playlist': {
      const pl = PLAYLISTS.find((p) => p.id === req.id);
      const n = Number(req.id.replace(/\D/g, '')) || 0;
      const tracks = MOCK_TRACKS.slice(n % 10, (n % 10) + 12 + ((n * 13) % 80));
      return { ...page(tracks, req.offset, pl?.name ?? 'Playlist'), contextUri: `spotify:playlist:${req.id}` };
    }
    case 'album': {
      const al = ALBUMS.find((p) => p.id === req.id);
      return { title: al?.name ?? 'Album', items: MOCK_TRACKS.slice(20, 32).map((t) => ({ ...t, imageUrl: al?.imageUrl ?? t.imageUrl })), next: null, contextUri: `spotify:album:${req.id}` };
    }
    case 'liked':
      return page(MOCK_TRACKS, req.offset, 'Liked songs');
    case 'recent':
      return { title: 'Recently played', items: MOCK_TRACKS.slice(40, 60), next: null };
    case 'queue':
      return { title: 'Up next', items: MOCK_TRACKS.slice(5, 14), next: null };
    case 'search': {
      const qq = req.q.trim().toLowerCase();
      if (!qq) return { title: 'Search', items: [], next: null };
      const hit = (x: LibItem) => x.name.toLowerCase().includes(qq) || x.sub.toLowerCase().includes(qq);
      return { title: `“${req.q}”`, items: [...PLAYLISTS.filter(hit).slice(0, 4), ...ALBUMS.filter(hit).slice(0, 4), ...MOCK_TRACKS.filter(hit).slice(0, 20)], next: null };
    }
  }
}
