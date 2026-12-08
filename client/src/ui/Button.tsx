import type { ReactNode } from 'react';
import { t } from '../i18n/t.ts';

/** 50 px filled button (variant "plain" = text-only secondary). While `pending` it is disabled and reads "Sending…". */
export function Button({ children, onClick, disabled, pending, variant = 'filled', icon }: {
  children: ReactNode; onClick: () => void; disabled?: boolean; pending?: boolean;
  variant?: 'filled' | 'plain'; icon?: ReactNode;
}) {
  return (
    <button
      type="button" className={variant === 'plain' ? 'btn btn-plain' : 'btn'}
      disabled={disabled || pending} aria-busy={pending || undefined} onClick={onClick}
    >
      {pending ? t('common.sending') : <>{icon}{children}</>}
    </button>
  );
}
