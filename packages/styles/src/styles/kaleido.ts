import { Base, def, type Changed } from '../base';
import type { StyleContext } from '../types';
import { esc, fitText, FONT, h, hash, hashStr } from '../util';

const CSS = `
.lv-kaleido{background:radial-gradient(circle at 50% 50%,color-mix(in oklab,var(--bg) 80%,var(--c1)),var(--bg) 60%)}
.lv-kaleido .kd-man{position:absolute;left:50%;top:50%;width:max(150cqw,150cqh);height:max(150cqw,150cqh);transform:translate(-50%,-50%) rotate(var(--spin,0deg)) scale(calc(1 + var(--pulse)*.04))}
.lv-kaleido .kd-seg{position:absolute;inset:0;clip-path:polygon(50% 50%,var(--a) 0,var(--b) 0)}
.lv-kaleido .kd-pat{position:absolute;inset:0;transform:rotate(var(--rot,0deg));background:repeating-radial-gradient(circle,transparent 0 calc(3.2*var(--u)),color-mix(in oklab,var(--ac) 22%,transparent) calc(3.2*var(--u)) calc(3.45*var(--u))),repeating-conic-gradient(from 0deg,color-mix(in oklab,var(--c2) 14%,transparent) 0 2deg,transparent 2deg 9deg)}
.lv-kaleido .kd-pat s{position:absolute;width:calc(var(--s)*var(--u));height:calc(var(--s)*var(--u));transform:translate(-50%,-50%) rotate(45deg);background:var(--k);mix-blend-mode:screen;opacity:.85}
.lv-kaleido .kd-pat b{position:absolute;white-space:nowrap;font-family:var(--lv-font,${FONT.wide});font-weight:900;line-height:1;transform:translate(-50%,-50%) rotate(var(--r));letter-spacing:-.02em}
.lv-kaleido .kd-pat i{position:absolute;border-radius:50%;transform:translate(-50%,-50%);border:calc(.25*var(--u)) solid}
.lv-kaleido .kd-pat.new{animation:kdIn .6s cubic-bezier(.2,.8,.2,1)}
@keyframes kdIn{from{opacity:.3;transform:rotate(var(--rot,0deg)) scale(.7)}}
.lv-kaleido .kd-core{position:absolute;left:50%;top:50%;width:calc(44*var(--u));height:calc(44*var(--u));transform:translate(-50%,-50%) scale(calc(1 + var(--pulse)*.05));border-radius:50%;background:radial-gradient(circle,var(--bg) 58%,color-mix(in oklab,var(--bg) 70%,transparent) 70%,transparent 72%);display:flex;align-items:center;justify-content:center}
.lv-kaleido .kd-core::before{content:"";position:absolute;inset:6%;border-radius:50%;border:calc(.35*var(--u)) solid var(--ac);box-shadow:0 0 calc(3*var(--u)) color-mix(in oklab,var(--ac) 60%,transparent),inset 0 0 calc(3*var(--u)) color-mix(in oklab,var(--ac) 30%,transparent)}
.lv-kaleido .kd-wbox{position:relative;width:76%;height:40%;display:flex;align-items:center;justify-content:center}
.lv-kaleido .kd-word{font-family:var(--lv-font,${FONT.wide});font-weight:900;line-height:1;white-space:nowrap;color:var(--fg);letter-spacing:-.03em}
.lv-kaleido .kd-word.new{animation:kdPop .35s cubic-bezier(.2,1.6,.4,1)}
@keyframes kdPop{from{transform:scale(1.4);opacity:.3}}
.lv-kaleido .kd-cap{position:absolute;left:0;right:0;bottom:4%;text-align:center;font-family:${FONT.mono};font-size:calc(1.2*var(--u));letter-spacing:.3em;text-transform:uppercase;color:var(--fg);opacity:.75;text-shadow:0 0 calc(1*var(--u)) var(--bg)}
`;

