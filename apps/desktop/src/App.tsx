import { useEffect, useRef, useState } from 'react';
import { playIntro } from '@lyricverse/styles';
import { api, initBackend, isTauri, on } from './lib/backend';
import { engine } from './lib/engine';
import { loadSettings, updateSettings } from './lib/settings';
import { getState, openPanel, setState, subscribe, toast, togglePanel, TABS, useApp, type TabId } from './lib/store';
import { toggleFullscreen } from './lib/windowCtl';
import { checkForUpdates } from './lib/updater';
import { IdleScreen } from './components/IdleScreen';
import { IdentifyFlash, NowPlayingCard, StatusChip, Toasts } from './components/Overlays';
import { SettingsPanel } from './components/SettingsPanel';
import { WindowChrome } from './components/WindowChrome';

const query = new URLSearchParams(location.search);
const panelParam = query.get('panel') as TabId | null;

export function App() {
  const stageRef = useRef<HTMLDivElement>(null);
  const introRef = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState(false);
  const introDone = useApp((s) => s.introDone);
  const idle = useApp((s) => s.np === null);

  // Boot: backend -> settings -> engine -> stage -> intro.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      await initBackend();
      const settings = await loadSettings();
      if (cancelled) return;
      setState({ settings, settingsLoaded: true });
      await engine.start();
      if (stageRef.current) engine.mount(stageRef.current);
      setReady(true);

      const skipIntro = !!panelParam || query.has('nointro');
      if (settings.intro && !skipIntro && introRef.current) {
        try {
          await playIntro(introRef.current, { variant: 'desktop', skippable: true });
        } catch (e) {
          console.warn('intro failed', e);
        }
      }
      setState({ introDone: true });
      if (panelParam && TABS.some((t) => t.id === panelParam)) openPanel(panelParam);
      if (isTauri && !import.meta.env.DEV) setTimeout(() => void checkForUpdates(true), 4000);
    })();
    return () => {
      cancelled = true;
      engine.unmount();
    };
  }, []);

  // Tray menu.
  useEffect(() => {
    let off: (() => void) | undefined;
    void on('tray:action', ({ action }) => {
      const s = getState();
      switch (action) {
        case 'settings':
          togglePanel('styles');
          break;
        case 'pair':
          openPanel('phone');
          break;
        case 'next-style':
          engine.step(1);
          break;
        case 'next-monitor': {
          const n = Math.max(1, s.monitors.length);
          updateSettings({ window: { monitor: (s.settings.window.monitor + 1) % n } });
          break;
        }
        case 'toggle-top':
          updateSettings({ window: { alwaysOnTop: !s.settings.window.alwaysOnTop } });
          toast({ title: s.settings.window.alwaysOnTop ? 'Always on top: off' : 'Always on top: on' });
          break;
        case 'toggle-click':
          updateSettings({ window: { clickThrough: !s.settings.window.clickThrough } });
          break;
      }
    }).then((u) => (off = u));
    return () => off?.();
  }, []);

  // Tell the user how to get back when click-through turns on.
  useEffect(
    () =>
      subscribe((n, p) => {
        if (n.settings.window.clickThrough && !p.settings.window.clickThrough && p.settingsLoaded) {
          toast({ title: 'Click-through is on', body: 'Clicks pass through. Use the tray icon to open settings.', tone: 'info', ttl: 6000 });
        }
      }),
    [],
  );

  // Keyboard shortcuts.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) {
        if (e.key === 'Escape') t.blur();
        return;
      }
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const s = getState();
      switch (e.key) {
        case 's':
        case 'S':
          togglePanel('styles');
          break;
        case 'p':
        case 'P':
          openPanel(s.panel === 'phone' ? null : 'phone');
          break;
        case 'ArrowLeft':
          if (s.panel) return;
          engine.step(-1);
          break;
        case 'ArrowRight':
          if (s.panel) return;
          engine.step(1);
          break;
        case 'f':
        case 'F':
          if (isTauri) updateSettings({ window: { fullscreen: !s.settings.window.fullscreen } });
          else void toggleFullscreen();
          break;
        case ' ':
          if (t && t.tagName === 'BUTTON') return;
          api.mediaCommand('playpause').catch(() => {});
          break;
        case 'Escape':
          if (s.panel) openPanel(null);
          else return;
          break;
        default:
          return;
      }
      e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  return (
    <div className="fixed inset-0 overflow-hidden bg-black">
      <div
        ref={stageRef}
        className={`absolute inset-0 transition-[filter,transform] duration-[1400ms] ease-[cubic-bezier(.22,1,.36,1)] ${
          ready && idle ? 'scale-[1.06] blur-[26px] brightness-[0.85] saturate-[1.25]' : ''
        }`}
        style={{ containerType: 'inline-size' }}
      />
      {ready && introDone && idle && <IdleScreen />}
      {ready && introDone && (
        <>
          <StatusChip />
          <NowPlayingCard />
          <WindowChrome />
          <SettingsPanel />
        </>
      )}
      <IdentifyFlash />
      <Toasts />
      <div ref={introRef} className={`fixed inset-0 z-[80] ${introDone ? 'pointer-events-none hidden' : ''}`} />
    </div>
  );
}
