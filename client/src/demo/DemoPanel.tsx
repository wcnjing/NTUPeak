import { useMemo, useState } from 'react';
import { Link } from 'react-router';
import type { ScanCheck } from '@ntupeak/shared';
import manifest from '../../../test-documents/out/manifest.json';
import '../console/console.css';
import { ConfirmDialog } from '../console/components/ConfirmDialog.tsx';
import { TIMEOUT_REASON_LABELS } from '../console/labels.ts';
import { consolePaths } from '../console/paths.ts';
import { createDemoApi, type DemoApi, type DemoWatchlistEntry, type FaceBand } from './demoApi.ts';

const BANDS: { band: FaceBand; label: string }[] = [
  { band: 'good', label: 'Good' },
  { band: 'low', label: 'Low' },
  { band: 'veryLow', label: 'Very low' },
];
const FAULTS: { fault: ScanCheck; label: string }[] = [
  { fault: 'GLARE', label: 'Glare' },
  { fault: 'TOO_DARK', label: 'Too dark' },
  { fault: 'BLUR', label: 'Blurry' },
  { fault: 'NOT_IN_FRAME', label: 'Card not in frame' },
];
const faultLabel = (f: ScanCheck) => FAULTS.find((x) => x.fault === f)?.label ?? TIMEOUT_REASON_LABELS[f];

const DISABLED_MSG = 'Demo controls are disabled on this server';
function errorText(e: unknown): string {
  if (e && typeof e === 'object' && (e as { status?: number }).status === 404) return DISABLED_MSG;
  return e instanceof Error ? `Failed: ${e.message}` : 'Failed';
}

interface DocRow { id: string; type: string; scenario: string; expectedOutcome: string }

