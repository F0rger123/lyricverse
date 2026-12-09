/**
 * Blocks (beat-only): a Bauhaus poster that re-composes itself on the beat. Three big flat shapes
 * (disc, half disc, quarter, diamond, triangle, ring, bars) in the palette's strongest colors land
 * in a new composition every beat. With flashes allowed the whole color field cuts too (capped at
 * ~4 cuts a second); in calm mode the field stays put and shapes slide and scale in instead.
 */
import { def } from '../base';
import { contrast } from '../color';
import type { AudioState, StyleContext } from '../types';
import { approach } from '../util';
import { E } from './kit';
import { against, muddy, paletteSet, Viz } from './viz';

type Kind = 'disc' | 'half' | 'quarter' | 'square' | 'tri' | 'bar' | 'ring';
/** x,y as fractions of width/height; s size as a fraction of height; r degrees; t thickness (of height). */
interface Sh {
  k: Kind;
  x: number;
  y: number;
  s: number;
  r?: number;
  t?: number;
  c: number;
}

// Bottom-left (x<.32, y>.84) is kept clear for the credit.
const COMPS: Sh[][] = [
  [{ k: 'disc', x: 0.64, y: 0.5, s: 0.82, c: 0 }, { k: 'bar', x: 0.2, y: 0.46, s: 0.7, t: 0.09, r: 90, c: 1 }, { k: 'square', x: 0.4, y: 0.24, s: 0.15, c: 1 }],
  [{ k: 'half', x: 0.64, y: 1.0, s: 1.12, c: 0 }, { k: 'disc', x: 0.64, y: 0.3, s: 0.2, c: 1 }, { k: 'tri', x: 0.17, y: 0.3, s: 0.26, c: 1 }],
  [{ k: 'quarter', x: 1, y: 0, s: 0.98, r: 90, c: 0 }, { k: 'disc', x: 0.3, y: 0.42, s: 0.46, c: 1 }, { k: 'square', x: 0.3, y: 0.42, s: 0.14, r: 45, c: 0 }],
  [{ k: 'square', x: 0.5, y: 0.47, s: 0.66, r: 45, c: 0 }, { k: 'disc', x: 0.5, y: 0.47, s: 0.3, c: 1 }, { k: 'bar', x: 0.86, y: 0.8, s: 0.18, t: 0.05, c: 1 }],
  [{ k: 'tri', x: 0.52, y: 0.56, s: 0.96, c: 0 }, { k: 'disc', x: 0.82, y: 0.24, s: 0.2, c: 1 }, { k: 'bar', x: 0.16, y: 0.16, s: 0.24, t: 0.06, c: 1 }],
  [{ k: 'ring', x: 0.45, y: 0.48, s: 0.8, t: 0.15, c: 0 }, { k: 'disc', x: 0.45, y: 0.48, s: 0.2, c: 1 }, { k: 'square', x: 0.8, y: 0.68, s: 0.28, r: 12, c: 1 }],
  [{ k: 'bar', x: 0.5, y: 0.2, s: 2.4, t: 0.15, c: 0 }, { k: 'bar', x: 0.5, y: 0.46, s: 2.4, t: 0.15, c: 1 }, { k: 'bar', x: 0.5, y: 0.72, s: 2.4, t: 0.15, c: 0 }],
  [{ k: 'disc', x: 0.36, y: 0.47, s: 0.66, c: 0 }, { k: 'disc', x: 0.64, y: 0.47, s: 0.66, c: 1 }, { k: 'square', x: 0.9, y: 0.14, s: 0.09, c: 0 }],
  [{ k: 'half', x: 0.5, y: 0.47, s: 0.86, r: 90, c: 0 }, { k: 'half', x: 0.5, y: 0.47, s: 0.86, r: -90, c: 1 }, { k: 'disc', x: 0.86, y: 0.2, s: 0.12, c: 1 }],
];

const CSS = `
.lv-blocks{background:var(--bg)}
.lv-blocks .vz-cr b{font-weight:800}
`;

class Blocks extends Viz {
  set: string[] = [];
  field = '#000';
  inks: string[] = ['#fff', '#f00'];
  comp = 0;
  prev = -1;
  at = -9;
  fi = 0;
  breath = 0;
  pulseAt = -9;
  constructor(root: HTMLElement, ctx: StyleContext) {
    super(root, ctx, 'blocks', CSS, 1.25);
    this.onContext();
  }

  protected onContext(): void {
    this.set = paletteSet(this.ctx.palette);
    this.fi = 0;
    this.pickInks();
  }

  private pickInks(): void {
    // the field is the palette background in calm mode; with cuts it walks through the strongest colors
    const fields = this.fields();
    this.field = fields[this.fi % fields.length];
    const o = against(this.field, this.set);
    this.inks = [o[0] ?? '#fff', o[1] ?? o[0] ?? '#fff'];
    // keep the two inks distinct from each other where they overlap
    if (contrast(this.inks[0], this.inks[1]) < 1.25 && o[2]) this.inks[1] = o[2];
  }

  /** Field colors that carry at least two inks with real contrast. */
  private fields(): string[] {
    const f = this.set.slice(0, 3).filter((c) => !muddy(c) && against(c, this.set).filter((o) => contrast(o, c) >= 1.4).length >= 2);
    return f.length ? f : [this.ctx.palette.bg];
  }

