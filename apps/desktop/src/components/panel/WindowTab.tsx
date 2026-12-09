import { useApp, setState } from '../../lib/store';
import { updateSettings } from '../../lib/settings';
import { listMonitors } from '../../lib/windowCtl';
import { Button, Icon, Section, SliderField, Toggle } from '../ui';

export function WindowTab() {
  const win = useApp((s) => s.settings.window);
  const monitors = useApp((s) => s.monitors);
  const set = (p: Partial<typeof win>) => updateSettings({ window: p });

  // Lay out monitors to scale, like Windows display settings.
  const minX = Math.min(0, ...monitors.map((m) => m.x));
  const minY = Math.min(0, ...monitors.map((m) => m.y));
  const maxX = Math.max(1, ...monitors.map((m) => m.x + m.width));
  const maxY = Math.max(1, ...monitors.map((m) => m.y + m.height));
  const W = 440;
  const H = 170;
  const scale = Math.min(W / (maxX - minX), H / (maxY - minY)) * 0.92;
  const offX = (W - (maxX - minX) * scale) / 2;
  const offY = (H - (maxY - minY) * scale) / 2;

  return (
    <div className="flex flex-col gap-4">
      <Section
        title="Which screen"
        hint="Lyricverse fills the screen you pick. Usually your second monitor or a TV."
        aside={
          <Button size="sm" variant="ghost" onClick={() => void listMonitors().then((m) => setState({ monitors: m }))}>
            <Icon name="refresh" size={14} /> Rescan
          </Button>
        }
      >
        {monitors.length === 0 ? (
          <p className="text-[14px] text-muted">No screens found.</p>
        ) : (
          <div className="relative mx-auto rounded-2xl bg-black/25" style={{ width: W, height: H }}>
            {monitors.map((m) => {
              const on = m.index === win.monitor;
              return (
                <button
                  key={m.index}
                  onClick={() => set({ monitor: m.index })}
                  aria-pressed={on}
                  title={`${m.name} ${m.width}x${m.height}`}
                  className={`absolute flex flex-col items-center justify-center gap-0.5 rounded-lg border-2 transition-all duration-300 ${
                    on
                      ? 'border-lime bg-lime/15 text-lime shadow-[0_0_30px_-6px_rgba(212,240,76,0.7)]'
                      : 'border-white/15 bg-white/5 text-muted hover:border-white/40 hover:text-ink'
                  }`}
                  style={{
                    left: offX + (m.x - minX) * scale + 3,
                    top: offY + (m.y - minY) * scale + 3,
                    width: m.width * scale - 6,
                    height: m.height * scale - 6,
                  }}
                >
                  <span className="font-display text-[26px] leading-none font-black">{m.index + 1}</span>
                  <span className="max-w-[90%] truncate text-[10.5px] font-semibold">
                    {m.width}x{m.height}
                    {m.primary ? ' · main' : ''}
                  </span>
                </button>
              );
            })}
          </div>
        )}
        <Toggle label="Fullscreen" hint="Cover the taskbar too." checked={win.fullscreen} onChange={(v) => set({ fullscreen: v })} />
      </Section>

      <Section title="Behaviour">
        <Toggle label="Always on top" hint="Stay above other windows on that screen." checked={win.alwaysOnTop} onChange={(v) => set({ alwaysOnTop: v })} />
        <Toggle
          label="Click-through"
          hint={
            <>
              Clicks pass through to whatever is behind. Open settings again from the <b className="text-ink">Lyricverse tray icon</b> near the clock.
            </>
          }
          checked={win.clickThrough}
          onChange={(v) => set({ clickThrough: v })}
        />
        <SliderField label="Opacity" value={win.opacity} min={0.2} max={1} step={0.01} format={(v) => `${Math.round(v * 100)}%`} onChange={(v) => set({ opacity: v })} />
      </Section>
    </div>
  );
}
