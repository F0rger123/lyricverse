import { useRef } from 'react';
import { useApp } from '../../lib/store';
import { updateSettings } from '../../lib/settings';
import { usePulse } from '../../lib/hooks';
import { Button, ColorDot, Icon, Section, SliderField, Toggle } from '../ui';

const pct = (v: number) => `${Math.round(v * 100)}%`;

export function GlowTab() {
  const glow = useApp((s) => s.settings.glow);
  const albumColors = useApp((s) => s.np?.palette);
  const set = (p: Partial<typeof glow>) => updateSettings({ glow: p });
  const colors = glow.fromAlbum && albumColors && albumColors.length ? albumColors.slice(0, 3) : glow.customColors;

  return (
    <div className="flex flex-col gap-4">
      <GlowPreview colors={colors} />

      <Section
        title="Edge glow"
        hint="A soft light that spills in from the screen edges, like bias lighting behind a TV."
        aside={<Toggle bare label="Edge glow" checked={glow.enabled} onChange={(v) => set({ enabled: v })} />}
      >
        <div className={`flex flex-col gap-4 transition-opacity ${glow.enabled ? '' : 'pointer-events-none opacity-40'}`}>
          <SliderField label="Brightness" value={glow.brightness} min={0} max={1} format={pct} onChange={(v) => set({ brightness: v })} />
          <SliderField label="Reach" value={glow.width} min={0} max={1} format={pct} onChange={(v) => set({ width: v })} />
          <SliderField label="Softness" value={glow.blur} min={0} max={1} format={pct} onChange={(v) => set({ blur: v })} />
          <SliderField label="Drift speed" value={glow.speed} min={0} max={1} format={pct} onChange={(v) => set({ speed: v })} />
          <SliderField
            label="Warm / cool"
            variant="balance"
            value={glow.balance}
            min={-1}
            max={1}
            step={0.05}
            format={(v) => (Math.abs(v) < 0.05 ? 'Neutral' : v < 0 ? `Warm ${Math.round(-v * 100)}` : `Cool ${Math.round(v * 100)}`)}
            onChange={(v) => set({ balance: v })}
          />
          <Toggle label="Pulse with the beat" checked={glow.beatPulse} onChange={(v) => set({ beatPulse: v })} />
        </div>
      </Section>

      <Section title="Glow colors" hint="Follow the album cover, or pick your own.">
        <Toggle label="Use album colors" hint="Changes with every song." checked={glow.fromAlbum} onChange={(v) => set({ fromAlbum: v })} />
        {glow.fromAlbum && albumColors && albumColors.length > 0 && (
          <div className="flex gap-2">
            {albumColors.map((c, i) => (
              <span key={i} className="h-8 flex-1 rounded-lg" style={{ background: c, boxShadow: `0 6px 18px -6px ${c}` }} />
            ))}
          </div>
        )}
        <div className={`flex flex-wrap items-end gap-4 rounded-2xl bg-black/20 p-4 transition-opacity ${glow.fromAlbum ? 'opacity-50' : ''}`}>
          {glow.customColors.map((c, i) => (
            <div key={i} className="relative">
              <ColorDot
                label={`Color ${i + 1}`}
                value={c}
                onChange={(v) => {
                  const next = [...glow.customColors];
                  next[i] = v;
                  set({ customColors: next });
                }}
              />
              {glow.customColors.length > 1 && (
                <button
                  aria-label={`Remove color ${i + 1}`}
                  onClick={() => set({ customColors: glow.customColors.filter((_, j) => j !== i) })}
                  className="absolute -top-1 -right-1 grid h-5 w-5 place-items-center rounded-full bg-night text-muted ring-1 ring-white/20 hover:text-ink"
                >
                  <Icon name="close" size={11} stroke={2.6} />
                </button>
              )}
            </div>
          ))}
          {glow.customColors.length < 5 && (
            <Button size="sm" variant="soft" onClick={() => set({ customColors: [...glow.customColors, '#ff4fa3'] })}>
              <Icon name="plus" size={14} /> Add
            </Button>
          )}
        </div>
      </Section>
    </div>
  );
}

/** A little monitor that shows the glow settings live. */
function GlowPreview({ colors }: { colors: string[] }) {
  const glow = useApp((s) => s.settings.glow);
  const ref = useRef<HTMLDivElement>(null);
  usePulse(ref);
  const c = colors.length ? colors : ['#d4f04c'];
  const tint = glow.balance < 0 ? `rgba(255,150,60,${-glow.balance * 0.35})` : `rgba(76,195,255,${glow.balance * 0.35})`;
  const reach = 10 + glow.width * 60;
  const blur = 6 + glow.blur * 40;
  const shadow = c
    .map((col, i) => {
      const ang = (i / c.length) * Math.PI * 2;
      const x = Math.cos(ang) * reach * 0.25;
      const y = Math.sin(ang) * reach * 0.25;
      return `${x.toFixed(1)}px ${y.toFixed(1)}px calc(${blur}px + var(--pulse) * ${glow.beatPulse ? 26 : 0}px) calc(${reach * 0.45}px + var(--pulse) * ${glow.beatPulse ? 10 : 0}px) ${col}`;
    })
    .join(',');
  return (
    <div ref={ref} className="rise relative grid h-[210px] place-items-center overflow-hidden rounded-[26px] border border-white/8 bg-[radial-gradient(120%_100%_at_50%_0%,#2a1a55,#0b0618_70%)]">
      <div className="absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-black/60 to-transparent" />
      <div
        className="relative h-[118px] w-[210px] rounded-md bg-black ring-1 ring-white/10"
        style={{
          boxShadow: glow.enabled ? shadow : 'none',
          opacity: 1,
          filter: glow.enabled ? `brightness(${0.6 + glow.brightness * 0.6})` : undefined,
          animation: glow.enabled && glow.speed > 0 ? `lv-float ${(16 - glow.speed * 12).toFixed(1)}s ease-in-out infinite` : undefined,
        }}
      >
        <div className="absolute inset-0 rounded-md" style={{ background: tint, mixBlendMode: 'screen' }} />
        <div className="absolute inset-0 grid place-items-center font-display text-[26px] font-black tracking-[-0.03em] text-ink italic">glow</div>
      </div>
      <div className="absolute bottom-[26px] h-2 w-24 rounded-full bg-black/80 blur-[2px]" />
    </div>
  );
}
