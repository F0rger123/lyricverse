import { useState, type ReactNode } from 'react';
import { api, errText } from '../../lib/backend';
import { engine, forgetSpotifyLink, spotifyNeedsReconnect } from '../../lib/engine';
import { setLibrary, toast, useApp } from '../../lib/store';
import { Button, Icon, Section } from '../ui';

export const SPOTIFY_REDIRECT = 'http://127.0.0.1:7540/callback';
const DASHBOARD = 'https://developer.spotify.com/dashboard';

export function connectSpotify(): Promise<void> {
  return api.spotifyConnect().then(
    () => engine.refreshSpotify(),
    (e) => {
      toast({ title: 'Could not connect to Spotify', body: errText(e), tone: 'warn', ttl: 6000 });
    },
  );
}

export function SpotifyTab() {
  const sp = useApp((s) => s.spotify);
  const [clientId, setClientId] = useState('');
  const [busy, setBusy] = useState<'' | 'save' | 'connect' | 'disconnect'>('');
  const [advanced, setAdvanced] = useState(false);

  const run = async (what: typeof busy, fn: () => Promise<unknown>) => {
    setBusy(what);
    try {
      await fn();
    } finally {
      setBusy('');
    }
  };

  const save = () =>
    run('save', async () => {
      try {
        await api.spotifySetClientId(clientId.trim());
        setClientId('');
        engine.refreshSpotify();
        toast({ title: 'Client ID saved', body: 'Press Connect Spotify to sign in with it.', tone: 'good' });
      } catch (e) {
        toast({ title: 'Could not save the Client ID', body: errText(e), tone: 'warn' });
      }
    });

  if (sp === null) {
    return (
      <div className="flex flex-col gap-4">
        <Section title="Spotify isn't available yet" hint="This version of Lyricverse can't link a Spotify account. It turns on by itself after the next update.">
          <p className="text-[13.5px] text-muted">Play, pause and skip still work for any player from the controls at the bottom of the screen.</p>
        </Section>
      </div>
    );
  }

  const reconnect = spotifyNeedsReconnect(sp);

  return (
    <div className="flex flex-col gap-4">
      {sp.connected ? (
        <div className="rise flex items-center gap-4 rounded-[22px] border border-line bg-panel p-5">
          <span className="grid h-12 w-12 flex-none place-items-center rounded-2xl bg-good/15 text-good">
            <Icon name="spotify" size={24} stroke={1.9} />
          </span>
          <div className="min-w-0 flex-1">
            <div className="truncate font-display text-[21px] leading-tight font-bold tracking-[-0.01em]">{sp.user ?? 'Connected'}</div>
            <div className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] text-muted">
              <span className="flex items-center gap-1.5 text-good">
                <span className="h-1.5 w-1.5 rounded-full bg-good" /> Connected
              </span>
              {sp.premium ? <span>Premium</span> : <span className="text-warn">Free account: browsing works, starting songs needs Premium</span>}
            </div>
          </div>
          <div className="flex gap-2">
            <Button variant="soft" size="sm" onClick={() => setLibrary(true)}>
              <Icon name="library" size={14} stroke={2.1} /> Open library
            </Button>
            <Button
              variant="ghost"
              size="sm"
              disabled={!!busy}
              onClick={() =>
                void run('disconnect', async () => {
                  try {
                    await api.spotifyDisconnect();
                    forgetSpotifyLink();
                    engine.refreshSpotify();
                  } catch (e) {
                    toast({ title: 'Could not disconnect', body: errText(e), tone: 'warn' });
                  }
                })
              }
            >
              Disconnect
            </Button>
          </div>
        </div>
      ) : (
        <div className="rise rounded-[22px] border border-line bg-panel p-6">
          <div className="flex items-start gap-4">
            <span className={`grid h-12 w-12 flex-none place-items-center rounded-2xl ${reconnect ? 'bg-warn/15 text-warn' : 'bg-raised text-sky'}`}>
              <Icon name={reconnect ? 'refresh' : 'spotify'} size={24} stroke={1.9} />
            </span>
            <div className="min-w-0 flex-1">
              <h3 className="font-display text-[24px] leading-tight font-bold tracking-[-0.015em]">{reconnect ? 'Spotify needs you to sign in again' : 'See your Spotify library here'}</h3>
              <p className="mt-1.5 text-[13.5px] leading-snug text-muted">
                {reconnect
                  ? 'Spotify sign-ins expire after about six months. Reconnect once and your playlists, liked songs and queue come back.'
                  : 'Your playlists, liked songs and queue on the big screen. Your browser opens so you can sign in to Spotify; nothing else to set up.'}
              </p>
              <div className="mt-4 flex items-center gap-3">
                <Button disabled={!!busy || !sp.configured} onClick={() => void run('connect', connectSpotify)}>
                  <Icon name="spotify" size={16} stroke={2} />
                  {busy === 'connect' ? 'Waiting for Spotify...' : reconnect ? 'Reconnect Spotify' : 'Connect Spotify'}
                </Button>
                {busy === 'connect' && <span className="text-[12.5px] text-muted">Finish signing in in your browser.</span>}
                {!sp.configured && <span className="text-[12.5px] text-warn">Add a Client ID under Advanced first.</span>}
              </div>
            </div>
          </div>
        </div>
      )}

      <Section title="What you get">
        <ul className="grid grid-cols-2 gap-x-5 gap-y-2.5 text-[13.5px] text-ink/90">
          <Perk icon="library">Playlists, liked songs, recent and queue</Perk>
          <Perk icon="search">Search all of Spotify</Perk>
          <Perk icon="heart">Like the song that's playing</Perk>
          <Perk icon="shuffle">Shuffle and repeat</Perk>
        </ul>
        <p className="text-[12.5px] leading-snug text-muted">
          Starting a song, playlist or queue from Lyricverse needs Spotify Premium (a Spotify rule). Play, pause and skip work with any account and any player.
        </p>
      </Section>

      <div className="rise rounded-[22px] border border-line bg-panel">
        <button onClick={() => setAdvanced((v) => !v)} aria-expanded={advanced} className="flex w-full items-center justify-between gap-3 px-5 py-4 text-left">
          <span>
            <span className="block font-display text-[17px] font-bold">Advanced: use your own app</span>
            <span className="mt-0.5 block text-[12.5px] text-muted">Only if you'd rather sign in through your own Spotify developer app.</span>
          </span>
          <Icon name="right" size={18} stroke={2.2} className={`flex-none text-muted transition-transform duration-200 ${advanced ? 'rotate-90' : ''}`} />
        </button>
        {advanced && (
          <div className="flex flex-col gap-4 border-t border-line px-5 pt-4 pb-5">
            <ol className="flex flex-col gap-3 text-[13.5px] leading-snug text-ink/90">
              <Step n={1}>
                Open the Spotify developer dashboard and log in.
                <div className="mt-2">
                  <Button size="sm" variant="soft" onClick={() => void api.openExternal(DASHBOARD).catch(() => window.open(DASHBOARD, '_blank'))}>
                    <Icon name="external" size={14} stroke={2} /> Open developer.spotify.com/dashboard
                  </Button>
                </div>
              </Step>
              <Step n={2}>
                Press <b>Create app</b>. Any name works. Tick <b>Web API</b>.
              </Step>
              <Step n={3}>
                Under <b>Redirect URIs</b> add exactly this, then <b>Add</b> and <b>Save</b>:
                <CopyLine text={SPOTIFY_REDIRECT} />
              </Step>
              <Step n={4}>
                Copy the app's <b>Client ID</b>, paste it below, press <b>Save</b>, then <b>Connect Spotify</b>.
              </Step>
            </ol>
            <div className="flex gap-2">
              <input
                value={clientId}
                onChange={(e) => setClientId(e.currentTarget.value)}
                onKeyDown={(e) => e.key === 'Enter' && clientId.trim() && void save()}
                placeholder="Your Client ID"
                spellCheck={false}
                aria-label="Spotify Client ID"
                className="min-w-0 flex-1 rounded-2xl border border-line bg-navy px-4 py-2.5 font-mono text-[13.5px] text-ink placeholder:text-muted/70 focus:border-sky focus:outline-none"
              />
              <Button disabled={!clientId.trim() || !!busy} onClick={() => void save()}>
                Save
              </Button>
            </div>
            <p className="text-[12px] text-muted">No Client Secret needed. Saving a new Client ID signs you out; connect again afterwards.</p>
          </div>
        )}
      </div>
    </div>
  );
}

