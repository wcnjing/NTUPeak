import { useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router';
import {
  SCANNER_PRESETS, type DiagnosticsRateRow, type DiagnosticsSummary, type ScannerConfig, type Side, type TimeoutReason,
} from '@ntupeak/shared';
import { useConsoleApi } from '../ConsoleContext.tsx';
import { BarList } from '../components/BarList.tsx';
import { CAPTURE_MODE_LABELS, TIMEOUT_REASON_LABELS } from '../labels.ts';

/** One-line remedy per timeout reason (what the prototype's Recommended settings do about it). */
export const REASON_FIXES: Record<TimeoutReason, string> = {
  GLARE: 'Coaching to tilt the card; glare check in capture',
  TOO_DARK: 'Front-of-scan lighting tip plus a brightness check',
  BLUR: 'Hold-still coaching, then a 1 s steady hold before the text is read',
  NOT_IN_FRAME: 'Card-shaped guide; timer starts at first detect',
  TOO_BRIGHT: 'Prompt to move out of direct light',
  UNSTEADY: 'Steady-hold indicator',
  TEXT_UNREADABLE: 'Move-closer coaching; snaps only once the text reads',
};
const SIDE_LABELS: Record<Side, string> = { front: 'Front', back: 'Back (MRZ side)', page: 'Passport page' };
const TOP_DEVICES = 8;

/** Whole percent; em dash when there is nothing to divide by. */
export const pct = (num: number, den: number) => (den > 0 ? `${Math.round((num / den) * 100)}%` : '—');

function presetName(c: ScannerConfig): string {
  const same = (p: Omit<ScannerConfig, 'version'>) =>
    c.timeoutSeconds === p.timeoutSeconds && c.timerStart === p.timerStart &&
    c.manualCaptureAfterTimeouts === p.manualCaptureAfterTimeouts && c.showTimeoutReason === p.showTimeoutReason;
  if (same(SCANNER_PRESETS.RECOMMENDED)) return 'Recommended';
  if (same(SCANNER_PRESETS.LEGACY_STYLE)) return 'Legacy-style';
  return 'Custom';
}

export function Diagnostics() {
  const api = useConsoleApi();
  // The URL is the source of truth (`?includeForced=1`), so the demo script can link straight to it.
  const [params, setParams] = useSearchParams();
  const includeForced = params.get('includeForced') === '1';
  const setIncludeForced = (on: boolean) => setParams((p) => {
    const next = new URLSearchParams(p);
    if (on) next.set('includeForced', '1'); else next.delete('includeForced');
    return next;
  }, { replace: true });
  const [data, setData] = useState<DiagnosticsSummary | null>(null);
  const [failed, setFailed] = useState(false);
  const [configs, setConfigs] = useState<ScannerConfig[] | null>(null); // null until loaded (or if the request failed)
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let live = true;
    setData(null); setFailed(false);
    api.diagnostics({ includeForced }).then(
      (d) => { if (live) setData(d); },
      () => { if (live) setFailed(true); },
    );
    return () => { live = false; };
  }, [api, includeForced, attempt]);

  // Version names are only needed when there are versions to name; a failure just falls back to "v{n}".
  const requested = useRef(false);
  const mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  const hasVersions = !!data && data.byConfigVersion.length > 0;
  useEffect(() => {
    // Fetch once; re-renders must not cancel it (only unmount discards the result).
    if (!hasVersions || requested.current) return;
    requested.current = true;
    api.scannerConfigs().then((c) => { if (mounted.current) setConfigs(c); }, () => { /* keep fallback names */ });
  }, [api, hasVersions]);

  const versionName = useCallback((n: number) => {
    const c = configs?.find((x) => x.version === n);
    return c ? `v${n} (${presetName(c)})` : `v${n}`;
  }, [configs]);

  return (
    <div className="page diagnostics">
      <h2>Scan diagnostics</h2>
      <p className="sub">
        Why document scans succeed or time out ·{' '}
        <label className="toggle">
          <input type="checkbox" checked={includeForced} onChange={(e) => setIncludeForced(e.target.checked)} />{' '}
          Include demo (forced) sessions
        </label>
      </p>
      {failed && <p className="error">Could not load diagnostics. <button className="link" onClick={() => setAttempt((n) => n + 1)}>Retry</button></p>}
      {!data && !failed && <p className="sub">Loading…</p>}
      {data && <Body d={data} includeForced={includeForced} versionName={versionName} />}
    </div>
  );
}

