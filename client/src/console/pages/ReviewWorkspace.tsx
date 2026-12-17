import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router';
import { ALL_RULE_IDS, type QueueItem, type RuleId } from '@ntupeak/shared';
import { useConsoleApi } from '../ConsoleContext.tsx';
import type { ConsoleDecision } from '../consoleApi.ts';
import { REASON_LABELS, RULE_LABELS } from '../labels.ts';
import { consolePaths } from '../paths.ts';
import { relativeTime } from '../relativeTime.ts';
import { useDelayedDecision } from '../useDelayedDecision.ts';
import { DecisionBar, notAShortcut } from '../components/DecisionBar.tsx';
import { ReviewPane } from '../components/ReviewPane.tsx';
import { useList } from './ApplicationTable.tsx';

const REFRESH_MS = 15_000;
const DOC = { ID_CARD: 'ID card', PASSPORT: 'Passport' } as const;
const without = (s: Set<string>, id: string) => { const n = new Set(s); n.delete(id); return n; };

/** Review queue as a workspace: the queue on the left, the selected application on the right, one-press decisions with Undo. */
export function ReviewWorkspace() {
  const api = useConsoleApi();
  const navigate = useNavigate();
  const { id } = useParams();
  const [rule, setRule] = useState<RuleId | ''>('');
  const load = useCallback(() => api.queue(rule || undefined), [api, rule]);
  const { items, failed, retry } = useList(load, REFRESH_MS);
  const [hidden, setHidden] = useState<Set<string>>(() => new Set());
  const [notice, setNotice] = useState<string | null>(null);

  const { pending, submit, undo } = useDelayedDecision(api, {
    onError: (item, kind) => {
      if (kind === 'conflict') { setNotice(`${item.reference} was already decided by another reviewer.`); return; }
      setNotice(`Could not save the decision for ${item.reference}. It is back in the queue.`);
      setHidden((h) => without(h, item.id));
    },
  });

  const visible = items?.filter((q) => !hidden.has(q.id)) ?? [];
  const selected = visible.find((q) => q.id === id) ?? visible[0] ?? null;
  const select = (next: string | undefined) => navigate(next ? consolePaths.review(next) : consolePaths.queue, { replace: true });

  const decide = (item: QueueItem, d: ConsoleDecision) => {
    const idx = visible.findIndex((q) => q.id === item.id);
    const rest = visible.filter((q) => q.id !== item.id);
    setNotice(null);
    setHidden((h) => new Set(h).add(item.id));
    submit({ id: item.id, reference: item.reference }, d);
    select((rest[idx] ?? rest[0])?.id);
  };
  const onUndo = () => {
    const item = undo();
    if (!item) return;
    setHidden((h) => without(h, item.id));
    select(item.id);
  };
  // U works whatever is on screen, including the "Queue clear" state after the last decision.
  const undoRef = useRef(onUndo);
  undoRef.current = onUndo;
  useEffect(() => {
    const h = (e: KeyboardEvent) => { if (!notAShortcut(e) && e.key.toLowerCase() === 'u') undoRef.current(); };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, []);
  const move = (delta: 1 | -1) => {
    if (!selected || visible.length < 2) return;
    const i = visible.findIndex((q) => q.id === selected.id);
    select(visible[(i + delta + visible.length) % visible.length]!.id);
  };

  return (
    <div className="page review">
      <aside className="rail">
        <p className="rail-title">Waiting <span className="count">{visible.length}</span></p>
        <label className="rail-filter">Filter by rule
          <select value={rule} onChange={(e) => setRule(e.target.value as RuleId | '')}>
            <option value="">All rules</option>
            {ALL_RULE_IDS.map((r) => <option key={r} value={r}>{RULE_LABELS[r].title}</option>)}
          </select>
        </label>
        {failed && !items && <p className="error">Could not load the queue. <button className="link" onClick={retry}>Retry</button></p>}
        <ul>
          {visible.map((q) => (
            <li key={q.id}>
              <button type="button" className={q.id === selected?.id ? 'on' : undefined} aria-current={q.id === selected?.id ? 'true' : undefined} onClick={() => select(q.id)}>
                <span className="r-ref">{q.reference}</span>
                <span className="r-age">{relativeTime(q.submittedAt)}</span>
                <span className="r-flags">
                  {q.firedRuleIds.map((r) => <span key={r} className="chip">{RULE_LABELS[r].title}</span>)}
                  {q.documentType ? ` ${DOC[q.documentType]}` : ''}
                </span>
              </button>
            </li>
          ))}
        </ul>
      </aside>

      <section className="pane">
        {pending && (
          <div className="undo-toast" role="status">
            {pending.decision.outcome === 'APPROVE' ? 'Approved' : 'Rejected'} {pending.item.reference} —{' '}
            {REASON_LABELS[pending.decision.reasonCode as keyof typeof REASON_LABELS]}
            <button type="button" onClick={onUndo}>Undo ({pending.secondsLeft}) <kbd>U</kbd></button>
          </div>
        )}
        {notice && <p className="error" role="alert">{notice}</p>}
        {!items && !failed && <p className="sub">Loading…</p>}
        {items && !selected && (
          <p className="empty">{hidden.size > 0 ? 'Queue clear. New submissions will appear on the left.' : 'Nothing waiting for review. New submissions will appear here.'}</p>
        )}
        {selected && (
          <>
            <div className="pane-body"><ReviewPane key={selected.id} id={selected.id} /></div>
            <DecisionBar key={selected.id} ruleIds={selected.firedRuleIds} onDecide={(d) => decide(selected, d)} onMove={move} />
          </>
        )}
      </section>
    </div>
  );
}
