/** Load / save settings (plugin-store settings.json in Tauri; localStorage in the dev browser preview). */
import { load, type Store } from '@tauri-apps/plugin-store';
import { mergeSettings, normalizeSettings, type DeepPartial, type Settings } from '@lyricverse/shared';
import { isTauri } from './backend';
import { getState, setState } from './store';

const KEY = 'settings';
let store: Store | null = null;
let saveTimer: ReturnType<typeof setTimeout> | null = null;

export async function loadSettings(): Promise<Settings> {
  try {
    if (isTauri) {
      store = await load('settings.json', { autoSave: false, defaults: {} });
      return normalizeSettings(await store.get(KEY));
    }
    const raw = localStorage.getItem('lyricverse.settings');
    return normalizeSettings(raw ? JSON.parse(raw) : null);
  } catch (e) {
    console.warn('settings load failed, using defaults', e);
    return normalizeSettings(null);
  }
}

/** Debounced save (400 ms). */
export function scheduleSave(s: Settings) {
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(() => void saveNow(s), 400);
}

async function saveNow(s: Settings) {
  try {
    if (store) {
      await store.set(KEY, s);
      await store.save();
    } else if (!isTauri) {
      localStorage.setItem('lyricverse.settings', JSON.stringify(s));
    }
  } catch (e) {
    console.warn('settings save failed', e);
  }
}

/** Apply a partial change to settings. All UI and phone edits go through here. */
export function updateSettings(patch: DeepPartial<Settings> | ((s: Settings) => DeepPartial<Settings>)) {
  const cur = getState().settings;
  const p = typeof patch === 'function' ? patch(cur) : patch;
  setState({ settings: normalizeSettings(mergeSettings(cur, p)) });
}
