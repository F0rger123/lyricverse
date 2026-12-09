/**
 * Shared parts for the beat-only visualizers (Visuals mode, no lyrics):
 * - BeatClock: tempo and beat phase. Uses the analyser's optional `beatPhase` / `bpm` when they are
 *   trustworthy, otherwise derives the tempo from the spacing of the beats themselves (the app may
 *   send bpm 0, and the stage then reports a placeholder 100).
 * - Viz: a Kinetic style with a capped-DPR canvas, a small song credit and a cut limiter, so a
 *   visualizer only cuts hard when calm mode is off, reduced motion is off, and at most ~4x a second.
 */
import { FitCanvas } from '../base';
import { contrast, lch } from '../color';
import type { AudioState, StyleContext } from '../types';
import { clamp, esc, FONT, h, injectCss } from '../util';
import { Kinetic } from './kit';

type ExtAudio = AudioState & { beatPhase?: number; bpmConfidence?: number; onset?: number };

export class BeatClock {
  private ivs: number[] = [];
  /** Clock time of the last beat. */
  last = -99;
  /** Beats seen. */
  n = 0;
  private derived = 0;

  hit(clk: number): void {
    const d = clk - this.last;
    if (d > 0.2 && d < 2) {
      this.ivs.push(d);
      if (this.ivs.length > 9) this.ivs.shift();
      if (this.ivs.length >= 3) {
        const s = [...this.ivs].sort((a, b) => a - b);
        this.derived = s[s.length >> 1];
      }
    }
    this.last = clk;
    this.n++;
  }

  /** Seconds per beat. */
  spb(a: AudioState): number {
    const x = a as ExtAudio;
    const okBpm = a.bpm > 40 && a.bpm < 240;
    if (okBpm && typeof x.bpmConfidence === 'number' && x.bpmConfidence > 0.5) return 60 / a.bpm;
    if (this.derived) return this.derived;
    return okBpm ? 60 / a.bpm : 60 / 110;
  }

  /** 0..1 through the current beat. */
  phase(clk: number, a: AudioState): number {
    const bp = (a as ExtAudio).beatPhase;
    if (typeof bp === 'number' && Number.isFinite(bp)) return clamp(bp);
    return clamp((clk - this.last) / this.spb(a));
  }
}

const VCSS = `
.lv-s .vz-c{position:absolute;inset:0}
.lv-s .vz-cr{position:absolute;left:4.4%;bottom:5.6%;max-width:44%;font-family:${FONT.grotesk};line-height:1.12;color:var(--fg);pointer-events:none;white-space:nowrap}
.lv-s .vz-cr b{display:block;font-weight:800;font-size:calc(2.15*var(--t));letter-spacing:-.022em;overflow:hidden;text-overflow:ellipsis}
.lv-s .vz-cr span{display:block;font-weight:500;font-size:calc(1.55*var(--t));letter-spacing:-.005em;opacity:.8;margin-top:.12em;overflow:hidden;text-overflow:ellipsis}
.lv-s .vz-cr.plate{background:var(--bg);padding:calc(1.1*var(--u)) calc(1.5*var(--u)) calc(1.2*var(--u));left:3.4%;bottom:4.4%}
.lv-s .vz-cr:empty{display:none}
.lv-preview .vz-cr{display:none}
`;

export abstract class Viz extends Kinetic {
  cv: FitCanvas;
  bc = new BeatClock();
  cr: HTMLElement;
  private gate = -9;
  private crKey = '';
  private crCol = '';
  private beatKey = '';
  private beat0 = 0;

  constructor(root: HTMLElement, ctx: StyleContext, id: string, css: string, maxDpr = 1.25) {
    super(root, ctx, id, css);
    injectCss('lv-viz', VCSS);
    this.cv = new FitCanvas(this.el, 'vz-c', ctx.preview ? 1 : maxDpr);
    this.cr = h('div', 'vz-cr', this.el);
  }

  /** Song title, or (phone thumbnails, which have no song) the sample line. '' when nothing is playing. */
  songTitle(): string {
    const f = this.frame;
    if (f.title) return f.title;
    return (f.lines[Math.max(0, f.lineIndex)]?.text ?? '').trim();
  }

  /** True when hard cuts and flashes are allowed (calm off, no reduced motion, motion on). */
  get hard(): boolean {
    return !this.calm && !this.rm && this.amt > 0.05;
  }

  /** Ask to cut hard now. False in calm mode and when the last cut was under `minGap` seconds ago. */
  cut(minGap = 0.26): boolean {
    if (!this.hard || this.clk - this.gate < minGap) return false;
    this.gate = this.clk;
    return true;
  }

  render(): void {
    const t = this.frame.title;
    const a = this.frame.artist;
    const k = this.creditHtml(t, a);
    if (k !== this.crKey) {
      this.crKey = k;
      this.cr.innerHTML = k;
    }
    this.onSong();
  }

  /** Credit markup; styles may override (e.g. artist only when the title is the art). */
  protected creditHtml(title: string, artist: string): string {
    if (!title) return '';
    return `<b>${esc(title)}</b>${artist ? `<span>${esc(artist)}</span>` : ''}`;
  }

  /** Called when the song or context changes. */
  protected onSong(): void {}

  /** Recolor the credit (only touches the DOM when the color changes). */
  creditColor(c: string): void {
    if (c === this.crCol) return;
    this.crCol = c;
    this.cr.style.color = c;
  }

  protected onBeat(_s = 0, _n = 0): void {
    this.bc.hit(this.clk);
    // anchor beat numbering to the song position once per song, so choreography follows the song
    const key = `${this.frame.title}|${this.frame.durationMs}`;
    if (key !== this.beatKey) {
      this.beatKey = key;
      this.beat0 = this.frame.durationMs > 0 ? Math.round(this.pos() / 1000 / this.bc.spb(this.audio)) - this.bc.n : 0;
    }
  }

  /** Beat number within the song (counts up by one each beat). */
  beatNo(): number {
    return Math.max(0, this.beat0 + this.bc.n);
  }
}

/** Unique palette colors, field first. */
export function paletteSet(p: { bg: string; fg: string; accent: string; colors: string[] }): string[] {
  const out: string[] = [];
  for (const c of [p.bg, p.accent, p.fg, ...p.colors]) {
    const k = c.toLowerCase();
    if (!out.some((o) => o.toLowerCase() === k)) out.push(c);
  }
  return out;
}

/** Colors from `set` sorted by contrast against `field` (most contrasting first), field excluded. */
export function against(field: string, set: string[]): string[] {
  return set.filter((c) => c.toLowerCase() !== field.toLowerCase()).sort((a, b) => contrast(b, field) - contrast(a, field));
}

/** Integer hash of a string for deterministic per-song choices. */
export function seedOf(s: string): number {
  let x = 7;
  for (let i = 0; i < s.length; i++) x = (x * 31 + s.charCodeAt(i)) | 0;
  return Math.abs(x);
}

/** Grey mid-tones make muddy fields: true for low-chroma colors of middle lightness. */
export function muddy(c: string): boolean {
  const [L, C] = lch(c);
  return C < 0.05 && L > 0.3 && L < 0.85;
}