class Kaleido extends Base {
  man: HTMLElement;
  pats: HTMLElement[] = [];
  word: HTMLElement;
  cap: HTMLElement;
  constructor(root: HTMLElement, ctx: StyleContext) {
    super(root, ctx, 'kaleido', CSS);
    this.man = h('div', 'kd-man', this.el);
    const n = this.preview ? 8 : 12;
    const half = 180 / n;
    const off = 50 * Math.tan((half * Math.PI) / 180);
    for (let i = 0; i < n; i++) {
      const seg = h('div', 'kd-seg', this.man);
      seg.style.setProperty('--a', `${(50 - off - 0.3).toFixed(2)}%`);
      seg.style.setProperty('--b', `${(50 + off + 0.3).toFixed(2)}%`);
      seg.style.transform = `rotate(${i * 2 * half}deg)${i % 2 ? ' scaleX(-1)' : ''}`;
      this.pats.push(h('div', 'kd-pat', seg));
    }
    const core = h('div', 'kd-core', this.el);
    const wb = h('div', 'kd-wbox', core);
    this.word = h('div', 'kd-word', wb);
    this.cap = h('div', 'kd-cap', this.el);
  }
  render(c: Changed): void {
    const m = this.model();
    const w = m.words[Math.max(0, m.wi)] ?? m.title;
    if (c.word || !this.word.textContent) {
      this.word.textContent = w;
      if (c.word) {
        this.word.classList.remove('new');
        void this.word.offsetWidth;
        this.word.classList.add('new');
      }
    }
    fitText(this.word, { max: 7, min: 1.5 });
    this.cap.textContent = m.mode === 'lyric' ? m.words.join(' ') : [m.artist, m.tag].filter(Boolean).join('  ·  ');
    if (c.line || c.word || !this.pats[0].innerHTML) {
      const src = m.mode === 'lyric' ? m.words : m.words.concat(m.artist ? [m.artist] : []);
      const seed = hashStr(src.join(' ') + (m.wi >= 0 ? m.wi : '')) * 1000;
      let html = '';
      const items = this.preview ? 12 : 26;
      for (let k = 0; k < items; k++) {
        const r1 = hash(seed + k * 3.1);
        const r2 = hash(seed + k * 7.7);
        // full circle of content: whatever the pattern's rotation, the wedge always holds something
        const ang = ((r1 - 0.5) * (360 / this.pats.length + 22) * Math.PI) / 180;
        const rad = 16 + r2 * 23;
        const top = 50 - Math.cos(ang) * rad;
        const left = 50 + Math.sin(ang) * rad;
        if (k % 4 === 3) {
          html += `<s style="left:${left}%;top:${top}%;--s:${(0.6 + hash(seed + k * 2.2) * 1.8).toFixed(2)};--k:var(--c${(k % 5) + 1})"></s>`;
        } else if (k % 4 === 2) {
          const sz = 1.5 + hash(seed + k) * 5;
          html += `<i style="left:${left}%;top:${top}%;width:calc(${sz}*var(--u));height:calc(${sz}*var(--u));color:var(--c${(k % 5) + 1});opacity:.75"></i>`;
        } else {
          const word = src[(k + Math.max(0, m.wi)) % Math.max(1, src.length)] ?? '';
          const fs = 1.6 + hash(seed + k * 1.3) * 3.4;
          html += `<b style="left:${left}%;top:${top}%;font-size:calc(${fs}*var(--u));--r:${Math.round((r1 - 0.5) * 140)}deg;color:var(--c${((k + 2) % 5) + 1});opacity:${0.5 + r2 * 0.35}">${esc(this.tx(word))}</b>`;
        }
      }
      for (const p of this.pats) {
        p.innerHTML = html;
        if (c.word) {
          p.classList.remove('new');
          void p.offsetWidth;
          p.classList.add('new');
        }
      }
    }
  }
  protected onTick(_dt: number, t: number): void {
    const rot = `${(Math.sin(t * 0.45) * 9).toFixed(2)}deg`;
    for (const p of this.pats) p.style.setProperty('--rot', rot);
    this.man.style.setProperty('--spin', `${(t * 9) % 360}deg`);
  }
}

export const kaleido = def(
  { id: 'kaleido', name: 'Kaleidoscope', vibes: ['hype'], description: 'The words of the line are mirrored into a turning mandala, with the current word in the eye.', swatch: ['#12061f', '#fff4fb', '#ff5fd2'] },
  Kaleido,
);
