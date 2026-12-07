import { describe, it, expect, beforeEach } from 'vitest';
import type { DatabaseSync } from 'node:sqlite';
import type { FieldName, ReadField, RuleId, RulesConfig, RulesInput } from '@ntupeak/shared';
import { ALL_RULE_IDS } from '@ntupeak/shared';
import { openDb, migrate } from '../src/db.js';
import { listEvents } from '../src/audit.js';
import { DEFAULT_RULES_CONFIG } from '../src/rules/defaultConfig.js';
import { evaluate } from '../src/rules/engine.js';
import { getActiveConfig, saveConfig } from '../src/rules/configStore.js';

const TODAY = new Date(Date.UTC(2026, 11, 7));
const NAME = 'SOK DARA';
const DOB = '1995-03-14';

const f = (value: string | null, confidence = 0.95, checkDigitValid: boolean | null = true, source: 'MRZ' | 'VIZ' = 'MRZ'): ReadField =>
  ({ value, confidence, checkDigitValid, source });

function cleanInput(): RulesInput {
  return {
    documentType: 'ID_CARD',
    merged: {
      fullName: f(NAME, 0.95, null),
      dateOfBirth: f(DOB),
      documentNumber: f('012345678'),
      expiryDate: f('2030-01-01'),
      sex: f('M', 0.95, null),
      nationality: f('KHM', 0.95, null),
      printedName: f(NAME, 0.9, null, 'VIZ'),
      printedDateOfBirth: f(DOB, 0.9, null, 'VIZ'),
    },
    ocrUnreadable: false,
    hasDocumentImages: true,
    hasSelfie: true,
    faceScore: 0.95,
    watchlistMatch: null,
    duplicateOfApplicationId: null,
  };
}

const cfg = (over: Partial<RulesConfig> = {}): RulesConfig => ({ ...DEFAULT_RULES_CONFIG, ...over });
const setField = (i: RulesInput, name: FieldName, r: ReadField | undefined) => {
  if (r === undefined) delete i.merged[name]; else i.merged[name] = r;
  return i;
};
const fired = (i: RulesInput, c: RulesConfig = cfg()) => evaluate(i, c, TODAY);
const rule = (i: RulesInput, id: RuleId, c?: RulesConfig) => fired(i, c).firedRules.find((r) => r.ruleId === id);

describe('default config', () => {
  it('has the documented defaults', () => {
    expect(DEFAULT_RULES_CONFIG.version).toBe(1);
    expect(ALL_RULE_IDS.every((id) => DEFAULT_RULES_CONFIG.enabled[id] === true)).toBe(true);
    expect(DEFAULT_RULES_CONFIG).toMatchObject({
      minAge: 18, ocrConfidenceThreshold: 0.8, nameSimilarityThreshold: 0.9,
      faceReviewBelow: 0.85, faceRejectBelow: 0.5, watchlistSimilarityThreshold: 0.9,
    });
  });
});

