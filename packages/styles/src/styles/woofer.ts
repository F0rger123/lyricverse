/**
 * Woofer (beat-only): seen from above, a speaker throwing the kick out into the room. Every beat
 * launches a thick flat ring from the center that surges out and then cruises to the edges, so the
 * screen is always a moving bullseye of committed color. The center is the album cover as a disc
 * (or, with no cover, a palette disc with the title set inside) that pumps with the bass. The rings
 * are born around a slowly wandering center, which bends the stream like a tunnel.
 * Calm mode keeps the motion but uses the album's equal-lightness vivid colors for the bands (hue,
 * not brightness contrast); with flashes allowed the bands are full-contrast with dark gaps.
 * Album cover: read from ctx.artDataUrl when the stage provides it.
 */
import { def } from '../base';
import { contrast, lch, mixHex } from '../color';
import type { AudioState, StyleContext } from '../types';
import { approach, esc, FONT } from '../util';
import { measure, whenFont } from './kit';
import { paletteSet, Viz } from './viz';

interface Ring {
  r: number;
  age: number;
  w: number;
  c: number;
  x: number;
  y: number;
  kick: number;
}

const CSS = `.lv-woofer{background:var(--bg)}`;

class Woofer extends Viz {
  rings: Ring[] = [];
  field = '#000';
  cols: string[] = [];
  disc = '#fff';
  ink = '#000';
  rim = '#000';
  img: HTMLImageElement | null = null;
  imgOk = false;
  imgSrc = '';
  pump = 0;
  ci = 0;
  seeded = false;
  lines: string[] = [];
  font = '';
  fitKey = '';
  fitFs = 0.4;
  constructor(root: HTMLElement, ctx: StyleContext) {
    super(root, ctx, 'woofer', CSS, 1.25);
    this.cr.classList.add('plate');
    this.onContext();
    whenFont(`400 64px Anton`, () => this.onSong());
  }

  protected onContext(): void {
    const p = this.ctx.palette;
    if (this.hard) {
      // flashes allowed: saturated bands with dark gaps, maximum punch
      this.field = p.bg;
      // accent, the light ink, and the album color most unlike the accent
      const set = paletteSet(p).filter((c) => c !== p.bg && c !== p.accent && c !== p.fg);
      const hd = (c: string) => {
        const d = Math.abs(lch(c)[2] - lch(p.accent)[2]) % 360;
        return d > 180 ? 360 - d : d;
      };
      const far = set.sort((x, y) => hd(y) - hd(x))[0];
      this.cols = far ? [p.accent, p.fg, far] : [p.accent, p.fg];
    } else {
      // calm: the album's vivid colors share one lightness, so the bands flow in hue, not in brightness
      const vivid = [...new Set(p.colors)].filter((c) => c !== p.bg);
      this.field = vivid[0] ?? p.accent;
      this.cols = vivid.slice(1, 4);
      if (!this.cols.length) this.cols = [mixHex(this.field, p.fg, 0.3)];
    }
    this.disc = p.accent;
    this.ink = contrast(p.bg, p.accent) > contrast(p.fg, p.accent) ? p.bg : p.fg;
    this.rim = p.fg;
    const art = (this.ctx as StyleContext & { artDataUrl?: string | null }).artDataUrl ?? null;
    if (art !== this.imgSrc) {
      this.imgSrc = art ?? '';
      this.imgOk = false;
      this.img = null;
      if (art) {
        const im = new Image();
        im.onload = () => {
          if (this.img !== im) return;
          this.imgOk = true;
          this.render();
        };
        im.src = art;
        this.img = im;
      }
    }
  }

  protected onSong(): void {
    // title set inside the disc (when there is no cover): up to 3 balanced lines
    const t = this.tx(this.songTitle()).toUpperCase();
    const ws = t.split(/\s+/).filter(Boolean);
    const n = ws.length <= 2 ? ws.length : ws.length <= 5 ? 2 : 3;
    const per = Math.ceil(ws.length / Math.max(1, n));
    this.lines = [];
    for (let i = 0; i < ws.length; i += per) this.lines.push(ws.slice(i, i + per).join(' '));
    this.font = this.ctx.fontFamily ?? FONT.tall;
  }

  protected creditHtml(title: string, artist: string): string {
    // with a cover in the middle the credit carries the title; without one the title is on the disc
    return this.imgOk || !title ? super.creditHtml(title, artist) : artist ? `<b>${esc(artist)}</b>` : '';
  }

  protected onBeat(s: number): void {
    super.onBeat();
    this.spawn(Math.min(1, 0.45 + s * 0.6), 1);
  }

  private spawn(strength: number, kick: number, r0?: number): void {
    const H = this.cv.h;
    const c = this.ci++ % this.cols.length;
    this.rings.push({ r: r0 ?? this.discR(), age: 0, w: H * (this.hard ? 0.06 + strength * 0.07 : 0.1 + strength * 0.08), c, x: this.cx(), y: this.cy(), kick });
    if (this.rings.length > 40) this.rings.shift();
  }

  private discR(): number {
    return this.cv.h * 0.17 * (1 + this.pump);
  }
  private cx(): number {
    return this.cv.w * (0.5 + 0.035 * Math.sin(this.clk * 0.31) * this.amt);
  }
  private cy(): number {
    return this.cv.h * (0.5 + 0.045 * Math.sin(this.clk * 0.23 + 1.3) * this.amt);
  }

