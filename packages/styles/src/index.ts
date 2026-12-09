import type { LookSettings } from '@lyricverse/shared';
import { computePalette } from './color';
import type { Palette, StyleDef } from './types';

export * from './types';
export { STYLES, getStyle, styleInfos } from './registry';
export { createStage, resolveFont } from './stage';
export { playIntro, type IntroOptions } from './intro';
export { buildLines, locate } from './lyrics';
export { mountPreview } from './preview';

/** Colors for a style: from the album cover, the style's own swatch, or the user's custom colors. */
export function palette(fromAlbum: string[], style: StyleDef, look: LookSettings): Palette {
  return computePalette(fromAlbum, style, look, false);
}
