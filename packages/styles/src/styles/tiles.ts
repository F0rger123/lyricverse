/**
 * Tiles (beat-only): a Swiss grid poster that animates. A field of square tiles, each holding one
 * flat shape (quarter disc, half disc, circle, triangle, dot, split), so neighbors join into larger
 * curves like a Truchet pattern. Every beat a wave runs through the grid in a new order (diagonal,
 * ripple from the center, columns, checker) and each tile it reaches turns a quarter, flips over to a
 * new shape, or swaps colors. Dots breathe with their column's slice of the spectrum. The bottom-left
 * tiles are left open for the credit.
 */
import { def } from '../base';
import { contrast } from '../color';
import type { AudioState, StyleContext } from '../types';
import { hash } from '../util';
import { E } from './kit';
import { paletteSet, seedOf, Viz } from './viz';

type Kind = 0 | 1 | 2 | 3 | 4 | 5; // quarter, half, disc, tri, dot, split
type Act = 'turn' | 'flip' | 'swap';

interface Tile {
  k: Kind;
  rot: number;
  ink: number;
  base: number;
  // animation
  at: number;
  act: Act;
  nk: Kind;
  nink: number;
  nbase: number;
  done: boolean;
  /** Left open for the credit. */
  res: boolean;
}

const CSS = `
.lv-tiles{background:var(--bg)}
.lv-tiles .vz-cr{white-space:normal}
.lv-tiles .vz-cr b{font-size:calc(2.4*var(--t))}
`;

class Tiles extends Viz {
  tiles: Tile[] = [];
  cols = 0;
  rows = 0;
  cell = 1;
  x0 = 0;
  y0 = 0;
  colors: string[] = [];
  wave = 0;
  seed = 1;
  layoutKey = '';
  constructor(root: HTMLElement, ctx: StyleContext) {
    super(root, ctx, 'tiles', CSS, 1.25);
    this.onContext();
  }

  protected onContext(): void {
    const p = this.ctx.palette;
    // [paper, ink, accent, second color]: tiles pair a ground with a contrasting ink
    const set = paletteSet(p);
    this.colors = [p.bg, p.fg, p.accent, set.find((c) => c !== p.bg && c !== p.fg && c !== p.accent && contrast(c, p.bg) > 1.8) ?? p.fg];
  }

  protected onSong(): void {
    const s = (seedOf(this.frame.title || 'lyricverse') % 997) + (this.frame.title ? 1000 : 0);
    if (s !== this.seed) {
      this.seed = s;
      this.layoutKey = '';
    }
  }

  private build(W: number, H: number): void {
    const rows = this.preview ? 4 : 5;
    const m = H * 0.075;
    // even, whole-pixel cells so turned tiles land on exact pixels (no seams between tiles)
    const cell = Math.floor((H - 2 * m) / rows / 2) * 2;
    const cols = Math.max(3, Math.floor((W - 2 * m) / cell));
    this.rows = rows;
    this.cols = cols;
    this.cell = cell;
    this.x0 = Math.round((W - cols * cell) / 2);
    this.y0 = Math.round((H - rows * cell) / 2);
    this.tiles = [];
    const open = this.frame.title && !this.preview ? Math.min(4, Math.ceil(cols * 0.34)) : 0;
    for (let i = 0; i < rows * cols; i++) {
      const r = hash(i * 13.1 + this.seed);
      const t = this.fresh(i, r, 0);
      t.res = Math.floor(i / cols) === rows - 1 && i % cols < open;
      this.tiles.push(t);
    }
    // the credit sits in the open cells at the bottom left of the grid
    const cs = this.cr.style;
    const d = this.cv.dpr;
    cs.left = `${(this.x0 + cell * 0.12) / d}px`;
    cs.bottom = `${(H - this.y0 - rows * cell + cell * 0.12) / d}px`;
    cs.maxWidth = `${(open * cell - cell * 0.24) / d}px`;
  }

  private fresh(i: number, r: number, gen: number): Tile {
    const k = (r < 0.42 ? 0 : r < 0.58 ? 1 : r < 0.7 ? 2 : r < 0.8 ? 3 : r < 0.92 ? 4 : 5) as Kind;
    const accent = hash(i * 3.7 + gen * 11 + this.seed) < 0.22;
    const inverted = hash(i * 5.3 + gen * 7 + this.seed) < 0.3;
    const ink = accent ? 2 : inverted ? 0 : 1;
    const base = accent ? (hash(i + gen) < 0.5 ? 0 : 1) : inverted ? 1 : 0;
    return { k, rot: Math.floor(hash(i * 1.7 + gen + this.seed) * 4), ink, base, at: -99, act: 'turn', nk: k, nink: ink, nbase: base, done: true, res: false };
  }