  protected onTick(dt: number, _t: number, a: AudioState): void {
    if (this.cv.sync()) this.seeded = false;
    const g = this.cv.g;
    const W = this.cv.w;
    const H = this.cv.h;
    const diag = Math.hypot(W, H) * 0.62;
    this.pump = approach(this.pump, a.bass * 0.09 + this.hit * 0.05 * Math.min(1, this.amt), 16, dt);
    if (!this.seeded) {
      // start full: rings already spread across the screen (thumbnails render only a few frames)
      this.seeded = true;
      this.rings = [];
      for (let i = 6; i >= 0; i--) this.spawn(0.3 + 0.4 * (((i * 7) % 3) / 2), 0, this.discR() + H * 0.05 + i * H * (this.hard ? 0.2 : 0.15));
    }
    const spb = this.bc.spb(a);
    // cruise so a ring travels ~ a fifth of the screen per beat; the kick surges it out first
    const cruise = (H * 0.2) / spb * (0.7 + a.energy * 0.6);
    for (const r of this.rings) {
      r.age += dt;
      const surge = r.kick * H * 1.6 * Math.exp(-r.age * 7);
      r.r += (cruise + surge) * dt;
      r.w *= 1 + dt * (this.hard ? 0.18 : 0.35);
    }
    this.rings = this.rings.filter((r) => r.r < diag * 1.15);
    if ((this.field === this.ctx.palette.bg) !== this.hard) this.onContext();
    g.fillStyle = this.field;
    g.fillRect(0, 0, W, H);
    // outermost first, drawn as plain filled circles (convex shapes stay on the GPU's fast path;
    // annulus paths would be rasterized in software at this size)
    for (let i = 0; i < this.rings.length; i++) {
      const r = this.rings[i];
      g.beginPath();
      g.arc(r.x, r.y, r.r + r.w, 0, Math.PI * 2);
      g.fillStyle = this.cols[r.c];
      g.fill();
      const next = this.rings[i + 1];
      // the gap to the next ring in the field color (skipped when the next ring covers it)
      if (!next || next.r + next.w < r.r - 1) {
        g.beginPath();
        g.arc(r.x, r.y, Math.max(0.5, r.r), 0, Math.PI * 2);
        g.fillStyle = this.field;
        g.fill();
      }
    }
    // the cone
    const cx = this.cx();
    const cy = this.cy();
    const R = this.discR();
    g.beginPath();
    g.arc(cx, cy, R * 1.08, 0, Math.PI * 2);
    g.fillStyle = this.rim;
    g.fill();
    g.save();
    g.beginPath();
    g.arc(cx, cy, R, 0, Math.PI * 2);
    g.clip();
    if (this.imgOk && this.img) {
      const im = this.img;
      const s = (R * 2) / Math.min(im.naturalWidth || 1, im.naturalHeight || 1);
      g.drawImage(im, cx - (im.naturalWidth * s) / 2, cy - (im.naturalHeight * s) / 2, im.naturalWidth * s, im.naturalHeight * s);
    } else {
      g.fillStyle = this.disc;
      g.fillRect(cx - R, cy - R, R * 2, R * 2);
      this.drawTitle(g, cx, cy, R);
    }
    g.restore();
    // spindle
    g.beginPath();
    g.arc(cx, cy, R * (this.imgOk ? 0.07 : 0.045), 0, Math.PI * 2);
    g.fillStyle = this.imgOk ? this.ctx.palette.bg : this.ink;
    if (this.imgOk || !this.lines.length) g.fill();
  }

  private drawTitle(g: CanvasRenderingContext2D, cx: number, cy: number, R: number): void {
    if (!this.lines.length) return;
    const n = this.lines.length;
    const lh = 1.0;
    // fit every line inside the circle: width of each line limited by the chord at its height
    // the fit only changes with the title or a size change: cache it (measuring every frame is slow)
    const key = `${this.lines.join('|')}|${Math.round(R / 4)}|${this.font}`;
    if (key !== this.fitKey) {
      this.fitKey = key;
      let f = R * (n === 1 ? 0.62 : n === 2 ? 0.5 : 0.38);
      for (let k = 0; k < 8; k++) {
        let ok = true;
        for (let i = 0; i < n; i++) {
          const y = (i - (n - 1) / 2) * f * lh;
          const half = Math.abs(y) + f * 0.45;
          const chord = 2 * Math.sqrt(Math.max(0, R * R * 0.78 - half * half));
          if (measure(this.lines[i], `400 ${f}px ${this.font}`) > chord) ok = false;
        }
        if (ok) break;
        f *= 0.86;
      }
      this.fitFs = f / R;
    }
    const fs = this.fitFs * R;
    g.fillStyle = this.ink;
    g.font = `400 ${fs}px ${this.font}`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    for (let i = 0; i < n; i++) g.fillText(this.lines[i], cx, cy + (i - (n - 1) / 2) * fs * lh + fs * 0.04);
  }
}

export const woofer = def(
  { id: 'woofer', name: 'Woofer', vibes: ['none', 'hype'], description: 'A speaker seen from above: every kick throws a thick ring of color out from the album cover, in a stream that bends like a tunnel.', swatch: ['#121016', '#f4f0e6', '#ff3d7f'] },
  Woofer,
);
