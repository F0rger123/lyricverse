import { useEffect, useState, type ComponentType } from 'react';
import { TABS, openPanel, useApp, type TabId } from '../lib/store';
import { Icon } from './ui';
import { StylesTab } from './panel/StylesTab';
import { LookTab } from './panel/LookTab';
import { GlowTab } from './panel/GlowTab';
import { LyricsTab } from './panel/LyricsTab';
import { WindowTab } from './panel/WindowTab';
import { PhoneTab } from './panel/PhoneTab';
import { SpotifyTab } from './panel/SpotifyTab';
import { PresetsTab } from './panel/PresetsTab';
import { AboutTab } from './panel/AboutTab';

const CONTENT: Record<TabId, ComponentType> = {
  styles: StylesTab,
  look: LookTab,
  glow: GlowTab,
  lyrics: LyricsTab,
  window: WindowTab,
  phone: PhoneTab,
  spotify: SpotifyTab,
  presets: PresetsTab,
  about: AboutTab,
};

const BLURB: Record<TabId, string> = {
  styles: 'Pick how the words move.',
  look: 'Type, color and atmosphere.',
  glow: 'Light around the edges.',
  lyrics: 'Get the timing just right.',
  window: 'Where and how it shows.',
  phone: 'Your phone is the remote.',
  spotify: 'Your library, on the big screen.',
  presets: 'Your favorite setups.',
  about: 'Version, updates and help.',
};

export function SettingsPanel() {
  const panel = useApp((s) => s.panel);
  const phones = useApp((s) => s.phones.length);
  const [mounted, setMounted] = useState<TabId | null>(panel);
  const [shown, setShown] = useState(false);

  useEffect(() => {
    if (panel) {
      setMounted(panel);
      const r = requestAnimationFrame(() => requestAnimationFrame(() => setShown(true)));
      return () => cancelAnimationFrame(r);
    }
    setShown(false);
    const t = setTimeout(() => setMounted(null), 450);
    return () => clearTimeout(t);
  }, [panel]);

  if (!mounted) return null;
  const tab = panel ?? mounted;
  const Content = CONTENT[tab];
  const label = TABS.find((t) => t.id === tab)?.label ?? '';

  return (
    <div className="chrome fixed inset-0 z-40">
      <div
        className={`absolute inset-0 bg-navy/45 transition-opacity duration-500 ${shown ? 'opacity-100' : 'opacity-0'}`}
        onClick={() => openPanel(null)}
      />
      <aside
        role="dialog"
        aria-label="Lyricverse settings"
        className={`absolute top-0 right-0 bottom-0 flex w-[min(720px,100vw)] overflow-hidden border-l border-line bg-navy/[0.97] shadow-[-24px_0_60px_-20px_rgba(0,0,0,0.6)] backdrop-blur-xl transition-transform duration-[520ms] ease-[cubic-bezier(.22,1,.36,1)] ${
          shown ? 'translate-x-0' : 'translate-x-[104%]'
        }`}
      >

        {/* tab rail */}
        <nav className="relative z-10 flex w-[96px] flex-none flex-col items-center gap-1 border-r border-line bg-panel/60 py-5" aria-label="Settings sections">
          <div className="mb-4 grid h-12 w-12 place-items-center rounded-2xl bg-accent font-display text-[24px] font-black text-navy italic">
            L
          </div>
          {TABS.map((t) => {
            const on = t.id === tab;
            return (
              <button
                key={t.id}
                role="tab"
                aria-selected={on}
                onClick={() => openPanel(t.id)}
                className={`group relative flex w-[78px] flex-col items-center gap-1 rounded-2xl py-2.5 text-[11px] font-semibold transition-all duration-200 ${
                  on ? 'bg-raised text-ink' : 'text-muted hover:bg-panel hover:text-ink'
                }`}
              >
                <span className={`absolute top-1/2 -left-[9px] h-7 w-1 -translate-y-1/2 rounded-r-full bg-accent transition-all duration-300 ${on ? 'opacity-100' : 'opacity-0'}`} />
                <Icon name={t.id} size={21} className="transition-transform duration-300 group-hover:scale-110" />
                {t.label}
                {t.id === 'phone' && phones > 0 && <span className="absolute top-2 right-4 h-2 w-2 rounded-full bg-good" />}
              </button>
            );
          })}
        </nav>

        {/* content */}
        <div className="relative z-10 flex min-w-0 flex-1 flex-col">
          <header className="flex items-end justify-between gap-4 px-7 pt-7 pb-5">
            <div key={tab} className="rise">
              <h2 className="font-display text-[40px] leading-[0.95] font-black tracking-[-0.035em]">
                {label}
                <span className="text-accent">.</span>
              </h2>
              <p className="mt-1.5 text-[14px] text-muted">{BLURB[tab]}</p>
            </div>
            <button
              aria-label="Close settings"
              onClick={() => openPanel(null)}
              className="grid h-11 w-11 flex-none place-items-center rounded-full border border-white/10 bg-white/5 text-ink transition hover:rotate-90 hover:bg-white/10"
            >
              <Icon name="close" size={18} stroke={2.2} />
            </button>
          </header>
          <div key={`c-${tab}`} className="thin-scroll min-h-0 flex-1 overflow-y-auto px-7 pb-10">
            <Content />
          </div>
        </div>
      </aside>
    </div>
  );
}
