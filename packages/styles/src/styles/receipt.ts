/**
 * Receipt: a thermal till receipt lying on a bold colored counter, photographed from above.
 * Lines print as they are sung (the line being sung in double-height reverse print, word by word)
 * and the paper feeds up. Real details: torn top, curl shading, uneven thermal ink, barcode.
 */
import { Base, def, type Changed } from '../base';
import type { StyleContext } from '../types';
import { esc, fmtTime, FONT, h, hashStr, noiseUrl } from '../util';

/** Noise in the alpha channel, for uneven thermal print. */
function fadeMask(): string {
  const s = `<svg xmlns='http://www.w3.org/2000/svg' width='300' height='300'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='.035 .9' numOctaves='3' stitchTiles='stitch'/><feColorMatrix values='0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 5 -1.25'/></filter><rect width='100%' height='100%' filter='url(%23n)'/></svg>`;
  return `url("data:image/svg+xml,${s.replace(/</g, '%3C').replace(/>/g, '%3E').replace(/#/g, '%23').replace(/"/g, "'")}")`;
}

const CSS = `
.lv-receipt{background:var(--bg)}
.lv-receipt .rc-floor{position:absolute;inset:0;opacity:.22;mix-blend-mode:multiply}
.lv-receipt .rc-wrap{position:absolute;left:50%;top:-4%;bottom:-6%;width:calc(56*var(--u));transform:translateX(-50%) rotate(-2.2deg)}
.lv-receipt .rc-shadow{position:absolute;inset:0;transform:translate(calc(1.6*var(--u)),calc(1.2*var(--u)));background:rgba(0,0,0,.28);filter:blur(calc(1.4*var(--u)));clip-path:var(--tear)}
.lv-receipt .rc-paper{position:absolute;inset:0;overflow:hidden;clip-path:var(--tear);
  background:linear-gradient(90deg,#e4e0d6,#f8f6f0 9%,#fbfaf6 50%,#f4f1ea 88%,#dcd7cc),#f8f6f0;color:#26272b}
.lv-receipt .rc-paper::before{content:"";position:absolute;inset:0;background-image:var(--grain);opacity:.3;mix-blend-mode:multiply;pointer-events:none;z-index:2}
.lv-receipt .rc-paper::after{content:"";position:absolute;inset:0;pointer-events:none;z-index:2;background:linear-gradient(172deg,transparent 30%,rgba(0,0,0,.05) 30.3%,transparent 31.5%),linear-gradient(185deg,transparent 64%,rgba(255,255,255,.6) 64.4%,rgba(0,0,0,.05) 65%,transparent 66.5%)}
.lv-receipt .rc-feed{position:absolute;left:0;right:0;bottom:6%;padding:0 calc(3.4*var(--u));display:flex;flex-direction:column;font-family:${FONT.mono};font-size:calc(1.75*var(--t));line-height:1.45;text-transform:uppercase;will-change:transform}
.lv-receipt .rc-hd,.lv-receipt .it,.lv-receipt .tot,.lv-receipt .bar{-webkit-mask-image:var(--fade);mask-image:var(--fade);-webkit-mask-size:300px;mask-size:300px}
.lv-receipt .rc-hd{text-align:center;padding:calc(6*var(--u)) 0 calc(1*var(--u))}
.lv-receipt .rc-hd b{display:block;font-family:${FONT.heavy};font-weight:400;font-size:2.3em;line-height:1;letter-spacing:-.01em;margin-bottom:.25em}
.lv-receipt .rule{border-top:calc(.22*var(--u)) dashed currentColor;margin:.7em 0;opacity:.85}
.lv-receipt .it{display:flex;justify-content:space-between;gap:1.5em}
.lv-receipt .it span:first-child{flex:1}
.lv-receipt .cur{margin:.35em -.35em;padding:.18em .35em .22em;background:#26272b;color:#fbfaf6;font-weight:700;font-size:2.9em;line-height:1.02;letter-spacing:-.02em}
.lv-receipt .cur .w{display:inline-block}
.lv-receipt .cur .w.new{animation:rcPrint .14s steps(4) both}
@keyframes rcPrint{from{clip-path:inset(0 100% 0 0)}to{clip-path:inset(0 0 0 0)}}
.lv-receipt .tot{display:flex;justify-content:space-between;font-weight:700;font-size:1.3em}
.lv-receipt .bar{height:calc(7*var(--u));margin:1em 8% .4em;background:var(--barcode)}
.lv-receipt .thx{text-align:center;letter-spacing:.3em}
.lv-receipt .rc-feed.kick{animation:rcFeed .3s cubic-bezier(.3,.7,.2,1) both}
@keyframes rcFeed{from{transform:translateY(var(--dy,0))}to{transform:none}}
.lv-preview.lv-receipt .rc-wrap{width:calc(70*var(--u))}
`;

