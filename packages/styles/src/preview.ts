/** Small live style thumbnail (phone picker). Words step on a fake ~110 BPM beat when animating. */
import { DEFAULT_GLOW, DEFAULT_LOOK, type LookSettings } from '@lyricverse/shared';
import { getStyle } from './registry';
import { createStageHandle } from './stage';
import type { LyricFrame, LyricLine, Palette } from './types';

const BEAT_MS = 60000 / 110;

export function mountPreview(
  root: HTMLElement,
  styleId: string,
  opts: { text: string; palette?: Partial<Palette>; animate?: boolean },
): { setText(text: string): void; setStyle(id: string): void; destroy(): void } {
  const animate = opts.animate !== false;
  let id = getStyle(styleId).id;
  let text = opts.text ?? '';

  const lookFor = (sid: string): LookSettings => {
    const sw = getStyle(sid).swatch;
    const p = opts.palette;
    const custom = !!(p && (p.bg || p.fg || p.accent));
    return {
      ...DEFAULT_LOOK,
      colorMode: custom ? 'custom' : p?.colors?.length ? 'album' : 'style',
      customPalette: [p?.bg ?? sw[0], p?.fg ?? sw[1], p?.accent ?? sw[2]],
      particles: 0,
      particleType: 'none',
      grain: 0.2,
      transition: 'cut',
      motion: animate ? 1 : 0,
    };
  };

  const stage = createStageHandle(root, {
    look: lookFor(id),
    glow: { ...DEFAULT_GLOW, enabled: false },
    styleId: id,
    albumColors: opts.palette?.colors ?? [],
    artDataUrl: null,
    preview: true,
  });

  let line: LyricLine = { text: '', startMs: 0, endMs: 1, words: [] };
  const build = () => {
    const ws = text.split(/\s+/).filter(Boolean);
    line = {
      text: ws.join(' '),
      startMs: 0,
      endMs: Math.max(1, ws.length) * BEAT_MS,
      words: ws.map((w, i) => ({ text: w, startMs: i * BEAT_MS, endMs: (i + 1) * BEAT_MS })),
    };
  };
  const frameFor = (wi: number): LyricFrame => {
    const has = line.words.length > 0;
    return {
      lines: has ? [line] : [],
      lineIndex: has ? 0 : -1,
      wordIndex: has ? wi : -1,
      hasLyrics: has,
      synced: true,
      title: has ? '' : 'Lyricverse',
      artist: '',
      album: '',
      positionMs: has ? wi * BEAT_MS + 1 : 0,
      durationMs: line.endMs,
    };
  };

  let beat = 0;
  let timer = 0;
  const show = () => {
    const n = line.words.length;
    const wi = n ? (animate ? beat % n : n - 1) : -1;
    stage.setLyrics(frameFor(wi));
  };
  const settle = () => {
    // a few synchronous frames so canvas styles draw something, then hold still
    for (let i = 0; i < 4; i++) stage.step(1 / 60);
  };

  build();
  show();
  if (animate) {
    timer = window.setInterval(() => {
      beat++;
      stage.audio({ energy: 0.6, bass: 0.7, mid: 0.5, treble: 0.4, beat: true, beatStrength: beat % 4 === 0 ? 1 : 0.6, bpm: 110, spectrum: Array.from({ length: 32 }, (_, i) => Math.max(0.05, Math.exp(-i / 10) * (0.5 + 0.5 * Math.random()))) });
      show();
    }, BEAT_MS);
  } else {
    settle();
    stage.pause(true);
  }

  return {
    setText(t: string) {
      text = t ?? '';
      beat = 0;
      build();
      show();
      if (!animate) settle();
    },
    setStyle(sid: string) {
      id = getStyle(sid).id;
      stage.setOptions({ styleId: id, look: lookFor(id) });
      show();
      if (!animate) settle();
    },
    destroy() {
      clearInterval(timer);
      stage.destroy();
    },
  };
}
