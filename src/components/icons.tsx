import type { ReactNode } from 'react';

const I = ({ children, size = 22 }: { children: ReactNode; size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {children}
  </svg>
);

export const IconPin = (p: { size?: number }) => (
  <I {...p}><path d="M12 21s-7-5.6-7-11a7 7 0 0 1 14 0c0 5.4-7 11-7 11Z" /><circle cx="12" cy="10" r="2.6" /></I>
);
export const IconHeart = (p: { size?: number }) => (
  <I {...p}><path d="M12 20s-7.5-4.6-7.5-10A4.3 4.3 0 0 1 12 7.6 4.3 4.3 0 0 1 19.5 10C19.5 15.4 12 20 12 20Z" /></I>
);
export const IconUser = (p: { size?: number }) => (
  <I {...p}><circle cx="12" cy="8.5" r="3.6" /><path d="M5 20c.8-3.6 3.5-5.4 7-5.4s6.2 1.8 7 5.4" /></I>
);
export const IconInfo = (p: { size?: number }) => (
  <I {...p}><circle cx="12" cy="12" r="9" /><path d="M12 11v5.2M12 7.8v.1" /></I>
);
export const IconBack = (p: { size?: number }) => (
  <I {...p}><path d="m14.5 5.5-6.5 6.5 6.5 6.5" /></I>
);
export const IconShare = (p: { size?: number }) => (
  <I {...p}><path d="M12 15V4M8 7.5 12 3.5l4 4" /><path d="M5 12v6.5A1.5 1.5 0 0 0 6.5 20h11a1.5 1.5 0 0 0 1.5-1.5V12" /></I>
);
export const IconChat = (p: { size?: number }) => (
  <I {...p}><path d="M5 5.5h14a1.5 1.5 0 0 1 1.5 1.5v8A1.5 1.5 0 0 1 19 16.5H10l-4.5 3.5v-3.5H5A1.5 1.5 0 0 1 3.5 15V7A1.5 1.5 0 0 1 5 5.5Z" /></I>
);
export const IconOne = (p: { size?: number }) => (
  <I {...p}><circle cx="9" cy="12" r="5" /><circle cx="15" cy="12" r="5" /></I>
);
export const IconDoor = (p: { size?: number }) => (
  <I {...p}><path d="M6 20V5.5A1.5 1.5 0 0 1 7.5 4h9A1.5 1.5 0 0 1 18 5.5V20M4 20h16" /><path d="M14.5 12v.1" /></I>
);
export const IconScale = (p: { size?: number }) => (
  <I {...p}><path d="M12 4v16M6 20h12M5 8h14" /><path d="m5 8-2.5 6a3 3 0 0 0 5 0L5 8Zm14 0-2.5 6a3 3 0 0 0 5 0L19 8Z" /></I>
);
export const IconTick = ({ size = 14 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="m5 12.5 4.5 4.5L19 7.5" />
  </svg>
);
export const IconSpark = (p: { size?: number }) => (
  <I {...p}><path d="M12 3.5v4M12 16.5v4M3.5 12h4M16.5 12h4M6 6l2.6 2.6M15.4 15.4 18 18M18 6l-2.6 2.6M8.6 15.4 6 18" /></I>
);
