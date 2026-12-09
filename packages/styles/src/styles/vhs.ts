import { Base, def, type Changed } from '../base';
import type { StyleContext } from '../types';
import { esc, fitText, FONT, h, noiseUrl, retrigger } from '../util';

const CSS = `
.lv-vhs{background:radial-gradient(130% 100% at 50% 50%,color-mix(in oklab,var(--bg) 85%,var(--c1)),color-mix(in oklab,var(--bg) 70%,#000) 80%)}
.lv-vhs .vh-world{position:absolute;inset:0}
.lv-vhs .vh-world.jump{animation:vhJump .22s steps(3)}
@keyframes vhJump{0%{transform:translateY(-4%) skewX(4deg)}33%{transform:translateY(3%) skewX(-3deg);filter:hue-rotate(40deg)}66%{transform:translate(-1%,-1%)}100%{transform:none}}
.lv-vhs .vh-main{position:absolute;left:7%;right:7%;top:24%;bottom:26%;display:flex;align-items:center;justify-content:center;text-align:center}
.lv-vhs .vh-line{font-family:var(--lv-font,${FONT.heavy});line-height:.98;letter-spacing:-.01em;color:var(--fg);text-wrap:balance;
  text-shadow:calc((.25 + var(--pulse)*.9)*var(--u)) 0 0 rgba(255,0,60,.75),calc((-.25 - var(--pulse)*.9)*var(--u)) 0 0 rgba(0,220,255,.75),0 0 calc(2*var(--u)) color-mix(in oklab,var(--fg) 35%,transparent);animation:vhWob calc(3s / var(--m)) ease-in-out infinite}
@keyframes vhWob{0%,100%{transform:translateX(0)}48%{transform:translateX(0)}50%{transform:translateX(calc(.4*var(--u)))}52%{transform:translateX(calc(-.2*var(--u)))}}
.lv-vhs .vh-line span{transition:opacity .15s}
.lv-vhs .vh-line .up{opacity:.18}
.lv-vhs .vh-line .now{color:var(--ac)}
.lv-vhs .vh-osd{position:absolute;font-family:${FONT.mono};font-weight:700;font-size:calc(2.4*var(--u));color:#fff;letter-spacing:.06em;text-shadow:calc(.18*var(--u)) 0 0 rgba(255,0,60,.6),calc(-.18*var(--u)) 0 0 rgba(0,220,255,.6),0 0 calc(.8*var(--u)) rgba(255,255,255,.5)}
.lv-vhs .vh-play{left:5%;top:6%}
.lv-vhs .vh-play i{font-style:normal;display:inline-block;animation:vhBlink 1s steps(1) infinite}
@keyframes vhBlink{50%{opacity:0}}
.lv-vhs .vh-sp{right:5%;top:6%}
.lv-vhs .vh-time{left:5%;bottom:7%}
.lv-vhs .vh-date{right:5%;bottom:7%;text-align:right;font-size:calc(1.6*var(--u));max-width:45%;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.lv-vhs .vh-next{position:absolute;left:10%;right:10%;bottom:17%;text-align:center;font-family:${FONT.mono};font-size:calc(1.7*var(--t));color:var(--fg);opacity:.5;text-transform:uppercase}
.lv-vhs .vh-scan{position:absolute;inset:0;pointer-events:none;background:repeating-linear-gradient(0deg,rgba(0,0,0,.28) 0 1px,transparent 1px 3px);mix-blend-mode:multiply}
.lv-vhs .vh-noise{position:absolute;inset:-20%;pointer-events:none;opacity:.14;mix-blend-mode:screen;animation:vhNoise .3s steps(4) infinite}
@keyframes vhNoise{25%{transform:translate(-4%,3%)}50%{transform:translate(3%,-2%)}75%{transform:translate(-2%,-4%)}}
.lv-vhs .vh-track{position:absolute;left:0;right:0;height:9%;pointer-events:none;background:linear-gradient(180deg,transparent,rgba(255,255,255,.12) 40%,rgba(255,255,255,.28) 50%,rgba(255,255,255,.08) 60%,transparent);mix-blend-mode:screen;animation:vhTrack calc(5.5s / var(--m)) linear infinite}
.lv-vhs .vh-track::after{content:"";position:absolute;inset:0;background-image:var(--nz);background-size:120px 40px;opacity:.6}
@keyframes vhTrack{from{top:-10%}to{top:110%}}
.lv-vhs .vh-vig{position:absolute;inset:0;pointer-events:none;box-shadow:inset 0 0 calc(12*var(--u)) rgba(0,0,0,.85);border-radius:calc(2*var(--u))}
.lv-vhs .vh-bars{position:absolute;left:0;right:0;bottom:0;height:3%;background:repeating-linear-gradient(90deg,#000 0 3px,rgba(255,255,255,.2) 3px 4px);opacity:.25}
.lv-vhs.lv-preview .vh-noise{display:none}
`;

