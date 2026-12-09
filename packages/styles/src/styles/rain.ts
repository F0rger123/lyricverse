import { def, type Changed } from '../base';
import type { StyleContext } from '../types';
import { esc, FONT, h, hash, noiseUrl } from '../util';
import { E, Kinetic, measure } from './kit';

/**
 * Stamp (id kept as 'rain' so saved settings still work): every word is a rubber stamp slammed
 * onto a sheet of paper in real, patchy ink. The sung word is red; a new line slides in a fresh sheet.
 */
const INKMASK = (() => {
  const s = `<svg xmlns='http://www.w3.org/2000/svg' width='240' height='240'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='.85' numOctaves='2' seed='7' stitchTiles='stitch'/><feColorMatrix values='0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 3.2 0 0 0 -.75'/></filter><rect width='100%' height='100%' filter='url(%23n)'/></svg>`;
  return `url("data:image/svg+xml,${s.replace(/</g, '%3C').replace(/>/g, '%3E').replace(/#/g, '%23').replace(/"/g, "'")}")`;
})();

const CSS = `
.lv-rain .rn-sheet{position:absolute;inset:3% 3.5%;background:color-mix(in oklab,var(--bg) 92%,#fff);background-image:${noiseUrl(0.8, 200, 3, 0.13)};background-size:200px 200px;box-shadow:0 calc(1*var(--u)) calc(3*var(--u)) rgba(0,0,0,.28);will-change:transform}
.lv-rain .rn-desk{position:absolute;inset:0;background:color-mix(in oklab,var(--bg) 60%,#000)}
.lv-rain .rn-st{position:absolute;left:0;top:0;font-family:var(--lv-font,${FONT.heavy});text-transform:uppercase;line-height:1;white-space:nowrap;padding:.1em .26em .08em;border:.075em solid currentColor;border-radius:.14em;color:var(--fg);-webkit-mask-image:${INKMASK};mask-image:${INKMASK};-webkit-mask-size:calc(18*var(--u));mask-size:calc(18*var(--u));will-change:transform,opacity}
.lv-rain .rn-st.now{color:var(--ac)}
.lv-rain.lv-preview .rn-st{-webkit-mask-image:none;mask-image:none}
`;

interface Stamp {
  el: HTMLElement;
  at: number;
  r: number;
}

