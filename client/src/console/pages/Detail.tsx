import { useCallback, useEffect, useRef, useState } from 'react';
import { useParams } from 'react-router';
import type { ApplicationDetail, AuditEvent, FieldName, RuleResult, Side } from '@ntupeak/shared';
import { REQUIRED_FIELDS } from '@ntupeak/shared';
import { useConsoleApi } from '../ConsoleContext.tsx';
import { REASON_LABELS, RULE_LABELS } from '../labels.ts';
import { AttemptCard } from '../components/AttemptCard.tsx';
import { DecisionPanel } from '../components/DecisionPanel.tsx';
import { AuditTimeline } from '../components/AuditTimeline.tsx';
import { ScanSessionList, SIDE_LABELS } from '../components/ScanSessionList.tsx';
import { StaffImage } from '../components/StaffImage.tsx';
import { FIELD_LABELS } from '../components/fieldLabels.ts';
import { STATUS_LABELS } from './ApplicationTable.tsx';

const SIDE_ORDER: Side[] = ['front', 'back', 'page'];
const FIELD_ORDER = Object.keys(FIELD_LABELS) as FieldName[];
const dash = (v: string | number | null | undefined) => (v === null || v === undefined || v === '' ? '—' : String(v));
const num = (v: unknown) => (typeof v === 'number' ? v.toFixed(2) : String(v));

/** Key inputs for a fired rule, as short human strings such as "fullName confidence 0.62 < 0.80". Inputs never hold personal values. */
export function keyInputs(r: RuleResult): string[] {
  const out: string[] = [];
  const { inputs } = r;
  const threshold = typeof inputs.threshold === 'number' ? inputs.threshold : null;
  for (const [k, v] of Object.entries(inputs)) {
    if (k === 'threshold' || k === 'trusted') continue;
    if (k.endsWith('.confidence') && typeof v === 'number') {
      out.push(`${k.replace('.confidence', '')} confidence ${num(v)}${threshold !== null ? ` < ${num(threshold)}` : ''}`);
    } else if (k === 'similarity' && typeof v === 'number') {
      out.push(`similarity ${num(v)}${threshold !== null && r.ruleId === 'NAME_MISMATCH' ? ` < ${num(threshold)}` : ''}`);
    } else if (k === 'fields' && Object.keys(inputs).some((x) => x.endsWith('.confidence'))) {
      continue; // already expressed per field
    } else if (typeof v === 'number') {
      out.push(`${k} ${num(v)}`);
    } else {
      out.push(`${k} ${dash(v === null ? null : String(v))}`);
    }
  }
  return out;
}

