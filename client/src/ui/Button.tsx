import type { ReactNode } from 'react';
import { km } from '../i18n/km.ts';
import { useLang } from '../i18n/lang.ts';
import { t, type MessageKey } from '../i18n/t.ts';

/** 56 px pill button (plain = text-only secondary, outline = white with a line, success = green). While `pending` it is disabled and reads "Sending…". */
export function Button({ children, onClick, disabled, pending, variant = 'filled', icon }: {
  children: ReactNode; onClick: () => void; disabled?: boolean; pending?: boolean;
  variant?: 'filled' | 'plain' | 'outline' | 'success'; icon?: ReactNode;
}) {
  return (
    <button
      type="button" className={variant === 'filled' ? 'btn' : `btn btn-${variant}`}
      disabled={disabled || pending} aria-busy={pending || undefined} onClick={onClick}
    >
      {pending ? t('common.sending') : <>{icon}{children}</>}
    </button>
  );
}

/** Button label from a copy key: "ខ្មែរ · English" when Khmer is on and a Khmer entry exists, as on the Figma buttons. */
export function BiLabel({ k }: { k: MessageKey }) {
  const [lang] = useLang();
  const khmer = lang === 'km' ? km[k] : undefined;
  if (!khmer) return <>{t(k)}</>;
  return <><span className="kmx" lang="km">{khmer}</span><span className="sep" aria-hidden="true">·</span><span>{t(k)}</span></>;
}
