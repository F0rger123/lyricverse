import { Base, def, FitCanvas, type Changed } from '../base';
import { parseHex } from '../color';
import type { AudioState, StyleContext } from '../types';
import { FONT, h, hash, hashStr } from '../util';

const CSS = `
.lv-constellation{background:radial-gradient(120% 90% at 50% 110%,color-mix(in oklab,var(--bg) 70%,var(--c3) 20%),color-mix(in oklab,var(--bg) 75%,#000) 70%)}
.lv-constellation .cn-lab{position:absolute;transform:translate(-50%,calc(-100% - 1.4*var(--u)));white-space:nowrap;font-family:var(--lv-font,${FONT.display});font-weight:300;font-style:italic;font-variation-settings:"opsz" 144;font-size:calc(2.7*var(--t));color:var(--fg);opacity:.22;transition:opacity .5s,font-size .4s,color .4s,text-shadow .4s;letter-spacing:-.01em}
.lv-constellation .cn-lab.on{opacity:.8}
.lv-constellation .cn-lab.cur{opacity:1;font-weight:600;font-size:calc(5.2*var(--t));color:var(--fg);text-shadow:0 0 calc(2.5*var(--u)) color-mix(in oklab,var(--ac) 80%,transparent)}
.lv-constellation .cn-lab.below{transform:translate(-50%,calc(1.4*var(--u)))}
.lv-constellation .cn-meta{position:absolute;left:4%;bottom:5%;font-family:${FONT.mono};font-size:calc(1.2*var(--u));letter-spacing:.25em;text-transform:uppercase;color:var(--fg);opacity:.6}
.lv-constellation .cn-name{position:absolute;right:4%;top:5%;text-align:right;font-family:${FONT.display};font-style:italic;font-weight:300;font-size:calc(1.8*var(--u));color:var(--fg);opacity:.55}
`;

interface Star {
  x: number;
  y: number;
  r: number;
  tw: number;
}