class Receipt extends Base {
  feed: HTMLElement;
  constructor(root: HTMLElement, ctx: StyleContext) {
    super(root, ctx, 'receipt', CSS);
    const floor = h('div', 'rc-floor lv-bgx', this.el);
    floor.style.backgroundImage = noiseUrl(0.5, 240, 3);
    const wrap = h('div', 'rc-wrap', this.el);
    // torn top edge
    let tear = 'polygon(0 100%,0 3%';
    for (let i = 1; i <= 24; i++) tear += `,${((i / 24) * 100).toFixed(2)}% ${(i % 2 ? 1.6 : 3) + (i % 3) * 0.4}%`;
    wrap.style.setProperty('--tear', tear + ',100% 100%)');
    h('div', 'rc-shadow', wrap);
    const paper = h('div', 'rc-paper', wrap);
    paper.style.setProperty('--grain', noiseUrl(0.9, 200, 3));
    this.feed = h('div', 'rc-feed', paper);
    this.feed.style.setProperty('--fade', fadeMask());
  }

  private header(): string {
    const f = this.frame;
    return `<div class="rc-hd"><b>${esc(f.title || 'Now playing')}</b>${esc(f.artist)}${f.album ? `<br>${esc(f.album)}` : ''}</div><div class="rule"></div>`;
  }

  private barcode(seed: string): string {
    let x = 0;
    let g = '';
    for (let i = 0; i < 46; i++) {
      const w = 1 + Math.floor(hashStr(seed + i) * 3);
      if (i % 2 === 0) g += `,#26272b ${x}px ${x + w}px`;
      else g += `,transparent ${x}px ${x + w}px`;
      x += w;
    }
    return `repeating-linear-gradient(90deg${g},transparent ${x}px ${x * 1.02}px)`;
  }

  render(c: Changed): void {
    const f = this.frame;
    const m = this.model();
    const title = m.mode === 'title';
    // Items: every line already sung, newest at the bottom (keep the slip a sane length).
    let html = this.header();
    if (f.hasLyrics) {
      const upto = m.mode === 'lyric' ? m.li : f.lines.findIndex((l) => l.startMs > f.positionMs) - 1;
      const from = Math.max(0, (upto < 0 ? f.lines.length : upto) - 12);
      const last = upto < 0 ? (f.positionMs > (f.lines[0]?.startMs ?? 0) ? f.lines.length - 1 : -1) : upto;
      for (let i = from; i <= last; i++) {
        const l = f.lines[i];
        if (i === m.li && !title) continue;
        if (!l.text.trim()) html += `<div class="rule"></div>`;
        else html += `<div class="it"><span>${esc(l.text)}</span><span>${fmtTime(l.startMs)}</span></div>`;
      }
    }
    if (!title) {
      html += `<div class="cur">${m.words.slice(0, Math.max(1, m.wi + 1)).map((w) => `<span class="w">${esc(w)}</span>`).join(' ')}</div>`;
    } else {
      html += `<div class="rule"></div><div class="tot"><span>${f.hasLyrics ? (m.tag || 'Interlude') : 'Instrumental'}</span><span>${fmtTime(f.positionMs)}</span></div>`;
      html += `<div class="bar" style="--barcode:${this.barcode(f.title + f.artist)}"></div><div class="thx">${esc(f.artist || 'thank you')}</div>`;
    }
    const sig = `${title}|${m.li}|${f.title}`;
    if (this.feed.dataset.sig !== sig) {
      const before = this.feed.offsetHeight;
      this.feed.dataset.sig = sig;
      this.feed.innerHTML = html;
      const dy = this.feed.offsetHeight - before;
      if (c.line && dy > 0 && dy < this.el.clientHeight * 0.6) {
        this.feed.style.setProperty('--dy', `${dy}px`);
        this.feed.classList.remove('kick');
        void this.feed.offsetWidth;
        this.feed.classList.add('kick');
      }
    } else {
      // print the words sung so far; the newest one runs through the print head
      const cur = this.feed.querySelector<HTMLElement>('.cur');
      if (cur) {
        const n = Math.max(1, m.wi + 1);
        while (cur.children.length > n) cur.lastElementChild!.remove();
        while (cur.children.length < n && cur.children.length < m.words.length) {
          cur.append(' ');
          const w = h('span', 'w new', cur, m.words[cur.children.length]);
          void w;
        }
      }
      const tot = this.feed.querySelector('.tot span:last-child');
      if (tot) tot.textContent = fmtTime(f.positionMs);
    }
  }
}

export const receipt = def(
  { id: 'receipt', name: 'Receipt', vibes: ['chill', 'paper'], description: 'A till receipt on a bold counter. Each line prints as it is sung, the current one in big reverse print.', swatch: ['#ffb703', '#141414', '#e63946'] },
  Receipt,
);
