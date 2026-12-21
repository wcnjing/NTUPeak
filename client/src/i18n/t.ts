import { en } from './en.ts';
import { km } from './km.ts';
import { getLang } from './lang.ts';

export type MessageKey = keyof typeof en;

function fill(msg: string, vars?: Record<string, string | number>): string {
  if (!vars) return msg;
  return msg.replace(/\{(\w+)\}/g, (whole, name: string) => (name in vars ? String(vars[name]) : whole));
}

/**
 * Customer copy in the chosen language: Khmer in Khmer mode (English for a key with no Khmer yet),
 * English in English mode. Fills `{name}` placeholders. Unknown keys return the key itself (visible in dev).
 */
export function t(key: MessageKey, vars?: Record<string, string | number>): string {
  const khmer = getLang() === 'km' ? km[key] : undefined;
  const msg: string | undefined = khmer ?? (en as Record<string, string>)[key];
  return msg === undefined ? key : fill(msg, vars);
}

/** Always English: the voice guide's fallback line when the phone has no Khmer voice. */
export function tEn(key: MessageKey, vars?: Record<string, string | number>): string {
  const msg: string | undefined = (en as Record<string, string>)[key];
  return msg === undefined ? key : fill(msg, vars);
}

/** Khmer for `key` if there is a draft, for a voice line's `km`. */
export function tKm(key: MessageKey): string | undefined {
  return km[key];
}
