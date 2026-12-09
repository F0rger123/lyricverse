import { useId, type ReactNode } from 'react';

const ICONS: Record<string, string> = {
  styles: 'M4 5h7v7H4zM13 5h7v4h-7zM13 11h7v8h-7zM4 14h7v5H4z',
  look: 'M12 3a9 9 0 1 0 0 18c1.1 0 1.6-.9 1.2-1.9-.4-1 .2-2.1 1.3-2.1H17a4 4 0 0 0 4-4c0-5.5-4-10-9-10zM7.5 12a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3zM10 7.5a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3zM15 7.5a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3z',
  glow: 'M12 2v3M12 19v3M4.2 4.2l2.1 2.1M17.7 17.7l2.1 2.1M2 12h3M19 12h3M4.2 19.8l2.1-2.1M17.7 6.3l2.1-2.1M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8z',
  lyrics: 'M4 6h16M4 10h10M4 14h16M4 18h7M17 17.5a2 2 0 1 0 0 .01M19 17.5V11l2 .8',
  window: 'M3 5h18v12H3zM8 21h8M12 17v4',
  phone: 'M8 2h8a2 2 0 0 1 2 2v16a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2zM11 18h2',
  presets: 'M6 3h12v18l-6-4-6 4z',
  about: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM12 16v-5M12 8h.01',
  close: 'M6 6l12 12M18 6 6 18',
  min: 'M5 12h14',
  full: 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5',
  settings: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z',
  heart: 'M12 20.5s-7.5-4.6-9.3-9.2C1.4 7.9 3.6 4.5 7 4.5c2 0 3.6 1.1 5 3 1.4-1.9 3-3 5-3 3.4 0 5.6 3.4 4.3 6.8-1.8 4.6-9.3 9.2-9.3 9.2z',
  left: 'M15 6l-6 6 6 6',
  right: 'M9 6l6 6-6 6',
  play: 'M8 5v14l11-7z',
  pause: 'M8 5v14M16 5v14',
  refresh: 'M20 11a8 8 0 1 0-2.3 5.7M20 4v7h-7',
  plus: 'M12 5v14M5 12h14',
  trash: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13',
  check: 'M5 12.5l4.5 4.5L19 7.5',
  shuffle: 'M3 7h3.5c2 0 3.2 1 4.3 2.6l2.4 3.8C14.3 15 15.5 16 17.5 16H21M3 16h3.5c1.5 0 2.5-.6 3.4-1.6M14.1 8.6c.9-1 1.9-1.6 3.4-1.6H21M18 4l3 3-3 3M18 13l3 3-3 3',
  wifi: 'M2 8.8a15 15 0 0 1 20 0M5 12.4a10 10 0 0 1 14 0M8.5 15.9a5 5 0 0 1 7 0M12 19.5h.01',
  spark: 'M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z',
  shield: 'M12 3l8 3v6c0 4.5-3.4 8.3-8 9-4.6-.7-8-4.5-8-9V6z',
  keyboard: 'M3 6h18v12H3zM7 10h.01M11 10h.01M15 10h.01M7 14h10',
  download: 'M12 4v11M7 10l5 5 5-5M5 20h14',
  prev: 'M6 5v14M19 5.5v13L9 12z',
  next: 'M18 5v14M5 5.5v13L15 12z',
  repeat: 'M17 2l3 3-3 3M4 11V9a4 4 0 0 1 4-4h12M7 22l-3-3 3-3M20 13v2a4 4 0 0 1-4 4H4',
  library: 'M4 4v16M9 4v16M14 4.5l5.5 15',
  search: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM20 20l-4-4',
  home: 'M4 11l8-7 8 7v9h-5v-6H9v6H4z',
  clock: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7v5l3 2',
  queue: 'M4 6h16M4 12h10M4 18h10M17 15v6M14 18h6',
  list: 'M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01',
  back: 'M19 12H5M11 6l-6 6 6 6',
  spotify: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM7 9.5c3.5-1 7.5-.6 10.5 1M7.6 13c2.9-.8 6-.5 8.4 1M8.3 16.2c2.2-.6 4.5-.4 6.3.7',
  link: 'M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1',
  copy: 'M9 9h11v11H9zM5 15H4V4h11v1',
  external: 'M14 4h6v6M20 4l-9 9M18 14v6H4V6h6',
  bolt: 'M13 2 4.5 13.5H11L10 22l8.5-11.5H13z',
  bars: 'M4 10v4M8 6.5v11M12 3.5v17M16 7.5v9M20 10.5v3',
};