describe('rules engine', () => {
  it('clean input approves with no fired rules', () => {
    expect(fired(cleanInput())).toEqual({ outcome: 'APPROVE', firedRules: [], configVersion: 1 });
  });

  it('MISSING_DOCUMENT rejects when document images missing', () => {
    const i = cleanInput(); i.hasDocumentImages = false;
    expect(rule(i, 'MISSING_DOCUMENT')?.outcome).toBe('REJECT');
    expect(fired(i).outcome).toBe('REJECT');
  });

  it('MISSING_DOCUMENT rejects when selfie missing', () => {
    const i = cleanInput(); i.hasSelfie = false;
    expect(rule(i, 'MISSING_DOCUMENT')?.outcome).toBe('REJECT');
  });

  it('UNDER_AGE rejects a trusted under-age DOB', () => {
    const i = setField(cleanInput(), 'dateOfBirth', f('2010-01-01'));
    setField(i, 'printedDateOfBirth', f('2010-01-01', 0.9, null, 'VIZ'));
    const r = rule(i, 'UNDER_AGE');
    expect(r?.outcome).toBe('REJECT');
    expect(r?.inputs).toMatchObject({ age: 16, minAge: 18, trusted: true });
    expect(fired(i).outcome).toBe('REJECT');
  });

  it('UNDER_AGE boundary: 18th birthday today does not fire, day before does', () => {
    const i = setField(cleanInput(), 'dateOfBirth', f('2008-12-07'));
    setField(i, 'printedDateOfBirth', undefined);
    expect(rule(i, 'UNDER_AGE')).toBeUndefined();
    setField(i, 'dateOfBirth', f('2008-12-08'));
    expect(rule(i, 'UNDER_AGE')?.outcome).toBe('REJECT');
  });

  it('untrusted DOB under-age gives REVIEW not REJECT', () => {
    const i = setField(cleanInput(), 'dateOfBirth', f('2010-01-01', 0.5));
    setField(i, 'printedDateOfBirth', undefined);
    const r = rule(i, 'UNDER_AGE');
    expect(r?.outcome).toBe('REVIEW');
    expect(r?.reason).toContain('could not verify dateOfBirth');
    expect(fired(i).outcome).toBe('REVIEW');
  });

  it('DOB with failed check digit is untrusted for UNDER_AGE', () => {
    const i = setField(cleanInput(), 'dateOfBirth', f('2010-01-01', 0.99, false));
    setField(i, 'printedDateOfBirth', undefined);
    expect(rule(i, 'UNDER_AGE')?.outcome).toBe('REVIEW');
    expect(fired(i).outcome).toBe('REVIEW');
  });

  it('DOC_EXPIRED rejects a trusted past expiry', () => {
    const i = setField(cleanInput(), 'expiryDate', f('2026-12-06'));
    expect(rule(i, 'DOC_EXPIRED')?.outcome).toBe('REJECT');
    expect(fired(i).outcome).toBe('REJECT');
  });

  it('DOC_EXPIRED does not fire on the expiry day itself', () => {
    const i = setField(cleanInput(), 'expiryDate', f('2026-12-07'));
    expect(rule(i, 'DOC_EXPIRED')).toBeUndefined();
  });

  it('untrusted expiry gives REVIEW not REJECT', () => {
    const i = setField(cleanInput(), 'expiryDate', f('2020-01-01', 0.4));
    const r = rule(i, 'DOC_EXPIRED');
    expect(r?.outcome).toBe('REVIEW');
    expect(r?.reason).toContain('could not verify expiryDate');
    expect(fired(i).outcome).toBe('REVIEW');
  });

  it('unparseable DOB or expiry gives REVIEW, never silent APPROVE', () => {
    const i = setField(cleanInput(), 'dateOfBirth', f('1995-3-14', 0.99, true));
    setField(i, 'printedDateOfBirth', undefined);
    setField(i, 'expiryDate', f('30/01/2030', 0.99, true));
    const d = fired(i);
    expect(d.outcome).toBe('REVIEW');
    expect(d.firedRules.find((r) => r.ruleId === 'UNDER_AGE')?.reason).toContain('could not verify dateOfBirth');
    expect(d.firedRules.find((r) => r.ruleId === 'DOC_EXPIRED')?.reason).toContain('could not verify expiryDate');
  });

  it('OCR_UNREADABLE fires REVIEW', () => {
    const i = cleanInput(); i.ocrUnreadable = true;
    expect(rule(i, 'OCR_UNREADABLE')?.outcome).toBe('REVIEW');
    expect(fired(i).outcome).toBe('REVIEW');
  });

  it('ocrUnreadable application is never auto-rejected for date rules', () => {
    const i = cleanInput(); i.ocrUnreadable = true;
    setField(i, 'dateOfBirth', f('2015-01-01', 0.99, true));
    setField(i, 'expiryDate', f('2020-01-01', 0.99, true));
    setField(i, 'printedDateOfBirth', undefined);
    const d = fired(i);
    expect(d.outcome).toBe('REVIEW');
    expect(d.firedRules.find((r) => r.ruleId === 'UNDER_AGE')?.outcome).toBe('REVIEW');
    expect(d.firedRules.find((r) => r.ruleId === 'DOC_EXPIRED')?.outcome).toBe('REVIEW');
  });

  it('LOW_OCR_CONFIDENCE fires REVIEW listing fields and confidences', () => {
    const i = setField(cleanInput(), 'documentNumber', f('012345678', 0.6));
    setField(i, 'expiryDate', undefined);
    const r = rule(i, 'LOW_OCR_CONFIDENCE');
    expect(r?.outcome).toBe('REVIEW');
    expect(r?.inputs).toMatchObject({
      fields: 'documentNumber,expiryDate', threshold: 0.8,
      'documentNumber.confidence': 0.6, 'expiryDate.confidence': null,
    });
  });

  it('MRZ_CHECK_FAILED fires REVIEW when any merged field has a bad check digit', () => {
    const i = setField(cleanInput(), 'documentNumber', f('012345678', 0.99, false));
    const r = rule(i, 'MRZ_CHECK_FAILED');
    expect(r?.outcome).toBe('REVIEW');
    expect(r?.inputs).toMatchObject({ fields: 'documentNumber' });
  });

  it('NAME_MISMATCH fires REVIEW for SOK DARA vs SOK DARO (0.875)', () => {
    const i = setField(cleanInput(), 'printedName', f('SOK DARO', 0.9, null, 'VIZ'));
    const r = rule(i, 'NAME_MISMATCH');
    expect(r?.outcome).toBe('REVIEW');
    expect(r?.inputs).toMatchObject({ similarity: 0.875, threshold: 0.9 });
  });

  it('NAME_MISMATCH does not fire when printed name normalizes to empty (Khmer-only)', () => {
    const i = setField(cleanInput(), 'printedName', f('សុខ ដារា', 0.9, null, 'VIZ'));
    expect(rule(i, 'NAME_MISMATCH')).toBeUndefined();
    const j = setField(cleanInput(), 'fullName', f('<<<', 0.95, null));
    setField(j, 'printedName', f('', 0.9, null, 'VIZ'));
    expect(rule(j, 'NAME_MISMATCH')).toBeUndefined();
  });

  it('DOB_MISMATCH fires REVIEW when printed and MRZ DOB differ', () => {
    const i = setField(cleanInput(), 'printedDateOfBirth', f('1995-03-15', 0.9, null, 'VIZ'));
    expect(rule(i, 'DOB_MISMATCH')?.outcome).toBe('REVIEW');
  });

  it('VERY_LOW_FACE_MATCH rejects below faceRejectBelow', () => {
    const i = cleanInput(); i.faceScore = 0.49;
    expect(rule(i, 'VERY_LOW_FACE_MATCH')?.outcome).toBe('REJECT');
    expect(rule(i, 'LOW_FACE_MATCH')).toBeUndefined();
    expect(fired(i).outcome).toBe('REJECT');
  });

  it('LOW_FACE_MATCH reviews in [faceRejectBelow, faceReviewBelow)', () => {
    const i = cleanInput(); i.faceScore = 0.5;
    expect(rule(i, 'LOW_FACE_MATCH')?.outcome).toBe('REVIEW');
    expect(rule(i, 'VERY_LOW_FACE_MATCH')).toBeUndefined();
    i.faceScore = 0.85;
    expect(rule(i, 'LOW_FACE_MATCH')).toBeUndefined();
  });

  it('disabling VERY_LOW_FACE_MATCH does not let a very low score approve', () => {
    const i = cleanInput(); i.faceScore = 0.1;
    const c = cfg({ enabled: { ...DEFAULT_RULES_CONFIG.enabled, VERY_LOW_FACE_MATCH: false } });
    const d = fired(i, c);
    expect(d.firedRules.map((r) => r.ruleId)).toEqual(['LOW_FACE_MATCH']);
    expect(d.firedRules[0].outcome).toBe('REVIEW');
    expect(d.outcome).toBe('REVIEW');
  });

  it('null face score fires neither face rule', () => {
    const i = cleanInput(); i.faceScore = null;
    expect(rule(i, 'LOW_FACE_MATCH')).toBeUndefined();
    expect(rule(i, 'VERY_LOW_FACE_MATCH')).toBeUndefined();
  });

  it('WATCHLIST_HIT fires REVIEW, never REJECT', () => {
    const i = cleanInput(); i.watchlistMatch = { entryId: 1, similarity: 1 };
    const r = rule(i, 'WATCHLIST_HIT');
    expect(r?.outcome).toBe('REVIEW');
    expect(r?.inputs).toMatchObject({ entryId: 1, similarity: 1 });
    expect(fired(i).outcome).toBe('REVIEW');
  });

  it('DUPLICATE_APPLICANT fires REVIEW', () => {
    const i = cleanInput(); i.duplicateOfApplicationId = 'app-0001';
    expect(rule(i, 'DUPLICATE_APPLICANT')?.outcome).toBe('REVIEW');
  });

  it('most severe wins', () => {
    const i = cleanInput(); i.watchlistMatch = { entryId: 1, similarity: 0.95 }; i.hasSelfie = false;
    const d = fired(i);
    expect(d.outcome).toBe('REJECT');
    expect(d.firedRules.map((r) => r.ruleId)).toEqual(expect.arrayContaining(['WATCHLIST_HIT', 'MISSING_DOCUMENT']));
  });

  it('firedRules are ordered by ALL_RULE_IDS', () => {
    const i = cleanInput();
    i.duplicateOfApplicationId = 'x'; i.faceScore = 0.6; i.ocrUnreadable = true; i.hasSelfie = false;
    setField(i, 'expiryDate', f('2020-01-01'));
    const ids = fired(i).firedRules.map((r) => r.ruleId);
    expect(ids).toEqual([...ids].sort((a, b) => ALL_RULE_IDS.indexOf(a) - ALL_RULE_IDS.indexOf(b)));
    expect(ids.length).toBeGreaterThanOrEqual(5);
  });

  it('disabled rule does not fire', () => {
    const i = cleanInput(); i.duplicateOfApplicationId = 'app-0001';
    const c = cfg({ enabled: { ...DEFAULT_RULES_CONFIG.enabled, DUPLICATE_APPLICANT: false } });
    expect(fired(i).outcome).toBe('REVIEW');
    expect(fired(i, c)).toEqual({ outcome: 'APPROVE', firedRules: [], configVersion: 1 });
  });

  it('thresholds come from config', () => {
    const i = cleanInput(); i.faceScore = 0.9;
    expect(rule(i, 'LOW_FACE_MATCH', cfg({ faceReviewBelow: 0.95 }))?.outcome).toBe('REVIEW');
    expect(rule(cleanInput(), 'UNDER_AGE', cfg({ minAge: 40 }))?.outcome).toBe('REJECT');
  });

  it('inputs contain no personal values', () => {
    const i = setField(cleanInput(), 'dateOfBirth', f('2010-01-01', 0.5));
    setField(i, 'printedName', f('SOK DARO', 0.9, null, 'VIZ'));
    setField(i, 'printedDateOfBirth', f('2010-01-02', 0.9, null, 'VIZ'));
    setField(i, 'documentNumber', f('012345678', 0.5, false));
    setField(i, 'expiryDate', f('2020-01-01', 0.5));
    i.watchlistMatch = { entryId: 1, similarity: 0.9 };
    i.faceScore = 0.6;
    const d = fired(i);
    expect(d.firedRules.length).toBeGreaterThanOrEqual(8);
    const s = JSON.stringify(d.firedRules);
    for (const v of ['SOK', 'DARO', '2010-01-01', '2010-01-02', '2020-01-01', '012345678']) expect(s).not.toContain(v);
    for (const r of d.firedRules) {
      for (const v of Object.values(r.inputs)) {
        if (typeof v === 'string') expect(v).toMatch(/^[A-Za-z,.]*$/); // field names only
      }
    }
  });

  it('decision records config version', () => {
    expect(fired(cleanInput(), cfg({ version: 7 })).configVersion).toBe(7);
  });

  it('evaluate does not mutate its input', () => {
    const i = cleanInput(); i.faceScore = 0.1;
    const snapshot = JSON.stringify(i);
    fired(i);
    expect(JSON.stringify(i)).toBe(snapshot);
  });
});

