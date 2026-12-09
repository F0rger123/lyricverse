/**
 * Base class every style extends. It owns the style's root element, palette CSS variables,
 * lyric de-duplication and the "what to show" model (lyric line, or title card when there are no lyrics).
 */
import type { FxKind } from '@lyricverse/shared';
import type { AudioState, LyricFrame, LyricLine, StyleContext, StyleDef, StyleInstance } from './types';
import { h, injectCss, words } from './util';

export const EMPTY_FRAME: LyricFrame = {
  lines: [],
  lineIndex: -1,
  wordIndex: -1,
  hasLyrics: false,
  synced: false,
  title: '',
  artist: '',
  album: '',
  positionMs: 0,
  durationMs: 0,
};

export const SILENT: AudioState = { energy: 0, bass: 0, mid: 0, treble: 0, pulse: 0, beatCount: 0, bpm: 0, spectrum: new Array(32).fill(0) };

export interface Model {
  /** 'lyric' = a line is being sung; 'title' = no lyrics, intro, or an instrumental gap. */
  mode: 'lyric' | 'title';
  /** Words to display: the line's words, or the song title's words in title mode. */
  words: string[];
  /** Active word, -1 if none yet. In title mode it steps through the title on the beat. */
  wi: number;
  line: LyricLine | null;
  li: number;
  prev: string;
  next: string;
  title: string;
  artist: string;
  /** Small label for title mode: 'Instrumental', 'Intro' or ''. */
  tag: string;
}

export interface Changed {
  line: boolean;
  word: boolean;
}

const BASE_CSS = `
.lv-s{position:absolute;inset:0;overflow:hidden;--u:min(1cqw,1.7778cqh);--t:calc(var(--u)*var(--ts,1));background:var(--bg);color:var(--fg);-webkit-font-smoothing:antialiased;text-rendering:optimizeLegibility;font-kerning:normal;user-select:none}
.lv-s *{box-sizing:border-box}
.lv-s.lv-upper{text-transform:uppercase}
.lv-bgext .lv-s{background:transparent!important}
.lv-bgext .lv-s .lv-bgx{display:none!important}
.lv-s .lv-abs{position:absolute}
.lv-s .kin{will-change:transform}
@keyframes lvFadeIn{from{opacity:0}to{opacity:1}}
@media (prefers-reduced-motion:reduce){.lv-s .kin{animation-name:lvFadeIn!important;animation-duration:.25s!important;animation-delay:0s!important}}
.lv-s .lv-tag{font-family:'Space Mono',monospace;font-size:calc(1.2*var(--u));letter-spacing:.3em;text-transform:uppercase}
`;

let uid = 0;

export abstract class Base implements StyleInstance {
  readonly el: HTMLElement;
  ctx: StyleContext;
  frame: LyricFrame = EMPTY_FRAME;
  audio: AudioState = SILENT;
  /** Motion-scaled seconds since mount. */
  t = 0;
  readonly uid = ++uid;
  private key = '';
  private lineKey = '';
  private titleStep = 0;
  private posMs = 0;
  private posAt = 0;
  protected destroyed = false;

  constructor(protected root: HTMLElement, ctx: StyleContext, readonly id: string, css?: string) {
    injectCss('lv-base', BASE_CSS);
    if (css) injectCss(`lv-${id}`, css);
    this.el = h('div', `lv-s lv-${id}`, root);
    this.ctx = ctx;
    this.applyCtx();
  }

  // ---- StyleInstance ----
  setContext(ctx: StyleContext): void {
    this.ctx = ctx;
    this.applyCtx();
    this.onContext();
    this.render({ line: false, word: false });
  }

  update(frame: LyricFrame): void {
    this.posMs = frame.positionMs;
    this.posAt = performance.now();
    const k = `${frame.hasLyrics}|${frame.lineIndex}|${frame.wordIndex}|${frame.lines.length}|${frame.lines[0]?.startMs ?? ''}|${frame.title}|${frame.artist}`;
    const lk = `${frame.hasLyrics}|${frame.lineIndex}|${frame.lines.length}|${frame.lines[0]?.startMs ?? ''}|${frame.title}`;
    this.frame = frame;
    if (k === this.key) return;
    const line = lk !== this.lineKey;
    this.key = k;
    this.lineKey = lk;
    if (line) this.titleStep = 0;
    this.render({ line, word: true });
  }

  beat(strength: number, count: number): void {
    this.onBeat(strength, count);
    if (this.titleMode() && count % 2 === 0) {
      this.titleStep++;
      this.render({ line: false, word: true });
    }
  }

  tick(dt: number, t: number, audio: AudioState): void {
    this.audio = audio;
    this.t = t;
    this.onTick(dt, t, audio);
  }

  fx(kind: FxKind, x?: number, y?: number): void {
    this.onFx(kind, x, y);
  }

  resize(): void {
    this.render({ line: false, word: false });
  }

  destroy(): void {
    this.destroyed = true;
    this.onDestroy();
    this.el.remove();
  }

  // ---- for subclasses ----
  abstract render(changed: Changed): void;
  protected onBeat(_strength: number, _count: number): void {}
  protected onTick(_dt: number, _t: number, _a: AudioState): void {}
  protected onContext(): void {}
  protected onFx(_kind: FxKind, _x?: number, _y?: number): void {}
  protected onDestroy(): void {}

  get preview(): boolean {
    return this.ctx.preview;
  }
  get motion(): number {
    return this.ctx.look.motion;
  }

