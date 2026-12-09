import { useEffect, useRef, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { App as CapApp } from '@capacitor/app';
import { StatusBar, Style } from '@capacitor/status-bar';
import { parsePairLink } from '@lyricverse/shared';
import { enterDemo, link, loadSavedPc, setState, showToast, useApp, getState, type Tab } from './lib/store';
import { haptic } from './lib/haptics';
import { intro } from './lib/stylesBridge';
import { applyTheme, themeFromPalette } from './lib/theme';
import { initUpdates, takeJustUpdated } from './lib/updates';
import { popPage } from './lib/library';
import { closeScanner } from './lib/scanner';
import { query } from './lib/util';
import { Toaster } from './components/Chrome';
import { ScannerView } from './components/Scanner';
import { IconLibrary, IconLook, IconPc, IconRemote, IconStyles } from './components/icons';
import { RemoteScreen } from './screens/Remote';
import { LibraryScreen } from './screens/Library';
import { StylesScreen } from './screens/Styles';
import { LookScreen } from './screens/Look';
import { PcScreen } from './screens/Pc';
import { PairScreen } from './screens/Pair';
import { resetFlashWarning, setFlashOnBeat } from './lib/modes';

/** ?demo=1 extras for screenshots: &update=ready|apk|downloading, &scan=1, &lib=<section>|playlist, &q=<search>. */
function screenshotFixtures(): void {
  const u = query.get('update');
  if (u) {
    setState((st) => ({
      update: {
        ...st.update,
        ...(u === 'ready' ? { readyId: 'demo', readyVersion: '0.1.9' } : {}),
        ...(u === 'apk' ? { apkUrl: 'https://example.invalid/lyricverse.apk', apkVersion: '0.1.9', apkPath: '/demo.apk' } : {}),
        ...(u === 'downloading' ? { apkUrl: 'https://example.invalid/lyricverse.apk', apkVersion: '0.1.9', apkProgress: 42 } : {}),
      },
    }));
  }
  const lib = query.get('lib');
  if (lib === 'playlist') setState({ lib: { section: 'playlists', stack: [{ kind: 'playlist', id: 'p0', name: 'Late Night Drive', sub: '18 songs · Demo listener', imageUrl: null }], q: '' } });
  else if (lib === 'search') setState({ lib: { section: 'search', stack: [], q: query.get('q') || 'velvet' } });
  else if (lib) setState({ lib: { section: lib as 'home', stack: [], q: '' } });
  if (query.get('toast')) setTimeout(() => showToast(query.get('toast')!, 'good', 60000), 300);
  if (query.get('scan') === '1') setTimeout(() => setState({ scanning: true }), 50);
  // &visuals=1: visuals-only mode; &flash=warn: turn flashes on to show the one-time warning.
  if (query.get('visuals') === '1') setState((st) => ({ settings: { ...st.settings, visualsOnly: true } }));
  if (query.get('flash') === 'warn') {
    resetFlashWarning();
    setTimeout(() => setFlashOnBeat(true), 400);
  }
}

const TABS: { id: Tab; label: string; Icon: typeof IconRemote }[] = [
  { id: 'remote', label: 'Remote', Icon: IconRemote },
  { id: 'library', label: 'Library', Icon: IconLibrary },
  { id: 'styles', label: 'Styles', Icon: IconStyles },
  { id: 'look', label: 'Look', Icon: IconLook },
  { id: 'pc', label: 'PC', Icon: IconPc },
];

/** Handle lyricverse://pair?... links: connect, save, go to the remote. */
async function handlePairUrl(url: string | undefined | null): Promise<boolean> {
  if (!url) return false;
  const p = parsePairLink(url);
  if (!p) return false;
  haptic.medium();
  const pc = { host: p.host, port: p.port, pin: p.pin, name: p.name };
  const st = getState();
  if (st.phase !== 'intro') setState({ phase: 'main', tab: 'remote' });
  link.connect(pc, { save: true, timeoutMs: 10000 }).catch(() => {
    if (getState().status === 'bad-pin') setState({ phase: 'pair' });
  });
  return true;
}

function Intro({ onDone }: { onDone(): void }) {
  const ref = useRef<HTMLDivElement>(null);
  const [out, setOut] = useState(false);
  useEffect(() => {
    let alive = true;
    // Thump with the cuts: light on the words, medium when the logo lands.
    intro(ref.current!, (i) => (i === 3 ? haptic.medium() : haptic.light())).then(() => {
      if (!alive) return;
      setOut(true);
      setTimeout(onDone, 180);
    });
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return <div ref={ref} className={`intro ${out ? 'out' : ''}`} />;
}

function TabBar({ tab }: { tab: Tab }) {
  const i = TABS.findIndex((t) => t.id === tab);
  return (
    <nav className="tabbar" aria-label="Sections">
      <span className="ind" style={{ width: `calc((100% - 14px) / ${TABS.length})`, transform: `translateX(${i * 100}%)` }} />
      {TABS.map(({ id, label, Icon }) => (
        <button
          key={id}
          type="button"
          className={id === tab ? 'on' : ''}
          aria-current={id === tab ? 'page' : undefined}
          onClick={() => {
            if (id === tab) {
              if (id === 'library' && popPage()) return;
              document.querySelector('.screen')?.scrollTo({ top: 0, behavior: 'smooth' });
              return;
            }
            haptic.light();
            setState({ tab: id });
          }}
        >
          <Icon />
          {label}
        </button>
      ))}
    </nav>
  );
}

export default function App() {
  const s = useApp();
  const deepLinked = useRef(false);

  // Startup: updater, status bar, deep links, saved PC.
  useEffect(() => {
    void initUpdates();
    if (Capacitor.isNativePlatform()) {
      StatusBar.setOverlaysWebView({ overlay: true }).catch(() => undefined);
      StatusBar.setStyle({ style: Style.Dark }).catch(() => undefined);
    }
    const subs: Promise<{ remove(): Promise<void> }>[] = [];
    subs.push(
      CapApp.addListener('appUrlOpen', ({ url }) => {
        void handlePairUrl(url);
      }),
    );
    subs.push(CapApp.addListener('resume', () => link.nudge()));
    subs.push(
      CapApp.addListener('backButton', () => {
        const st = getState();
        if (st.scanning) void closeScanner();
        else if (document.querySelector('.sheet')) document.querySelector<HTMLElement>('.sheet-back')?.click();
        else if (st.phase === 'main' && st.tab === 'library' && popPage()) haptic.light();
        else if (st.phase === 'pair' && (st.pc || st.demo)) setState({ phase: 'main' });
        else if (st.phase === 'main' && st.tab !== 'remote') setState({ tab: 'remote' });
        else void CapApp.minimizeApp().catch(() => undefined);
      }),
    );

    // Fresh reload into a new update: skip the intro and land back on the same tab.
    const ju = takeJustUpdated();
    if (ju?.at) setState({ tab: ju.tab, phase: 'main' });

    (async () => {
      const tab = query.get('tab') as Tab | null;
      if (tab && TABS.some((t) => t.id === tab)) setState({ tab });
      if (query.get('demo') === '1') {
        enterDemo();
        screenshotFixtures();
        setState({ phase: query.get('nointro') === '1' ? (query.get('pair') === '1' ? 'pair' : 'main') : 'intro' });
        if (query.get('nointro') === '1') return;
        return;
      }
      try {
        const launch = await CapApp.getLaunchUrl();
        if (launch?.url) deepLinked.current = await handlePairUrl(launch.url);
      } catch {
        /* web */
      }
      if (!deepLinked.current) {
        const pc = await loadSavedPc();
        if (pc) void link.connect(pc).catch(() => undefined);
        if (pc && ju?.at) setState({ pc, phase: 'main' });
      }
      if (query.get('nointro') === '1') setState({ phase: getState().pc ? 'main' : 'pair' });
    })();
    return () => {
      subs.forEach((p) => p.then((h) => h.remove()).catch(() => undefined));
    };
  }, []);

  // Album palette hook (the navy/coral chrome stays fixed; see lib/theme.ts).
  const palKey = (s.nowPlaying?.palette ?? []).join(',');
  useEffect(() => {
    applyTheme(themeFromPalette(s.nowPlaying?.palette));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [palKey]);

  const introDone = () => {
    const st = getState();
    if (st.demo) setState({ phase: query.get('pair') === '1' ? 'pair' : 'main' });
    else setState({ phase: st.pc ? 'main' : 'pair' });
  };

  const screenKey = s.phase === 'main' ? s.tab : s.phase;

  return (
    <>
      <div className="shell">
        {s.phase !== 'intro' && (
          <main key={screenKey} className={`screen screen-enter ${s.phase === 'pair' ? 'no-tabs' : ''}`}>
            {s.phase === 'pair' && <PairScreen />}
            {s.phase === 'main' && s.tab === 'remote' && <RemoteScreen />}
            {s.phase === 'main' && s.tab === 'library' && <LibraryScreen />}
            {s.phase === 'main' && s.tab === 'styles' && <StylesScreen />}
            {s.phase === 'main' && s.tab === 'look' && <LookScreen />}
            {s.phase === 'main' && s.tab === 'pc' && <PcScreen />}
          </main>
        )}
        {s.phase === 'main' && <TabBar tab={s.tab} />}
      </div>
      {s.phase === 'intro' && <Intro onDone={introDone} />}
      <ScannerView onTypePin={() => window.dispatchEvent(new Event('lv-open-pin'))} />
      <Toaster />
    </>
  );
}
