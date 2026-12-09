/**
 * The only file that talks to @lyricverse/styles, so the rest of the app has one seam.
 */
import { getStyle, mountPreview, palette as stylePalette, playIntro, styleInfos } from '@lyricverse/styles';
import type { LookSettings, StyleInfo } from '@lyricverse/shared';

export function allStyleInfos(): StyleInfo[] {
  try {
    return styleInfos();
  } catch {
    return [];
  }
}

export interface PreviewPalette {
  bg: string;
  fg: string;
  accent: string;
  colors: string[];
}

export interface PreviewHandle {
  setText(text: string): void;
  setStyle(id: string): void;
  destroy(): void;
}

export function mount(root: HTMLElement, styleId: string, opts: { text: string; palette?: PreviewPalette; animate?: boolean }): PreviewHandle | null {
  try {
    return mountPreview(root, styleId, opts) as PreviewHandle;
  } catch (e) {
    console.warn('preview failed', styleId, e);
    return null;
  }
}

/** Plays the phone intro. Always resolves (with a safety timeout). `onBeat` fires on each hit (for haptics). */
export function intro(root: HTMLElement, onBeat?: (i: number) => void): Promise<void> {
  return new Promise<void>((resolve) => {
    let done = false;
    const finish = () => {
      if (!done) {
        done = true;
        resolve();
      }
    };
    setTimeout(finish, 7000);
    try {
      const r = playIntro(root, { variant: 'phone', skippable: true, onBeat }) as unknown;
      if (r && typeof (r as Promise<void>).then === 'function') (r as Promise<void>).then(finish, finish);
      else if (r && typeof r === 'object' && 'done' in (r as object)) (r as { done: Promise<void> }).done.then(finish, finish);
      else setTimeout(finish, 3200);
    } catch {
      finish();
    }
  });
}

/** Palette the PC would use for this style with these album colors and look (so the phone preview matches). */
export function previewPalette(styleId: string, albumColors: string[], look: LookSettings): PreviewPalette | undefined {
  try {
    const def = getStyle(styleId);
    if (!def) return undefined;
    return stylePalette(albumColors, def, look);
  } catch {
    return undefined;
  }
}
