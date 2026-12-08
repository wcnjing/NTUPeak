import type { ReactNode } from 'react';

/** Line icons ported from the mockup sprite (24×24, stroke = currentColor). Decorative: the text beside them carries meaning. */
function Icon({ children }: { children: ReactNode }) {
  return (
    <svg className="ic" viewBox="0 0 24 24" aria-hidden="true" focusable="false">{children}</svg>
  );
}

export const IconPhone = () => <Icon><rect x="7" y="2.5" width="10" height="19" rx="2.5" /><path d="M11 18.5h2" /></Icon>;
export const IconId = () => <Icon><rect x="3" y="5" width="18" height="14" rx="2.5" /><circle cx="8.5" cy="11" r="2" /><path d="M6.5 15.5h4M13.5 10h4.5M13.5 14h3.5" /></Icon>;
export const IconFace = () => <Icon><path d="M4 8V6a2 2 0 0 1 2-2h2M16 4h2a2 2 0 0 1 2 2v2M20 16v2a2 2 0 0 1-2 2h-2M8 20H6a2 2 0 0 1-2-2v-2" /><path d="M9.5 10v.5M14.5 10v.5M9.5 15c1.4 1 3.6 1 5 0" /></Icon>;
export const IconClock = () => <Icon><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3.2 2" /></Icon>;
export const IconSun = () => <Icon><circle cx="12" cy="12" r="4" /><path d="M12 2v2.5M12 19.5V22M2 12h2.5M19.5 12H22M4.9 4.9l1.8 1.8M17.3 17.3l1.8 1.8M4.9 19.1l1.8-1.8M17.3 6.7l1.8-1.8" /></Icon>;
export const IconBulb = () => <Icon><path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-4 10.5c.7.7 1 1.4 1 2.5h6c0-1.1.3-1.8 1-2.5A6 6 0 0 0 12 3z" /></Icon>;
export const IconShield = () => <Icon><path d="M12 3l7 3v6c0 4.5-3 7.5-7 9-4-1.5-7-4.5-7-9V6z" /><path d="M9 12l2 2 4-4" /></Icon>;
export const IconCalendar = () => <Icon><rect x="3.5" y="5" width="17" height="15.5" rx="2.5" /><path d="M3.5 10h17M8 3v4M16 3v4" /></Icon>;
export const IconPassport = () => <Icon><rect x="5" y="3" width="14" height="18" rx="2" /><circle cx="12" cy="10" r="3" /><path d="M9 16.5h6" /></Icon>;
export const IconCheck = () => <Icon><path d="M5 12.5l4.5 4.5L19 7.5" /></Icon>;
export const IconBack = () => <Icon><path d="M15 5l-7 7 7 7" /></Icon>;
export const IconHelp = () => <Icon><circle cx="12" cy="12" r="9.5" /><path d="M9.6 9.4a2.5 2.5 0 1 1 3.4 2.4c-.6.3-1 .8-1 1.5v.4M12 16.8v.2" /></Icon>;
export const IconCamera = () => <Icon><path d="M4 8.5h3l1.8-2.5h6.4L17 8.5h3V19H4z" /><circle cx="12" cy="13.2" r="3.4" /></Icon>;
export const IconLayers = () => <Icon><rect x="4" y="7" width="13" height="10" rx="2" /><path d="M8 4h10a2 2 0 0 1 2 2v8" /></Icon>;
export const IconTable = () => <Icon><path d="M3 9.5h18M5.5 9.5V19M18.5 9.5V19" /></Icon>;
export const IconWarn = () => <Icon><path d="M12 3.5l9.5 16.5h-19z" /><path d="M12 10v4.5M12 17.3v.2" /></Icon>;
export const IconLock = () => <Icon><rect x="5" y="11" width="14" height="10" rx="2" /><path d="M8 11V8a4 4 0 0 1 8 0v3" /></Icon>;
export const IconMessage = () => <Icon><path d="M4 5h16v11H9l-5 4z" /></Icon>;
export const IconHand = () => <Icon><path d="M7 11V6a1.5 1.5 0 0 1 3 0v5M10 10V4.5a1.5 1.5 0 0 1 3 0V10M13 10V5.5a1.5 1.5 0 0 1 3 0V12M16 9.5a1.5 1.5 0 0 1 3 0V15a6 6 0 0 1-6 6h-1a6 6 0 0 1-5-2.7L4 14a1.5 1.5 0 0 1 2.5-1.7L7 13" /></Icon>;
export const IconFrame = () => <Icon><path d="M4 8V5.5A1.5 1.5 0 0 1 5.5 4H8M16 4h2.5A1.5 1.5 0 0 1 20 5.5V8M20 16v2.5a1.5 1.5 0 0 1-1.5 1.5H16M8 20H5.5A1.5 1.5 0 0 1 4 18.5V16" /></Icon>;
