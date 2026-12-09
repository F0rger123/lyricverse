/**
 * DEV-ONLY mock backend for previewing the UI in a normal browser.
 * Loaded from backend.ts behind `import.meta.env.DEV`, so it is never part of a production build.
 * The sample lines below are placeholder text for the preview only; the real app never makes up lyrics.
 *
 * URL switches: ?idle=1 (nothing playing), ?nolyrics=1, ?phone=1 (fake phone connects after 2 s).
 */
import type { AudioFrame, LyricsResult, NowPlaying, PairingInfo, VolumeState } from '@lyricverse/shared';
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
          if (a === 'next' || a === 'prev') np.positionMs = 0;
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
          await new Promise((r) => setTimeout(r, 400));
          if (noLyrics) return { synced: null, plain: null, instrumental: false, source: 'none' } satisfies LyricsResult;
          const lines = SAMPLE_LINES.map((text, i) => ({ timeMs: 1500 + i * 5500, text }));
          return { synced: lines, plain: null, instrumental: false, source: 'dev-mock' } satisfies LyricsResult;
        }
        case 'app_version':
          return '0.1.0-dev';
        default:
          throw new Error(`mock: unknown command ${cmd}`);
      }
    },
  };
}