function Body({ d, includeForced, versionName }: { d: DiagnosticsSummary; includeForced: boolean; versionName: (n: number) => string }) {
  // One definition everywhere (server-computed): timeout rate = timeouts / (successes + timeouts);
  // cancelled sessions are not in the denominator, for the tiles and every breakdown row alike.
  const decided = d.successes + d.timeouts;
  const rate = (n: number) => `${Math.round(n * 100)}%`;
  const reasons = (Object.keys(REASON_FIXES) as TimeoutReason[]).map((r) => ({
    label: TIMEOUT_REASON_LABELS[r], value: d.timeoutsByReason[r] ?? 0, note: `Fix: ${REASON_FIXES[r]}`,
  }));
  const rateRow = (label: string, g: DiagnosticsRateRow) => {
    const n = g.timeouts + g.successes;
    return { label, value: g.timeoutRate, note: `${g.timeouts} of ${n} finished scan${n === 1 ? '' : 's'}` };
  };
  const devices = d.byDevice.filter((x) => x.deviceClass !== 'Other').slice(0, TOP_DEVICES);
  const other = d.byDevice.find((x) => x.deviceClass === 'Other');
  return (
    <>
      <div className="tiles">
        <Tile n={String(d.sessions)} l="Scan sessions" />
        <Tile n={pct(d.successes, decided)} l="Success rate" />
        <Tile n={decided > 0 ? rate(d.timeoutRate) : '—'} l="Timeout rate" hl />
        <Tile n={d.medianSecondsToCapture == null ? '—' : String(d.medianSecondsToCapture)} l="Median seconds to capture" />
        <Tile n={String(d.ocrHandOffs)} l="OCR hand-offs" />
      </div>
      <p className="hint">Timeout rate = timeouts ÷ (successes + timeouts); cancelled scans are not counted.</p>
      {d.sessions === 0 ? (
        <p className="empty">No scan sessions yet. Run a scan in the customer app and its report will appear here.</p>
      ) : (
        <>
          <section className="box">
            <h3>Before / after: timeout rate by scanner settings</h3>
            <BarList caption="Timeout rate by scanner settings version" keepOrder tone="bad" format={rate}
              rows={d.byConfigVersion.map((v) => rateRow(versionName(v.configVersion), v))} />
            {d.byConfigVersion.length === 1 && <p className="hint">Change the scanner settings and run more scans to compare before and after.</p>}
          </section>
          <section className="box">
            <h3>Why scans time out</h3>
            <BarList caption="Timeouts by reason" rows={reasons} />
          </section>
          <div className="grid2">
            <section className="box">
              <h3>Timeout rate by side</h3>
              <BarList caption="Timeout rate by card side" tone="bad" format={rate}
                rows={d.bySide.map((s) => rateRow(SIDE_LABELS[s.side], s))} />
            </section>
            <section className="box">
              <h3>Timeout rate by device</h3>
              <BarList caption="Timeout rate by device class" tone="bad" format={rate}
                rows={[...devices, ...(other ? [other] : [])].map((x) => rateRow(x.deviceClass, x))} />
            </section>
          </div>
          <section className="box">
            <h3>How photos were finally taken</h3>
            <p>
              {(Object.keys(CAPTURE_MODE_LABELS) as (keyof typeof CAPTURE_MODE_LABELS)[]).map((m) => (
                <span key={m} className="chip">{`${CAPTURE_MODE_LABELS[m]} ${d.captureModes[m] ?? 0}`}</span>
              ))}
            </p>
          </section>
        </>
      )}
      <p className="foot">
        Built from scan-session reports. No images, names or ID numbers are used.{' '}
        {d.forcedSessions} demo (forced) session{d.forcedSessions === 1 ? '' : 's'} {includeForced ? 'included' : 'hidden'}.
      </p>
    </>
  );
}

function Tile({ n, l, hl }: { n: string; l: string; hl?: boolean }) {
  return <div className={`tile${hl ? ' hl' : ''}`}><div className="n">{n}</div><div className="l">{l}</div></div>;
}
