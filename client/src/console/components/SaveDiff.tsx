import { useRef, useState } from 'react';
import { ConsoleApiError } from '../consoleApi.ts';
import { ConfirmDialog } from './ConfirmDialog.tsx';

export interface DiffRow { label: string; before: string; after: string }

/** Save button + before → after dialog (changed fields only). Disabled with no changes or when `blocked`. */
export function SaveDiff({ rows, blocked, onSave }: {
  rows: DiffRow[]; blocked: boolean; onSave: () => Promise<{ version: number }>;
}) {
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<number | null>(null);
  const inFlight = useRef(false);

  const confirm = async () => {
    if (inFlight.current) return;
    inFlight.current = true;
    setPending(true);
    setError(null);
    try {
      const r = await onSave();
      setSaved(r.version);
    } catch (e) {
      setSaved(null);
      setError(e instanceof ConsoleApiError ? e.body.error : 'Could not save. Check your connection and try again.');
    } finally {
      inFlight.current = false;
      setPending(false);
      setOpen(false);
    }
  };

  return (
    <div className="save-bar">
      <button className="primary" disabled={blocked || rows.length === 0} onClick={() => { setSaved(null); setError(null); setOpen(true); }}>Save changes</button>
      {saved !== null && rows.length === 0 && <span className="ok" role="status">Saved — version {saved}</span>}
      {error && <p className="error" role="alert">{error}</p>}
      {open && (
        <ConfirmDialog title="Review changes" confirmLabel="Confirm and save" busy={pending} onConfirm={() => void confirm()} onCancel={() => setOpen(false)}>
          <ul className="diff">
            {rows.map((r) => <li key={r.label}><strong>{r.label}</strong>: {r.before} → {r.after}</li>)}
          </ul>
          <p className="sub">Saving creates a new version and is recorded in the audit log.</p>
        </ConfirmDialog>
      )}
    </div>
  );
}
