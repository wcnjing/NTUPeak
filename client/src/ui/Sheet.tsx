import { useEffect, useId, type ReactNode } from 'react';
import { t } from '../i18n/t.ts';
import { Button } from './Button.tsx';

/** iOS bottom sheet with a grabber over a dimmed backdrop. Closes on backdrop tap, Escape or the close button. */
export function Sheet({ open, onClose, icon, title, children, actions, tone }: {
  open: boolean; onClose: () => void; icon?: ReactNode; title: string; children?: ReactNode; actions?: ReactNode;
  /** "warn" tints the icon circle orange (timeouts). */
  tone?: 'warn';
}) {
  const titleId = useId();
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <>
      <div className="dim" onClick={onClose} />
      <div className={tone ? `sheet sheet-${tone}` : 'sheet'} role="dialog" aria-modal="true" aria-labelledby={titleId}>
        <div className="grab" aria-hidden="true" />
        {icon && <div className="big">{icon}</div>}
        <h2 id={titleId}>{title}</h2>
        {children}
        {actions ?? <Button onClick={onClose}>{t('common.close')}</Button>}
      </div>
    </>
  );
}