  protected onBeat(): void {
    super.onBeat();
    if (!this.tiles.length) return;
    this.wave = this.beatNo() || this.wave + 1;
    const w = this.wave;
    const C = this.cols;
    const R = this.rows;
    const pattern = w % 6;
    const act: Act = w % 4 === 0 ? 'flip' : w % 4 === 2 ? 'swap' : 'turn';
    const spb = this.bc.spb(this.audio);
    // the whole wave finishes within about 60% of a beat
    const span = Math.min(0.5, spb * 0.6);
    const big = this.hard && this.beatNo() % 8 === 0 && this.cut(1.5);
    this.tiles.forEach((t, i) => {
      const x = i % C;
      const y = Math.floor(i / C);
      let o: number; // 0..1 order in the wave, <0 = skip
      switch (pattern) {
        case 0:
          o = (x + y) / (C + R - 2);
          break;
        case 1:
          o = Math.hypot(x - (C - 1) / 2, (y - (R - 1) / 2) * 1.2) / Math.hypot(C / 2, R * 0.6);
          break;
        case 2:
          o = x / (C - 1);
          break;
        case 3:
          o = (x + y) % 2 ? -1 : (C - 1 - x) / (C - 1);
          break;
        case 4:
          o = y / (R - 1) * 0.6 + (x % 2) * 0.4;
          break;
        default:
          o = hash(i * 9.1 + w) < 0.45 ? hash(i * 2.3 + w) : -1;
      }
      if ((o < 0 && !big) || t.res) return;
      // finish any running animation before starting the next
      this.settle(t);
      t.at = this.clk + Math.max(0, o) * span;
      t.act = big ? 'swap' : act;
      if (t.act === 'flip') {
        const n = this.fresh(i, hash(i * 4.1 + w * 1.3 + this.seed), w);
        t.nk = n.k;
        t.nink = n.ink;
        t.nbase = n.base;
      } else if (t.act === 'swap') {
        t.nk = t.k;
        t.nink = t.base;
        t.nbase = t.ink;
      }
      t.done = false;
    });
  }

  private settle(t: Tile): void {
    if (t.done) return;
    if (t.act === 'turn') t.rot = (t.rot + 1) % 4;
    else {
      t.k = t.nk;
      t.ink = t.nink;
      t.base = t.nbase;
    }
    t.done = true;
  }

  protected onTick(_dt: number, _t: number, a: AudioState): void {
    const changed = this.cv.sync();
    const g = this.cv.g;
    const W = this.cv.w;
    const H = this.cv.h;
    const key = `${W}x${H}|${this.seed}`;
    if (changed || key !== this.layoutKey) {
      this.layoutKey = key;
      this.build(W, H);
    }
    g.fillStyle = this.colors[0];
    g.fillRect(0, 0, W, H);
    const c = this.cell;
    const C = this.cols;
    const still = this.amt < 0.05;
    for (let i = 0; i < this.tiles.length; i++) {
      const t = this.tiles[i];
      const x = i % C;
      const y = Math.floor(i / C);
      let rot = t.rot * 90;
      let sx = 1;
      let k = t.k;
      let ink = t.ink;
      let base = t.base;
      if (!t.done) {
        const age = this.clk - t.at;
        const dur = t.act === 'turn' ? 0.42 : 0.36;
        const p = still ? 1 : age / dur;
        if (p >= 1) this.settle(t);
        if (t.done) {
          rot = t.rot * 90;
          k = t.k;
          ink = t.ink;
          base = t.base;
        } else if (p > 0) {
          if (t.act === 'turn') rot += 90 * E.outBack(p, 2.2);
          else if (t.act === 'flip') {
            sx = Math.abs(Math.cos(Math.PI * E.inOutCubic(p)));
            if (p > 0.5) {
              k = t.nk;
              ink = t.nink;
              base = t.nbase;
            }
          } else {
            // swap: the new ground wipes across the tile
            sx = 1;
          }
        }
      }
      if (t.res) continue;
      const px = this.x0 + x * c + c / 2;
      const py = this.y0 + y * c + c / 2;
      g.save();
      g.translate(px, py);
      g.rotate((rot * Math.PI) / 180);
      g.scale(sx, 1);
      g.fillStyle = this.colors[base];
      g.fillRect(-c / 2, -c / 2, c, c);
      g.fillStyle = this.colors[ink];
      const band = a.spectrum[Math.min(31, Math.floor((x / Math.max(1, C - 1)) * 20))] ?? 0;
      drawTile(g, k, c, band);
      if (!t.done && t.act === 'swap') {
        const p = still ? 1 : (this.clk - t.at) / 0.36;
        if (p > 0) {
          const e = E.outCubic(p);
          g.beginPath();
          g.rect(-c / 2 - 0.5, -c / 2 - 0.5, (c + 1) * e, c + 1);
          g.clip();
          g.fillStyle = this.colors[t.nbase];
          g.fillRect(-c / 2 - 0.5, -c / 2 - 0.5, c + 1, c + 1);
          g.fillStyle = this.colors[t.nink];
          drawTile(g, t.nk, c, band);
        }
      }
      g.restore();
    }
  }
}

function drawTile(g: CanvasRenderingContext2D, k: Kind, c: number, band: number): void {
  const h = c / 2;
  g.beginPath();
  switch (k) {
    case 0: // quarter disc from the top-left corner
      g.moveTo(-h, -h);
      g.arc(-h, -h, c, 0, Math.PI / 2);
      g.closePath();
      break;
    case 1: // half disc on the top edge
      g.arc(0, -h, h, 0, Math.PI);
      g.closePath();
      break;
    case 2: // full circle
      g.arc(0, 0, h * 0.92, 0, Math.PI * 2);
      break;
    case 3: // diagonal half
      g.moveTo(-h, -h);
      g.lineTo(h, -h);
      g.lineTo(-h, h);
      g.closePath();
      break;
    case 4: // dot that breathes with its column's band
      g.arc(0, 0, h * (0.3 + Math.min(1, band) * 0.32), 0, Math.PI * 2);
      break;
    default: // split: half the tile
      g.rect(-h, -h, c, h);
  }
  g.fill();
}

export const tiles = def(
  { id: 'tiles', name: 'Tiles', vibes: ['none', 'chill'], description: 'A Swiss grid poster in motion: every beat sends a wave through the tiles, turning, flipping and recoloring their shapes.', swatch: ['#f1ece1', '#141414', '#ff4a1c'] },
  Tiles,
);