class Rain extends Kinetic {
  desk: HTMLElement;
  sheets: { el: HTMLElement; at: number; out: boolean }[] = [];
  stamps: Stamp[] = [];
  places: { x: number; y: number; size: number; text: string }[] = [];
  shownLine = '';
  shownWord = -2;
  constructor(root: HTMLElement, ctx: StyleContext) {
    super(root, ctx, 'rain', CSS);
    this.desk = h('div', 'rn-desk lv-bgx', this.el);
  }
  /** Lay the line out as rows of stamps on the sheet (units of --u, sheet is ~93 x 53). */
  layout(ws: string[], title: boolean): void {
    const fam = this.ctx.fontFamily ?? FONT.heavy;
    const ts = this.ctx.look.textScale || 1;
    const SW = 86;
    const SH = 49;
    let size = (title ? 13 : 17) * ts;
    // until the stamp face loads, the fallback measures narrow: leave room for the real one
    const slack = document.fonts?.check?.(`400 100px ${fam}`) ? 1 : 1.18;
    let rows: { t: string; w: number }[][] = [];
    for (let k = 0; k < 40; k++) {
      rows = [[]];
      let lw = 0;
      let ok = true;
      for (const t of ws) {
        const w = ((measure(t.toUpperCase(), `400 100px ${fam}`) / 100) * slack + 0.67) * size;
        if (w > SW) ok = false;
        if (lw > 0 && lw + size * 0.35 + w > SW) {
          rows.push([]);
          lw = 0;
        }
        rows[rows.length - 1].push({ t, w });
        lw += (lw > 0 ? size * 0.35 : 0) + w;
      }
      if (ok && rows.length * size * 1.45 <= SH) break;
      size *= 0.93;
    }
    this.places = [];
    const rh = size * 1.45;
    let y = (53 - rows.length * rh) / 2 + size * 0.2;
    rows.forEach((r, ri) => {
      const rw = r.reduce((s, x) => s + x.w, 0) + size * 0.35 * (r.length - 1);
      let x = (93 - rw) / 2 + (hash(ri * 3.7 + ws.length) - 0.5) * Math.max(0, SW - rw) * 0.4;
      for (const it of r) {
        this.places.push({ x, y: y + (hash(x) - 0.5) * size * 0.15, size, text: it.t });
        x += it.w + size * 0.35;
      }
      y += rh;
    });
  }
  render(c: Changed): void {
    const m = this.model();
    const title = m.mode === 'title';
    const lk = title ? `T|${m.title}` : `L|${m.li}`;
    const ws = title ? [...m.title.split(/\s+/).filter(Boolean)] : m.words;
    if (lk !== this.shownLine) {
      this.shownLine = lk;
      for (const s of this.sheets) if (!s.out) (s.out = true), (s.at = this.clk);
      const el = h('div', 'rn-sheet', this.el);
      this.sheets.push({ el, at: this.clk, out: false });
      this.stamps = [];
      this.shownWord = -1;
      this.layout(ws, title);
      this.lineAt = this.clk;
    }
    const sheet = this.sheets[this.sheets.length - 1].el;
    const upTo = title ? ws.length - 1 : Math.max(0, m.wi);
    if (upTo > this.shownWord) {
      for (let i = this.shownWord + 1; i <= upTo && i < this.places.length; i++) {
        const p = this.places[i];
        const el = h('div', 'rn-st', sheet);
        el.innerHTML = esc(p.text);
        el.style.fontSize = `calc(${p.size.toFixed(3)}*var(--u))`;
        el.style.left = `calc(${p.x.toFixed(3)}*var(--u))`;
        el.style.top = `calc(${p.y.toFixed(3)}*var(--u))`;
        el.style.maskPosition = el.style.webkitMaskPosition = `${Math.round(hash(i * 5.1) * 200)}px ${Math.round(hash(i * 2.9) * 200)}px`;
        this.stamps.push({ el, at: this.clk + (title ? i * 0.22 : 0), r: (hash(i * 7.3 + p.x) - 0.5) * 9 });
      }
      this.shownWord = upTo;
      this.mark({ line: c.line, word: true });
    }
    this.stamps.forEach((s, i) => s.el.classList.toggle('now', !title && i === this.stamps.length - 1));
  }
  protected onTick(): void {
    const amt = Math.min(1, this.amt);
    const still = amt < 0.05;
    for (let i = this.sheets.length - 1; i >= 0; i--) {
      const s = this.sheets[i];
      const t = still ? 99 : this.clk - s.at;
      if (s.out) {
        const k = E.inCubic(t / 0.45);
        if (k >= 1) {
          s.el.remove();
          this.sheets.splice(i, 1);
          continue;
        }
        s.el.style.transform = `translate(${(-k * 115).toFixed(2)}%,${(k * 6).toFixed(2)}%) rotate(${(-k * 8).toFixed(2)}deg)`;
      } else {
        const k = E.outCubic(t / 0.5);
        const jolt = this.stampJolt();
        s.el.style.transform = `translate(${((1 - k) * 110 + jolt).toFixed(3)}%,${(jolt * 0.6).toFixed(3)}%) rotate(${((1 - k) * 6 - 0.6).toFixed(2)}deg)`;
      }
    }
    for (const s of this.stamps) {
      const t = still ? 99 : this.clk - s.at;
      if (t < 0) {
        s.el.style.opacity = '0';
        continue;
      }
      // the stamp comes down hard, then the ink sits
      const fall = 0.13;
      const sc = t < fall ? 1.5 - 0.5 * E.inQuad(t / fall) : 1 - Math.exp(-(t - fall) * 30) * 0.035;
      s.el.style.opacity = t < fall ? '0.22' : '1';
      s.el.style.transform = `rotate(${s.r.toFixed(2)}deg) scale(${sc.toFixed(4)})`;
    }
  }
  stampJolt(): number {
    const last = this.stamps[this.stamps.length - 1];
    if (!last) return 0;
    const t = this.clk - last.at - 0.13;
    if (t < 0 || t > 0.3) return 0;
    return Math.exp(-t * 16) * Math.sin(t * 70) * 0.25 * Math.min(1, this.amt) * (this.calm ? 0.6 : 1);
  }
}

export const rain = def(
  { id: 'rain', name: 'Stamp', vibes: ['paper', 'hype'], description: 'Every word is a rubber stamp slammed onto paper in patchy ink; each new line gets a fresh sheet.', swatch: ['#efe3cb', '#1c2b5e', '#e0352b'] },
  Rain,
);
