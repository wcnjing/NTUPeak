import type { ReactNode } from 'react';
import { useLang } from '../i18n/lang.ts';
import { t, tKm, type MessageKey } from '../i18n/t.ts';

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

/** Button label from a copy key, in the chosen language. */
export function BiLabel({ k }: { k: MessageKey }) {
  const [lang] = useLang();
  return lang === 'km' && tKm(k) !== undefined ? <span lang="km">{t(k)}</span> : <>{t(k)}</>;
}