function Perk({ icon, children }: { icon: string; children: ReactNode }) {
  return (
    <li className="flex items-center gap-2.5">
      <Icon name={icon} size={16} stroke={2} className="flex-none text-sky" />
      {children}
    </li>
  );
}

function Step({ n, children }: { n: number; children: ReactNode }) {
  return (
    <li className="flex gap-3">
      <span className="grid h-6 w-6 flex-none place-items-center rounded-full bg-raised font-mono text-[12px] font-bold text-sky">{n}</span>
      <div className="min-w-0 flex-1 pt-0.5">{children}</div>
    </li>
  );
}

function CopyLine({ text }: { text: string }) {
  const [done, setDone] = useState(false);
  return (
    <div className="mt-2 flex items-center gap-2 rounded-xl border border-line bg-navy py-1.5 pr-1.5 pl-3">
      <code className="min-w-0 flex-1 truncate font-mono text-[13px] text-sky select-all">{text}</code>
      <button
        onClick={() => {
          void navigator.clipboard?.writeText(text).then(
            () => {
              setDone(true);
              setTimeout(() => setDone(false), 1500);
            },
            () => {},
          );
        }}
        className="flex items-center gap-1.5 rounded-lg bg-raised px-2.5 py-1 text-[12px] font-bold text-ink transition hover:bg-[#2a4063]"
      >
        <Icon name={done ? 'check' : 'copy'} size={13} stroke={2.2} /> {done ? 'Copied' : 'Copy'}
      </button>
    </div>
  );
}
