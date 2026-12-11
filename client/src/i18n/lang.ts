import { useSyncExternalStore } from 'react';

/** 'km' = Khmer above English (default); 'en' = English only. */
export type Lang = 'km' | 'en';

const KEY = 'ntupeak.lang';
const listeners = new Set<() => void>();

export function getLang(): Lang {
  try { return sessionStorage.getItem(KEY) === 'en' ? 'en' : 'km'; } catch { return 'km'; }
}

export function setLang(l: Lang): void {
  try { sessionStorage.setItem(KEY, l); } catch { /* storage blocked: keep default */ }
  listeners.forEach((fn) => fn());
}

function subscribe(fn: () => void) {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
}

export function useLang(): [Lang, (l: Lang) => void] {
  return [useSyncExternalStore(subscribe, getLang, getLang), setLang];
}
