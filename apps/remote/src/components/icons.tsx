import type { SVGProps } from 'react';

type P = SVGProps<SVGSVGElement> & { size?: number };
const base = (size = 24, p: P) => ({ width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const, 'aria-hidden': true, ...p });

export const IconRemote = ({ size, ...p }: P) => (
  <svg {...base(size, p)}>
    <circle cx="12" cy="12" r="8.5" />
    <circle cx="12" cy="12" r="3" />
    <path d="M12 3.5v3" />
  </svg>
);
export const IconStyles = ({ size, ...p }: P) => (
  <svg {...base(size, p)}>
    <rect x="3" y="3" width="7.5" height="7.5" rx="2.2" />
    <rect x="13.5" y="3" width="7.5" height="7.5" rx="2.2" />
    <rect x="3" y="13.5" width="7.5" height="7.5" rx="2.2" />
    <path d="M17.25 13.5v7.5M13.5 17.25H21" />
  </svg>
);
export const IconLook = ({ size, ...p }: P) => (
  <svg {...base(size, p)}>
    <circle cx="12" cy="12" r="4" />
    <path d="M12 2v2.5M12 19.5V22M2 12h2.5M19.5 12H22M4.9 4.9l1.8 1.8M17.3 17.3l1.8 1.8M4.9 19.1l1.8-1.8M17.3 6.7l1.8-1.8" />
  </svg>
);
export const IconPc = ({ size, ...p }: P) => (
  <svg {...base(size, p)}>
    <rect x="3" y="4" width="18" height="12" rx="2.5" />
    <path d="M8 20h8M12 16v4" />
  </svg>
);
export const IconPlay = ({ size = 30, ...p }: P) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden {...p}>
    <path d="M8 5.2v13.6a1 1 0 0 0 1.5.86l11-6.8a1 1 0 0 0 0-1.72l-11-6.8A1 1 0 0 0 8 5.2z" />
  </svg>
);
export const IconPause = ({ size = 30, ...p }: P) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden {...p}>
    <rect x="6" y="4.5" width="4.2" height="15" rx="1.4" />
    <rect x="13.8" y="4.5" width="4.2" height="15" rx="1.4" />
  </svg>
);
export const IconPrev = ({ size = 26, ...p }: P) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden {...p}>
    <rect x="4.5" y="5" width="2.6" height="14" rx="1" />
    <path d="M19.5 6.1v11.8a.9.9 0 0 1-1.4.75L9.3 12.75a.9.9 0 0 1 0-1.5l8.8-5.9a.9.9 0 0 1 1.4.75z" />
  </svg>
);
export const IconNext = ({ size = 26, ...p }: P) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden {...p}>
    <rect x="16.9" y="5" width="2.6" height="14" rx="1" />
    <path d="M4.5 6.1v11.8a.9.9 0 0 0 1.4.75l8.8-5.9a.9.9 0 0 0 0-1.5L5.9 5.35a.9.9 0 0 0-1.4.75z" />
  </svg>
);
export const IconHeart = ({ size = 20, filled, ...p }: P & { filled?: boolean }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill={filled ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth={2} aria-hidden {...p}>
    <path d="M12 20.5s-7.5-4.6-9.6-9.2C.9 7.9 3 4 6.7 4c2.1 0 3.6 1.2 5.3 3.1C13.7 5.2 15.2 4 17.3 4 21 4 23.1 7.9 21.6 11.3 19.5 15.9 12 20.5 12 20.5z" />
  </svg>
);
export const IconChevron = ({ size = 22, dir = 'right', ...p }: P & { dir?: 'left' | 'right' }) => (
  <svg {...base(size, p)} strokeWidth={2.4}>
    <path d={dir === 'right' ? 'M9 6l6 6-6 6' : 'M15 6l-6 6 6 6'} />
  </svg>
);
export const IconBolt = ({ size, ...p }: P) => (
  <svg {...base(size, p)}>
    <path d="M13 2 4 14h7l-1 8 9-12h-7z" />
  </svg>
);
export const IconBurst = ({ size, ...p }: P) => (
  <svg {...base(size, p)}>
    <path d="M12 2v4M12 18v4M2 12h4M18 12h4M5 5l3 3M16 16l3 3M5 19l3-3M16 8l3-3" />
    <circle cx="12" cy="12" r="2.2" />
  </svg>
);
export const IconShake = ({ size, ...p }: P) => (
  <svg {...base(size, p)}>
    <rect x="7" y="3" width="10" height="18" rx="2.5" />
    <path d="M3 8v8M21 8v8" />
  </svg>
);
export const IconMoon = ({ size, ...p }: P) => (
  <svg {...base(size, p)}>
    <path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z" />
  </svg>
);
export const IconWifi = ({ size, ...p }: P) => (
  <svg {...base(size, p)}>
    <path d="M2 8.8a15 15 0 0 1 20 0M5 12.5a10 10 0 0 1 14 0M8.5 16a5 5 0 0 1 7 0" />
    <circle cx="12" cy="19.5" r="1" fill="currentColor" />
  </svg>
);
export const IconSearch = ({ size, ...p }: P) => (
  <svg {...base(size, p)}>
    <circle cx="11" cy="11" r="7" />
    <path d="m20 20-3.5-3.5" />
  </svg>
);
export const IconKey = ({ size, ...p }: P) => (
  <svg {...base(size, p)}>
    <rect x="3" y="6" width="18" height="12" rx="3" />
    <path d="M7 10h.01M11 10h.01M15 10h.01M7 14h10" />
  </svg>
);
export const IconEye = ({ size, ...p }: P) => (
  <svg {...base(size, p)}>
    <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z" />
    <circle cx="12" cy="12" r="3" />
  </svg>
);
export const IconTrash = ({ size, ...p }: P) => (
  <svg {...base(size, p)}>
    <path d="M4 7h16M10 11v6M14 11v6M5 7l1 13h12l1-13M9 7V4h6v3" />
  </svg>
);
export const IconBack = ({ size, ...p }: P) => (
  <svg {...base(size, p)}>
    <path d="M10 18 4 12l6-6M4 12h16" />
  </svg>
);
export const IconSpeaker = ({ size, muted, ...p }: P & { muted?: boolean }) => (
  <svg {...base(size, p)}>
    <path d="M4 9.5v5h3.5L13 19V5L7.5 9.5z" fill="currentColor" stroke="none" />
    {muted ? <path d="m17 9 5 6M22 9l-5 6" /> : <path d="M16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12" />}
  </svg>
);
export const IconSparkle = ({ size, ...p }: P) => (
  <svg {...base(size, p)}>
    <path d="M12 3c.6 4.2 2.8 6.4 7 7-4.2.6-6.4 2.8-7 7-.6-4.2-2.8-6.4-7-7 4.2-.6 6.4-2.8 7-7z" />
  </svg>
);
export const IconLibrary = ({ size, ...p }: P) => (
  <svg {...base(size, p)}>
    <path d="M4 4v16M9 4v16" />
    <path d="m14 4.5 5.5 15" />
  </svg>
);
export const IconShuffle = ({ size = 22, ...p }: P) => (
  <svg {...base(size, p)}>
    <path d="M3 6h3.5c2.2 0 3.5 1.2 4.7 3.2l1.6 2.6c1.2 2 2.5 3.2 4.7 3.2H21M3 18h3.5c1.4 0 2.4-.5 3.3-1.4M14.2 7.4C15 6.5 16 6 17.5 6H21" />
    <path d="m18 3 3 3-3 3M18 15l3 3-3 3" />
  </svg>
);
export const IconRepeat = ({ size = 22, one, ...p }: P & { one?: boolean }) => (
  <svg {...base(size, p)}>
    <path d="M17 2l3 3-3 3M4 11V9a4 4 0 0 1 4-4h12M7 22l-3-3 3-3M20 13v2a4 4 0 0 1-4 4H4" />
    {one && <path d="M11.2 10.2 12.5 9v6" strokeWidth={1.8} />}
  </svg>
);
export const IconQueue = ({ size = 22, ...p }: P) => (
  <svg {...base(size, p)}>
    <path d="M3 6h13M3 12h9M3 18h9M18 13v8M14 17h8" />
  </svg>
);
export const IconClose = ({ size = 22, ...p }: P) => (
  <svg {...base(size, p)}>
    <path d="M6 6l12 12M18 6 6 18" />
  </svg>
);
export const IconTorch = ({ size = 22, on, ...p }: P & { on?: boolean }) => (
  <svg {...base(size, p)}>
    <path d="M7 2h10v4l-3 4v11a1 1 0 0 1-1 1h-2a1 1 0 0 1-1-1V10L7 6z" fill={on ? 'currentColor' : 'none'} />
    <path d="M7 6h10" />
  </svg>
);
export const IconScan = ({ size = 22, ...p }: P) => (
  <svg {...base(size, p)}>
    <path d="M3 8V5a2 2 0 0 1 2-2h3M16 3h3a2 2 0 0 1 2 2v3M21 16v3a2 2 0 0 1-2 2h-3M8 21H5a2 2 0 0 1-2-2v-3M7 12h10" />
  </svg>
);
export const IconDownload = ({ size = 20, ...p }: P) => (
  <svg {...base(size, p)}>
    <path d="M12 3v12M7 10l5 5 5-5M4 20h16" />
  </svg>
);
export const IconLyrics = ({ size = 22, ...p }: P) => (
  <svg {...base(size, p)}>
    <path d="M4 6h16M4 11h10M4 16h7" />
    <circle cx="17" cy="17.5" r="2" />
    <path d="M19 17.5V11l2 .8" />
  </svg>
);
export const IconBars = ({ size = 22, ...p }: P) => (
  <svg {...base(size, p)}>
    <path d="M4 10v4M8 6.5v11M12 3.5v17M16 7.5v9M20 10.5v3" />
  </svg>
);
