/**
 * Slam (beat-only): a lyric video of the song title. One word per beat, huge, each in a new layout
 * (punched in at center, stood up sideways, riding a color band that wipes in, stacked as outline
 * echoes, split and slid together), then the whole title locks up for a beat before it goes round
 * again. With flashes allowed the color field cuts on every word (capped at ~4 a second); in calm
 * mode the field stays and only the type moves. No song: it counts the bar, 1 2 3 4.
 */
import { def } from '../base';
import { contrast } from '../color';
import type { AudioState, StyleContext } from '../types';
import { esc, FONT } from '../util';
import { E, whenFont } from './kit';
import { against, muddy, paletteSet, Viz } from './viz';

type Lay = 'punch' | 'side' | 'band' | 'stack' | 'split' | 'drop';
const LAYS: Lay[] = ['punch', 'band', 'side', 'stack', 'split', 'drop'];

const CSS = `
.lv-slam{background:var(--bg)}
.lv-slam .vz-cr b{font-weight:700;font-size:calc(1.9*var(--t))}
`;

class Slam extends Viz {
  words: string[] = [];
  step = -1;
  at = -9;
  lay: Lay = 'punch';
  word = '';
  lock = false;
  font = '';
  set: string[] = [];
  fi = 0;
  field = '#000';
  ink = '#fff';
  ink2 = '#f00';
  constructor(root: HTMLElement, ctx: StyleContext) {
    super(root, ctx, 'slam', CSS, 1.25);
    this.onContext();
    whenFont(`400 64px Anton`, () => this.onSong());
  }

  protected onContext(): void {
    this.set = paletteSet(this.ctx.palette);
    this.font = this.ctx.fontFamily ?? FONT.tall;
    this.colorsFor(0);
  }

  private colorsFor(fi: number): void {
    // fields that hold an ink at 4.5:1 or better
    const fields = this.set.slice(0, 4).filter((c) => !muddy(c) && against(c, this.set).some((o) => contrast(o, c) >= 4.5));
    const fs = fields.length ? fields : [this.ctx.palette.bg];
    this.field = this.hard ? fs[fi % fs.length] : this.ctx.palette.bg;
    const o = against(this.field, this.set);
    this.ink = o[0] ?? '#fff';
    this.ink2 = o.find((c) => c !== this.ink && contrast(c, this.field) > 1.6 && contrast(c, this.ink) > 1.4) ?? this.ink;
  }

  protected creditHtml(_title: string, artist: string): string {
    // the title is the art; the credit carries the artist
    return artist ? `<b>${esc(artist)}</b>` : '';
  }

  protected onSong(): void {
    const t = this.songTitle().toUpperCase();
    this.words = t.split(/\s+/).filter(Boolean);
  }

  protected onBeat(): void {
    super.onBeat();
    const fast = this.bc.spb(this.audio) < 0.36;
    if (fast && this.beatNo() % 2) return;
    this.step = fast ? Math.floor(this.beatNo() / 2) : this.beatNo();
    if (this.cut()) this.colorsFor(++this.fi);
    else if (!this.hard) this.colorsFor(0);
    this.at = this.clk;
    const ws = this.words;
    if (!ws.length) {
      this.lock = false;
      this.word = String((this.beatNo() % 4) + 1);
      this.lay = 'punch';
      return;
    }
    // words, then one beat of the full title
    const cyc = ws.length + (ws.length > 1 ? 1 : 0);
    const k = this.step % cyc;
    const round = Math.floor(this.step / cyc);
    this.lock = k === ws.length;
    this.word = this.lock ? '' : ws[k];
    this.lay = LAYS[(k + round * 2) % LAYS.length];
  }

