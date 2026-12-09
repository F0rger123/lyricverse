/**
 * Echo: one word, huge, with a stack of solid colored echoes cascading down behind it like a
 * delay pedal. The echoes land a beat behind the word and the stack breathes with the bass.
 */
import { Base, def, type Changed } from '../base';
import type { StyleContext } from '../types';
import { esc, fitText, FONT, h } from '../util';

const N = 6;

const CSS = `
.lv-echo{background:var(--bg);color:var(--fg)}
.lv-echo .ec-box{position:absolute;left:4%;right:4%;top:10%;height:62%;display:flex;align-items:center;justify-content:center}
.lv-echo .ec-stack{position:relative;font-family:var(--lv-font,${FONT.grotesk});font-weight:800;font-variation-settings:"opsz" 96;letter-spacing:-.055em;line-height:.9;white-space:nowrap;--sp:calc(.085em + var(--bass)*.05em)}
.lv-echo .ec-l{display:block;padding:0 .06em}
.lv-echo .ec-l+.ec-l{position:absolute;left:0;top:0}
.lv-echo .ec-l.e{color:color-mix(in oklab,var(--ac) calc(100% - var(--k)*13%),var(--bg));transform:translateY(calc(var(--k)*var(--sp)));z-index:calc(10 - var(--k))}
.lv-echo .ec-l.main{position:relative;color:var(--fg);z-index:20;transform:translateY(calc(var(--pulse)*-.03em))}
.lv-echo .new .ec-l.main{animation:ecIn .42s cubic-bezier(.18,1.4,.4,1) both}
.lv-echo .new .ec-l.e{animation:ecEcho .6s cubic-bezier(.2,1.2,.3,1) both;animation-delay:calc(70ms + var(--k)*55ms)}
@keyframes ecIn{from{transform:translateY(-.35em) scale(1.12);opacity:0}40%{opacity:1}to{transform:none}}
@keyframes ecEcho{from{transform:translateY(0);opacity:0}30%{opacity:1}}
.lv-echo .ec-line{position:absolute;left:8%;right:8%;bottom:9%;text-align:center;font-family:${FONT.grotesk};font-weight:600;font-size:calc(2.5*var(--t));line-height:1.25;letter-spacing:-.01em;color:var(--fg)}
.lv-echo .ec-line span{opacity:.35;transition:opacity .2s}
.lv-echo .ec-line span.on{opacity:1}
.lv-echo .ec-line span.now{color:var(--ac);opacity:1}
.lv-echo .ec-line.title{font-weight:500;opacity:.8}
.lv-preview.lv-echo .ec-line{display:none}
.lv-preview.lv-echo .ec-box{top:5%;height:80%}
`;

class Echo extends Base {
  box: HTMLElement;
  line: HTMLElement;
  constructor(root: HTMLElement, ctx: StyleContext) {
    super(root, ctx, 'echo', CSS);
    this.box = h('div', 'ec-box', this.el);
    this.line = h('div', 'ec-line', this.el);
  }

  render(c: Changed): void {
    const m = this.model();
    const title = m.mode === 'title';
    const word = title ? m.title : m.words[Math.max(0, m.wi)] ?? '';
    const sig = `${title}|${m.li}|${word}|${m.wi}`;
    if (this.box.dataset.sig !== sig) {
      const fresh = !!this.box.dataset.sig && (c.word || c.line);
      this.box.dataset.sig = sig;
      let html = `<div class="ec-stack${fresh ? ' new' : ''}"><span class="ec-l main kin">${esc(word)}</span>`;
      for (let k = N; k >= 1; k--) html += `<span class="ec-l e" style="--k:${k}" aria-hidden="true">${esc(word)}</span>`;
      this.box.innerHTML = html + '</div>';
    }
    const st = this.box.firstElementChild as HTMLElement;
    if (st) fitText(st, { max: title ? 16 : 24, min: 3, box: this.box, w: 0.94, h: 0.62 });
    if (title) {
      this.line.className = 'ec-line title';
      this.line.textContent = m.artist;
    } else {
      this.line.className = 'ec-line';
      this.line.innerHTML = m.words.map((w, j) => `<span class="${j < m.wi ? 'on' : j === m.wi ? 'now' : ''}">${esc(w)}</span>`).join(' ');
    }
  }
}

export const echo = def(
  { id: 'echo', name: 'Echo', vibes: ['hype', 'chill'], description: 'One word at a time with a stack of colored echoes cascading behind it, breathing with the bass.', swatch: ['#120914', '#fff1f6', '#ff2e9a'] },
  Echo,
);
