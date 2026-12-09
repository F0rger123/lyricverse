/**
 * Automatic updates from GitHub releases (no Capgo cloud).
 *
 * remote-version.json (latest release asset):
 *   { version, bundleUrl, nativeVersion, minNative, apkUrl }
 *
 * When: on launch, whenever the app comes back to the front, and every 15 minutes while it is open.
 *
 * Web bundle (most updates): downloaded in the background, queued with next() so Capgo swaps it in
 * the next time the app goes to the background. If the phone sits idle on a calm screen, it is applied
 * right away instead. After the reload a small "Updated to vX" toast shows.
 *
 * App shell (native code changed, installed shell < minNative): the APK is downloaded in the background
 * by the ApkInstaller plugin and one tap opens Android's installer. Sideloaded apps can't install
 * silently; Android always asks. Older shells without the plugin fall back to opening the APK link.
 */
import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';
import { App } from '@capacitor/app';
import { Browser } from '@capacitor/browser';
import { CapacitorUpdater } from '@capgo/capacitor-updater';
import { getState, setState, showToast, type Tab } from './store';
import { cmpVersion, isVersion } from './util';

export const VERSION_URL = 'https://github.com/F0rger123/lyricverse/releases/latest/download/remote-version.json';
export const APK_URL = 'https://github.com/F0rger123/lyricverse/releases/latest/download/lyricverse.apk';

const CHECK_EVERY_MS = 15 * 60 * 1000;
/** Apply a downloaded bundle without waiting for the background when nobody has touched the phone for this long. */
const IDLE_APPLY_MS = 45 * 1000;
const JUST_UPDATED_KEY = 'lv.justUpdated';

interface RemoteVersion {
  version: string;
  bundleUrl: string;
  nativeVersion?: string;
  minNative?: string;
  apkUrl?: string;
}

interface ApkInstallerPlugin {
  download(o: { url: string; version: string }): Promise<{ path: string; versionName?: string }>;
  canInstall(): Promise<{ allowed: boolean }>;
  openInstallSettings(): Promise<void>;
  install(o: { path: string }): Promise<void>;
  addListener(ev: 'progress', fn: (e: { percent: number }) => void): Promise<PluginListenerHandle>;
}
const ApkInstaller = registerPlugin<ApkInstallerPlugin>('ApkInstaller');

const native = Capacitor.isNativePlatform();
const hasInstaller = () => native && Capacitor.isPluginAvailable('ApkInstaller');
let started = false;
let lastCheck = 0;
let lastTouch = Date.now();
let waitingForInstallPermission = false;

function upd(p: Partial<ReturnType<typeof getState>['update']>) {
  setState((s) => ({ update: { ...s.update, ...p } }));
}

/* ---------------- "just updated" hand-off across the reload ---------------- */
interface JustUpdated {
  v: string;
  tab: Tab;
  /** Set when applied on purpose right now (idle / tap), 0 when queued for the next background. */
  at: number;
}
let justUpdated: JustUpdated | null | undefined;
/** Read at startup (cached): a reload into the new bundle returns to the same tab and skips the intro. */
export function takeJustUpdated(): JustUpdated | null {
  if (justUpdated !== undefined) return justUpdated;
  justUpdated = null;
  try {
    const raw = localStorage.getItem(JUST_UPDATED_KEY);
    if (!raw) return null;
    const j = JSON.parse(raw) as JustUpdated;
    if (j.v !== getState().update.webVersion) return null;
    localStorage.removeItem(JUST_UPDATED_KEY);
    justUpdated = j;
    return j;
  } catch {
    return null;
  }
}
function noteUpdate(v: string, immediate: boolean): void {
  try {
    localStorage.setItem(JUST_UPDATED_KEY, JSON.stringify({ v, tab: getState().tab, at: immediate ? Date.now() : 0 }));
  } catch {
    /* ignore */
  }
}

/** Call once at startup, as early as possible. */
export async function initUpdates(): Promise<void> {
  if (started) return;
  started = true;
  const j = takeJustUpdated();
  if (j) setTimeout(() => showToast(`Updated to v${j.v}`, 'good', 3000), 900);
  if (native) {
    try {
      await CapacitorUpdater.notifyAppReady();
    } catch {
      /* ignore */
    }
    try {
      const info = await App.getInfo();
      upd({ nativeVersion: info.version });
    } catch {
      /* ignore */
    }
  } else {
    upd({ nativeVersion: 'web' });
  }
  if (!native) return;

  const touch = () => (lastTouch = Date.now());
  window.addEventListener('pointerdown', touch, { passive: true });
  window.addEventListener('keydown', touch, { passive: true });
  if (hasInstaller()) void ApkInstaller.addListener('progress', (e) => upd({ apkProgress: e.percent }));

  App.addListener('resume', () => {
    if (waitingForInstallPermission) {
      waitingForInstallPermission = false;
      void installApk();
    }
    if (Date.now() - lastCheck > 60_000) void checkForUpdates();
  }).catch(() => undefined);
  setInterval(() => {
    if (!document.hidden) void checkForUpdates();
  }, CHECK_EVERY_MS);
  setInterval(maybeApplyIdle, 10_000);

  // Let the intro and first connect breathe before touching the network.
  setTimeout(() => void checkForUpdates(), 2500);
}

