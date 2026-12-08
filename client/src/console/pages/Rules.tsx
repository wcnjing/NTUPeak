import { useEffect, useState } from 'react';
import { ALL_RULE_IDS } from '@ntupeak/shared';
import type { RulesConfig } from '@ntupeak/shared';
import { useConsoleApi } from '../ConsoleContext.tsx';
import { RULE_LABELS } from '../labels.ts';
import { SaveDiff, type DiffRow } from '../components/SaveDiff.tsx';

type NumKey = 'minAge' | 'ocrConfidenceThreshold' | 'nameSimilarityThreshold' | 'faceReviewBelow' | 'faceRejectBelow' | 'watchlistSimilarityThreshold';
const FIELDS: { key: NumKey; label: string; hint: string }[] = [
  { key: 'minAge', label: 'Minimum age', hint: 'Whole years, 16 to 25.' },
  { key: 'ocrConfidenceThreshold', label: 'OCR confidence threshold', hint: 'Fields read with confidence below this need review.' },
  { key: 'nameSimilarityThreshold', label: 'Name similarity threshold', hint: 'Printed vs MRZ name similarity below this needs review.' },
  { key: 'faceReviewBelow', label: 'Face: review below', hint: 'Selfie match score below this goes to review.' },
  { key: 'faceRejectBelow', label: 'Face: reject below', hint: 'Selfie match score below this is flagged as a non-match. Must not be higher than "review below".' },
  { key: 'watchlistSimilarityThreshold', label: 'Watchlist similarity threshold', hint: 'Name similarity at or above this flags a watchlist hit.' },
];

type Draft = { enabled: RulesConfig['enabled']; values: Record<NumKey, string> };
const toDraft = (c: RulesConfig): Draft => ({
  enabled: { ...c.enabled },
  values: Object.fromEntries(FIELDS.map((f) => [f.key, String(c[f.key])])) as Record<NumKey, string>,
});

function parse(key: NumKey, raw: string): { value: number | null; error: string | null } {
  const s = raw.trim();
  const n = s === '' ? NaN : Number(s);
  if (key === 'minAge') {
    const ok = Number.isInteger(n) && n >= 16 && n <= 25;
    return { value: ok ? n : null, error: ok ? null : 'Enter a whole number from 16 to 25' };
  }
  const ok = Number.isFinite(n) && n >= 0 && n <= 1;
  return { value: ok ? n : null, error: ok ? null : 'Enter a number from 0 to 1' };
}

export function Rules() {
  const api = useConsoleApi();
  const [saved, setSaved] = useState<RulesConfig | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [loadError, setLoadError] = useState(false);

  useEffect(() => {
    let live = true;
    api.rules().then((c) => { if (live) { setSaved(c); setDraft(toDraft(c)); } }, () => { if (live) setLoadError(true); });
    return () => { live = false; };
  }, [api]);

  if (loadError) return <div className="page"><h2>Rules</h2><p className="error" role="alert">Could not load rules.</p></div>;
  if (!saved || !draft) return <div className="page"><h2>Rules</h2><p className="sub">Loading…</p></div>;

  const parsed = Object.fromEntries(FIELDS.map((f) => [f.key, parse(f.key, draft.values[f.key])])) as Record<NumKey, ReturnType<typeof parse>>;
  const faceA = parsed.faceRejectBelow.value;
  const faceB = parsed.faceReviewBelow.value;
  const crossError = faceA !== null && faceB !== null && faceA > faceB
    ? '"Face: reject below" must not be higher than "Face: review below"' : null;
  const blocked = FIELDS.some((f) => parsed[f.key].error) || crossError !== null;

  const rows: DiffRow[] = [];
  for (const id of ALL_RULE_IDS) {
    if (draft.enabled[id] !== saved.enabled[id]) {
      rows.push({ label: RULE_LABELS[id].title, before: saved.enabled[id] ? 'On' : 'Off', after: draft.enabled[id] ? 'On' : 'Off' });
    }
  }
  for (const f of FIELDS) {
    const v = parsed[f.key].value;
    if (v !== null && v !== saved[f.key]) rows.push({ label: f.label, before: String(saved[f.key]), after: String(v) });
  }

  const save = async () => {
    const next = {
      enabled: draft.enabled,
      ...Object.fromEntries(FIELDS.map((f) => [f.key, parsed[f.key].value as number])),
    } as Omit<RulesConfig, 'version'>;
    const r = await api.saveRules(next);
    setSaved(r);
    setDraft(toDraft(r));
    return r;
  };

  return (
    <div className="page settings">
      <h2>Rules</h2>
      <p className="sub">Current version: {saved.version}</p>
      <div className="box">
        <h3>Checks</h3>
        <ul className="rule-list">
          {ALL_RULE_IDS.map((id) => (
            <li key={id}>
              <label>
                <input
                  type="checkbox" checked={draft.enabled[id]}
                  onChange={(e) => setDraft({ ...draft, enabled: { ...draft.enabled, [id]: e.target.checked } })}
                />{' '}
                <strong>{RULE_LABELS[id].title}</strong>
              </label>
              <div className="hint">{RULE_LABELS[id].explain}</div>
            </li>
          ))}
        </ul>
      </div>
      <div className="box">
        <h3>Thresholds</h3>
        {FIELDS.map((f) => {
          const err = parsed[f.key].error ?? (f.key === 'faceRejectBelow' ? crossError : null);
          return (
            <div className="setting-field" key={f.key}>
              <label>{f.label}
                <input
                  type="number" step={f.key === 'minAge' ? 1 : 0.01} value={draft.values[f.key]}
                  aria-invalid={err ? true : undefined}
                  onChange={(e) => setDraft({ ...draft, values: { ...draft.values, [f.key]: e.target.value } })}
                />
              </label>
              <div className="hint">{f.hint}</div>
              {err && <p className="error">{err}</p>}
            </div>
          );
        })}
      </div>
      <SaveDiff rows={rows} blocked={blocked} onSave={save} />
    </div>
  );
}
