import { Base, def, type Changed } from '../base';
import type { StyleContext } from '../types';
import { esc, fitText, FONT, h } from '../util';
import { wordSpans } from './common';

const CSS = `
.lv-vinyl{background:radial-gradient(90% 120% at 25% 50%,color-mix(in oklab,var(--c4) 45%,var(--bg)),var(--bg) 72%)}
.lv-vinyl .vn-svg{position:absolute;left:-5%;top:50%;width:62%;aspect-ratio:1;transform:translateY(-50%)}
.lv-vinyl .vn-svg svg{width:100%;height:100%;overflow:visible;filter:drop-shadow(0 calc(2*var(--u)) calc(3*var(--u)) rgba(0,0,0,.45))}
.lv-vinyl .vn-lyr{position:absolute;left:58%;right:4%;top:14%;bottom:14%;display:flex;flex-direction:column;justify-content:center}
.lv-vinyl .vn-line{font-family:var(--lv-font,${FONT.display});font-weight:800;font-variation-settings:"opsz" 144;line-height:.98;letter-spacing:-.02em;color:var(--fg)}
.lv-vinyl .vn-line span{transition:opacity .25s,color .25s}
.lv-vinyl .vn-line .up{opacity:.22}
.lv-vinyl .vn-line .now{color:var(--ac)}
.lv-vinyl .vn-nx{margin-top:calc(2.4*var(--u));font-family:${FONT.mono};font-size:calc(1.5*var(--t));letter-spacing:.06em;color:color-mix(in oklab,var(--fg) 60%,var(--ac));line-height:1.4}
.lv-vinyl .vn-side{position:absolute;right:4%;top:5%;font-family:${FONT.mono};font-size:calc(1.1*var(--u));letter-spacing:.3em;text-transform:uppercase;color:var(--fg);opacity:.6}
`;