export function Icon({ name, size = 20, className = '', filled = false, stroke = 1.8 }: { name: keyof typeof ICONS | string; size?: number; className?: string; filled?: boolean; stroke?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill={filled ? 'currentColor' : 'none'}
      stroke="currentColor"
      strokeWidth={stroke}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden
    >
      <path d={ICONS[name] ?? ''} />
    </svg>
  );
}

export function Section({ title, hint, children, aside }: { title: string; hint?: ReactNode; children: ReactNode; aside?: ReactNode }) {
  return (
    <section className="rise rounded-[22px] border border-line bg-panel p-5">
      <header className="mb-4 flex items-start justify-between gap-4">
        <div>
          <h3 className="font-display text-[19px] font-bold tracking-[-0.01em] text-ink">{title}</h3>
          {hint && <p className="mt-1 text-[13px] leading-snug text-muted">{hint}</p>}
        </div>
        {aside}
      </header>
      <div className="flex flex-col gap-4">{children}</div>
    </section>
  );
}

export function Field({ label, value, children }: { label: string; value?: ReactNode; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-baseline justify-between">
        <span className="text-[13.5px] font-medium text-ink/90">{label}</span>
        {value !== undefined && <span className="font-mono text-[12px] text-accent/90 tabular-nums">{value}</span>}
      </div>
      {children}
    </div>
  );
}

export function Slider({
  value,
  min,
  max,
  step = 0.01,
  onChange,
  variant,
  color,
  label,
}: {
  value: number;
  min: number;
  max: number;
  step?: number;
  onChange: (v: number) => void;
  variant?: 'balance';
  color?: string;
  label: string;
}) {
  const pct = ((value - min) / (max - min)) * 100;
  return (
    <input
      type="range"
      aria-label={label}
      className={`lv-range ${variant ?? ''}`}
      min={min}
      max={max}
      step={step}
      value={value}
      style={{ ['--fill' as string]: `${pct}%`, ...(color ? { ['--track-fill' as string]: color } : {}) }}
      onChange={(e) => onChange(Number(e.currentTarget.value))}
    />
  );
}

export function SliderField(props: {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  format?: (v: number) => string;
  onChange: (v: number) => void;
  variant?: 'balance';
}) {
  const fmt = props.format ?? ((v: number) => `${Math.round(((v - props.min) / (props.max - props.min)) * 100)}%`);
  return (
    <Field label={props.label} value={fmt(props.value)}>
      <Slider {...props} />
    </Field>
  );
}

export function Toggle({ checked, onChange, label, hint, bare }: { checked: boolean; onChange: (v: boolean) => void; label: string; hint?: ReactNode; bare?: boolean }) {
  const id = useId();
  return (
    <div className="flex items-center justify-between gap-4">
      {!bare && (
        <label htmlFor={id} className="flex cursor-pointer flex-col">
          <span className="text-[14px] font-medium text-ink">{label}</span>
          {hint && <span className="mt-0.5 text-[12.5px] leading-snug text-muted">{hint}</span>}
        </label>
      )}
      <button
        id={id}
        aria-label={bare ? label : undefined}
        role="switch"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className={`relative h-7 w-12 flex-none rounded-full transition-colors duration-200 ${checked ? 'bg-accent' : 'bg-raised'}`}
      >
        <span
          className={`absolute top-[3px] h-[22px] w-[22px] rounded-full transition-all duration-300 ease-[cubic-bezier(.2,1.4,.4,1)] ${checked ? 'left-[23px] bg-navy' : 'left-[3px] bg-muted'}`}
        />
      </button>
    </div>
  );
}

