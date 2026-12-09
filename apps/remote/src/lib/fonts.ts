import type { FontChoice } from '@lyricverse/shared';
import type { CSSProperties } from 'react';

export const FONT_STACK: Record<string, string> = {
  display: `'Fraunces Variable', Fraunces, Georgia, serif`,
  tall: `Anton, 'Archivo Black', Impact, sans-serif`,
  heavy: `'Archivo Black', Anton, sans-serif`,
  grotesk: `'Bricolage Grotesque Variable', 'Bricolage Grotesque', system-ui, sans-serif`,
  book: `'Newsreader Variable', Newsreader, Georgia, serif`,
  hand: `Caveat, 'Segoe Print', cursive`,
  mono: `'Space Mono', Consolas, monospace`,
  wide: `Unbounded, 'Archivo Black', sans-serif`,
};

export const FONT_CHOICES: { id: FontChoice; label: string; family: string; css?: CSSProperties }[] = [
  { id: 'auto', label: 'Auto', family: FONT_STACK.display, css: { fontStyle: 'italic', fontWeight: 900 } },
  { id: 'display', label: 'Display', family: FONT_STACK.display, css: { fontWeight: 800 } },
  { id: 'tall', label: 'Tall', family: FONT_STACK.tall },
  { id: 'book', label: 'Book', family: FONT_STACK.book },
  { id: 'hand', label: 'Hand', family: FONT_STACK.hand, css: { fontWeight: 700 } },
  { id: 'grotesk', label: 'Grotesk', family: FONT_STACK.grotesk, css: { fontWeight: 800 } },
  { id: 'mono', label: 'Mono', family: FONT_STACK.mono, css: { fontWeight: 700 } },
  { id: 'wide', label: 'Wide', family: FONT_STACK.wide, css: { fontWeight: 900 } },
];
