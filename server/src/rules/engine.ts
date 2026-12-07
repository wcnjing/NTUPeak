import { ALL_RULE_IDS, REQUIRED_FIELDS, ageOn, isExpired, lowConfidenceFields, nameSimilarity, normalizeName } from '@ntupeak/shared';
import type { Decision, FieldName, Outcome, RuleId, RuleResult, RulesConfig, RulesInput } from '@ntupeak/shared';

type Inputs = RuleResult['inputs'];
type Draft = { outcome: Outcome; reason: string; inputs: Inputs };

const SEVERITY: Record<Outcome, number> = { APPROVE: 0, REVIEW: 1, REJECT: 2 };
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const round = (n: number) => Math.round(n * 1000) / 1000;

/**
 * Pure rules evaluation: no I/O, no clock (`today` is injected). Every enabled rule is checked;
 * the decision is the most severe fired outcome (REJECT > REVIEW > APPROVE).
 * Rule `inputs` carry only numbers, booleans, thresholds and field names, never personal values.
 */
export function evaluate(input: RulesInput, config: RulesConfig, today: Date): Decision {
  const m = input.merged;
  const thr = config.ocrConfidenceThreshold;

  const value = (f: FieldName): string | null => m[f]?.value ?? null;
  const conf = (f: FieldName): number | null => m[f]?.confidence ?? null;
  /** Field is safe to auto-REJECT on: present, confident, check digit not failed, and OCR not handed off. */
  const trusted = (f: FieldName): boolean => {
    const r = m[f];
    return !input.ocrUnreadable && !!r && r.value !== null && r.confidence >= thr && r.checkDigitValid !== false;
  };
  /** 'absent' when no value; 'invalid' when a value is present but not a real YYYY-MM-DD calendar date. */
  const isoDate = (f: FieldName): string | 'absent' | 'invalid' => {
    const v = value(f);
    if (v === null) return 'absent';
    if (!ISO_DATE.test(v)) return 'invalid';
    const d = new Date(`${v}T00:00:00Z`);
    return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v ? v : 'invalid';
  };
  const unverifiable = (f: FieldName, reason: string): Draft =>
    ({ outcome: 'REVIEW', reason: `${reason}; could not verify ${f}`, inputs: { parseable: false, confidence: conf(f), threshold: thr } });
  /** REJECT only when the field is trusted; otherwise REVIEW with `could not verify <field>`. */
  const ocrReject = (f: FieldName, reason: string, inputs: Inputs): Draft => trusted(f)
    ? { outcome: 'REJECT', reason, inputs: { ...inputs, trusted: true } }
    : { outcome: 'REVIEW', reason: `${reason}; could not verify ${f}`, inputs: { ...inputs, trusted: false } };

  const checks: Record<RuleId, () => Draft | null> = {
    UNDER_AGE: () => {
      const dob = isoDate('dateOfBirth');
      if (dob === 'absent') return null;
      if (dob === 'invalid') return unverifiable('dateOfBirth', 'Applicant age could not be determined');
      const age = ageOn(dob, today);
      if (age >= config.minAge) return null;
      return ocrReject('dateOfBirth', `Applicant is under the minimum age of ${config.minAge}`,
        { age, minAge: config.minAge, confidence: conf('dateOfBirth'), threshold: thr });
    },
    DOC_EXPIRED: () => {
      const exp = isoDate('expiryDate');
      if (exp === 'absent') return null;
      if (exp === 'invalid') return unverifiable('expiryDate', 'Document expiry could not be determined');
      if (!isExpired(exp, today)) return null;
      return ocrReject('expiryDate', 'Document has expired',
        { expired: true, confidence: conf('expiryDate'), threshold: thr });
    },
    MISSING_DOCUMENT: () => (!input.hasDocumentImages || !input.hasSelfie)
      ? { outcome: 'REJECT', reason: 'Document images or selfie missing',
          inputs: { hasDocumentImages: input.hasDocumentImages, hasSelfie: input.hasSelfie } }
      : null,
    OCR_UNREADABLE: () => input.ocrUnreadable
      ? { outcome: 'REVIEW', reason: 'Document could not be read automatically; handed off to manual review',
          inputs: { ocrUnreadable: true } }
      : null,
    LOW_OCR_CONFIDENCE: () => {
      const low = lowConfidenceFields(m, REQUIRED_FIELDS, thr);
      if (low.length === 0) return null;
      const inputs: Inputs = { fields: low.join(','), threshold: thr };
      for (const f of low) inputs[`${f}.confidence`] = conf(f);
      return { outcome: 'REVIEW', reason: `Required fields missing or below OCR confidence threshold: ${low.join(', ')}`, inputs };
    },
    MRZ_CHECK_FAILED: () => {
      const bad = (Object.keys(m) as FieldName[]).filter((f) => m[f]?.checkDigitValid === false).sort();
      return bad.length === 0 ? null
        : { outcome: 'REVIEW', reason: `MRZ check digit failed: ${bad.join(', ')}`, inputs: { fields: bad.join(',') } };
    },
    NAME_MISMATCH: () => {
      const printed = value('printedName');
      const mrz = value('fullName');
      // An empty normalized name (e.g. Khmer-only text) is treated as absent.
      if (printed === null || mrz === null || normalizeName(printed) === '' || normalizeName(mrz) === '') return null;
      const similarity = nameSimilarity(printed, mrz);
      if (similarity >= config.nameSimilarityThreshold) return null;
      return { outcome: 'REVIEW', reason: 'Printed name does not match machine-readable name',
        inputs: { similarity: round(similarity), threshold: config.nameSimilarityThreshold } };
    },
    DOB_MISMATCH: () => {
      const printed = value('printedDateOfBirth');
      const mrz = value('dateOfBirth');
      if (printed === null || mrz === null || printed === mrz) return null;
      return { outcome: 'REVIEW', reason: 'Printed date of birth does not match machine-readable date of birth',
        inputs: { match: false, printedConfidence: conf('printedDateOfBirth'), mrzConfidence: conf('dateOfBirth') } };
    },
    LOW_FACE_MATCH: () => {
      const s = input.faceScore;
      if (s === null || s >= config.faceReviewBelow) return null;
      // Below the reject band VERY_LOW_FACE_MATCH owns the score; if that rule is disabled,
      // still send it to REVIEW so a very low score can never auto-approve.
      if (s < config.faceRejectBelow && config.enabled.VERY_LOW_FACE_MATCH) return null;
      return { outcome: 'REVIEW', reason: 'Selfie face match score is below the review threshold',
        inputs: { faceScore: round(s), reviewBelow: config.faceReviewBelow, rejectBelow: config.faceRejectBelow } };
    },
    VERY_LOW_FACE_MATCH: () => {
      const s = input.faceScore;
      if (s === null || s >= config.faceRejectBelow) return null;
      return { outcome: 'REJECT', reason: 'Selfie face match score is below the reject threshold',
        inputs: { faceScore: round(s), rejectBelow: config.faceRejectBelow } };
    },
    WATCHLIST_HIT: () => input.watchlistMatch === null ? null
      : { outcome: 'REVIEW', reason: 'Possible watchlist match; requires manual screening',
          inputs: { entryId: input.watchlistMatch.entryId, similarity: round(input.watchlistMatch.similarity),
            threshold: config.watchlistSimilarityThreshold } },
    DUPLICATE_APPLICANT: () => input.duplicateOfApplicationId === null ? null
      : { outcome: 'REVIEW', reason: 'Same document already used in another application',
          inputs: { duplicateOfApplicationId: input.duplicateOfApplicationId } },
  };

  const firedRules: RuleResult[] = [];
  for (const ruleId of ALL_RULE_IDS) {
    if (!config.enabled[ruleId]) continue;
    const d = checks[ruleId]();
    if (d) firedRules.push({ ruleId, ...d });
  }
  const outcome = firedRules.reduce<Outcome>(
    (acc, r) => (SEVERITY[r.outcome] > SEVERITY[acc] ? r.outcome : acc), 'APPROVE');
  return { outcome, firedRules, configVersion: config.version };
}
