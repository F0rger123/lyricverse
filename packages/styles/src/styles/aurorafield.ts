import { Base, def, FitCanvas } from '../base';
import type { AudioState, StyleContext } from '../types';
import { esc, fitText, FONT, h } from '../util';
import { drawAurora, starField } from './aurora';

const CSS = `
.lv-aufield{background:linear-gradient(180deg,var(--bg),color-mix(in oklab,var(--c1) 18%,var(--bg)) 70%,var(--bg))}
.lv-aufield .af-sky{position:absolute;inset:0}
.lv-aufield .au-stars{position:absolute;inset:0 0 30% 0}
.lv-aufield .au-stars i{position:absolute;border-radius:50%;background:#fff;animation:afTw calc(4s / var(--m)) ease-in-out infinite alternate}
@keyframes afTw{to{opacity:.15}}
.lv-aufield canvas.af-c{filter:blur(calc(1.6*var(--u))) saturate(1.3);mix-blend-mode:screen;opacity:.95}
.lv-aufield .af-refl{position:absolute;left:0;right:0;top:72%;bottom:0;overflow:hidden;opacity:.45;-webkit-mask-image:linear-gradient(#000,transparent 85%);mask-image:linear-gradient(#000,transparent 85%)}
.lv-aufield .af-refl canvas{transform:scaleY(-1);transform-origin:50% 0;top:0!important;height:260%!important;filter:blur(calc(2.4*var(--u))) saturate(1.2)}
.lv-aufield svg.af-hills{position:absolute;left:0;width:100%;bottom:26%;height:22%}
.lv-aufield .af-lake{position:absolute;left:0;right:0;top:74%;bottom:0;background:linear-gradient(180deg,color-mix(in oklab,var(--bg) 70%,#000),color-mix(in oklab,var(--bg) 40%,#000));opacity:.55}
.lv-aufield .af-shim{position:absolute;left:0;right:0;top:74.5%;height:calc(.25*var(--u));background:linear-gradient(90deg,transparent,color-mix(in oklab,var(--ac) 70%,#fff),transparent);opacity:calc(.35 + var(--pulse)*.5)}
.lv-aufield .af-title{position:absolute;left:5%;right:30%;bottom:9%;height:12%;display:flex;align-items:flex-end}
.lv-aufield .af-title b{display:block;font-family:var(--lv-font,${FONT.display});font-weight:300;font-style:italic;font-variation-settings:"opsz" 144,"SOFT" 100;letter-spacing:-.02em;line-height:1;color:var(--fg);white-space:nowrap;text-shadow:0 0 calc(2*var(--u)) color-mix(in oklab,var(--ac) 50%,transparent)}
.lv-aufield .af-meta{position:absolute;left:5.2%;bottom:5%;font-family:${FONT.mono};font-size:calc(1.15*var(--u));letter-spacing:.3em;text-transform:uppercase;color:var(--fg);opacity:.65}
.lv-aufield .af-bpm{position:absolute;right:5%;bottom:5%;text-align:right;font-family:${FONT.mono};font-size:calc(1.15*var(--u));letter-spacing:.3em;color:var(--fg);opacity:.6}
.lv-aufield .af-bpm i{display:inline-block;width:calc(.8*var(--u));height:calc(.8*var(--u));border-radius:50%;background:var(--ac);margin-right:calc(.8*var(--u));transform:scale(calc(.6 + var(--pulse)*.8));box-shadow:0 0 calc(1.5*var(--u)) var(--ac)}
.lv-aufield .af-line{position:absolute;right:5%;left:45%;bottom:10%;text-align:right;font-family:var(--lv-font,${FONT.display});font-style:italic;font-weight:300;font-size:calc(2.3*var(--t));color:var(--fg);opacity:.85;text-wrap:balance}
`;

class AuroraField extends Base {
  cv: FitCanvas;
  rc: FitCanvas;
  title: HTMLElement;
  meta: HTMLElement;
  bpm: HTMLElement;
  line: HTMLElement;
  cols: string[] = [];
  constructor(root: HTMLElement, ctx: StyleContext) {
    super(root, ctx, 'aufield', CSS);
    const sky = h('div', 'af-sky lv-bgx', this.el);
    h('div', 'au-stars', sky).innerHTML = starField(this.preview ? 40 : 130, 7);
    this.cv = new FitCanvas(this.el, 'af-c', 0.35);
    const refl = h('div', 'af-refl', this.el);
    this.rc = new FitCanvas(refl, '', 0.25);
    h('div', 'af-lake', this.el);
    h('div', 'af-shim', this.el);
    const hills = h('div', '', this.el);
    hills.innerHTML = `<svg class="af-hills" viewBox="0 0 1600 200" preserveAspectRatio="none"><path d="M0,140 L120,90 L210,120 L330,40 L420,100 L520,70 L640,130 L760,60 L860,110 L990,30 L1100,105 L1220,75 L1340,125 L1450,65 L1600,110 L1600,200 L0,200Z" fill="color-mix(in oklab,var(--bg) 55%,#000)"/><path d="M0,170 L160,130 L300,160 L460,120 L620,165 L800,135 L960,170 L1140,130 L1320,165 L1480,140 L1600,160 L1600,200 L0,200Z" fill="color-mix(in oklab,var(--bg) 35%,#000)"/></svg>`;
    const tb = h('div', 'af-title', this.el);
    this.title = h('b', '', tb);
    this.meta = h('div', 'af-meta', this.el);
    this.bpm = h('div', 'af-bpm', this.el);
    this.line = h('div', 'af-line', this.el);
    this.onContext();
  }
  protected onContext(): void {
    const p = this.ctx.palette;
    this.cols = [p.accent, p.colors[1] ?? p.accent, p.colors[0] ?? p.accent];
  }
  render(): void {
    const m = this.model();
    this.title.textContent = m.title;
    fitText(this.title, { max: 9, min: 3 });
    this.meta.textContent = [m.artist, m.mode === 'title' ? m.tag : ''].filter(Boolean).join('  ·  ');
    this.line.innerHTML = m.mode === 'lyric' ? esc(m.words.join(' ')) : '';
    this.bpm.style.display = m.mode === 'lyric' ? 'none' : '';
  }
  protected onBeat(): void {
    this.bpm.innerHTML = `<i></i>${Math.round(this.audio.bpm || 100)} BPM`;
  }
  protected onTick(_dt: number, t: number, a: AudioState): void {
    this.cv.sync();
    this.rc.sync();
    const opts = { top: 0.0, height: 0.5, bands: this.preview ? 2 : 3 };
    drawAurora(this.cv, this.cols, t * 0.6, a.energy, a.pulse, opts);
    if (!this.preview) drawAurora(this.rc, this.cols, t * 0.6, a.energy, a.pulse, opts);
  }
}

export const aurorafield = def(
  { id: 'aurorafield', name: 'Aurora field', vibes: ['none', 'chill'], description: 'For songs without words: northern lights over dark hills and a still lake, breathing with the music.', swatch: ['#040c16', '#eaf4ff', '#7cffc4'] },
  AuroraField,
);
