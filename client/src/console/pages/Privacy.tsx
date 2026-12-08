import { useEffect, useRef, useState } from 'react';
import { useConsoleApi, useStaff } from '../ConsoleContext.tsx';
import { ConsoleApiError } from '../consoleApi.ts';
import { ConfirmDialog } from '../components/ConfirmDialog.tsx';

const MEASURES = [
  'Consent is recorded before any document or selfie is captured.',
  'Document numbers are masked in lists; full details only on the application page, and each view is audited.',
  'The audit log holds no personal data — only ids, event types and decisions — and is hash-chained.',
  'Role-based access: reviewers decide applications; only admins change rules and scanner settings or purge data.',
  'Images of rejected applications are deleted after the retention period.',
];

export function Privacy() {
  const api = useConsoleApi();
  const staff = useStaff();
  const [days, setDays] = useState<number | null>(null);
  const [failed, setFailed] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [pending, setPending] = useState(false);
  const [result, setResult] = useState<{ purgedApplications: number; purgedImages: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const inFlight = useRef(false);

  useEffect(() => {
    let live = true;
    api.retention().then((r) => { if (live) setDays(r.rejectedImageRetentionDays); }, () => { if (live) setFailed(true); });
    return () => { live = false; };
  }, [api]);

  const purge = async () => {
    if (inFlight.current) return;
    inFlight.current = true;
    setPending(true);
    setError(null);
    try {
      setResult(await api.purge());
    } catch (e) {
      setResult(null);
      setError(e instanceof ConsoleApiError && e.status === 403 ? 'Only admins can run the purge.' : 'Purge failed. Try again.');
    } finally {
      inFlight.current = false;
      setPending(false);
      setConfirming(false);
    }
  };

  return (
    <div className="page">
      <h2>Privacy & retention</h2>
      <div className="box">
        <h3>Retention</h3>
        {failed && <p className="error" role="alert">Could not load retention settings.</p>}
        {days !== null && <p>Images of rejected applications are kept for {days} days, then purged.</p>}
        {staff?.role === 'ADMIN' && (
          <>
            <button className="primary" disabled={pending} onClick={() => { setResult(null); setError(null); setConfirming(true); }}>Run purge now</button>
            {result && (
              <p className="ok" role="status">
                Purged {result.purgedApplications} {result.purgedApplications === 1 ? 'application' : 'applications'} and {result.purgedImages} {result.purgedImages === 1 ? 'image' : 'images'}.
              </p>
            )}
            {error && <p className="error" role="alert">{error}</p>}
          </>
        )}
      </div>
      <div className="box">
        <h3>Data-protection measures</h3>
        <ul>{MEASURES.map((m) => <li key={m}>{m}</li>)}</ul>
      </div>
      {confirming && (
        <ConfirmDialog title="Run purge now" confirmLabel="Purge now" busy={pending} onConfirm={() => void purge()} onCancel={() => setConfirming(false)}>
          <p>This permanently deletes images of rejected applications older than {days ?? 'the retention'} days. It cannot be undone.</p>
        </ConfirmDialog>
      )}
    </div>
  );
}
