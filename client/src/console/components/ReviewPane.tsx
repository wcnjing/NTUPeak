import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import type { ApplicationDetail, AuditEvent, FieldName, Side } from '@ntupeak/shared';
import { REQUIRED_FIELDS } from '@ntupeak/shared';
import { useConsoleApi } from '../ConsoleContext.tsx';
import { RULE_LABELS } from '../labels.ts';
import { consolePaths } from '../paths.ts';
import { relativeTime } from '../relativeTime.ts';
import { keyInputs } from '../pages/Detail.tsx';
import { AttemptCard } from './AttemptCard.tsx';
import { AuditTimeline } from './AuditTimeline.tsx';
import { FIELD_LABELS } from './fieldLabels.ts';
import { ScanSessionList, SIDE_LABELS } from './ScanSessionList.tsx';
import { StaffImage } from './StaffImage.tsx';

const SIDE_ORDER: Side[] = ['front', 'back', 'page'];
const FIELD_ORDER = Object.keys(FIELD_LABELS) as FieldName[];
const dash = (v: string | number | null | undefined) => (v === null || v === undefined || v === '' ? '—' : String(v));
const DOC = { ID_CARD: 'ID card', PASSPORT: 'Passport' } as const;

/** Fields named by the low-confidence rule's inputs ("fullName.confidence" → fullName). */
function weakFields(d: ApplicationDetail): Set<string> {
  const r = d.decision?.firedRules.find((x) => x.ruleId === 'LOW_OCR_CONFIDENCE');
  return new Set(Object.keys(r?.inputs ?? {}).filter((k) => k.endsWith('.confidence')).map((k) => k.replace('.confidence', '')));
}

/** The latest front (or passport page) attempt image: the photo to compare the selfie with. */
function cardPhoto(d: ApplicationDetail): string | null {
  const shots = d.attempts.filter((a) => a.side === 'front' || a.side === 'page').sort((a, b) => b.attemptNo - a.attemptNo);
  return shots[0]?.imageUrl ?? null;
}

/** One application in the review workspace: why it was flagged and the evidence first; scan history and audit folded away. */
export function ReviewPane({ id }: { id: string }) {
  const api = useConsoleApi();
  const [detail, setDetail] = useState<ApplicationDetail | null>(null);
  const [failed, setFailed] = useState(false);
  const [events, setEvents] = useState<AuditEvent[] | null>(null);
  const [auditFailed, setAuditFailed] = useState(false);
  const gen = useRef(0);

  const load = useCallback(async () => {
    const mine = ++gen.current;
    setFailed(false);
    const [d, a] = await Promise.allSettled([api.detail(id), api.audit(id)]);
    if (gen.current !== mine) return;
    if (d.status === 'fulfilled') setDetail(d.value); else setFailed(true);
    if (a.status === 'fulfilled') { setEvents(a.value); setAuditFailed(false); } else setAuditFailed(true);
  }, [api, id]);

  useEffect(() => { void load(); return () => { gen.current++; }; }, [load]);

  if (!detail) {
    return failed
      ? <p className="error">Could not load the application. <button className="link" onClick={() => void load()}>Retry</button></p>
      : <p className="sub">Loading…</p>;
  }

  const fired = detail.decision?.firedRules ?? [];
  const faceFlag = fired.some((r) => r.ruleId === 'LOW_FACE_MATCH' || r.ruleId === 'VERY_LOW_FACE_MATCH');
  const weak = weakFields(detail);
  const fields = FIELD_ORDER.filter((n) => detail.merged[n] || REQUIRED_FIELDS.includes(n));
  const sides = SIDE_ORDER.filter((s) => detail.attempts.some((a) => a.side === s) || detail.scanSessions.some((x) => x.side === s));

  return (
    <div className="review-pane">
      <h2>
        {detail.reference}{' '}
        <span className="ref">
          {detail.documentType ? DOC[detail.documentType] : '—'} · submitted {relativeTime(detail.submittedAt)}
        </span>
      </h2>

      <section className="why" aria-label="Why flagged">
        {fired.length === 0 ? <p>No rules fired. Check the evidence below.</p> : fired.map((r) => (
          <div key={r.ruleId}>
            <strong>{RULE_LABELS[r.ruleId].title}</strong>
            <p>{RULE_LABELS[r.ruleId].explain}</p>
            {keyInputs(r).length > 0 && <p className="inputs">{keyInputs(r).join(' · ')}</p>}
          </div>
        ))}
      </section>

      <div className="evidence">
        <section className="card">
          <h3>Face</h3>
          <div className="faces">
            <figure><StaffImage url={cardPhoto(detail)} alt="Card photo" /><figcaption>Card photo</figcaption></figure>
            <figure><StaffImage url={detail.selfieImageUrl} alt="Selfie" /><figcaption>Selfie</figcaption></figure>
          </div>
          <p className={`face-score ${faceFlag ? 'bad' : 'ok'}`}>
            Face match {detail.faceScore === null ? '—' : detail.faceScore.toFixed(2)}
          </p>
        </section>

        <section className="card">
          <h3>What we read</h3>
          <table>
            <tbody>
              {fields.map((n) => {
                const f = detail.merged[n];
                return (
                  <tr key={n} className={weak.has(n) ? 'weak' : undefined}>
                    <th>{FIELD_LABELS[n]}</th>
                    <td>{dash(f?.value)}</td>
                    <td className="conf">
                      {f ? f.confidence.toFixed(2) : '—'}
                      {f?.checkDigitValid === true && <span className="ok" aria-label="Check digit valid"> ✓</span>}
                      {f?.checkDigitValid === false && <span className="bad" aria-label="Check digit invalid"> ✗</span>}
                    </td>
                  </tr>
                );
              })}
              <tr><th>Address</th><td colSpan={2}>{dash(detail.details?.address)}</td></tr>
              <tr><th>Occupation</th><td colSpan={2}>{dash(detail.details?.occupation)}</td></tr>
              <tr><th>Purpose</th><td colSpan={2}>{dash(detail.details?.purpose)}</td></tr>
            </tbody>
          </table>
        </section>
      </div>

      <details className="more">
        <summary>Scan attempts and audit log</summary>
        {sides.length === 0 && <p className="empty">No scan attempts recorded.</p>}
        {sides.map((s) => (
          <div className="side-group" key={s}>
            <h4>{SIDE_LABELS[s]}</h4>
            <ScanSessionList side={s} sessions={detail.scanSessions.filter((x) => x.side === s)} />
            {detail.attempts.filter((a) => a.side === s).sort((a, b) => a.attemptNo - b.attemptNo)
              .map((a) => <AttemptCard key={a.id} attempt={a} />)}
          </div>
        ))}
        <h4>Audit log</h4>
        <AuditTimeline events={events} failed={auditFailed} retry={() => void load()} />
      </details>
      <p><Link to={consolePaths.detail(detail.id)}>Open full page</Link></p>
    </div>
  );
}
