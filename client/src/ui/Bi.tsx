import { km } from '../i18n/km.ts';
import { useLang } from '../i18n/lang.ts';
import { t, type MessageKey } from '../i18n/t.ts';

/** Khmer line above the English one (lang 'km' and a Khmer entry exists); otherwise English alone. */
export function Bi({ k, vars, as: Tag = 'span', className }: {
  k: MessageKey; vars?: Record<string, string | number>; as?: 'span' | 'h1' | 'p'; className?: string;
}) {
  const [lang] = useLang();
  const khmer = lang === 'km' ? km[k] : undefined;
  const en = t(k, vars);
  if (!khmer) return <Tag className={className}>{en}</Tag>;
  return (
    <Tag className={className ? `bi ${className}` : 'bi'}>
      <span className="km" lang="km">{khmer}</span>{' '}
      <span className="en">{en}</span>
    </Tag>
  );
}