  protected onTick(_dt: number, _t: number, _a: AudioState): void {
    this.cv.sync();
    const g = this.cv.g;
    const W = this.cv.w;
    const H = this.cv.h;
    if (this.step < 0 && !this.word) {
      // before the first beat: show the opening word (or the full title) so stills are never blank
      this.word = this.words[0] ?? '1';
      this.lock = this.words.length > 1;
      this.at = -9;
    }
    g.fillStyle = this.field;
    g.fillRect(0, 0, W, H);
    // entrances are timed for ~110 BPM and speed up for faster songs so each lands inside its beat
    const age = this.amt < 0.05 ? 99 : (this.clk - this.at) / Math.min(1, this.bc.spb(this.audio) / 0.55);
    g.textAlign = 'center';
    g.textBaseline = 'alphabetic';
    if (this.lock) this.drawLock(g, W, H, age);
    else this.drawWord(g, W, H, age);
    this.creditColor(this.ink);
  }

  /** Font size that fits `text` in w x h (cap height measured from the font itself). */
  private fit(g: CanvasRenderingContext2D, text: string, w: number, h: number): { fs: number; asc: number; desc: number } {
    g.font = `400 100px ${this.font}`;
    const m = g.measureText(text);
    const tw = Math.max(1, m.width);
    const th = Math.max(1, (m.actualBoundingBoxAscent || 72) + (m.actualBoundingBoxDescent || 0));
    const fs = Math.min((w / tw) * 100, (h / th) * 100);
    return { fs, asc: ((m.actualBoundingBoxAscent || 72) * fs) / 100, desc: ((m.actualBoundingBoxDescent || 0) * fs) / 100 };
  }

  private drawWord(g: CanvasRenderingContext2D, W: number, H: number, age: number): void {
    const w = this.word;
    if (!w) return;
    const calm = !this.hard;
    const amt = Math.min(1, this.amt);
    switch (this.lay) {
      case 'punch': {
        const f = this.fit(g, w, W * 0.86, H * 0.62);
        const e = E.outExpo(age / 0.32);
        const s = 1 + (1 - e) * (calm ? 0.18 : 0.42) * amt;
        g.save();
        g.translate(W / 2, H * 0.5);
        g.rotate(((1 - e) * -4 * amt * Math.PI) / 180);
        g.scale(s, s);
        this.text(g, w, f.fs, 0, (f.asc - f.desc) / 2, this.ink);
        g.restore();
        break;
      }
      case 'side': {
        // stood up on its side, rising from below; a second, smaller copy faces the other way
        const f = this.fit(g, w, H * 0.9, W * 0.34);
        const e = E.outExpo(age / 0.45);
        g.save();
        g.translate(W * 0.36, H / 2 + (1 - e) * H * 0.7 * amt);
        g.rotate(-Math.PI / 2);
        this.text(g, w, f.fs, 0, (f.asc - f.desc) / 2, this.ink);
        g.restore();
        const f2 = this.fit(g, w, H * 0.9, W * 0.12);
        g.save();
        g.translate(W * 0.72, H / 2 - (1 - E.outExpo((age - 0.06) / 0.45)) * H * 0.7 * amt);
        g.rotate(Math.PI / 2);
        this.text(g, w, f2.fs, 0, (f2.asc - f2.desc) / 2, this.ink2);
        g.restore();
        break;
      }
      case 'band': {
        // a full-width band wipes in, the word rides in on it from the right in the field color
        const bh = H * 0.5;
        const e = E.outExpo(age / 0.35);
        const by = H * 0.25;
        g.fillStyle = this.ink;
        g.fillRect(0, by, W * e, bh);
        const f = this.fit(g, w, W * 0.84, bh * 0.78);
        const e2 = E.outExpo((age - 0.05) / 0.4);
        g.save();
        g.beginPath();
        g.rect(0, by, W * e, bh);
        g.clip();
        this.text(g, w, f.fs, W / 2 + (1 - e2) * W * 0.5 * amt, by + bh / 2 + (f.asc - f.desc) / 2, this.field);
        g.restore();
        break;
      }
      case 'stack': {
        // three rows: outlined echoes above and below, the solid word in the middle; slides up a row
        const rh = H * 0.27;
        const f = this.fit(g, w, W * 0.9, rh * 0.9);
        const e = E.outExpo(age / 0.4);
        const off = (1 - e) * rh * amt;
        for (let r = -1; r <= 2; r++) {
          const y = H / 2 + r * rh + off + (f.asc - f.desc) / 2;
          if (y - f.asc > H || y + f.desc < 0) continue;
          if (r === 0) this.text(g, w, f.fs, W / 2, y, this.ink);
          else {
            g.font = `400 ${f.fs}px ${this.font}`;
            g.lineWidth = Math.max(1.5, f.fs * 0.018);
            g.strokeStyle = this.ink2;
            g.strokeText(w, W / 2, y);
          }
        }
        break;
      }
      case 'split': {
        // top half slides in from the left, bottom half from the right, and they meet
        const f = this.fit(g, w, W * 0.86, H * 0.6);
        const y = H / 2 + (f.asc - f.desc) / 2;
        const top = y - f.asc;
        const midY = top + f.asc / 2;
        const e = E.outExpo(age / 0.42);
        const d = (1 - e) * W * 0.6 * amt;
        g.save();
        g.beginPath();
        g.rect(0, 0, W, midY);
        g.clip();
        this.text(g, w, f.fs, W / 2 - d, y, this.ink);
        g.restore();
        g.save();
        g.beginPath();
        g.rect(0, midY, W, H - midY);
        g.clip();
        this.text(g, w, f.fs, W / 2 + d, y, this.ink2 === this.ink ? this.ink : this.ink2);
        g.restore();
        break;
      }
      default: {
        // drop: falls from above and lands with a little overshoot on a rule
        const f = this.fit(g, w, W * 0.8, H * 0.5);
        const e = E.outBack(age / 0.34, 1.3);
        const base = H * 0.7;
        const y = base - (1 - e) * H * 0.8 * amt;
        g.fillStyle = this.ink2;
        g.fillRect(W * 0.07, base + H * 0.035, W * 0.86 * E.outExpo(age / 0.5), H * 0.022);
        this.text(g, w, f.fs, W / 2, y, this.ink);
      }
    }
  }

