/**
 * Tauri updater.
 *
 * With settings.autoUpdate on (the default): check on launch and every 30 minutes, download in the
 * background, then install and relaunch by itself once no music has been playing for a short while.
 * If music keeps playing, the downloaded version is remembered and installed right at the next start.
 * Never restarts mid-song. With autoUpdate off: the same check and download, then a "Restart" toast.
 */
import { check, type Update } from '@tauri-apps/plugin-updater';
import { relaunch } from '@tauri-apps/plugin-process';
import { isTauri } from './backend';
import { getState, setState, subscribe, toast } from './store';

const CHECK_EVERY_MS = 30 * 60 * 1000;
/** Music must have been stopped or paused this long before an automatic restart (covers gaps between songs). */
const QUIET_MS = 20 * 1000;
/** Remembers an update that was ready but deferred because music kept playing. */
const DEFERRED_KEY = 'lyricverse.deferredUpdate';

let pending: Update | null = null;
let quietSince = 0;
let installing = false;
let readyToastId = 0;
const bootAt = Date.now();

export async function checkForUpdates(silent: boolean): Promise<void> {
  if (!isTauri) {
    setState({ update: { status: 'none', message: 'Updates are checked in the installed app.' } });
    return;
  }
  const st = getState().update.status;
  if (st === 'checking' || st === 'downloading' || st === 'ready') return;
  setState({ update: { status: 'checking' } });
  try {
    const u = await check();
    if (!u) {
      setState({ update: { status: 'none' } });
      localStorage.removeItem(DEFERRED_KEY);
      return;
    }
    pending = u;
    setState({ update: { status: 'downloading', version: u.version, progress: 0 } });
    let total = 0;
    let got = 0;
    await u.download((ev) => {
      if (ev.event === 'Started') total = ev.data.contentLength ?? 0;
      if (ev.event === 'Progress') {
        got += ev.data.chunkLength;
        if (total) setState({ update: { status: 'downloading', version: u.version, progress: got / total } });
      }
    });
    setState({ update: { status: 'ready', version: u.version } });
    onReady(u.version);
  } catch (e) {
    console.warn('update check failed', e);
    setState({ update: { status: 'error', message: silent ? undefined : String(e) } });
  }
}

function onReady(version: string) {
  if (getState().settings.autoUpdate) {
    // Deferred in an earlier session because music never stopped: install now, at start-up.
    if (localStorage.getItem(DEFERRED_KEY) && Date.now() - bootAt < 3 * 60 * 1000) {
      void autoInstall(version);
      return;
    }
    localStorage.setItem(DEFERRED_KEY, version);
    maybeAutoInstall();
    return;
  }
  readyToastId = toast({
    title: `Update ready: v${version}`,
    body: 'Restart Lyricverse to finish updating.',
    tone: 'good',
    ttl: 0,
    action: { label: 'Restart', run: () => void installAndRestart() },
  });
}

/** Installs once music has been stopped or paused for QUIET_MS. Called on playback changes and every few seconds. */
function maybeAutoInstall() {
  const s = getState();
  if (installing || !pending || s.update.status !== 'ready' || !s.settings.autoUpdate) return;
  if (s.np?.playing) {
    quietSince = 0;
    return;
  }
  if (!quietSince) quietSince = Date.now();
  if (Date.now() - quietSince >= QUIET_MS) void autoInstall(s.update.version ?? pending.version);
}

async function autoInstall(version: string) {
  if (installing) return;
  installing = true;
  toast({ title: `Updating to v${version}...`, body: 'Lyricverse will reopen in a few seconds.', tone: 'info', ttl: 0 });
  // Let the toast be seen before the installer takes over.
  await new Promise((r) => setTimeout(r, 2500));
  await installAndRestart();
  installing = false;
}

export async function installAndRestart() {
  if (!pending) return;
  try {
    localStorage.removeItem(DEFERRED_KEY);
    await pending.install();
    await relaunch();
  } catch (e) {
    setState({ update: { status: 'error', message: String(e) } });
    toast({ title: 'Update failed', body: String(e), tone: 'warn' });
  }
}

let started = false;

/** Start the background update loop (installed app only). The 30-minute check respects settings.autoUpdate. */
export function startAutoUpdates() {
  if (started || !isTauri || import.meta.env.DEV) return;
  started = true;
  setTimeout(() => void checkForUpdates(true), 4000);
  setInterval(() => {
    if (getState().settings.autoUpdate) void checkForUpdates(true);
  }, CHECK_EVERY_MS);
  setInterval(maybeAutoInstall, 5000);
  subscribe((n, p) => {
    if (n.np?.playing !== p.np?.playing) maybeAutoInstall();
    // Auto-update turned on while an update waited behind a "Restart" toast.
    if (n.settings.autoUpdate && !p.settings.autoUpdate && n.update.status === 'ready') {
      if (readyToastId) setState((s) => ({ toasts: s.toasts.filter((t) => t.id !== readyToastId) }));
      maybeAutoInstall();
    }
  });
}
