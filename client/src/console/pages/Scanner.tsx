import { useEffect, useState } from 'react';
import { SCANNER_PRESETS } from '@ntupeak/shared';
import type { ScannerConfig } from '@ntupeak/shared';
import { useConsoleApi } from '../ConsoleContext.tsx';
import { SaveDiff, type DiffRow } from '../components/SaveDiff.tsx';

type Draft = { timeout: string; timerStart: ScannerConfig['timerStart']; manual: string; showReason: boolean };
const toDraft = (c: Omit<ScannerConfig, 'version'>): Draft => ({
  timeout: String(c.timeoutSeconds), timerStart: c.timerStart,
  manual: c.manualCaptureAfterTimeouts === null ? 'never' : String(c.manualCaptureAfterTimeouts),
  showReason: c.showTimeoutReason,
});
const TIMER_LABELS: Record<ScannerConfig['timerStart'], string> = {
  FIRST_DETECT: 'When the card is first seen', CAMERA_OPEN: 'When the camera opens',
};
const NOTE = 'indicative — check Regula SDK 9.x docs';

export function Scanner() {
  const api = useConsoleApi();
  const [saved, setSaved] = useState<ScannerConfig | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [loadError, setLoadError] = useState(false);

  useEffect(() => {
    let live = true;
    api.scannerConfig().then((c) => { if (live) { setSaved(c); setDraft(toDraft(c)); } }, () => { if (live) setLoadError(true); });
    return () => { live = false; };
  }, [api]);

  if (loadError) return <div className="page"><h2>Scanner settings</h2><p className="error" role="alert">Could not load scanner settings.</p></div>;
  if (!saved || !draft) return <div className="page"><h2>Scanner settings</h2><p className="sub">Loading…</p></div>;

  const t = draft.timeout.trim() === '' ? NaN : Number(draft.timeout);
  const timeoutOk = Number.isInteger(t) && t >= 5 && t <= 120;
  const manualValue = draft.manual === 'never' ? null : Number(draft.manual);
  const current = (): Omit<ScannerConfig, 'version'> => ({
    timeoutSeconds: t, timerStart: draft.timerStart, manualCaptureAfterTimeouts: manualValue, showTimeoutReason: draft.showReason,
  });

  const rows: DiffRow[] = [];
  const manualText = (m: number | null) => (m === null ? 'Never' : String(m));
  if (timeoutOk && t !== saved.timeoutSeconds) rows.push({ label: 'Timeout (seconds)', before: String(saved.timeoutSeconds), after: String(t) });
  if (draft.timerStart !== saved.timerStart) rows.push({ label: 'Timer starts', before: TIMER_LABELS[saved.timerStart], after: TIMER_LABELS[draft.timerStart] });
  if (manualValue !== saved.manualCaptureAfterTimeouts) rows.push({ label: 'Manual capture after timeouts', before: manualText(saved.manualCaptureAfterTimeouts), after: manualText(manualValue) });
  if (draft.showReason !== saved.showTimeoutReason) rows.push({ label: 'Show timeout reason', before: saved.showTimeoutReason ? 'On' : 'Off', after: draft.showReason ? 'On' : 'Off' });

  const save = async () => {
    const r = await api.saveScannerConfig(current());
    setSaved(r);
    setDraft(toDraft(r));
    return r;
  };

  return (
    <div className="page settings">
      <h2>Scanner settings</h2>
      <p className="sub">Current version: {saved.version}</p>
      <div className="presets">
        <button onClick={() => setDraft(toDraft(SCANNER_PRESETS.RECOMMENDED))}>Recommended</button>{' '}
        <button onClick={() => setDraft(toDraft(SCANNER_PRESETS.LEGACY_STYLE))}>Legacy-style (illustrative)</button>
        <span className="hint"> Presets fill the form; nothing is saved until you press Save changes.</span>
      </div>

      <div className="box">
        <div className="setting-field">
          <label>Timeout (seconds)
            <input type="number" step={1} value={draft.timeout} aria-invalid={timeoutOk ? undefined : true}
              onChange={(e) => setDraft({ ...draft, timeout: e.target.value })} />
          </label>
          <div className="hint">How long the camera tries before giving up (5 to 120).</div>
          <div className="regula">Regula: <code>processParams.timeout</code> ({NOTE}).</div>
          {!timeoutOk && <p className="error">Enter a whole number from 5 to 120</p>}
        </div>

        <fieldset className="setting-field">
          <legend>Timer starts</legend>
          {(['FIRST_DETECT', 'CAMERA_OPEN'] as const).map((k) => (
            <label key={k} className="radio">
              <input type="radio" name="timerStart" checked={draft.timerStart === k} onChange={() => setDraft({ ...draft, timerStart: k })} />
              {TIMER_LABELS[k]}
            </label>
          ))}
          <div className="hint">Starting when the card is first seen avoids timing out while the customer is still positioning the camera.</div>
          <div className="regula">Regula: <code>timeoutFromFirstDetect</code> / <code>timeoutFromFirstDocType</code> vs <code>timeout</code> ({NOTE}).</div>
        </fieldset>

        <div className="setting-field">
          <label>Manual capture after timeouts
            <select value={draft.manual} onChange={(e) => setDraft({ ...draft, manual: e.target.value })}>
              {[1, 2, 3, 4, 5].map((n) => <option key={n} value={String(n)}>{n}</option>)}
              <option value="never">Never</option>
            </select>
          </label>
          <div className="hint">After this many timeouts the customer can take the photo by hand.</div>
          <div className="regula">Regula: no SDK parameter — app logic (fallback after N timeouts).</div>
        </div>

        <div className="setting-field">
          <label>
            <input type="checkbox" checked={draft.showReason} onChange={(e) => setDraft({ ...draft, showReason: e.target.checked })} />{' '}
            Show timeout reason
          </label>
          <div className="hint">Tell the customer why the scan timed out (glare, too dark, blur…).</div>
          <div className="regula">Regula: read the completion <code>action</code> plus partial <code>results</code> (image-quality checks) and display them — app logic ({NOTE}).</div>
        </div>
      </div>
      <SaveDiff rows={rows} blocked={!timeoutOk} onSave={save} />
    </div>
  );
}
