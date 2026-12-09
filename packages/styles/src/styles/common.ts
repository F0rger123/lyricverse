import { esc } from '../util';

/** Word spans with state classes: 'past' (sung), 'now' (being sung), 'up' (not yet). */
export function wordSpans(ws: string[], wi: number, extra = ''): string {
  return ws.map((w, j) => `<span class="${j < wi ? 'past' : j === wi ? 'now' : 'up'}${extra ? ' ' + extra : ''}">${esc(w)}</span>`).join(' ');
}

/** Light/dark-safe mix helpers for CSS. */
export const mix = (a: string, pct: number, b: string) => `color-mix(in oklab, ${a} ${pct}%, ${b})`;

/**
 * Split a word into per-letter spans for kinetic type: each gets `--i` (index) and `--n` (count)
 * so CSS can stagger: `animation-delay: calc(var(--i) * 30ms)`.
 */
export function letters(word: string, cls = 'ch'): string {
  const cs = [...word];
  return cs.map((c, i) => `<span class="${cls}" style="--i:${i};--n:${cs.length}">${c === ' ' ? '&nbsp;' : esc(c)}</span>`).join('');
}

/** Short credit line: "Title — Artist". */
export function credit(title: string, artist: string): string {
  return `${esc(title)}${artist ? ` <i>—</i> ${esc(artist)}` : ''}`;
}
