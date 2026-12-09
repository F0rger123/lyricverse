/** Lyrics vs visuals-only mode, and "flash on the beat" (the opposite of calmFlashes). */
import { updateSettings } from './settings';
import { getState, subscribe, toast } from './store';

const FLASH_WARNED_KEY = 'lyricverse.flashWarned';
export const FLASH_WARNING = "Contains flashing lights. Turn off if you're sensitive to flashing.";

/** Show lyrics (false) or only beat-driven visuals (true). */
export function setVisualsOnly(on: boolean) {
  if (getState().settings.visualsOnly === on) return;
  updateSettings({ visualsOnly: on });
  toast({
    title: on ? 'Visuals only' : 'Showing lyrics',
    body: on ? 'Scenes move to the music, no words. Press V for lyrics.' : 'Press V for visuals only.',
    tone: 'info',
    ttl: 2400,
  });
}

export function toggleVisuals() {
  setVisualsOnly(!getState().settings.visualsOnly);
}

/** Full-screen flashes on the beat (turns calm flashes off). */
export function setFlashOnBeat(on: boolean) {
  updateSettings({ calmFlashes: !on });
}

function warned(): boolean {
  try {
    return localStorage.getItem(FLASH_WARNED_KEY) === '1';
  } catch {
    return false;
  }
}

/**
 * The first time flashes are turned on (here, in Look, or from the phone), show a short
 * photosensitivity note once, with a one-tap way back. It stays the user's choice.
 */
export function watchFlashWarning(): () => void {
  return subscribe((n, p) => {
    if (!n.settingsLoaded || !p.settingsLoaded) return;
    if (n.settings.calmFlashes || !p.settings.calmFlashes) return;
    if (warned()) return;
    try {
      localStorage.setItem(FLASH_WARNED_KEY, '1');
    } catch {
      /* storage unavailable: warn again next time */
    }
    toast({
      title: 'Flash on the beat is on',
      body: FLASH_WARNING,
      tone: 'warn',
      ttl: 12000,
      action: { label: 'Turn off', run: () => setFlashOnBeat(false) },
    });
  });
}
