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
export const IconHeadset = () => <Icon><path d="M4 14v-2a8 8 0 0 1 16 0v2" /><rect x="3.5" y="13" width="4" height="6" rx="1.5" /><rect x="16.5" y="13" width="4" height="6" rx="1.5" /><path d="M18.5 19c0 1.5-1.5 2.5-4 2.5H12" /></Icon>;
export const IconHelp = () => <Icon><circle cx="12" cy="12" r="9.5" /><path d="M9.6 9.4a2.5 2.5 0 1 1 3.4 2.4c-.6.3-1 .8-1 1.5v.4M12 16.8v.2" /></Icon>;
export const IconCamera = () => <Icon><path d="M4 8.5h3l1.8-2.5h6.4L17 8.5h3V19H4z" /><circle cx="12" cy="13.2" r="3.4" /></Icon>;
export const IconWarn = () => <Icon><path d="M12 3.5l9.5 16.5h-19z" /><path d="M12 10v4.5M12 17.3v.2" /></Icon>;
export const IconLock = () => <Icon><rect x="5" y="11" width="14" height="10" rx="2" /><path d="M8 11V8a4 4 0 0 1 8 0v3" /></Icon>;
export const IconMessage = () => <Icon><path d="M4 5h16v11H9l-5 4z" /></Icon>;
export const IconHand = () => <Icon><path d="M7 11V6a1.5 1.5 0 0 1 3 0v5M10 10V4.5a1.5 1.5 0 0 1 3 0V10M13 10V5.5a1.5 1.5 0 0 1 3 0V12M16 9.5a1.5 1.5 0 0 1 3 0V15a6 6 0 0 1-6 6h-1a6 6 0 0 1-5-2.7L4 14a1.5 1.5 0 0 1 2.5-1.7L7 13" /></Icon>;
export const IconFrame = () => <Icon><path d="M4 8V5.5A1.5 1.5 0 0 1 5.5 4H8M16 4h2.5A1.5 1.5 0 0 1 20 5.5V8M20 16v2.5a1.5 1.5 0 0 1-1.5 1.5H16M8 20H5.5A1.5 1.5 0 0 1 4 18.5V16" /></Icon>;
export const IconBriefcase = () => <Icon><rect x="3.5" y="7.5" width="17" height="12" rx="2.5" /><path d="M9 7.5V6a1.5 1.5 0 0 1 1.5-1.5h3A1.5 1.5 0 0 1 15 6v1.5M3.5 13h17" /></Icon>;
export const IconBook = () => <Icon><path d="M12 6.5C10 5 7 4.5 4.5 5v13c2.5-.5 5.5 0 7.5 1.5 2-1.5 5-2 7.5-1.5V5C17 4.5 14 5 12 6.5zM12 6.5v13" /></Icon>;
export const IconLeaf = () => <Icon><path d="M5 19c0-8 5-13 14-14 0 9-5 14-13 14M5 19l7-7" /></Icon>;
export const IconShop = () => <Icon><path d="M4 9.5l1.5-5h13l1.5 5M4 9.5c0 1.4 1.1 2.5 2.5 2.5S9 10.9 9 9.5c0 1.4 1.1 2.5 3 2.5s3-1.1 3-2.500c0 1.4 1.1 2.5 2.5 2.5S20 10.9 20 9.500M5.5 12v7.500h13V12M10 19.500v-4h4v4" /></Icon>;
export const IconPerson = () => <Icon><circle cx="12" cy="8" r="3.5" /><path d="M5 20c.8-3.6 3.5-5.5 7-5.500s6.2 1.9 7 5.5" /></Icon>;
export const IconDots = () => <Icon><circle cx="6" cy="12" r="1.2" /><circle cx="12" cy="12" r="1.2" /><circle cx="18" cy="12" r="1.2" /></Icon>;
export const IconWallet = () => <Icon><path d="M4 7.500A2.5 2.5 0 0 1 6.5 5H18v3M4 7.500V17a2 2 0 0 0 2 2h12.500a1.5 1.5 0 0 0 1.5-1.500v-8A1.5 1.5 0 0 0 18.5 8H6.500A2.5 2.5 0 0 1 4 7.500zM16 13.500h.5" /></Icon>;
export const IconCoins = () => <Icon><ellipse cx="12" cy="7" rx="7" ry="3" /><path d="M5 7v5c0 1.7 3.1 3 7 3s7-1.3 7-3V7M5 12v5c0 1.7 3.1 3 7 3s7-1.3 7-3v-5" /></Icon>;
export const IconSwap = () => <Icon><path d="M4 8h14l-3-3M20 16H6l3 3" /></Icon>;
export const IconRefresh = () => <Icon><path d="M19.5 12a7.5 7.5 0 1 1-2.3-5.400M19.5 4.500v4h-4" /></Icon>;
export const IconClose = () => <Icon><circle cx="12" cy="12" r="9" /><path d="M9 9l6 6M15 9l-6 6" /></Icon>;
export const IconSpeakerOff = () => <Icon><path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" /><path d="M16 9.5l5 5M21 9.5l-5 5" /></Icon>;
export const IconSpeaker = () => <Icon><path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" /><path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11" /></Icon>;
export const IconBank = () => <Icon><path d="M3.5 9.5L12 4.5l8.5 5M5 9.5h14M6.5 10v7M10 10v7M14 10v7M17.5 10v7M4 19.5h16" /></Icon>;
export const IconPin = () => <Icon><path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11z" /><circle cx="12" cy="10" r="2.3" /></Icon>;
export const IconHat = () => <Icon><path d="M4 16.5c2.5 1.5 13.5 1.5 16 0M6 16V12a6 6 0 0 1 12 0v4" /><path d="M3 3l18 18" /></Icon>;
export const IconGlasses = () => <Icon><circle cx="7" cy="14" r="3" /><circle cx="17" cy="14" r="3" /><path d="M10 14h4M3 3l18 18" /></Icon>;
export const IconSend = () => <Icon><path d="M4 12l16-8-6 16-2.5-6.5z" /><path d="M11.5 13.5L20 4" /></Icon>;
