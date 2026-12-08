import type { ScanSessionView, Side } from '@ntupeak/shared';
import { CAPTURE_MODE_LABELS, TIMEOUT_REASON_LABELS } from '../labels.ts';

export const SIDE_LABELS: Record<Side, string> = { front: 'Front', back: 'Back', page: 'Passport page' };
const OUTCOME_LABELS = { SUCCESS: 'Success', TIMEOUT: 'Timeout', CANCELLED: 'Cancelled' } as const;
const secs = (ms: number) => `${Math.round(ms / 1000)} s`;

const byTime = (a: ScanSessionView, b: ScanSessionView) => a.createdAt.localeCompare(b.createdAt) || a.id - b.id;

/** "Front: 2 timeouts (glare, glare) → manual photo after 61 s" */
export function summarizeSessions(side: Side, sessions: ScanSessionView[]): string {
  const ordered = [...sessions].sort(byTime);
  const timeouts = ordered.filter((s) => s.action === 'TIMEOUT');
  const successIdx = ordered.findIndex((s) => s.action === 'SUCCESS');
  const success = successIdx >= 0 ? ordered[successIdx]! : null;
  let ending: string;
  if (success) {
    const total = secs(ordered.slice(0, successIdx + 1).reduce((t, s) => t + s.durationMs, 0));
    ending = success.captureMode === 'MANUAL' ? `manual photo after ${total}`
      : success.captureMode === 'UPLOAD' ? `uploaded a photo after ${total}`
        : `captured automatically after ${total}`;
  } else {
    ending = 'not captured';
  }
  if (timeouts.length === 0) return `${SIDE_LABELS[side]}: ${ending}`;
  const reasons = timeouts.map((s) => (s.timeoutReason ? TIMEOUT_REASON_LABELS[s.timeoutReason].toLowerCase() : 'unknown reason'));
  return `${SIDE_LABELS[side]}: ${timeouts.length} timeout${timeouts.length === 1 ? '' : 's'} (${reasons.join(', ')}) → ${ending}`;
}

export function ScanSessionList({ side, sessions }: { side: Side; sessions: ScanSessionView[] }) {
  if (sessions.length === 0) return null;
  const ordered = [...sessions].sort(byTime);
  return (
    <div className="sessions" data-testid={`sessions-${side}`}>
      <p className="session-summary">{summarizeSessions(side, sessions)}</p>
      <ul>
        {ordered.map((s) => (
          <li key={s.id}>
            <span className={`chip outcome ${s.action.toLowerCase()}`}>{OUTCOME_LABELS[s.action]}</span>
            <span>{s.action === 'TIMEOUT' ? (s.timeoutReason ? TIMEOUT_REASON_LABELS[s.timeoutReason] : '—') : '—'}</span>
            <span>{s.captureMode ? CAPTURE_MODE_LABELS[s.captureMode] : '—'}</span>
            <span>{secs(s.durationMs)}</span>
            {s.forcedFault && <span className="chip demo" title="A fault was injected from the demo panel">demo</span>}
          </li>
        ))}
      </ul>
    </div>
  );
}
