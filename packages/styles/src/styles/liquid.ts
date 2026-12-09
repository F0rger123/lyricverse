import { def, FitCanvas, type Changed } from '../base';
import type { AudioState, StyleContext } from '../types';
import { FONT } from '../util';
import { mixHex } from '../color';
import { E, Kinetic, whenFont } from './kit';

/**
 * Flood: the screen fills with flat liquid color as the line is sung. Letters drop in and
 * splash; under the waterline they invert. A new line drains the tank.
 */

interface Glyph {
  ch: string;
  x: number;
  w: number;
}

class Liquid extends Kinetic {
  cv: FitCanvas;
  glyphs: Glyph[] = [];
  oldGlyphs: Glyph[] = [];
  oldAt = -99;
  oldSize = 0;
  size = 100;
  shown = '';
  level = 0.12;
  slosh = 0;
  by = '';
  isTitle = false;
  back = '#888';
  constructor(root: HTMLElement, ctx: StyleContext) {
    super(root, ctx, 'liquid');
    this.cv = new FitCanvas(this.el, '', 1);
    this.onContext();
  }
  protected onContext(): void {
    const p = this.ctx.palette;
    this.back = mixHex(p.accent, p.bg, 0.45);
    whenFont(this.font(100), () => !this.destroyed && this.layout(true));
  }
  font(px: number): string {
    return `800 ${px}px ${this.ctx.fontFamily ?? FONT.grotesk}`;
  }
  render(c: Changed): void {
    const m = this.model();
    this.isTitle = m.mode === 'title';
    const text = this.tx(this.isTitle ? m.title : m.words[Math.max(0, m.wi)] ?? '');
    const key = this.isTitle ? `T|${m.title}` : `${m.li}|${m.wi}|${text}`;
    this.by = this.isTitle ? m.artist : '';
    if (key !== this.shown) {
      this.shown = key;
      this.oldGlyphs = this.glyphs;
      this.oldSize = this.size;
      this.oldAt = this.clk;
      this.text = text;
      this.layout(false);
      this.mark({ line: c.line, word: true });
      if (c.line) this.slosh = Math.min(1.2, this.slosh + 0.6);
    } else this.layout(false);
  }
  text = '';
  layout(force: boolean): void {
    this.cv.sync();
    const W = this.cv.w;
    const H = this.cv.h;
    const g = this.cv.g;
    g.font = this.font(100);
    const w100 = Math.max(1, g.measureText(this.text).width);
    const ts = this.ctx.look.textScale || 1;
    this.size = Math.min(H * (this.isTitle ? 0.2 : 0.36) * ts, ((W * 0.88) / w100) * 100);
    g.font = this.font(this.size);
    const total = g.measureText(this.text).width;
    let x = (W - total) / 2;
    const out: Glyph[] = [];
    let acc = '';
    for (const ch of this.text) {
      const before = g.measureText(acc).width;
      acc += ch;
      const after = g.measureText(acc).width;
      out.push({ ch, x: x + before, w: after - before });
    }
    void force;
    this.glyphs = out;
  }
  protected onBeat(s: number): void {
    this.slosh = Math.min(1.2, this.slosh + s * (this.calm ? 0.25 : 0.4));
  }
  protected onTick(dt: number, _t: number, a: AudioState): void {
    if (this.cv.sync()) this.layout(true);
    const W = this.cv.w;
    const H = this.cv.h;
    const g = this.cv.g;
    const p = this.ctx.palette;
    const amt = Math.max(0.1, Math.min(1, this.amt));
    // water level follows the line: drains on a new line, rises as it is sung
    const target = this.isTitle ? 0.3 + a.bass * 0.04 : 0.1 + this.lineProgress() * 0.8;
    const rate = target < this.level ? 5 : 2.2;
    this.level += (target - this.level) * (1 - Math.exp(-dt * rate));
    this.slosh *= Math.exp(-dt * 1.6);
    const tt = this.clk * amt;
    const A = H * (0.012 + this.slosh * 0.035) * amt;
    const base = H * (1 - this.level);
    const wave = (x: number) => base + Math.sin(x / W * 7.5 + tt * 2.1) * A + Math.sin(x / W * 13 - tt * 3.3) * A * 0.45;

    g.setTransform(1, 0, 0, 1, 0, 0);
    g.fillStyle = p.bg;
    g.fillRect(0, 0, W, H);
    // back wave for depth
    g.beginPath();
    g.moveTo(0, H);
    const st0 = this.preview ? 12 : 32;
    for (let i = 0; i <= st0; i++) {
      const x = (i / st0) * W;
      g.lineTo(x, base - H * 0.035 + Math.sin(x / W * 5.2 - tt * 1.5 + 2) * A * 1.3 + Math.sin(x / W * 11 + tt * 2.6) * A * 0.4);
    }
    g.lineTo(W, H);
    g.closePath();
    g.fillStyle = this.back;
    g.fill();
    // dry text
    this.drawText(g, p.fg, H, wave);
    // liquid body
    g.save();
    g.beginPath();
    g.moveTo(0, H);
    const steps = this.preview ? 16 : 48;
    for (let i = 0; i <= steps; i++) {
      const x = (i / steps) * W;
      g.lineTo(x, wave(x));
    }
    g.lineTo(W, H);
    g.closePath();
    g.fillStyle = p.accent;
    g.fill();
    g.clip();
    this.drawText(g, p.bg, H, wave);
    g.restore();
    if (this.by) {
      g.font = `700 ${Math.round(H * 0.045 * (this.ctx.look.textScale || 1))}px ${FONT.grotesk}`;
      g.textAlign = 'center';
      g.textBaseline = 'alphabetic';
      const y = H * 0.8;
      g.fillStyle = wave(W / 2) < y ? p.bg : p.fg;
      g.fillText(this.by, W / 2, y);
      g.textAlign = 'left';
    }
  }
  drawText(g: CanvasRenderingContext2D, color: string, H: number, wave?: (x: number) => number): void {
    g.fillStyle = color;
    g.textBaseline = 'alphabetic';
    const age = this.wordAge();
    const cy = H * 0.53 + this.size * 0.36;
    // outgoing word sinks
    const ot = (this.clk - this.oldAt) / 0.22;
    if (this.oldGlyphs.length && ot < 1 && this.amt >= 0.05) {
      g.font = this.font(this.oldSize);
      g.globalAlpha = (1 - ot) ** 2;
      for (const gl of this.oldGlyphs) g.fillText(gl.ch, gl.x, cy + E.inCubic(ot) * H * 0.3);
      g.globalAlpha = 1;
    }
    g.font = this.font(this.size);
    const n = this.glyphs.length;
    for (let i = 0; i < n; i++) {
      const gl = this.glyphs[i];
      const d = (age - i * 0.022) / 0.3;
      if (d <= 0) continue;
      const k = E.outBack(d, 2.2);
      let y = cy - (1 - k) * H * 0.28;
      // letters under the surface bob with the water
      if (wave) {
        const sx = gl.x + gl.w / 2;
        const depth = wave(sx) - (cy - this.size * 0.36);
        if (depth < 0) y += Math.sin(this.clk * 2.4 + i * 0.9) * this.size * 0.018 * Math.min(1, this.amt);
      }
      const sq = d < 1 ? 1 : 1 + Math.sin(Math.min(1, (d - 1) * 2.5) * Math.PI) * -0.06;
      g.save();
      g.translate(gl.x + gl.w / 2, y);
      g.scale(1 / sq, sq * (1 + this.hit * 0.03));
      g.fillText(gl.ch, -gl.w / 2, 0);
      g.restore();
    }
  }
}

export const liquid = def(
  { id: 'liquid', name: 'Flood', vibes: ['hype', 'chill'], description: 'Color floods the screen as each line is sung; letters splash in and invert under the waterline.', swatch: ['#fff1e2', '#17134a', '#2b27ff'] },
  Liquid,
);
