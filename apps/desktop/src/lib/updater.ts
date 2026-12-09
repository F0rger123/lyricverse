/** Tauri updater: silent check on launch, manual check in About. */
import { check, type Update } from '@tauri-apps/plugin-updater';
import { relaunch } from '@tauri-apps/plugin-process';
import { isTauri } from './backend';
import { getState, setState, toast } from './store';

let pending: Update | null = null;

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
    toast({
      title: `Update ready: v${u.version}`,
      body: 'Restart Lyricverse to finish updating.',
      tone: 'good',
      ttl: 0,
      action: { label: 'Restart', run: () => void installAndRestart() },
    });
  } catch (e) {
    console.warn('update check failed', e);
    setState({ update: { status: 'error', message: silent ? undefined : String(e) } });
  }
}

export async function installAndRestart() {
  if (!pending) return;
  try {
    await pending.install();
    await relaunch();
  } catch (e) {
    setState({ update: { status: 'error', message: String(e) } });
    toast({ title: 'Update failed', body: String(e), tone: 'warn' });
  }
}
