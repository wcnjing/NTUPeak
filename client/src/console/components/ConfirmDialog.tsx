import { useEffect, useRef, type ReactNode } from 'react';

/** Accessible modal confirm: focuses the confirm button, Escape cancels (unless busy). */
export function ConfirmDialog({ title, confirmLabel, busy, onConfirm, onCancel, children }: {
  title: string; confirmLabel: string; busy?: boolean; onConfirm: () => void; onCancel: () => void; children: ReactNode;
}) {
  const okRef = useRef<HTMLButtonElement>(null);
  useEffect(() => { okRef.current?.focus(); }, []);
  return (
    <div className="modal-backdrop">
      <div
        role="dialog" aria-modal="true" aria-labelledby="confirm-dialog-title" className="modal"
        onKeyDown={(e) => { if (e.key === 'Escape' && !busy) onCancel(); }}
      >
        <h3 id="confirm-dialog-title">{title}</h3>
        {children}
        <div className="actions">
          <button onClick={onCancel} disabled={busy}>Cancel</button>
          <button ref={okRef} className="primary" disabled={busy} onClick={onConfirm}>{confirmLabel}</button>
        </div>
      </div>
    </div>
  );
}
