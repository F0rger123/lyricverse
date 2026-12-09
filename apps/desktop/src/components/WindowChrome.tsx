import { useEffect, useRef, useState } from 'react';
import { engine } from '../lib/engine';
import { getState, openPanel, togglePanel, useApp } from '../lib/store';
import { updateSettings } from '../lib/settings';
import { closeWindow, minimizeWindow, toggleFullscreen } from '../lib/windowCtl';
import { api, isTauri } from '../lib/backend';
import { Icon } from './ui';

/**
 * Frameless-window controls. Hidden until the mouse moves near the top edge,
 * then hide again after 2 s so the display stays clean. The cursor hides too.
 */
export function WindowChrome() {
  const [show, setShow] = useState(() => import.meta.env.DEV && new URLSearchParams(location.search).has('chrome'));
  const [hover, setHover] = useState(false);
  const panel = useApp((s) => s.panel);
  const np = useApp((s) => s.np);
  const styleId = useApp((s) => s.shownStyle || s.settings.styleId);
  const fullscreen = useApp((s) => s.settings.window.fullscreen);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const cursorTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const onMove = (e: MouseEvent) => {
      document.body.classList.remove('hide-cursor');
      if (cursorTimer.current) clearTimeout(cursorTimer.current);
      cursorTimer.current = setTimeout(() => {
        if (!getState().panel && !getState().library) document.body.classList.add('hide-cursor');
      }, 2000);
      if (e.clientY < 110) {
        setShow(true);
        if (timer.current) clearTimeout(timer.current);
        timer.current = setTimeout(() => setShow(false), 2000);
      }
    };
    const onLeave = () => setShow(false);
    window.addEventListener('mousemove', onMove);
    document.addEventListener('mouseleave', onLeave);
    return () => {
      window.removeEventListener('mousemove', onMove);
      document.removeEventListener('mouseleave', onLeave);
    };
  }, []);

  const library = useApp((s) => s.library);
  const visible = (show || hover) && !panel && !library;
  const styleName = engine.styles.find((s) => s.id === styleId)?.name ?? styleId;

  return (
    <div
      className={`chrome fixed inset-x-0 top-0 z-30 transition-all duration-500 ease-[cubic-bezier(.22,1,.36,1)] ${visible ? 'translate-y-0 opacity-100' : 'pointer-events-none invisible -translate-y-4 opacity-0'}`}
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
    >
      <div className="absolute inset-x-0 top-0 h-16 border-b border-line bg-navy/85 backdrop-blur-xl" />
      <div data-tauri-drag-region className="relative flex h-16 items-center gap-3 px-5">
        <div data-tauri-drag-region className="flex items-center gap-2.5">
          <span className="grid h-8 w-8 place-items-center rounded-xl bg-accent font-display text-[17px] font-black text-navy italic">L</span>
          <span data-tauri-drag-region className="font-display text-[18px] font-black tracking-[-0.02em] italic">
            Lyricverse
          </span>
        </div>

        <div data-tauri-drag-region className="mx-auto flex items-center gap-1 rounded-full border border-line bg-panel p-1">
          <BarBtn label="Previous style" onClick={() => engine.step(-1)} icon="left" />
          <button onClick={() => openPanel('styles')} className="min-w-[140px] rounded-full px-3 py-1 text-center text-[13px] font-semibold text-ink/90 hover:bg-white/10">
            {styleName}
          </button>
          <BarBtn label="Next style" onClick={() => engine.step(1)} icon="right" />
          {np && (
            <>
              <span className="mx-1 h-5 w-px bg-white/15" />
              <BarBtn label={np.playing ? 'Pause' : 'Play'} onClick={() => void api.mediaCommand('playpause').catch(() => {})} icon={np.playing ? 'pause' : 'play'} filled={!np.playing} />
            </>
          )}
        </div>

        <div className="flex items-center gap-1">
          <BarBtn label="Pair a phone (P)" onClick={() => togglePanel('phone')} icon="phone" />
          <BarBtn label="Settings (S)" onClick={() => togglePanel('styles')} icon="settings" />
          <span className="mx-1.5 h-5 w-px bg-white/15" />
          {isTauri && <BarBtn label="Minimize" onClick={() => void minimizeWindow()} icon="min" />}
          <BarBtn
            label={fullscreen ? 'Leave fullscreen (F)' : 'Fullscreen (F)'}
            onClick={() => (isTauri ? updateSettings({ window: { fullscreen: !fullscreen } }) : void toggleFullscreen())}
            icon="full"
          />
          {isTauri && <BarBtn label="Close" onClick={() => void closeWindow()} icon="close" danger />}
        </div>
      </div>
    </div>
  );
}

function BarBtn({ icon, label, onClick, danger, filled }: { icon: string; label: string; onClick: () => void; danger?: boolean; filled?: boolean }) {
  return (
    <button
      aria-label={label}
      title={label}
      onClick={onClick}
      className={`grid h-9 w-9 place-items-center rounded-full text-ink/85 transition-all duration-200 hover:text-ink ${danger ? 'hover:bg-danger/80 hover:text-navy' : 'hover:bg-white/12'}`}
    >
      <Icon name={icon} size={17} stroke={2} filled={filled} />
    </button>
  );
}
