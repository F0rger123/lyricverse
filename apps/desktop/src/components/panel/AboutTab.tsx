import { api } from '../../lib/backend';
import { useApp } from '../../lib/store';
import { APK_URL } from './PhoneTab';
import { updateSettings } from '../../lib/settings';
import { checkForUpdates, installAndRestart } from '../../lib/updater';
import { Button, Icon, Kbd, Section, Toggle } from '../ui';

const KEYS: [string, string][] = [
  ['S', 'Settings'],
  ['P', 'Pair a phone'],
  ['← →', 'Change style'],
  ['Ctrl ← →', 'Previous / next song'],
  ['Space', 'Play / pause'],
  ['V', 'Lyrics / visuals only'],
  ['L', 'Spotify library'],
  ['[  ]', 'Words late / early'],
  ['F', 'Fullscreen'],
  ['Esc', 'Close panel'],
];

export function AboutTab() {
  const version = useApp((s) => s.version);
  const update = useApp((s) => s.update);
  const intro = useApp((s) => s.settings.intro);
  const autoUpdate = useApp((s) => s.settings.autoUpdate);

  const statusText = {
    idle: autoUpdate ? 'Lyricverse checks for updates when it opens and every 30 minutes.' : 'Lyricverse checks for updates each time it opens.',
    checking: 'Checking for updates...',
    none: update.message ?? 'You have the newest version.',
    available: `Version ${update.version} is available.`,
    downloading: `Downloading ${update.version}${update.progress ? ` (${Math.round(update.progress * 100)}%)` : ''}...`,
    ready: autoUpdate ? `Version ${update.version} is downloaded. It installs by itself the next time no music is playing.` : `Version ${update.version} is ready. Restart to finish.`,
    error: update.message ? `Could not check: ${update.message}` : 'Could not check for updates. Are you online?',
  }[update.status];

  return (
    <div className="flex flex-col gap-4">
      <div className="rise relative overflow-hidden rounded-[26px] border border-white/8 bg-panel p-7">
        <div className="pointer-events-none absolute -right-10 -bottom-16 font-display text-[200px] leading-none font-black text-white/[0.04] italic">Lv</div>
        <div className="font-display text-[44px] leading-none font-black tracking-[-0.04em] italic">
          Lyricverse<span className="text-accent">.</span>
        </div>
        <p className="mt-2 max-w-[40ch] text-[14px] text-ink/75">The words of whatever you play, set in motion on your second screen.</p>
        <div className="mt-5 inline-flex items-center gap-2 rounded-full bg-black/30 px-3 py-1.5 font-mono text-[12.5px]">
          <span className="h-2 w-2 rounded-full bg-good" /> v{version || '...'}
        </div>
      </div>

      <Section title="Updates" hint={statusText}>
        <Toggle
          label="Update automatically"
          hint="Downloads in the background and restarts into the new version only when no music is playing. Never mid-song."
          checked={autoUpdate}
          onChange={(v) => updateSettings({ autoUpdate: v })}
        />
        <div className="flex gap-2">
          {update.status === 'ready' ? (
            <Button onClick={() => void installAndRestart()}>
              <Icon name="refresh" size={15} stroke={2.2} /> Restart and update
            </Button>
          ) : (
            <Button variant="soft" onClick={() => void checkForUpdates(false)} disabled={update.status === 'checking' || update.status === 'downloading'}>
              <Icon name="download" size={15} stroke={2.2} /> Check now
            </Button>
          )}
        </div>
        {update.status === 'downloading' && (
          <div className="h-1.5 overflow-hidden rounded-full bg-white/10">
            <div className="h-full rounded-full bg-accent transition-all" style={{ width: `${Math.round((update.progress ?? 0) * 100)}%` }} />
          </div>
        )}
      </Section>

      <Section title="Phone can't connect?">
        <div className="flex gap-3 rounded-2xl bg-warn/10 p-4 text-[13.5px] leading-relaxed text-ink/90">
          <Icon name="shield" size={20} className="mt-0.5 flex-none text-warn" />
          <p>
            The first time Lyricverse opens, Windows asks whether to let it use the network. Choose <b>Private networks</b> and press <b>Allow</b>. Missed it? Open{' '}
            <b>Windows Security</b>, then <b>Firewall &amp; network protection</b>, then <b>Allow an app through firewall</b>, and tick <b>Private</b> next to Lyricverse.
          </p>
        </div>
        <div>
          <Button size="sm" variant="soft" onClick={() => void api.openExternal(APK_URL).catch(() => {})}>
            <Icon name="download" size={14} /> Download the Android remote
          </Button>
        </div>
      </Section>

      <Section title="Shortcuts">
        <div className="grid grid-cols-2 gap-x-6 gap-y-2.5">
          {KEYS.map(([k, label]) => (
            <div key={label} className="flex items-center justify-between gap-2 text-[13.5px] text-ink/85">
              {label}
              <Kbd>{k}</Kbd>
            </div>
          ))}
        </div>
      </Section>

      <Section title="Start up">
        <Toggle label="Play the intro" hint="A short title animation when Lyricverse opens." checked={intro} onChange={(v) => updateSettings({ intro: v })} />
      </Section>

      <p className="px-2 pb-2 text-[12px] leading-relaxed text-muted">
        Lyricverse listens to your PC's own sound output to find the beat. It never uses the microphone and never records or saves audio. Lyrics come from LRCLIB and lyrics.ovh.
      </p>
    </div>
  );
}
