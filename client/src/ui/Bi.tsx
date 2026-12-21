import { useLang } from '../i18n/lang.ts';
import { tKm, t, type MessageKey } from '../i18n/t.ts';

/** One line of copy in the chosen language; marked lang="km" when it is Khmer, so it gets the Khmer font. */
export function Bi({ k, vars, as: Tag = 'span', className }: {
  k: MessageKey; vars?: Record<string, string | number>; as?: 'span' | 'h1' | 'p'; className?: string;
}) {
  const [lang] = useLang();
  const isKhmer = lang === 'km' && tKm(k) !== undefined;
  return <Tag className={className} lang={isKhmer ? 'km' : undefined}>{t(k, vars)}</Tag>;
}
