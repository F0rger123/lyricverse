/**
 * App chrome colors: "Navy and coral".
 *
 * The CSS custom properties in src/index.css (:root) are the single source of truth for the chrome.
 * This file mirrors the few values JavaScript needs (status bar, previews) and keeps the old
 * album-theming hook as a no-op: the chrome stays navy/coral whatever is playing. Lyric style
 * previews keep their own colors.
 */
export const TOKENS = {
  bg: '#0F1A2B',
  surface: '#18263B',
  raised: '#213350',
  ink: '#F4F1EC',
  mute: '#A9B4C6',
  accent: '#FF5A4E',
  accentInk: '#0F1A2B',
  sky: '#8EC5FF',
  good: '#6FD3A8',
  bad: '#FF5A4E',
} as const;

export interface Theme {
  accent: string;
  accentInk: string;
}

export const BRAND_THEME: Theme = { accent: TOKENS.accent, accentInk: TOKENS.accentInk };

/** Kept for call sites: the chrome no longer re-tints from the album cover. */
export function themeFromPalette(_palette: string[] | undefined | null): Theme {
  return BRAND_THEME;
}

export function applyTheme(t: Theme): void {
  const r = document.documentElement.style;
  r.setProperty('--accent', t.accent);
  r.setProperty('--accent-ink', t.accentInk);
}
