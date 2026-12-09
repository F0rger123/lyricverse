import { Base, def, type Changed } from '../base';
import type { StyleContext } from '../types';
import { esc, fitText, FONT, h, retrigger } from '../util';

const INK = '#141016';

const CSS = `
.lv-comic{background:#f3ecd9;--ink:${INK}}
.lv-comic .cm-page{position:absolute;inset:0;background-image:radial-gradient(circle,rgba(20,16,22,.09) 22%,transparent 24%);background-size:calc(1.1*var(--u)) calc(1.1*var(--u))}
.lv-comic .cm-p{position:absolute;overflow:hidden;border:calc(.55*var(--u)) solid var(--ink);background:var(--bg);box-shadow:calc(.6*var(--u)) calc(.6*var(--u)) 0 var(--ink)}
.lv-comic .cm-main{left:3%;top:5%;width:64%;bottom:5%;transform:rotate(-.6deg)}
.lv-comic .cm-side{left:70%;right:3%;top:5%;bottom:5%;transform:rotate(.8deg);background:color-mix(in oklab,var(--bg) 60%,var(--c2))}
.lv-comic .cm-rays{position:absolute;left:50%;top:50%;width:250%;aspect-ratio:1;translate:-50% -50%;background:repeating-conic-gradient(from 0deg,color-mix(in oklab,var(--ac) 30%,transparent) 0 4deg,transparent 4deg 12deg);animation:cmSpin calc(60s / var(--m)) linear infinite}
@keyframes cmSpin{to{rotate:360deg}}
.lv-comic .cm-dots{position:absolute;inset:0;background-image:radial-gradient(circle,var(--ac) 30%,transparent 33%);background-size:calc(1.8*var(--u)) calc(1.8*var(--u));-webkit-mask-image:linear-gradient(160deg,transparent 30%,#000 95%);mask-image:linear-gradient(160deg,transparent 30%,#000 95%);opacity:.55}
.lv-comic .cm-side .cm-dots{background-image:radial-gradient(circle,var(--c3) 30%,transparent 33%);-webkit-mask-image:linear-gradient(0deg,#000,transparent 75%);mask-image:linear-gradient(0deg,#000,transparent 75%)}
.lv-comic .cm-bub{position:absolute;left:7%;right:9%;top:30%;bottom:12%;background:#fffdf6;border:calc(.5*var(--u)) solid var(--ink);border-radius:50%/46%;display:flex;align-items:center;justify-content:center;padding:4% 10%;filter:drop-shadow(calc(.5*var(--u)) calc(.5*var(--u)) 0 var(--ink));transform:scale(calc(1 + var(--pulse)*.015))}
.lv-comic .cm-bub::after{content:"";position:absolute;left:14%;bottom:-11%;width:12%;height:16%;background:#fffdf6;border:calc(.5*var(--u)) solid var(--ink);border-top:0;border-right:0;clip-path:polygon(0 0,100% 0,0 100%);transform:skewX(18deg)}
.lv-comic .cm-txt{text-align:center;font-family:var(--lv-font,${FONT.grotesk});font-weight:800;font-style:italic;text-transform:uppercase;line-height:1.02;letter-spacing:-.005em;color:var(--ink);text-wrap:balance;width:100%}
.lv-comic .cm-txt span{opacity:.18;transition:opacity .15s}
.lv-comic .cm-txt span.on{opacity:1}
.lv-comic .cm-txt span.cur{opacity:1;color:color-mix(in oklab,var(--ac) 55%,var(--ink))}
.lv-comic .cm-burst{position:absolute;right:-2%;top:-3%;width:46%;aspect-ratio:1.35;display:flex;align-items:center;justify-content:center;transform:rotate(-8deg)}
.lv-comic .cm-burst svg{position:absolute;inset:0;width:100%;height:100%;overflow:visible}
.lv-comic .cm-burst polygon{fill:var(--ac);stroke:var(--ink);stroke-width:2.2;stroke-linejoin:round}
.lv-comic .cm-burst polygon.sh{fill:var(--ink);stroke:none;transform:translate(3px,3px)}
.lv-comic .cm-bw{position:relative;max-width:62%;text-align:center;white-space:nowrap;font-family:var(--lv-font,${FONT.heavy});text-transform:uppercase;color:var(--bg);-webkit-text-stroke:calc(.15*var(--u)) var(--ink);paint-order:stroke fill;line-height:1}
.lv-comic .cm-burst.pop{animation:cmPop calc(.35s / var(--m)) cubic-bezier(.2,1.8,.4,1)}
@keyframes cmPop{from{transform:rotate(-20deg) scale(.4)}to{transform:rotate(-8deg) scale(1)}}
.lv-comic .cm-cap{position:absolute;left:6%;right:6%;top:5%;padding:5% 7%;background:#ffe14a;border:calc(.4*var(--u)) solid var(--ink);font-family:${FONT.grotesk};font-weight:800;font-size:calc(1.7*var(--t));text-transform:uppercase;line-height:1.1;color:var(--ink);box-shadow:calc(.4*var(--u)) calc(.4*var(--u)) 0 var(--ink)}
.lv-comic .cm-cap small{display:block;font-weight:500;font-style:italic;text-transform:none;font-size:.8em;margin-top:.3em}
.lv-comic .cm-next{position:absolute;left:8%;right:8%;bottom:7%;font-family:${FONT.grotesk};font-weight:700;font-style:italic;font-size:calc(1.9*var(--t));line-height:1.15;color:var(--fg);text-wrap:balance}
.lv-comic .cm-next b{display:block;font-style:normal;font-family:${FONT.mono};font-size:.6em;letter-spacing:.2em;opacity:.7;margin-bottom:.4em}
.lv-comic .cm-no{position:absolute;right:5%;bottom:3%;font-family:${FONT.mono};font-size:calc(1*var(--u));color:var(--fg);opacity:.6}
`;