class Constellation extends Base {
  fc: FitCanvas;
  labs: HTMLElement;
  stars: Star[] = [];
  pts: { x: number; y: number }[] = [];
  labels: HTMLElement[] = [];
  wi = -1;
  drawn = 0; // animated count of linked segments
  meta: HTMLElement;
  name: HTMLElement;
  lineBorn = 0;
  constructor(root: HTMLElement, ctx: StyleContext) {
    super(root, ctx, 'constellation', CSS);
    this.fc = new FitCanvas(this.el, 'cn-cv');
    this.labs = h('div', '', this.el);
    this.labs.style.cssText = 'position:absolute;inset:0';
    this.meta = h('div', 'cn-meta', this.el);
    this.name = h('div', 'cn-name', this.el);
    const n = this.preview ? 90 : 260;
    for (let i = 0; i < n; i++) this.stars.push({ x: hash(i * 1.31), y: hash(i * 2.17 + 4), r: 0.3 + hash(i * 3.7) ** 3 * 1.6, tw: hash(i * 5.3) * 6.28 });
  }
  layout(ws: string[], seed: number) {
    const n = ws.length;
    this.pts = ws.map((w, i) => {
      const x = n === 1 ? 0.5 : 0.14 + (0.72 * i) / (n - 1);
      const y = 0.3 + hash(seed * 13 + i * 7.7 + hashStr(w)) * 0.42;
      return { x, y };
    });
  }
  render(c: Changed): void {
    const m = this.model();
    if (c.line || !this.labels.length) {
      this.layout(m.words, m.mode === 'lyric' ? m.li + 1 : 99);
      this.labs.innerHTML = '';
      this.labels = m.words.map((w, i) => {
        const l = h('div', 'cn-lab', this.labs, w);
        const p = this.pts[i];
        l.style.left = `${(p.x * 100).toFixed(2)}%`;
        l.style.top = `${(p.y * 100).toFixed(2)}%`;
        if (i > 0 && p.y < this.pts[i - 1].y - 0.06) l.classList.add('below');
        if (p.y < 0.36) l.classList.add('below');
        return l;
      });
      this.drawn = 0;
      this.lineBorn = this.t;
    }
    this.wi = m.wi;
    this.labels.forEach((l, i) => {
      l.classList.toggle('on', i < m.wi);
      l.classList.toggle('cur', i === m.wi);
    });
    this.meta.textContent = m.mode === 'lyric' ? `${m.title}${m.artist ? ' · ' + m.artist : ''}` : m.tag || 'Now playing';
    this.name.textContent = m.mode === 'lyric' ? `line ${m.li + 1}` : m.artist;
  }
  protected onTick(dt: number, t: number, a: AudioState): void {
    const fc = this.fc;
    fc.sync();
    const g = fc.g;
    const { w, h: hh } = fc;
    g.clearRect(0, 0, w, hh);
    const p = this.ctx.palette;
    const [ar, ag, ab] = parseHex(p.accent).map((v) => Math.round(v * 255));
    const [fr, fg, fb] = parseHex(p.fg).map((v) => Math.round(v * 255));
    const u = Math.min(w, hh * 1.7778) / 100;
    // starfield, slowly drifting
    for (const s of this.stars) {
      const x = ((s.x + t * 0.004 * s.r) % 1) * w;
      const y = s.y * hh;
      const al = 0.25 + 0.35 * Math.sin(t * 1.5 + s.tw) ** 2 + a.treble * 0.2;
      g.fillStyle = `rgba(${fr},${fg},${fb},${al.toFixed(3)})`;
      g.fillRect(x, y, s.r * u * 0.18, s.r * u * 0.18);
    }
    // links between sung words
    const target = Math.max(0, this.wi);
    this.drawn += (target - this.drawn) * (1 - Math.exp(-dt * 7));
    const P = this.pts.map((q) => ({ x: q.x * w, y: q.y * hh }));
    g.lineWidth = Math.max(1, u * 0.14);
    g.strokeStyle = `rgba(${ar},${ag},${ab},0.75)`;
    g.shadowColor = `rgba(${ar},${ag},${ab},0.8)`;
    g.shadowBlur = this.preview ? 0 : u * 1.2;
    g.beginPath();
    for (let i = 0; i < P.length - 1; i++) {
      const k = Math.min(1, Math.max(0, this.drawn - i));
      if (k <= 0) break;
      g.moveTo(P[i].x, P[i].y);
      g.lineTo(P[i].x + (P[i + 1].x - P[i].x) * k, P[i].y + (P[i + 1].y - P[i].y) * k);
    }
    g.stroke();
    // faint dashed guide for the rest of the line
    g.shadowBlur = 0;
    g.setLineDash([u * 0.4, u * 0.9]);
    g.strokeStyle = `rgba(${fr},${fg},${fb},0.14)`;
    g.beginPath();
    for (let i = Math.max(0, Math.floor(this.drawn)); i < P.length - 1; i++) {
      g.moveTo(P[i].x, P[i].y);
      g.lineTo(P[i + 1].x, P[i + 1].y);
    }
    g.stroke();
    g.setLineDash([]);
    // word stars
    P.forEach((q, i) => {
      const on = i <= this.wi;
      const cur = i === this.wi;
      const r = u * (cur ? 0.9 + a.pulse * 0.7 : on ? 0.55 : 0.35);
      const grd = g.createRadialGradient(q.x, q.y, 0, q.x, q.y, r * (cur ? 7 : 4));
      grd.addColorStop(0, on ? `rgba(255,255,255,1)` : `rgba(${fr},${fg},${fb},.5)`);
      grd.addColorStop(0.18, on ? `rgba(${ar},${ag},${ab},.9)` : `rgba(${fr},${fg},${fb},.18)`);
      grd.addColorStop(1, `rgba(${ar},${ag},${ab},0)`);
      g.fillStyle = grd;
      g.beginPath();
      g.arc(q.x, q.y, r * (cur ? 7 : 4), 0, 6.283);
      g.fill();
      if (cur && !this.preview) {
        g.strokeStyle = `rgba(255,255,255,${0.5 * (1 - a.pulse * 0.5)})`;
        g.lineWidth = Math.max(1, u * 0.08);
        g.beginPath();
        g.moveTo(q.x - r * 9, q.y);
        g.lineTo(q.x + r * 9, q.y);
        g.moveTo(q.x, q.y - r * 9);
        g.lineTo(q.x, q.y + r * 9);
        g.stroke();
      }
    });
  }
}

export const constellation = def(
  { id: 'constellation', name: 'Constellation', vibes: ['chill'], description: 'Each word is a star; as the line is sung the stars join up into a constellation.', swatch: ['#070b1f', '#eef1ff', '#ffd36b'] },
  Constellation,
);