describe('config store', () => {
  let db: DatabaseSync;
  beforeEach(() => { db = openDb(':memory:'); migrate(db); });

  it('getActiveConfig inserts and returns default when none', () => {
    expect(getActiveConfig(db)).toEqual(DEFAULT_RULES_CONFIG);
    expect(getActiveConfig(db)).toEqual(DEFAULT_RULES_CONFIG);
    expect((db.prepare('SELECT COUNT(*) AS n FROM rules_configs').get() as { n: number }).n).toBe(1);
  });

  it('saveConfig bumps version and audits change', () => {
    const { version: _v, ...base } = getActiveConfig(db);
    const next = { ...base, faceReviewBelow: 0.8, enabled: { ...base.enabled, DUPLICATE_APPLICANT: false } };
    const saved = saveConfig(db, next, 'admin1');
    expect(saved.version).toBe(2);
    expect(saved.faceReviewBelow).toBe(0.8);
    expect(getActiveConfig(db)).toEqual(saved);
    const evs = listEvents(db).filter((e) => e.type === 'RULES_CONFIG_CHANGED');
    expect(evs).toHaveLength(1);
    expect(evs[0].actor).toBe('staff:admin1');
    expect(evs[0].applicationId).toBeNull();
    expect(evs[0].payload).toEqual({
      fromVersion: 1, toVersion: 2,
      changes: { faceReviewBelow: [0.85, 0.8], 'enabled.DUPLICATE_APPLICANT': [true, false] },
    });
    expect(saveConfig(db, next, 'admin1').version).toBe(3);
  });

  it('saveConfig rejects invalid thresholds', () => {
    const { version: _v, ...base } = getActiveConfig(db);
    expect(() => saveConfig(db, { ...base, ocrConfidenceThreshold: 1.5 }, 'a')).toThrow();
    expect(() => saveConfig(db, { ...base, faceRejectBelow: 0.9, faceReviewBelow: 0.8 }, 'a')).toThrow();
    expect(() => saveConfig(db, { ...base, minAge: -1 }, 'a')).toThrow();
    expect(getActiveConfig(db).version).toBe(1);
  });
});