  /** Apply look.uppercase to text drawn on canvas or measured in JS. */
  tx(s: string): string {
    return this.ctx.look.uppercase ? s.toUpperCase() : s;
  }

  titleMode(): boolean {
    const f = this.frame;
    const l = f.lines[f.lineIndex];
    return !f.hasLyrics || f.lineIndex < 0 || !l || !l.text.trim();
  }

  /** Text of the nearest non-empty line before (dir -1) or after (dir 1) index i. */
  lineText(i: number, dir: 1 | -1): string {
    const ls = this.frame.lines;
    for (let k = i + dir; k >= 0 && k < ls.length; k += dir) if (ls[k].text.trim()) return ls[k].text;
    return '';
  }

  get showNext(): boolean {
    return this.ctx.showNextLine !== false;
  }

  /** Photosensitive-safe mode (default on): no flashes, strobing, inversion or flicker. */
  get calm(): boolean {
    return this.ctx.calmFlashes !== false;
  }

  /** Estimated song position, extrapolated a little between updates. */
  pos(): number {
    if (!this.posAt) return this.frame.positionMs;
    return this.posMs + Math.min(1200, performance.now() - this.posAt);
  }

  /** 0..1 progress through the current word (for sweeps). */
  wordProgress(): number {
    const m = this.model();
    if (m.mode !== 'lyric' || !m.line || m.wi < 0) return 0;
    const w = m.line.words[m.wi];
    if (!w) return 1;
    const p = (this.pos() - w.startMs) / Math.max(1, w.endMs - w.startMs);
    return Math.min(1, Math.max(0, p));
  }

  /** 0..1 progress through the current line. */
  lineProgress(): number {
    const m = this.model();
    if (m.mode !== 'lyric' || !m.line) return 0;
    return Math.min(1, Math.max(0, (this.pos() - m.line.startMs) / Math.max(1, m.line.endMs - m.line.startMs)));
  }

  model(): Model {
    const f = this.frame;
    const title = f.title || '♪';
    const artist = f.artist || '';
    if (!this.titleMode()) {
      const line = f.lines[f.lineIndex];
      const ws = line.words.length ? line.words.map((w) => w.text) : words(line.text);
      return {
        mode: 'lyric',
        words: ws,
        wi: Math.min(f.wordIndex, ws.length - 1),
        line,
        li: f.lineIndex,
        prev: this.lineText(f.lineIndex, -1),
        next: this.showNext ? this.lineText(f.lineIndex, 1) : '',
        title,
        artist,
        tag: '',
      };
    }
    const tw = words(title);
    let next = '';
    let tag = 'Instrumental';
    if (f.hasLyrics) {
      const up = f.lines.find((l) => l.startMs > f.positionMs && l.text.trim());
      next = this.showNext ? up?.text ?? '' : '';
      tag = f.positionMs < (f.lines[0]?.startMs ?? 0) ? 'Intro' : '';
    }
    return { mode: 'title', words: tw, wi: tw.length ? this.titleStep % tw.length : -1, line: null, li: -1, prev: '', next, title, artist, tag };
  }

  private applyCtx(): void {
    const { palette: p, look, fontFamily, preview } = this.ctx;
    const s = this.el.style;
    s.setProperty('--bg', p.bg);
    s.setProperty('--fg', p.fg);
    s.setProperty('--ac', p.accent);
    for (let i = 0; i < 5; i++) s.setProperty(`--c${i + 1}`, p.colors[i] ?? p.accent);
    s.setProperty('--ts', String(look.textScale || 1));
    if (fontFamily) s.setProperty('--lv-font', fontFamily);
    else s.removeProperty('--lv-font');
    this.el.classList.toggle('lv-upper', !!look.uppercase);
    this.el.classList.toggle('lv-preview', !!preview);
    this.el.classList.toggle('lv-calm', this.ctx.calmFlashes !== false);
  }
}

type Ctor = new (root: HTMLElement, ctx: StyleContext) => StyleInstance;

/** Helper to declare a style. */
export function def(meta: Omit<StyleDef, 'create'>, C: Ctor): StyleDef {
  return { ...meta, create: (root, ctx) => new C(root, ctx) };
}

/** Make a canvas that fills its parent and tracks device pixel ratio. */
export class FitCanvas {
  readonly cv: HTMLCanvasElement;
  readonly g: CanvasRenderingContext2D;
  w = 1;
  h = 1;
  dpr = 1;
  constructor(parent: HTMLElement, cls = '', private maxDpr = 1.5) {
    this.cv = h('canvas', `lv-abs ${cls}`, parent);
    this.cv.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block';
    this.g = this.cv.getContext('2d')!;
  }
  /** Sync canvas pixel size with layout. Returns true if it changed. */
  sync(): boolean {
    const r = this.cv.getBoundingClientRect();
    const d = Math.min(this.maxDpr, window.devicePixelRatio || 1);
    const w = Math.max(1, Math.round(r.width * d));
    const hh = Math.max(1, Math.round(r.height * d));
    if (w === this.cv.width && hh === this.cv.height) return false;
    this.cv.width = w;
    this.cv.height = hh;
    this.w = w;
    this.h = hh;
    this.dpr = d;
    return true;
  }
}

/** Read a style's resolved CSS variable color (e.g. '--ac'). */
export function cssVar(el: HTMLElement, name: string, fallback = '#ffffff'): string {
  const v = getComputedStyle(el).getPropertyValue(name).trim();
  return v || fallback;
}