export function Detail() {
  const { id = '' } = useParams();
  const api = useConsoleApi();
  const [detail, setDetail] = useState<ApplicationDetail | null>(null);
  const [failed, setFailed] = useState(false);
  const [events, setEvents] = useState<AuditEvent[] | null>(null);
  const [auditFailed, setAuditFailed] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const gen = useRef(0);

  /** Reloads detail and timeline. Exposed to the decision panel (Task C4) as `onDecided` so a decision refreshes both. */
  const reload = useCallback(async () => {
    const mine = ++gen.current;
    const [d, a] = await Promise.allSettled([api.detail(id), api.audit(id)]);
    if (gen.current !== mine) return;
    if (d.status === 'fulfilled') { setDetail(d.value); setFailed(false); } else setFailed(true);
    if (a.status === 'fulfilled') { setEvents(a.value); setAuditFailed(false); } else setAuditFailed(true);
  }, [api, id]);

  useEffect(() => {
    setDetail(null); setEvents(null); setFailed(false); setAuditFailed(false); setNotice(null);
    void reload();
    return () => { gen.current++; };
  }, [reload]);

  if (!detail) {
    return (
      <div className="page">
        <h2>Application</h2>
        {failed
          ? <p className="error">Could not load the application. <button className="link" onClick={() => void reload()}>Retry</button></p>
          : <p className="sub">Loading…</p>}
      </div>
    );
  }

  const fired = detail.decision?.firedRules ?? [];
  const nameMismatch = fired.some((r) => r.ruleId === 'NAME_MISMATCH');
  const fieldNames = FIELD_ORDER.filter((n) => detail.merged[n] || REQUIRED_FIELDS.includes(n));
  const sides = SIDE_ORDER.filter((s) =>
    detail.attempts.some((a) => a.side === s) || detail.scanSessions.some((x) => x.side === s) || detail.handedOffSides.includes(s));
  const rd = detail.reviewerDecision;
  const onDecided = async (msg?: string) => { if (msg) setNotice(msg); await reload(); };

  return (
    <div className="page detail">
      <h2>Application <span className="ref">{detail.reference}</span></h2>
      <p className="sub">
        <span className={`badge ${detail.status.toLowerCase()}`}>{STATUS_LABELS[detail.status]}</span>{' '}
        {detail.documentType === 'PASSPORT' ? 'Passport' : detail.documentType === 'ID_CARD' ? 'ID card' : '—'}
        {rd && <> · {rd.outcome === 'APPROVE' ? 'Approved' : 'Rejected'} by {rd.staffName}</>}
      </p>
      {notice && <p className="error" role="alert">{notice}</p>}
      {failed && (
        <p className="error" role="alert">Could not refresh the application. <button className="link" onClick={() => void reload()}>Retry</button></p>
      )}
      {rd && (
        <p className="decided" data-testid="decided-summary">
          Decided by {rd.staffName} — {rd.outcome === 'APPROVE' ? 'Approved' : 'Rejected'}, {REASON_LABELS[rd.reasonCode as keyof typeof REASON_LABELS] ?? rd.reasonCode}
          {rd.note ? ` (${rd.note})` : ''}
        </p>
      )}
      <div className="cols">
        <div className="col">
          <section>
            <h3>Why flagged</h3>
            {fired.length === 0 ? <p className="empty">No rules fired.</p> : fired.map((r) => (
              <div className="rule" key={r.ruleId}>
                <strong>{RULE_LABELS[r.ruleId].title}</strong> <span className="chip">{r.outcome}</span>
                <p>{RULE_LABELS[r.ruleId].explain}</p>
                <p className="inputs">{keyInputs(r).join(' · ') || '—'}</p>
              </div>
            ))}
          </section>

          <section>
            <h3>Identity read</h3>
            <table>
              <tbody>
                {fieldNames.map((n) => {
                  const fld = detail.merged[n];
                  return (
                    <tr key={n}>
                      <th>{FIELD_LABELS[n]}</th>
                      <td>{dash(fld?.value)}</td>
                      <td>
                        {fld ? (
                          <span className="bar" title={`confidence ${fld.confidence.toFixed(2)}`}>
                            <span style={{ width: `${Math.round(Math.min(1, Math.max(0, fld.confidence)) * 100)}%` }} />
                          </span>
                        ) : '—'}
                        {fld && <span className="conf"> {fld.confidence.toFixed(2)}</span>}
                      </td>
                      <td>
                        {fld?.checkDigitValid === true && <span className="ok" aria-label="Check digit valid">✓</span>}
                        {fld?.checkDigitValid === false && <span className="bad" aria-label="Check digit invalid">✗</span>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {nameMismatch && (
              <div className="name-compare" data-testid="name-compare">
                <div><span className="k">Printed name</span><span>{dash(detail.merged.printedName?.value)}</span></div>
                <div><span className="k">MRZ name</span><span>{dash(detail.merged.fullName?.value)}</span></div>
              </div>
            )}
          </section>

          <section>
            <h3>Selfie</h3>
            {detail.selfieImageUrl ? <StaffImage url={detail.selfieImageUrl} alt="Selfie" /> : <p className="sub">No selfie captured.</p>}
            <p>Face match score: {detail.faceScore === null ? '—' : detail.faceScore.toFixed(2)}</p>
          </section>

          <section>
            <h3>Details</h3>
            <table>
              <tbody>
                <tr><th>Address</th><td>{dash(detail.details?.address)}</td></tr>
                <tr><th>Occupation</th><td>{dash(detail.details?.occupation)}</td></tr>
                <tr><th>Purpose</th><td>{dash(detail.details?.purpose)}</td></tr>
              </tbody>
            </table>
          </section>

          {detail.status === 'IN_REVIEW' && (
            <section className="decision-slot" data-testid="decision-slot">
              <DecisionPanel applicationId={detail.id} onDecided={onDecided} />
            </section>
          )}
        </div>

        <div className="col">
          <section>
            <h3>Scan attempts</h3>
            {sides.length === 0 && <p className="empty">No scan attempts recorded.</p>}
            {sides.map((s) => (
              <div className="side-group" key={s}>
                <h4>{SIDE_LABELS[s]} {detail.handedOffSides.includes(s) && <span className="badge handed">Handed off</span>}</h4>
                <ScanSessionList side={s} sessions={detail.scanSessions.filter((x) => x.side === s)} />
                {detail.attempts.filter((a) => a.side === s).sort((a, b) => a.attemptNo - b.attemptNo)
                  .map((a) => <AttemptCard key={a.id} attempt={a} />)}
              </div>
            ))}
          </section>

          <section>
            <h3>Audit timeline</h3>
            <AuditTimeline events={events} failed={auditFailed} retry={() => void reload()} />
          </section>
        </div>
      </div>
    </div>
  );
}
