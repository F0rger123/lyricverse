import { def, type Changed } from '../base';
import type { StyleContext } from '../types';
import { esc, fitText, FONT, h } from '../util';
import { E, Kinetic, whenFont } from './kit';

/**
 * Equalizer: the whole line is set huge in condensed type and every letter is a level meter.
 * Letters stretch from the baseline with their frequency band; the word being sung jumps hardest.
 */
const CSS = `
.lv-waveform .wf-box{position:absolute;left:5%;right:5%;top:15%;bottom:14%;display:flex;align-items:flex-end;justify-content:center}
.lv-waveform .wf-line{display:flex;flex-wrap:wrap;justify-content:center;align-items:flex-end;column-gap:.22em;row-gap:.1em;font-family:var(--lv-font,${FONT.tall});line-height:.95;text-transform:uppercase;color:var(--fg);width:100%}
.lv-waveform .wf-w{display:inline-flex;align-items:flex-end;white-space:nowrap;border-bottom:.06em solid var(--fg);padding-bottom:.04em}
.lv-waveform .wf-l{display:inline-block;transform-origin:50% 100%;will-change:transform}
.lv-waveform .wf-w.up .wf-l{color:transparent;-webkit-text-stroke:.025em var(--fg)}
.lv-waveform .wf-w.up{border-bottom-color:color-mix(in oklab,var(--fg) 35%,transparent)}
.lv-waveform .wf-w.now .wf-l{color:var(--ac)}
.lv-waveform .wf-w.now{border-bottom-color:var(--ac)}
.lv-waveform .wf-by{position:absolute;left:0;right:0;bottom:5%;text-align:center;font-family:${FONT.grotesk};font-weight:700;font-size:calc(2.4*var(--t));color:var(--fg)}
`;

interface L {
  el: HTMLElement;
  w: number;
  band: number;
  lv: number;
}

class Waveform extends Kinetic {
  box: HTMLElement;
  line: HTMLElement;
  by: HTMLElement;
  letters: L[] = [];
  words: HTMLElement[] = [];
  shown = '';
  wi = -1;
  constructor(root: HTMLElement, ctx: StyleContext) {
    super(root, ctx, 'waveform', CSS);
    this.box = h('div', 'wf-box', this.el);
    this.line = h('div', 'wf-line', this.box);
    this.by = h('div', 'wf-by', this.el);
    whenFont(`400 100px ${FONT.tall}`, () => !this.destroyed && this.refit());
  }
  render(c: Changed): void {
    const m = this.model();
    const title = m.mode === 'title';
    const ws = title ? m.title.split(/\s+/).filter(Boolean) : m.words;
    const key = title ? `T|${m.title}` : `L|${m.li}`;
    if (key !== this.shown) {
      this.shown = key;
      this.letters = [];
      this.words = [];
      this.line.innerHTML = '';
      let li = 0;
      ws.forEach((w, wi) => {
        const we = h('span', 'wf-w', this.line);
        this.words.push(we);
        for (const ch of w) {
          const le = h('span', 'wf-l', we);
          le.innerHTML = esc(ch);
          this.letters.push({ el: le, w: wi, band: (li * 7 + wi * 3) % 22, lv: 0 });
          li++;
        }
      });
      this.lineAt = this.clk;
      this.refit();
    }
    const wi = title ? ws.length : m.wi;
    if (wi !== this.wi || c.line) {
      this.wi = wi;
      this.mark({ line: false, word: true });
    }
    this.words.forEach((we, i) => (we.className = 'wf-w ' + (title ? 'past' : i < wi ? 'past' : i === wi ? 'now' : 'up')));
    this.by.textContent = title ? m.artist : '';
  }
  private fitH = -1;
  private fitCheck = 0;
  private refit(): void {
    this.fitH = this.box.clientHeight;
    fitText(this.line, { max: 22, min: 3, box: this.box, h: 0.84 });
  }
  resize(): void {
    this.refit();
    super.resize();
  }
  protected onTick(dt: number): void {
    // the stage can lay out after the first fit (box was 0 tall): refit once it has a size
    if ((this.fitCheck += dt) > 0.5) {
      this.fitCheck = 0;
      if (this.box.clientHeight !== this.fitH) this.refit();
    }
    const a = this.audio;
    const amt = Math.min(1, this.amt);
    const la = this.lineAge();
    const wa = this.wordAge();
    for (let i = 0; i < this.letters.length; i++) {
      const L = this.letters[i];
      const target = Math.min(1, (a.spectrum[L.band] ?? 0) * 1.3);
      L.lv += (target - L.lv) * (1 - Math.exp(-dt * (target > L.lv ? 30 : 9)));
      const cur = L.w === this.wi;
      const gain = cur ? 0.42 : L.w < this.wi ? 0.16 : 0.07;
      // letters rise out of the floor when the line arrives, the sung word pops
      const rise = E.outBack((la - i * 0.012) / 0.34, 2);
      const pop = cur ? 1 + Math.sin(Math.min(1, wa / 0.35) * Math.PI) * 0.22 : 1;
      const sy = Math.max(0.02, rise * (1 + L.lv * gain) * pop);
      const sx = cur ? 1 + this.hit * 0.04 * amt : 1;
      L.el.style.transform = `scale(${sx.toFixed(3)},${(1 + (sy - 1) * Math.max(0.2, amt)).toFixed(4)})`;
    }
  }
}

export const waveform = def(
  { id: 'waveform', name: 'Equalizer', vibes: ['hype'], description: 'The whole line set huge, every letter a level meter that jumps with its frequency band.', swatch: ['#16102a', '#fff4ea', '#ffb000'] },
  Waveform,
);