  private drawLock(g: CanvasRenderingContext2D, W: number, H: number, age: number): void {
    const ws = this.words;
    // balanced lines of at most ~3, each set to full width, stacked tight
    const n = Math.min(ws.length, ws.length <= 3 ? ws.length : 3);
    const per = Math.ceil(ws.length / n);
    const lines: string[] = [];
    for (let i = 0; i < ws.length; i += per) lines.push(ws.slice(i, i + per).join(' '));
    const box = H * 0.8;
    const lh = box / lines.length;
    let y = (H - box) / 2;
    lines.forEach((l, i) => {
      const f = this.fit(g, l, W * 0.88, lh * 0.86);
      const e = E.outExpo((age - i * 0.06) / 0.4);
      const yy = y + lh / 2 + (f.asc - f.desc) / 2 - (1 - e) * lh * 0.6 * Math.min(1, this.amt);
      if (age - i * 0.06 >= 0 || this.amt < 0.05) this.text(g, l, f.fs, W / 2, yy, i % 2 ? this.ink2 : this.ink);
      y += lh;
    });
  }

  private text(g: CanvasRenderingContext2D, s: string, fs: number, x: number, y: number, col: string): void {
    g.font = `400 ${fs}px ${this.font}`;
    g.fillStyle = col;
    g.fillText(s, x, y);
  }
}

export const slam = def(
  { id: 'slam', name: 'Slam', vibes: ['none', 'hype'], description: 'A lyric video of the song title: one huge word slams in per beat, each in a new layout, then the full title locks up.', swatch: ['#5a1fd1', '#d4f04c', '#ff4fa3'] },
  Slam,
);