function starPoints(n = 14, cx = 50, cy = 37, rx = 50, ry = 37, inner = 0.68): string {
  const out: string[] = [];
  for (let i = 0; i < n * 2; i++) {
    const a = (i / (n * 2)) * Math.PI * 2;
    const k = i % 2 ? inner * (0.85 + ((i * 37) % 11) / 50) : 1 - ((i * 13) % 7) / 40;
    out.push(`${(cx + Math.cos(a) * rx * k).toFixed(1)},${(cy + Math.sin(a) * ry * k).toFixed(1)}`);
  }
  return out.join(' ');
}

class Comic extends Base {
  bub: HTMLElement;
  txt: HTMLElement;
  burst: HTMLElement;
  bw: HTMLElement;
  cap: HTMLElement;
  next: HTMLElement;
  no: HTMLElement;
  constructor(root: HTMLElement, ctx: StyleContext) {
    super(root, ctx, 'comic', CSS);
    h('div', 'cm-page lv-bgx', this.el);
    const main = h('div', 'cm-p cm-main', this.el);
    h('div', 'cm-rays', main);
    h('div', 'cm-dots', main);
    this.bub = h('div', 'cm-bub', main);
    this.txt = h('div', 'cm-txt', this.bub);
    this.burst = h('div', 'cm-burst', main);
    const pts = starPoints();
    this.burst.innerHTML = `<svg viewBox="0 0 100 74" preserveAspectRatio="none"><polygon class="sh" points="${pts}"/><polygon points="${pts}"/></svg>`;
    this.bw = h('div', 'cm-bw', this.burst);
    const side = h('div', 'cm-p cm-side', this.el);
    h('div', 'cm-dots', side);
    this.cap = h('div', 'cm-cap', side);
    this.next = h('div', 'cm-next', side);
    this.no = h('div', 'cm-no', side);
  }
  render(c: Changed): void {
    const m = this.model();
    if (m.mode === 'lyric') this.txt.innerHTML = m.words.map((w, i) => `<span class="${i < m.wi ? 'on' : i === m.wi ? 'cur' : ''}">${esc(w)}</span>`).join(' ');
    else this.txt.innerHTML = `<span class="on">${esc(m.title)}</span>`;
    fitText(this.txt, { max: 7, min: 1.4, box: this.bub, w: 0.8, h: 0.62 });
    const word = m.wi >= 0 ? m.words[m.wi] : m.words[0] ?? '';
    const bwText = (word.replace(/[,.;:]+$/, '') + (m.mode === 'lyric' && m.wi === m.words.length - 1 ? '!' : '')).toUpperCase();
    if (c.word || !this.bw.textContent) {
      this.bw.textContent = bwText;
      if (c.word) retrigger(this.burst, 'pop');
    }
    fitText(this.bw, { max: 6.5, min: 1, box: this.burst, w: 0.6, h: 0.42 });
    this.cap.innerHTML = `${esc(m.title)}${m.artist ? `<small>${esc(m.artist)}</small>` : ''}`;
    const nx = m.mode === 'lyric' ? m.next : m.tag ? m.tag : '';
    this.next.innerHTML = nx ? `<b>${m.mode === 'lyric' ? 'NEXT' : ''}</b>${esc(nx)}` : '';
    this.no.textContent = m.mode === 'lyric' ? `No. ${m.li + 1}` : '';
  }
}

export const comic = def(
  { id: 'comic', name: 'Pop panel', vibes: ['hype', 'paper'], description: 'A pop-art comic page: the line in a speech bubble, the word being sung in a bursting star.', swatch: ['#2b6cff', '#fffbe8', '#ff3355'] },
  Comic,
);