  protected onBeat(): void {
    super.onBeat();
    const n = this.beatNo();
    const fast = this.bc.spb(this.audio) < 0.38;
    // calm re-composes every other beat (the slide needs room); hard cuts every beat, every other when fast
    if ((this.hard ? fast : true) && n % 2) {
      this.pulseAt = this.clk;
      return;
    }
    if (this.hard) {
      if (!this.cut()) return;
      this.fi = Math.floor(n / 2);
      this.pickInks();
    }
    const next = (n * 7 + Math.floor(n / 8) * 3) % COMPS.length;
    this.prev = this.comp;
    this.comp = next === this.comp ? (next + 1) % COMPS.length : next;
    this.at = this.clk;
  }

  protected onTick(dt: number, _t: number, a: AudioState): void {
    this.cv.sync();
    const g = this.cv.g;
    const W = this.cv.w;
    const H = this.cv.h;
    this.breath = approach(this.breath, a.bass * 0.035 + this.hit * 0.02 * this.amt, 14, dt);
    const field = this.hard ? this.field : this.ctx.palette.bg;
    if (!this.hard && this.field !== this.ctx.palette.bg) {
      this.fi = 0;
      this.pickInks();
    }
    g.fillStyle = field;
    g.fillRect(0, 0, W, H);
    const age = this.wordAgeLike();
    const calm = !this.hard;
    // calm: the old composition shrinks away while the new one slides in
    if (calm && this.prev >= 0 && age < 0.28) {
      const e = 1 - E.inCubic(age / 0.28);
      this.drawComp(g, COMPS[this.prev], W, H, (s, i) => ({ sc: e * (1 + this.breath * (i === 0 ? 1 : 0.4)), dx: 0, dy: 0, rot: 0 }));
    }
    const comp = COMPS[this.comp];
    this.drawComp(g, comp, W, H, (s, i) => {
      const t = age - (calm ? 0.1 : 0) - i * 0.07;
      if (calm) {
        const e = E.outExpo(t / 0.6);
        const dir = s.x < 0.5 ? -1 : 1;
        return { sc: (0.55 + 0.45 * E.outBack(t / 0.55, 1.4)) * (1 + this.breath * (i === 0 ? 1 : 0.4)) * (i === 2 ? this.pop() : 1), dx: (1 - e) * dir * 0.3 * H, dy: (1 - e) * 0.12 * H, rot: (1 - e) * 25 * dir, hide: t < 0 };
      }
      // hard: snap in big and settle, no slide (the cut does the work)
      const e = E.outCubic(t / 0.22);
      return { sc: (1 + (1 - e) * 0.18) * (1 + this.breath * (i === 0 ? 1 : 0.4)) * (i === 2 ? this.pop() : 1), dx: 0, dy: 0, rot: (1 - e) * -6, hide: t < 0 };
    });
    // credit takes the ink with the best contrast against the field
    this.creditColor(this.inks[0]);
  }

  /** Off-beat accent: the small shape pops. */
  private pop(): number {
    const k = this.clk - this.pulseAt;
    return k < 0.3 && this.amt > 0.05 ? 1 + 0.22 * (1 - E.outCubic(k / 0.3)) : 1;
  }

  /** Seconds since the last re-composition (complete when motion is off). */
  private wordAgeLike(): number {
    return this.amt < 0.05 ? 99 : this.clk - this.at;
  }

  private drawComp(g: CanvasRenderingContext2D, comp: Sh[], W: number, H: number, tf: (s: Sh, i: number) => { sc: number; dx: number; dy: number; rot: number; hide?: boolean }): void {
    comp.forEach((s, i) => {
      const t = tf(s, i);
      if (t.hide || t.sc <= 0.001) return;
      g.save();
      g.translate(s.x * W + t.dx, s.y * H + t.dy);
      g.rotate((((s.r ?? 0) + t.rot) * Math.PI) / 180);
      g.scale(t.sc, t.sc);
      g.fillStyle = this.inks[s.c % 2];
      shape(g, s.k, s.s * H, (s.t ?? 0.1) * H, W);
      g.restore();
    });
  }
}

function shape(g: CanvasRenderingContext2D, k: Kind, size: number, thick: number, W: number): void {
  const r = size / 2;
  g.beginPath();
  switch (k) {
    case 'disc':
      g.arc(0, 0, r, 0, Math.PI * 2);
      break;
    case 'half':
      // dome up, flat side on the anchor line
      g.arc(0, 0, r, Math.PI, Math.PI * 2);
      g.closePath();
      break;
    case 'quarter':
      // quarter disc in the anchor corner (rotation picks the corner)
      g.moveTo(0, 0);
      g.arc(0, 0, size, 0, Math.PI / 2);
      g.closePath();
      break;
    case 'square':
      g.rect(-r, -r, size, size);
      break;
    case 'tri': {
      const hh = size * 0.866;
      g.moveTo(0, -hh * 0.62);
      g.lineTo(r * 1.0, hh * 0.38);
      g.lineTo(-r * 1.0, hh * 0.38);
      g.closePath();
      break;
    }
    case 'bar':
      // size over 2 heights = a band across the full width
      if (size > 2 * thick && size > W * 0.9) g.rect(-W * 0.6, -thick / 2, W * 1.2, thick);
      else g.rect(-r, -thick / 2, size, thick);
      break;
    case 'ring':
      g.arc(0, 0, r, 0, Math.PI * 2);
      g.arc(0, 0, Math.max(1, r - thick), 0, Math.PI * 2, true);
      break;
  }
  g.fill();
}

export const blocks = def(
  { id: 'blocks', name: 'Blocks', vibes: ['none', 'hype'], description: 'A Bauhaus poster that rebuilds itself on every beat: giant flat shapes punch in, and with flashes on the whole color field cuts.', swatch: ['#1f3dff', '#f4f0e6', '#ff4a1c'] },
  Blocks,
);
