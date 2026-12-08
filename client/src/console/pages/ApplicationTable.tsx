import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import type { AppStatus, QueueItem } from '@ntupeak/shared';
import { RULE_LABELS } from '../labels.ts';
import { consolePaths } from '../paths.ts';
import { relativeTime } from '../relativeTime.ts';

export const STATUS_LABELS: Record<AppStatus, string> = {
  DRAFT: 'Draft', SUBMITTED: 'Submitted', IN_REVIEW: 'In review', APPROVED: 'Approved', REJECTED: 'Rejected',
};
const DOC_LABELS = { ID_CARD: 'ID card', PASSPORT: 'Passport' } as const;

/** Loads a list; refreshes every `refreshMs` (if set) but never while a request is in flight. */
export function useList(load: () => Promise<QueueItem[]>, refreshMs?: number) {
  const [items, setItems] = useState<QueueItem[] | null>(null);
  const [failed, setFailed] = useState(false);
  const inFlight = useRef(false);
  const gen = useRef(0); // bumped on every filter change/unmount; settles from older generations are ignored entirely
  const loadRef = useRef(load);
  loadRef.current = load;

  const run = useCallback(() => {
    if (inFlight.current) return;
    inFlight.current = true;
    const mine = gen.current;
    loadRef.current().then(
      (r) => { if (gen.current === mine) { setItems(r); setFailed(false); inFlight.current = false; } },
      () => { if (gen.current === mine) { setFailed(true); inFlight.current = false; } },
    );
  }, []);

  // Filter changed: drop the stale result and fetch now (a late settle from the old filter is ignored via gen, including its in-flight flag).
  useEffect(() => {
    gen.current++;
    setItems(null); setFailed(false);
    inFlight.current = false;
    run();
    const t = refreshMs ? setInterval(run, refreshMs) : undefined;
    return () => { if (t) clearInterval(t); gen.current++; inFlight.current = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [load, refreshMs, run]);

  return { items, failed, retry: run };
}

export function ApplicationTable({ items, showStatus, empty }: { items: QueueItem[]; showStatus?: boolean; empty: string }) {
  const navigate = useNavigate();
  if (items.length === 0) return <p className="empty">{empty}</p>;
  const open = (id: string) => navigate(consolePaths.detail(id));
  return (
    <table>
      <thead>
        <tr>
          <th>Reference</th><th>Document type</th><th>Document no.</th><th>Submitted</th>
          {showStatus && <th>Outcome</th>}<th>Flags</th>
        </tr>
      </thead>
      <tbody>
        {items.map((q) => (
          <tr
            key={q.id} className="row" tabIndex={0}
            onClick={() => open(q.id)}
            onKeyDown={(e) => { if (e.key === 'Enter') open(q.id); }}
          >
            <td>{q.reference}</td>
            <td>{q.documentType ? DOC_LABELS[q.documentType] : '—'}</td>
            <td>{q.maskedDocumentNumber ?? '—'}</td>
            <td title={q.submittedAt ?? undefined}>{relativeTime(q.submittedAt)}</td>
            {showStatus && <td><span className={`badge ${q.status.toLowerCase()}`}>{STATUS_LABELS[q.status]}</span></td>}
            <td>
              {q.firedRuleIds.length === 0 ? '—' : q.firedRuleIds.map((r) => (
                <span key={r} className="chip" title={RULE_LABELS[r].explain}>{RULE_LABELS[r].title}</span>
              ))}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export function ListState({ items, failed, retry, children }: {
  items: QueueItem[] | null; failed: boolean; retry: () => void; children: (items: QueueItem[]) => React.ReactNode;
}) {
  if (items) return <>{children(items)}</>;
  if (failed) return <p className="error">Could not load the list. <button className="link" onClick={retry}>Retry</button></p>;
  return <p className="sub">Loading…</p>;
}