export function DemoPanel({ api }: { api?: DemoApi }) {
  const demo = useMemo(() => api ?? createDemoApi(), [api]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [band, setBand] = useState<FaceBand | null>(null);
  const [faultChoice, setFaultChoice] = useState<ScanCheck>('GLARE');
  const [count, setCount] = useState(2);
  const [forced, setForced] = useState<{ fault: ScanCheck; count: number } | null | undefined>(undefined);
  const [name, setName] = useState('');
  const [dob, setDob] = useState('');
  const [entries, setEntries] = useState<DemoWatchlistEntry[]>([]);
  const [confirmReset, setConfirmReset] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  /** Single-flight wrapper: ignores clicks while an action is running; shows inline error on failure. */
  async function run(action: () => Promise<void>): Promise<boolean> {
    if (busy) return false;
    setBusy(true); setError(null); setNotice(null);
    try { await action(); return true; } catch (e) { setError(errorText(e)); return false; } finally { setBusy(false); }
  }
  const force = (fault: ScanCheck, n: number) => run(async () => { await demo.setScannerFault(fault, n); setForced({ fault, count: n }); });

  return (
    <div className="console">
      <main className="main" style={{ maxWidth: 1000, margin: '0 auto' }}>
        <h2>Demo presenter panel</h2>
        <p className="sub">Controls for the live demo. They only affect the next scans or submissions; no personal data is involved.</p>
        {error && <p className="error" role="alert">{error}</p>}
        {notice && <p role="status">{notice}</p>}

        <section>
          <h3>Demo script</h3>
          <ol>
            <li>
              <Link to={consolePaths.scanner}>Admin applies the Legacy-style preset</Link>, then inject a glare fault for 2 sessions.
              Phone scans card 01 and sees &ldquo;Scan timed out. Try again.&rdquo; twice, with no way forward.{' '}
              <button disabled={busy} onClick={() => void force('GLARE', 2)}>Inject glare x2</button>
            </li>
            <li>
              <Link to={consolePaths.scanner}>Admin applies Recommended</Link>, then the same fault. The phone says &ldquo;Too much glare — tilt the card&rdquo;;
              after 2 timeouts &ldquo;Take photo yourself&rdquo; appears, then confirm and the journey completes.
              Scanner settings and forced faults apply from the phone&rsquo;s next scan attempt (Try again or a new scan); no need to reload.{' '}
              <button disabled={busy} onClick={() => void force('GLARE', 2)}>Inject glare x2</button>
            </li>
            <li>
              Open <Link to={`${consolePaths.diagnostics}?includeForced=1`}>Scan diagnostics</Link> to see timeout rate and reasons per config version.
              The storyline&rsquo;s scans are all forced, so with this link demo (forced) sessions are included (the page hides them by default).
            </li>
          </ol>
        </section>

        <section>
          <h3>Force scan timeouts</h3>
          <label>Fault{' '}
            <select value={faultChoice} onChange={(e) => setFaultChoice(e.target.value as ScanCheck)}>
              {FAULTS.map((f) => <option key={f.fault} value={f.fault}>{f.label}</option>)}
            </select>
          </label>{' '}
          <label>Count{' '}
            <select value={count} onChange={(e) => setCount(Number(e.target.value))}>
              {Array.from({ length: 10 }, (_, i) => i + 1).map((n) => <option key={n} value={n}>{n}</option>)}
            </select>
          </label>{' '}
          <button className="primary" disabled={busy} onClick={() => void force(faultChoice, count)}>Force timeouts</button>{' '}
          <button disabled={busy} onClick={() => void run(async () => { await demo.setScannerFault(null, 0); setForced(null); })}>Clear</button>
          {forced && <p>{`Next ${forced.count} scans will time out with: ${faultLabel(forced.fault)}`}</p>}
          {forced === null && <p>No forced scan fault.</p>}
        </section>

        <section>
          <h3>Next face match</h3>
          <div role="group" aria-label="Next face match">
            {BANDS.map((b) => (
              <button key={b.band} disabled={busy} aria-pressed={band === b.band} className={band === b.band ? 'primary' : undefined}
                onClick={() => void run(async () => { await demo.setFaceBand(b.band); setBand(b.band); })}>{b.label}</button>
            ))}
          </div>
          <p>{band ? `Last set: ${BANDS.find((b) => b.band === band)!.label}` : 'Not set in this session (server default: Good)'}</p>
        </section>

        <section>
          <h3>Watchlist</h3>
          <form onSubmit={(e) => {
            e.preventDefault();
            const n = name.trim();
            if (!n) return;
            void run(async () => {
              const entry = await demo.addWatchlist(n, dob || null);
              setEntries((es) => [...es, entry]); setName(''); setDob('');
            });
          }}>
            <label>Full name <input value={name} onChange={(e) => setName(e.target.value)} /></label>{' '}
            <label>Date of birth <input type="date" value={dob} onChange={(e) => setDob(e.target.value)} /></label>{' '}
            <button type="submit" disabled={busy || !name.trim()}>Add to watchlist</button>
          </form>
          {entries.length > 0 && (
            <ul>
              {entries.map((en) => (
                <li key={en.id}>{en.fullName} {en.dateOfBirth ?? ''}{' '}
                  <button disabled={busy} aria-label={`Remove ${en.fullName}`}
                    onClick={() => void run(async () => { await demo.removeWatchlist(en.id); setEntries((es) => es.filter((x) => x.id !== en.id)); })}>Remove</button>
                </li>
              ))}
            </ul>
          )}
          <p className="sub">Showing entries added in this session. Full list: <Link to="/console/watchlist">Console watchlist</Link>.</p>
        </section>

        <section>
          <h3>Reset</h3>
          <button disabled={busy} onClick={() => setConfirmReset(true)}>Reset demo data</button>
        </section>

        <section>
          <h3>Test document cheat sheet</h3>
          <table>
            <thead><tr><th>Document</th><th>Type</th><th>Scenario</th><th>Expected outcome</th></tr></thead>
            <tbody>
              {(manifest as DocRow[]).map((d) => (
                <tr key={d.id}><td>{d.id}</td><td>{d.type}</td><td>{d.scenario}</td><td>{d.expectedOutcome}</td></tr>
              ))}
            </tbody>
          </table>
        </section>

        {confirmReset && (
          <ConfirmDialog title="Reset demo data?" confirmLabel="Reset" busy={busy} onCancel={() => setConfirmReset(false)}
            onConfirm={() => void run(async () => {
              await demo.reset(); setConfirmReset(false); setEntries([]); setBand(null); setForced(undefined); setNotice('Demo data reset');
            }).then((ok) => { if (!ok) setConfirmReset(false); })}>
            <p>This deletes all applications and resets the watchlist and demo toggles. The audit log is kept.</p>
          </ConfirmDialog>
        )}
      </main>
    </div>
  );
}
