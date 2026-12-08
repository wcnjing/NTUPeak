import type { AuditEvent } from '@ntupeak/shared';
import { EVENT_LABELS } from '../labels.ts';

const MAX = 90;

function summarizePayload(payload: Record<string, unknown>): string {
  const text = Object.entries(payload)
    .map(([k, v]) => `${k}: ${typeof v === 'object' && v !== null ? JSON.stringify(v) : String(v)}`)
    .join(', ');
  return text.length > MAX ? `${text.slice(0, MAX - 1)}…` : text;
}

/** Read-only, chronological. Payloads carry no personal data by design. */
export function AuditTimeline({ events, failed, retry }: { events: AuditEvent[] | null; failed: boolean; retry: () => void }) {
  if (!events) {
    return failed
      ? <p className="error">Could not load the timeline. <button className="link" onClick={retry}>Retry</button></p>
      : <p className="sub">Loading…</p>;
  }
  if (events.length === 0) return <p className="empty">No events recorded yet.</p>;
  const ordered = [...events].sort((a, b) => a.ts.localeCompare(b.ts) || a.id - b.id);
  return (
    <ol className="timeline">
      {ordered.map((e) => (
        <li key={e.id} data-testid="audit-event">
          <span className="ts" title={e.ts}>{new Date(e.ts).toLocaleString()}</span>
          <span className="actor">{e.actor}</span>
          <span className="label" data-testid="audit-label">{EVENT_LABELS[e.type] ?? e.type}</span>
          {Object.keys(e.payload).length > 0 && <span className="payload">{summarizePayload(e.payload)}</span>}
          <code className="hash" title={e.hash}>{e.hash.slice(0, 8)}</code>
        </li>
      ))}
    </ol>
  );
}
