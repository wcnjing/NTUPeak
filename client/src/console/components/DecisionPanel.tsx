import { useEffect, useRef, useState } from 'react';
import { APPROVE_REASONS, REJECT_REASONS } from '@ntupeak/shared';
import { useConsoleApi } from '../ConsoleContext.tsx';
import { ConsoleApiError } from '../consoleApi.ts';
import { REASON_LABELS } from '../labels.ts';

type Outcome = 'APPROVE' | 'REJECT';
type Reason = (typeof APPROVE_REASONS)[number] | (typeof REJECT_REASONS)[number];
const OUTCOME_LABELS: Record<Outcome, string> = { APPROVE: 'Approve', REJECT: 'Reject' };
const NOTE_MAX = 500;

/** Approve/Reject form with a required reason. `onDecided` reloads the detail (and may carry a notice to keep visible). */
export function DecisionPanel({ applicationId, onDecided }: { applicationId: string; onDecided: (notice?: string) => Promise<void> | void }) {
  const api = useConsoleApi();
  const [outcome, setOutcome] = useState<Outcome>('APPROVE');
  const [reason, setReason] = useState<Reason | ''>('');
  const [note, setNote] = useState('');
  const [confirming, setConfirming] = useState(false);
  const [pending, setPending] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inFlight = useRef(false);
  const submitRef = useRef<HTMLButtonElement>(null);

  const reasons: readonly Reason[] = outcome === 'APPROVE' ? APPROVE_REASONS : REJECT_REASONS;
  const trimmed = note.trim();
  const valid = reason !== '' && (reason !== 'OTHER' || trimmed.length >= 1) && note.length <= NOTE_MAX;

  useEffect(() => { if (confirming) submitRef.current?.focus(); }, [confirming]);

  const pick = (o: Outcome) => { setOutcome(o); setReason(''); };

  const submit = async () => {
    if (inFlight.current || reason === '') return;
    inFlight.current = true;
    setPending(true);
    setError(null);
    try {
      await api.decide(applicationId, { outcome, reasonCode: reason, ...(trimmed ? { note: trimmed } : {}) });
      setSaved(true);
      setConfirming(false);
      await onDecided();
    } catch (e) {
      setConfirming(false);
      if (e instanceof ConsoleApiError && e.status === 409) {
        setSaved(true);
        await onDecided('Already decided by another reviewer');
      } else {
        setError('Could not save the decision. Check your connection and try again.');
      }
    } finally {
      inFlight.current = false;
      setPending(false);
    }
  };

  if (saved) return <p className="sub">Decision saved. Refreshing…</p>;

  return (
    <div className="decision-panel">
      <h3>Decision</h3>
      <div role="radiogroup" aria-label="Outcome" className="outcome-toggle">
        {(['APPROVE', 'REJECT'] as const).map((o) => (
          <label key={o}>
            <input type="radio" name="outcome" checked={outcome === o} onChange={() => pick(o)} /> {OUTCOME_LABELS[o]}
          </label>
        ))}
      </div>
      <label className="field">Reason
        <select value={reason} onChange={(e) => setReason(e.target.value as Reason | '')}>
          <option value="">Select a reason…</option>
          {reasons.map((r) => <option key={r} value={r}>{REASON_LABELS[r]}</option>)}
        </select>
      </label>
      <label className="field">Note{reason === 'OTHER' ? ' (required)' : ' (optional)'}
        <textarea value={note} maxLength={NOTE_MAX} rows={3} onChange={(e) => setNote(e.target.value)} />
      </label>
      {error && <p className="error" role="alert">{error}</p>}
      <button className="primary" disabled={!valid || pending} onClick={() => setConfirming(true)}>Confirm decision</button>

      {confirming && reason !== '' && (
        <div className="modal-backdrop">
          <div
            role="dialog" aria-modal="true" aria-labelledby="decision-confirm-title" className="modal"
            onKeyDown={(e) => { if (e.key === 'Escape' && !pending) setConfirming(false); }}
          >
            <h3 id="decision-confirm-title">Confirm decision</h3>
            <p><strong>{OUTCOME_LABELS[outcome]}</strong> this application — {REASON_LABELS[reason]}.</p>
            {trimmed && <p className="inputs">Note: {trimmed}</p>}
            <p className="sub">This decision is final and cannot be undone.</p>
            <div className="actions">
              <button onClick={() => setConfirming(false)} disabled={pending}>Cancel</button>
              <button ref={submitRef} className="primary" disabled={pending} onClick={() => void submit()}>Submit decision</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