function tc(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  const f = Math.floor((ms % 1000) / 33.4);
  return `${Math.floor(s / 3600)}:${String(Math.floor(s / 60) % 60).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}:${String(f).padStart(2, '0')}`;
}

class Vhs extends Base {
  world: HTMLElement;
  line: HTMLElement;
  next: HTMLElement;
  time: HTMLElement;
  date: HTMLElement;
  play: HTMLElement;
  constructor(root: HTMLElement, ctx: StyleContext) {
    super(root, ctx, 'vhs', CSS);
    this.world = h('div', 'vh-world', this.el);
    const main = h('div', 'vh-main', this.world);
    this.line = h('div', 'vh-line', main);
    this.next = h('div', 'vh-next', this.world);
    this.play = h('div', 'vh-osd vh-play', this.el);
    this.play.innerHTML = 'PLAY <i>▶</i>';
    h('div', 'vh-osd vh-sp', this.el, 'SP');
    this.time = h('div', 'vh-osd vh-time', this.el);
    this.date = h('div', 'vh-osd vh-date', this.el);
    const nz = h('div', 'vh-noise', this.el);
    nz.style.backgroundImage = noiseUrl(1.4, 140, 2);
    const tr = h('div', 'vh-track', this.el);
    tr.style.setProperty('--nz', noiseUrl(2.2, 120, 1));
    h('div', 'vh-scan', this.el);
    h('div', 'vh-bars', this.el);
    h('div', 'vh-vig', this.el);
  }
  render(c: Changed): void {
    const m = this.model();
    if (c.line || c.word || !this.line.innerHTML) {
      if (m.mode === 'title') this.line.innerHTML = `<span class="now">${esc(m.title)}</span>`;
      else this.line.innerHTML = m.words.map((w, i) => `<span class="${i > m.wi ? 'up' : i === m.wi ? 'now' : ''}">${esc(w)}</span>`).join(' ');
      this.next.textContent = m.mode === 'title' ? m.artist + (m.tag ? `  //  ${m.tag}` : '') : m.next;
      if (c.line && !this.preview) retrigger(this.world, 'jump');
    }
    this.date.textContent = (this.frame.album || m.artist || 'SIDE A').toUpperCase();
    fitText(this.line, { max: m.mode === 'title' ? 10 : 8, min: 2.5 });
  }
  protected onBeat(s: number, n: number): void {
    if (n % 8 === 0 && s > 0.6 && !this.preview) retrigger(this.world, 'jump');
  }
  protected onTick(): void {
    this.time.textContent = tc(this.pos());
  }
}

export const vhs = def(
  { id: 'vhs', name: 'VHS', vibes: ['hype'], description: 'A worn home tape: tracking lines, split color and the tape counter running with the song.', swatch: ['#121026', '#f4f1ff', '#ffd23f'] },
  Vhs,
);
