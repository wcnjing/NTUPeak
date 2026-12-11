import type { ReactNode } from 'react';
import { t } from '../i18n/t.ts';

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
