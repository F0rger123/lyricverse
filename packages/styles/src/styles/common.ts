import { esc } from '../util';

/** Word spans with state classes: 'past' (sung), 'now' (being sung), 'up' (not yet). */
export function wordSpans(ws: string[], wi: number, extra = ''): string {
  return ws.map((w, j) => `<span class="${j < wi ? 'past' : j === wi ? 'now' : 'up'}${extra ? ' ' + extra : ''}">${esc(w)}</span>`).join(' ');
}

/** Light/dark-safe mix helpers for CSS. */
export const mix = (a: string, pct: number, b: string) => `color-mix(in oklab, ${a} ${pct}%, ${b})`;
