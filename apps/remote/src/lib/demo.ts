/**
 * Demo mode: lets someone look around before pairing. Everything is clearly labeled "Demo";
 * the "lyric" line only ever shows the style's own name, never made-up song lines.
 */
import { DEFAULT_SETTINGS, type Preset } from '@lyricverse/shared';
import { getState, setState, emitBeat, EMPTY_LYRIC } from './store';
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
