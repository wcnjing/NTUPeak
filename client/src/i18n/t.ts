import { en } from './en.ts';

export type MessageKey = keyof typeof en;

/** Looks up copy and fills `{name}` placeholders. Unknown keys return the key itself (visible in dev). */
export function t(key: MessageKey, vars?: Record<string, string | number>): string {
  const msg: string | undefined = (en as Record<string, string>)[key];
  if (msg === undefined) return key;
  if (!vars) return msg;
  return msg.replace(/\{(\w+)\}/g, (whole, name: string) => (name in vars ? String(vars[name]) : whole));
}