export function Segmented<T extends string>({
  value,
  options,
  onChange,
  label,
  cols,
}: {
  value: T;
  options: { value: T; label: ReactNode }[];
  onChange: (v: T) => void;
  label: string;
  cols?: number;
}) {
  return (
    <div
      role="radiogroup"
      aria-label={label}
      className={cols ? 'grid gap-1.5 rounded-2xl bg-black/25 p-1.5' : 'flex flex-wrap gap-1 rounded-full bg-black/25 p-1'}
      style={cols ? { gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` } : undefined}
    >
      {options.map((o) => {
        const on = o.value === value;
        return (
          <button
            key={o.value}
            role="radio"
            aria-checked={on}
            onClick={() => onChange(o.value)}
            className={`${cols ? 'rounded-xl' : 'flex-1 rounded-full'} px-3 py-1.5 text-[13px] font-semibold whitespace-nowrap transition-all duration-200 ${
              on ? 'bg-ink text-navy shadow-[0_4px_16px_rgba(0,0,0,0.35)]' : 'text-muted hover:bg-white/5 hover:text-ink'
            }`}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

export function Button({
  children,
  onClick,
  variant = 'primary',
  size = 'md',
  disabled,
  title,
}: {
  children: ReactNode;
  onClick?: () => void;
  variant?: 'primary' | 'ghost' | 'danger' | 'soft';
  size?: 'sm' | 'md';
  disabled?: boolean;
  title?: string;
}) {
  const base = 'inline-flex items-center justify-center gap-2 font-bold transition-all duration-200 active:scale-[0.97] disabled:opacity-40 disabled:pointer-events-none';
  const sz = size === 'sm' ? 'rounded-xl px-3 py-1.5 text-[13px]' : 'rounded-2xl px-4 py-2.5 text-[14px]';
  const v = {
    primary: 'bg-accent text-on-accent hover:brightness-110',
    ghost: 'text-muted hover:text-ink hover:bg-white/5',
    soft: 'bg-raised text-ink hover:bg-[#2a4063]',
    danger: 'bg-danger/12 text-danger hover:bg-danger/20',
  }[variant];
  return (
    <button className={`${base} ${sz} ${v}`} onClick={onClick} disabled={disabled} title={title}>
      {children}
    </button>
  );
}

export function ColorDot({ value, onChange, label }: { value: string; onChange: (v: string) => void; label: string }) {
  return (
    <label className="flex flex-col items-center gap-1.5">
      <span className="relative grid h-11 w-11 place-items-center rounded-full" style={{ boxShadow: `0 0 22px -4px ${value}` }}>
        <input type="color" className="lv-color h-11 w-11" value={toHex(value)} aria-label={label} onChange={(e) => onChange(e.currentTarget.value)} />
      </span>
      <span className="text-[11.5px] text-muted">{label}</span>
    </label>
  );
}

function toHex(c: string) {
  return /^#[0-9a-f]{6}$/i.test(c) ? c : /^#[0-9a-f]{3}$/i.test(c) ? `#${c[1]}${c[1]}${c[2]}${c[2]}${c[3]}${c[3]}` : '#ffffff';
}

export function Chip({ on, onClick, children }: { on: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      onClick={onClick}
      aria-pressed={on}
      className={`rounded-full border px-3.5 py-1.5 text-[13px] font-semibold transition-all duration-200 ${
        on ? 'border-accent bg-accent/15 text-accent' : 'border-white/10 text-muted hover:border-white/25 hover:text-ink'
      }`}
    >
      {children}
    </button>
  );
}

export function Kbd({ children }: { children: ReactNode }) {
  return (
    <kbd className="inline-grid min-w-[26px] place-items-center rounded-lg border border-white/15 border-b-[3px] bg-white/5 px-1.5 py-0.5 font-mono text-[12px] text-ink">
      {children}
    </kbd>
  );
}
