import { useEffect, useRef, useState } from 'react';
import { APPROVE_REASONS, REJECT_REASONS, type RuleId } from '@ntupeak/shared';
import type { ConsoleDecision } from '../consoleApi.ts';
import { REASON_LABELS } from '../labels.ts';
import { suggestReasons, type ApproveReason, type RejectReason } from '../suggestReasons.ts';

const NOTE_MAX = 500;
/** True for keys typed into a field or pressed with a modifier: shortcuts ignore those. */
export const notAShortcut = (e: KeyboardEvent) =>
  e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || typing(e.target);
const typing = (t: EventTarget | null) =>
  t instanceof HTMLElement && (t.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName));

/**
 * Always-visible Approve / Reject with a suggested reason picked under each. One press decides.
 * Keys: A approve, R reject, N note, J / K next / previous — ignored while typing or with a modifier held (U undo lives in the workspace).
 * Mount it with `key={applicationId}` so the reasons and note reset per application.
 */
export function DecisionBar({ ruleIds, onDecide, onMove }: {
  ruleIds: readonly RuleId[];
  onDecide: (d: ConsoleDecision) => void;
  onMove: (delta: 1 | -1) => void;
}) {
  const [suggested] = useState(() => suggestReasons(ruleIds));
  const [approveReason, setApproveReason] = useState<ApproveReason>(suggested.approve);
  const [rejectReason, setRejectReason] = useState<RejectReason>(suggested.reject);
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const noteRef = useRef<HTMLInputElement>(null);

  const go = (outcome: ConsoleDecision['outcome']) => {
    const reasonCode = outcome === 'APPROVE' ? approveReason : rejectReason;
    const trimmed = note.trim();
    if (reasonCode === 'OTHER' && !trimmed) {
      setError('Add a note to explain "Other".');
      noteRef.current?.focus();
      return;
    }
    onDecide({ outcome, reasonCode, ...(trimmed ? { note: trimmed } : {}) });
  };

  const keys = useRef<(e: KeyboardEvent) => void>(() => {});
  keys.current = (e) => {
    if (notAShortcut(e)) return;
    const k = e.key.toLowerCase();
    if (k === 'a') go('APPROVE');
    else if (k === 'r') go('REJECT');
    else if (k === 'n') { e.preventDefault(); noteRef.current?.focus(); }
    else if (k === 'j') onMove(1);
    else if (k === 'k') onMove(-1);
  };
  useEffect(() => {
    const h = (e: KeyboardEvent) => keys.current(e);
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, []);

  const option = (r: ApproveReason | RejectReason, sug: string) => (
    <option key={r} value={r}>{REASON_LABELS[r]}{r === sug ? ' (suggested)' : ''}</option>
  );

  return (
    <div className="decide-bar">
      <div className="decide-row">
        <div className="decide-col">
          <button type="button" className="btn-approve" onClick={() => go('APPROVE')}><span aria-hidden="true">✓ </span>Approve <kbd aria-hidden="true">A</kbd></button>
          <select aria-label="Approve reason" value={approveReason} onChange={(e) => { setApproveReason(e.target.value as ApproveReason); setError(null); }}>
            {APPROVE_REASONS.map((r) => option(r, suggested.approve))}
          </select>
        </div>
        <div className="decide-col">
          <button type="button" className="btn-reject" onClick={() => go('REJECT')}><span aria-hidden="true">✕ </span>Reject <kbd aria-hidden="true">R</kbd></button>
          <select aria-label="Reject reason" value={rejectReason} onChange={(e) => { setRejectReason(e.target.value as RejectReason); setError(null); }}>
            {REJECT_REASONS.map((r) => option(r, suggested.reject))}
          </select>
        </div>
        <input
          ref={noteRef} className="decide-note" aria-label="Note" maxLength={NOTE_MAX} value={note}
          placeholder="Note (optional, needed for Other) — N"
          onChange={(e) => { setNote(e.target.value); setError(null); }}
          onKeyDown={(e) => { if (e.key === 'Escape') e.currentTarget.blur(); }}
        />
        <button type="button" className="btn-skip" onClick={() => onMove(1)}>Skip <kbd aria-hidden="true">J</kbd></button>
      </div>
      {error && <p className="error" role="alert">{error}</p>}
      <p className="decide-hint">One press decides and opens the next application. You have 5 seconds to undo (U) before it is saved.</p>
    </div>
  );
}