/** Calm moment = main screens, no sheet/scanner/typing, phone untouched for a while. */
function calmMoment(): boolean {
  const s = getState();
  if (s.phase !== 'main' || s.scanning || document.hidden) return false;
  if (s.tab === 'library' && s.lib.stack.length) return false;
  const a = document.activeElement;
  if (a && (a.tagName === 'INPUT' || a.tagName === 'TEXTAREA')) return false;
  if (document.querySelector('.sheet')) return false;
  return Date.now() - lastTouch > IDLE_APPLY_MS;
}

function maybeApplyIdle(): void {
  const u = getState().update;
  if (u.readyId && !u.apkUrl && calmMoment()) void applyUpdateNow();
}

export async function checkForUpdates(): Promise<void> {
  const u = getState().update;
  if (u.checking) return;
  lastCheck = Date.now();
  upd({ checking: true, error: null });
  try {
    const r = await fetch(`${VERSION_URL}?t=${Date.now()}`, { cache: 'no-store' });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const raw = (await r.json()) as RemoteVersion | string;
    const rv: RemoteVersion = typeof raw === 'string' ? JSON.parse(raw) : raw;
    if (!isVersion(rv.version)) throw new Error('bad version file');
    upd({ latest: rv.version });

    const cur = getState().update;
    const nativeV = cur.nativeVersion;
    const minNative = rv.minNative && isVersion(rv.minNative) ? rv.minNative : '0.0.0';

    if (native && isVersion(nativeV) && cmpVersion(nativeV, minNative) < 0) {
      const apkVersion = rv.nativeVersion && isVersion(rv.nativeVersion) ? rv.nativeVersion : rv.version;
      if (cur.apkVersion !== apkVersion) upd({ apkPath: null });
      upd({ apkUrl: rv.apkUrl || APK_URL, apkVersion });
      void downloadApk();
      return;
    }
    if (cur.apkUrl) upd({ apkUrl: null, apkVersion: null, apkPath: null });
    if (!native) return;
    if (cmpVersion(rv.version, cur.webVersion) <= 0 || !rv.bundleUrl) return;
    if (cur.readyVersion === rv.version) return;

    // Already downloaded earlier?
    let id: string | null = null;
    try {
      const { bundles } = await CapacitorUpdater.list();
      const hit = bundles.find((b) => b.version === rv.version && b.status !== 'error');
      if (hit) id = hit.id;
    } catch {
      /* ignore */
    }
    if (!id) {
      const b = await CapacitorUpdater.download({ url: rv.bundleUrl, version: rv.version });
      id = b.id;
    }
    // Swaps in the next time the app goes to the background.
    await CapacitorUpdater.next({ id });
    noteUpdate(rv.version, false);
    upd({ readyId: id, readyVersion: rv.version });
    maybeApplyIdle();
  } catch (e) {
    upd({ error: e instanceof Error ? e.message : String(e) });
  } finally {
    upd({ checking: false });
  }
}

/** Apply the queued bundle right now (reloads the web view, comes back on the same tab). */
export async function applyUpdateNow(): Promise<void> {
  const { readyId, readyVersion } = getState().update;
  if (!readyId || !native) return;
  if (readyVersion) noteUpdate(readyVersion, true);
  try {
    await CapacitorUpdater.set({ id: readyId });
  } catch {
    /* ignore */
  }
}

/* ---------------- app shell (APK) ---------------- */
async function downloadApk(): Promise<void> {
  const u = getState().update;
  if (!u.apkUrl || u.apkPath || u.apkProgress !== null || !hasInstaller()) return;
  upd({ apkProgress: 0 });
  try {
    const res = await ApkInstaller.download({ url: u.apkUrl, version: u.apkVersion || 'latest' });
    upd({ apkPath: res.path, apkProgress: null, apkVersion: res.versionName || u.apkVersion });
  } catch (e) {
    upd({ apkProgress: null, error: e instanceof Error ? e.message : String(e) });
  }
}

/** True when this shell can download + install by itself (newer shells). */
export function canSelfInstall(): boolean {
  return hasInstaller();
}

/** One tap: open Android's installer for the downloaded APK (or the download link on old shells). */
export async function installApk(): Promise<void> {
  const u = getState().update;
  if (!hasInstaller()) return openApkLink();
  if (!u.apkPath) {
    if (u.apkProgress === null) void downloadApk();
    showToast('Still downloading the update…', 'info');
    return;
  }
  try {
    const { allowed } = await ApkInstaller.canInstall();
    if (!allowed) {
      waitingForInstallPermission = true;
      showToast('Allow “Install unknown apps” for Lyricverse, then come back.', 'info', 5000);
      await ApkInstaller.openInstallSettings();
      return;
    }
    await ApkInstaller.install({ path: u.apkPath });
  } catch (e) {
    showToast(`Couldn't open the installer: ${e instanceof Error ? e.message : e}`, 'bad', 4500);
    upd({ apkPath: null });
  }
}

export async function openApkLink(): Promise<void> {
  const url = getState().update.apkUrl || APK_URL;
  try {
    if (native) await Browser.open({ url });
    else window.open(url, '_blank');
  } catch {
    window.open(url, '_system');
  }
}

/** Kept for older call sites. */
export const openApk = installApk;
