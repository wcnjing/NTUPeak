import type { FieldMap, FieldName, ReadField } from './types.ts';

/** true if `cand` should replace `cur` (ties go to the later attempt, i.e. cand). */
function beats(cand: ReadField, cur: ReadField): boolean {
  const candHas = cand.value !== null;
  const curHas = cur.value !== null;
  if (candHas !== curHas) return candHas; // null value never beats non-null
  const candValid = cand.checkDigitValid === true;
  const curValid = cur.checkDigitValid === true;
  if (cand.checkDigitValid !== null && cur.checkDigitValid !== null && candValid !== curValid) return candValid;
  return cand.confidence >= cur.confidence;
}

/** Merge attempts (oldest first): per field keep the best read. */
export function mergeAttempts(attempts: FieldMap[]): FieldMap {
  const out: FieldMap = {};
  for (const attempt of attempts) {
    for (const name of Object.keys(attempt) as FieldName[]) {
      const cand = attempt[name];
      if (!cand) continue;
      const cur = out[name];
      if (!cur || beats(cand, cur)) out[name] = cand;
    }
  }
  return out;
}

export function lowConfidenceFields(merged: FieldMap, fields: FieldName[], threshold: number): FieldName[] {
  return fields.filter((name) => {
    const r = merged[name];
    return !r || r.value === null || r.confidence < threshold || r.checkDigitValid === false;
  });
}
