import { Base, def, type Changed } from '../base';
import type { StyleContext } from '../types';
import { esc, fitText, FONT, h } from '../util';

const CSS = `
.lv-orbit{background:radial-gradient(70% 70% at 50% 42%,color-mix(in oklab,var(--c1) 22%,var(--bg)),var(--bg) 70%)}
.lv-orbit .ob-sys{position:absolute;left:50%;top:40%;width:0;height:0}
.lv-orbit .ob-disc{position:absolute;left:calc(-14*var(--u));top:calc(-14*var(--u));width:calc(28*var(--u));height:calc(28*var(--u));border-radius:50%;z-index:50;
  background:radial-gradient(circle,var(--bg) 0 7%,transparent 7.5%),repeating-radial-gradient(circle,rgba(0,0,0,.18) 0 1px,transparent 1px 4px),conic-gradient(from var(--spin,0deg),var(--c1),var(--c2),var(--c3),var(--c4),var(--c1));
  box-shadow:0 0 calc(8*var(--u)) color-mix(in oklab,var(--c1) 45%,transparent),inset 0 0 calc(3*var(--u)) rgba(0,0,0,.4);transform:scale(calc(1 + var(--pulse)*.05))}
.lv-orbit .ob-disc::after{content:"";position:absolute;inset:0;border-radius:50%;background:linear-gradient(135deg,rgba(255,255,255,.25),transparent 40%,transparent 60%,rgba(255,255,255,.12))}
.lv-orbit .ob-ring{position:absolute;left:calc(-42*var(--u));top:calc(-12*var(--u));width:calc(84*var(--u));height:calc(24*var(--u));border-radius:50%;border:1px solid color-mix(in oklab,var(--fg) 18%,transparent);transform:rotate(-8deg)}
.lv-orbit .ob-w{position:absolute;left:0;top:0;white-space:nowrap;font-family:var(--lv-font,${FONT.display});font-weight:600;font-variation-settings:"opsz" 72;font-size:calc(2.6*var(--t));color:var(--fg);will-change:transform,opacity}
.lv-orbit .ob-w.now{color:var(--ac);font-weight:800;text-shadow:0 0 calc(1.5*var(--u)) color-mix(in oklab,var(--ac) 50%,transparent)}
.lv-orbit .ob-big{position:absolute;left:8%;right:8%;bottom:9%;height:20%;display:flex;align-items:center;justify-content:center}
.lv-orbit .ob-big b{white-space:nowrap;font-family:var(--lv-font,${FONT.display});font-style:italic;font-weight:900;font-variation-settings:"opsz" 144;line-height:1;letter-spacing:-.03em;color:var(--fg)}
.lv-orbit .ob-big b.new{animation:obIn .5s cubic-bezier(.2,1.3,.4,1)}
@keyframes obIn{from{opacity:0;transform:translateY(-40%) scale(.6)}}
.lv-orbit .ob-meta{position:absolute;left:4%;top:5%;font-family:${FONT.mono};font-size:calc(1.15*var(--u));letter-spacing:.25em;text-transform:uppercase;color:var(--fg);opacity:.6;line-height:1.7}
`;

class Orbit extends Base {
  sys: HTMLElement;
  disc: HTMLElement;
  big: HTMLElement;
  meta: HTMLElement;
  ws: HTMLElement[] = [];
  wi = -1;
  constructor(root: HTMLElement, ctx: StyleContext) {
    super(root, ctx, 'orbit', CSS);
    this.sys = h('div', 'ob-sys', this.el);
    h('div', 'ob-ring', this.sys);
    this.disc = h('div', 'ob-disc', this.sys);
    const bb = h('div', 'ob-big', this.el);
    this.big = h('b', '', bb);
    this.meta = h('div', 'ob-meta', this.el);
  }
  render(c: Changed): void {
    const m = this.model();
    let src = m.words;
    if (m.mode === 'title') src = m.words.concat(m.artist ? m.artist.split(/\s+/) : []);
    else if (m.next) src = m.words.concat(['·'], m.next.split(/\s+/));
    src = src.slice(0, this.preview ? 10 : 18);
    if (c.line || this.ws.length !== src.length) {
      this.ws.forEach((w) => w.remove());
      this.ws = src.map((w) => h('span', 'ob-w', this.sys, w));
    }
    this.wi = m.wi;
    this.ws.forEach((w, i) => w.classList.toggle('now', m.mode === 'lyric' && i === m.wi));
    const bw = m.words[Math.max(0, m.wi)] ?? m.title;
    if (c.word || this.big.textContent !== bw) {
      this.big.textContent = m.mode === 'title' ? m.title : bw;
      if (c.word) {
        this.big.classList.remove('new');
        void this.big.offsetWidth;
        this.big.classList.add('new');
      }
    }
    fitText(this.big, { max: 11, min: 2 });
    this.meta.innerHTML = `${esc(m.title)}<br>${esc(m.artist)}${m.mode === 'title' && m.tag ? '<br>' + esc(m.tag) : ''}`;
  }
  protected onTick(_dt: number, t: number): void {
    const n = this.ws.length;
    if (!n) return;
    const u = Math.min(this.el.clientWidth / 100, (this.el.clientHeight * 1.7778) / 100);
    const rx = 40 * u;
    const ry = 11 * u;
    const tilt = (-8 * Math.PI) / 180;
    for (let i = 0; i < n; i++) {
      const a = t * 0.28 + (i / n) * Math.PI * 2;
      const x0 = Math.cos(a) * rx;
      const y0 = Math.sin(a) * ry;
      const x = x0 * Math.cos(tilt) - y0 * Math.sin(tilt);
      const y = x0 * Math.sin(tilt) + y0 * Math.cos(tilt);
      const depth = Math.sin(a); // >0 = front
      const s = 0.7 + 0.45 * (depth + 1) / 2 + (i === this.wi ? 0.25 : 0);
      const w = this.ws[i];
      w.style.transform = `translate(-50%,-50%) translate(${x.toFixed(1)}px,${y.toFixed(1)}px) scale(${s.toFixed(3)})`;
      w.style.opacity = (0.3 + 0.7 * (depth + 1) / 2).toFixed(3);
      w.style.zIndex = depth > 0 ? '60' : '10';
      w.style.filter = depth < -0.3 && !this.preview ? `blur(${((-depth - 0.3) * 0.3 * u).toFixed(2)}px)` : '';
    }
    this.disc.style.setProperty('--spin', `${(t * 40) % 360}deg`);
  }
}

export const orbit = def(
  { id: 'orbit', name: 'Orbit', vibes: ['chill'], description: 'The words of the line circle a spinning record; the current word lands big below it.', swatch: ['#0b0d1e', '#eef0ff', '#8fd3ff'] },
  Orbit,
);