class Vinyl extends Base {
  disc!: SVGGElement;
  rim!: SVGGElement;
  tp!: SVGTextPathElement;
  label!: SVGTextPathElement;
  arm!: SVGGElement;
  lyr: HTMLElement;
  line: HTMLElement;
  nx: HTMLElement;
  side: HTMLElement;
  angle = 0;
  constructor(root: HTMLElement, ctx: StyleContext) {
    super(root, ctx, 'vinyl', CSS);
    const wrap = h('div', 'vn-svg', this.el);
    const u = this.uid;
    let grooves = '';
    for (let r = 178; r < 478; r += 5) grooves += `<circle cx="500" cy="500" r="${r}" stroke="${r % 25 < 5 ? '#26262a' : '#161618'}" stroke-width="${r % 40 < 5 ? 3 : 1.4}"/>`;
    wrap.innerHTML = `<svg viewBox="-60 -60 1120 1120" aria-hidden="true">
<defs>
<path id="vr${u}" d="M500,500 m-530,0 a530,530 0 1,1 1060,0 a530,530 0 1,1 -1060,0"/>
<path id="vl${u}" d="M500,500 m-120,0 a120,120 0 1,1 240,0 a120,120 0 1,1 -240,0"/>
<linearGradient id="vs${u}" x1="0" y1="0" x2="1" y2="1"><stop offset=".3" stop-color="#fff" stop-opacity="0"/><stop offset=".48" stop-color="#fff" stop-opacity=".14"/><stop offset=".52" stop-color="#fff" stop-opacity=".14"/><stop offset=".7" stop-color="#fff" stop-opacity="0"/></linearGradient>
<radialGradient id="vg${u}"><stop offset=".6" style="stop-color:var(--ac)"/><stop offset="1" style="stop-color:color-mix(in oklab,var(--ac) 70%,#000)"/></radialGradient>
</defs>
<g class="rim"><text font-family="Space Mono" font-size="25" letter-spacing="8" style="fill:color-mix(in oklab,var(--fg) 55%,transparent)"><textPath href="#vr${u}" class="rimtp"></textPath></text></g>
<circle cx="500" cy="500" r="484" fill="#0b0b0c"/>
<g class="disc"><g fill="none">${grooves}</g>
<circle cx="500" cy="500" r="168" fill="url(#vg${u})"/>
<circle cx="500" cy="500" r="152" fill="none" stroke="#000" stroke-opacity=".22" stroke-width="2"/>
<text font-family="Fraunces Variable, Fraunces" font-weight="900" font-style="italic" font-size="32" style="fill:var(--bg)"><textPath href="#vl${u}" class="lab"></textPath></text>
<text x="500" y="512" text-anchor="middle" font-family="Space Mono" font-size="22" style="fill:var(--bg)">33</text></g>
<circle cx="500" cy="500" r="484" fill="url(#vs${u})"/>
<circle cx="500" cy="500" r="11" style="fill:var(--bg)"/>
<g class="arm" stroke-linecap="round"><path d="M1010,60 L990,250 L820,420" stroke="#d6cec0" stroke-width="16" fill="none"/><rect x="790" y="400" width="60" height="34" rx="6" fill="#d6cec0" transform="rotate(-45 820 417)"/><circle cx="1010" cy="60" r="34" fill="#2b2b30" stroke="#d6cec0" stroke-width="8"/></g>
</svg>`;
    this.disc = wrap.querySelector('.disc')!;
    this.rim = wrap.querySelector('.rim')!;
    this.tp = wrap.querySelector('.rimtp')!;
    this.label = wrap.querySelector('.lab')!;
    this.arm = wrap.querySelector('.arm')!;
    this.lyr = h('div', 'vn-lyr', this.el);
    this.line = h('div', 'vn-line', this.lyr);
    this.nx = h('div', 'vn-nx', this.lyr);
    this.side = h('div', 'vn-side', this.el);
  }
  render(_c: Changed): void {
    const m = this.model();
    this.line.innerHTML = m.mode === 'lyric' ? wordSpans(m.words, m.wi) : m.words.map((w, j) => `<span class="${j === m.wi ? 'now' : ''}">${esc(w)}</span>`).join(' ');
    const nx = m.mode === 'lyric' ? m.next : m.artist;
    this.nx.textContent = nx;
    fitText(this.line, { max: 6.6, min: 2.2, box: this.lyr, h: 0.8 });
    const rimText = (m.mode === 'lyric' ? m.next || m.title : `${m.title} · ${m.artist}`).toUpperCase();
    if (this.tp.textContent?.indexOf(rimText) !== 0) this.tp.textContent = `${rimText}   /   `.repeat(Math.max(2, Math.ceil(160 / (rimText.length + 7))));
    const lab = `${m.title.toUpperCase()}  ·  ${m.artist.toUpperCase()}  ·  SIDE A  ·  `;
    if (this.label.textContent !== lab) this.label.textContent = lab.length > 46 ? `${m.title.toUpperCase().slice(0, 34)}  ·  SIDE A  ·  ` : lab;
    this.side.textContent = m.mode === 'lyric' ? `Track ${String(m.li + 1).padStart(2, '0')}` : m.tag || 'Side A';
  }
  protected onTick(dt: number, t: number): void {
    this.angle = (this.angle + dt * 198) % 360; // 33 rpm
    this.disc.setAttribute('transform', `rotate(${this.angle} 500 500)`);
    this.rim.setAttribute('transform', `rotate(${(-t * 8) % 360} 500 500)`);
    const p = this.frame.durationMs ? this.pos() / this.frame.durationMs : 0;
    this.arm.setAttribute('transform', `rotate(${-6 + Math.min(1, p) * 14 + this.audio.pulse * 0.6} 1010 60)`);
  }
}

export const vinyl = def(
  { id: 'vinyl', name: 'Vinyl', vibes: ['chill'], description: 'The record turns at 33 and the line plays out beside it. The next line circles the rim.', swatch: ['#0b2a29', '#f3e7d3', '#ff7a45'] },
  Vinyl,
);
