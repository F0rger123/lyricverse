import { useState } from 'react';
import { engine } from '../../lib/engine';
import { toast, useApp } from '../../lib/store';
import { Button, Icon, Section } from '../ui';

export function PresetsTab() {
  const presets = useApp((s) => s.settings.presets);
  const styleId = useApp((s) => s.settings.styleId);
  const [name, setName] = useState('');
  const [confirm, setConfirm] = useState<string | null>(null);
  const styleName = (id: string) => engine.styles.find((s) => s.id === id)?.name ?? id;
  const swatch = (id: string) => engine.styles.find((s) => s.id === id)?.swatch ?? ['#150c2c', '#f3efff', '#d4f04c'];

  const save = () => {
    const p = engine.savePreset(name);
    setName('');
    toast({ title: `Saved "${p.name}"`, tone: 'good' });
  };

  return (
    <div className="flex flex-col gap-4">
      <Section title="Save this look" hint={`Keeps the style (${styleName(styleId)}), look and glow together so you can come back to it.`}>
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            save();
          }}
        >
          <input
            value={name}
            onChange={(e) => setName(e.currentTarget.value)}
            placeholder="Name it, e.g. Friday night"
            maxLength={40}
            className="min-w-0 flex-1 rounded-2xl border border-white/10 bg-black/30 px-4 py-2.5 text-[14px] text-ink placeholder:text-muted/70 focus:border-lime focus:outline-none"
          />
          <Button onClick={save}>
            <Icon name="plus" size={16} stroke={2.4} /> Save
          </Button>
        </form>
      </Section>

      {presets.length === 0 ? (
        <div className="rise grid place-items-center rounded-[26px] border border-dashed border-white/12 px-6 py-12 text-center">
          <Icon name="presets" size={34} className="text-muted" />
          <p className="mt-3 font-display text-[20px] font-bold">No presets yet</p>
          <p className="mt-1 max-w-[36ch] text-[13.5px] text-muted">Set things up the way you like, then save it here. Your phone can switch presets too.</p>
        </div>
      ) : (
        <ul className="grid grid-cols-2 gap-3">
          {presets.map((p, i) => {
            const [bg, fg, accent] = swatch(p.styleId);
            return (
              <li key={p.id} className="rise group overflow-hidden rounded-[20px] border border-white/8 bg-white/[0.04]" style={{ animationDelay: `${i * 30}ms` }}>
                <button onClick={() => engine.applyPreset(p.id)} className="relative block aspect-[16/8] w-full overflow-hidden text-left" style={{ background: bg }}>
                  <div className="absolute inset-0" style={{ background: `radial-gradient(70% 90% at 100% 100%, ${accent}66, transparent 65%)` }} />
                  <span className="absolute top-3 left-3.5 font-display text-[20px] font-black tracking-[-0.02em] italic" style={{ color: fg }}>
                    {p.name}
                  </span>
                  <span className="absolute bottom-2.5 left-3.5 rounded-full bg-black/40 px-2 py-0.5 text-[11px] font-semibold text-white/90 backdrop-blur">{styleName(p.styleId)}</span>
                  <span className="absolute right-3 bottom-2.5 rounded-full bg-lime px-2.5 py-0.5 text-[11px] font-extrabold text-night opacity-0 transition group-hover:opacity-100">Apply</span>
                </button>
                <div className="flex items-center justify-between px-3 py-2">
                  <div className="flex gap-1">
                    {p.glow.customColors.slice(0, 4).map((c, j) => (
                      <span key={j} className="h-3 w-3 rounded-full" style={{ background: c }} />
                    ))}
                  </div>
                  {confirm === p.id ? (
                    <Button
                      size="sm"
                      variant="danger"
                      onClick={() => {
                        engine.deletePreset(p.id);
                        setConfirm(null);
                      }}
                    >
                      Delete?
                    </Button>
                  ) : (
                    <button aria-label={`Delete ${p.name}`} onClick={() => setConfirm(p.id)} className="rounded-lg p-1.5 text-muted transition hover:bg-white/5 hover:text-[#ff8da0]">
                      <Icon name="trash" size={15} />
                    </button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
