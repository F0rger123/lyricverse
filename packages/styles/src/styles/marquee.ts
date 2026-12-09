import { Base, def, type Changed } from '../base';
import type { StyleContext } from '../types';
import { esc, FONT, h } from '../util';

const CSS = `
.lv-marquee{background:var(--bg);color:var(--fg)}
.lv-marquee .mq-tilt{position:absolute;left:-10%;right:-10%;top:50%;transform:translateY(-50%) rotate(-5deg) skewX(-6deg)}
.lv-marquee .row{position:relative;white-space:nowrap;font-family:var(--lv-font,${FONT.tall});text-transform:uppercase;font-size:calc(14.5*var(--t));line-height:1.04;will-change:transform}
.lv-marquee .row>div{display:inline-block}
.lv-marquee .r1,.lv-marquee .r3{color:transparent;-webkit-text-stroke:calc(.25*var(--u)) var(--fg);opacity:.85}
.lv-marquee .r2{color:var(--ac);padding:calc(.4*var(--u)) 0}
.lv-marquee .r2 em{font-style:normal;color:var(--ac);background:var(--fg);padding:0 .12em;box-shadow:0 0 0 calc(.2*var(--u)) var(--fg)}
.lv-marquee .r2 .up{opacity:.45}
.lv-marquee .sep{display:inline-block;margin:0 .35em;color:var(--ac);-webkit-text-stroke:0;transform:translateY(-.06em)}
.lv-marquee .r1 .sep,.lv-marquee .r3 .sep{color:transparent}
.lv-marquee .mq-band{position:absolute;left:0;right:0;height:calc(3*var(--u));background:var(--fg);color:var(--bg);font-family:${FONT.mono};font-size:calc(1.2*var(--u));display:flex;align-items:center;white-space:nowrap;overflow:hidden;letter-spacing:.3em;text-transform:uppercase}
.lv-marquee .mq-top{top:0}
`;

class Row {
  x = 0;
  w = 1;
  constructor(readonly el: HTMLElement, readonly speed: number) {}
}

class Marquee extends Base {
  rows: Row[];
  band: HTMLElement;
  bandX = 0;
  boost = 0;
  lastKey = '';
  constructor(root: HTMLElement, ctx: StyleContext) {
    super(root, ctx, 'marquee', CSS);
    const tilt = h('div', 'mq-tilt', this.el);
    this.rows = [
      new Row(h('div', 'row r1', tilt), -28),
      new Row(h('div', 'row r2', tilt), 40),
      new Row(h('div', 'row r3', tilt), -22),
    ];
    this.band = h('div', 'mq-band mq-top', this.el);
  }
  private fill(row: Row, html: string) {
    // two identical halves so the loop is seamless
    const unit = `<div>${html}<span class="sep">✶</span></div>`;
    let rep = unit;
    row.el.innerHTML = rep;
    const one = (row.el.firstElementChild as HTMLElement).offsetWidth || 1;
    const vw = this.el.clientWidth * 1.3 || 1000;
    const n = Math.max(1, Math.ceil(vw / one));
    rep = unit.repeat(n);
    row.el.innerHTML = rep + rep;
    row.w = one * n;
  }
  render(c: Changed): void {
    const m = this.model();
    const before = m.mode === 'lyric' ? m.prev || m.title : m.artist || m.title;
    const after = m.mode === 'lyric' ? m.next || m.title : m.tag || m.title;
    const key = `${before}|${after}|${this.el.clientWidth}`;
    if (c.line || key !== this.lastKey) {
      this.lastKey = key;
      this.fill(this.rows[0], esc(before));
      this.fill(this.rows[2], esc(after));
    }
    const cur = m.words.map((w, j) => (j === m.wi ? `<em>${esc(w)}</em>` : `<span class="${j < m.wi || m.mode === 'title' ? '' : 'up'}">${esc(w)}</span>`)).join(' ');
    this.fill(this.rows[1], cur);
    this.band.textContent = `${m.title} — ${m.artist} — `.repeat(12);
  }
  protected onBeat(s: number): void {
    this.boost = Math.max(this.boost, s);
  }
  protected onTick(dt: number): void {
    this.boost *= Math.exp(-dt * 4);
    const k = 1 + this.boost * 2.5;
    for (const r of this.rows) {
      r.x += (r.speed * k * dt * this.el.clientWidth) / 1000;
      if (r.w > 1) r.x = ((r.x % r.w) + r.w) % r.w;
      r.el.style.transform = `translateX(${-r.x}px)`;
    }
    this.bandX = (this.bandX + dt * 30) % 2000;
    this.band.style.textIndent = `${-this.bandX}px`;
  }
}

export const marquee = def(
  { id: 'marquee', name: 'Marquee', vibes: ['hype'], description: 'Three bands of type slide past. The middle band is the line being sung.', swatch: ['#ff5b1f', '#1a0d06', '#fff4e8'] },
  Marquee,
);
