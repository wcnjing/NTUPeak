import { describe, it, expect, beforeEach } from 'vitest';
import type { DatabaseSync } from 'node:sqlite';
import type { DocumentType, FieldMap, QualityMetrics, ReadField } from '@ntupeak/shared';
import { openDb, migrate } from '../src/db.js';
import { listEvents, verifyChain } from '../src/audit.js';
import { ConflictError, NotFoundError } from '../src/errors.js';
import { saveConfig, getActiveConfig } from '../src/rules/configStore.js';
import {
  requiredSides, recordScan, confirmSide, buildRulesInput, submit, rescanReasonFor, type ServiceDeps,
} from '../src/applications/service.js';
import { mockFaceScore } from '../src/faceMatch.js';

// ---- fixtures ----

const mrz = (value: string | null, confidence = 0.95, checkDigitValid: boolean | null = true): ReadField =>
  ({ value, confidence: value === null ? 0 : confidence, checkDigitValid, source: 'MRZ' });
const viz = (value: string | null, confidence = 0.95): ReadField =>
  ({ value, confidence: value === null ? 0 : confidence, checkDigitValid: null, source: 'VIZ' });

const goodFront = (): FieldMap => ({ printedName: viz('SOK DARA'), printedDateOfBirth: viz('1990-01-01') });
const goodBack = (docNo = 'UT1000001'): FieldMap => ({
  fullName: mrz('SOK DARA', 0.95, null), dateOfBirth: mrz('1990-01-01'), documentNumber: mrz(docNo),
  expiryDate: mrz('2030-01-01'), sex: mrz('M', 0.95, null), nationality: mrz('KHM', 0.95, null),
});
const noMrz = (): FieldMap => ({
  fullName: mrz(null), dateOfBirth: mrz(null), documentNumber: mrz(null), expiryDate: mrz(null),
  sex: mrz(null), nationality: mrz(null),
});
const quality: QualityMetrics = { luminance: 0.5, glareRatio: 0.01, blurVariance: 250, cardInFrame: true };
const img = (n = 1) => ({ bytes: new Uint8Array([0xff, 0xd8, n]), mime: 'image/jpeg' });

/** Fake OCR: returns queued FieldMaps in order. */
function fakeOcr(queue: FieldMap[]): ServiceDeps['ocr'] {
  return async () => {
    const fields = queue.shift();
    if (!fields) throw new Error('fake OCR queue empty');
    return { fields, rawText: 'RAW SOK DARA UT1000001' };
  };
}
const TODAY = new Date('2026-12-08T00:00:00Z');
const deps = (queue: FieldMap[]): ServiceDeps => ({ ocr: fakeOcr(queue), today: TODAY });

let db: DatabaseSync;
let seq = 0;
function createApp(documentType: DocumentType | null = 'ID_CARD', status = 'DRAFT'): string {
  const id = `app${++seq}`;
  db.prepare('INSERT INTO applications (id, reference, token, status, document_type, created_at) VALUES (?,?,?,?,?,?)')
    .run(id, `PB-${seq}`, 't', status, documentType, '2026-12-08T00:00:00Z');
  return id;
}
function completeSteps(id: string): void {
  db.prepare('UPDATE applications SET consent_at = ?, address = ?, occupation = ?, purpose = ? WHERE id = ?')
    .run('2026-12-08T00:00:00Z', '1 Street', 'EMPLOYEE', 'SAVINGS', id);
  db.prepare("INSERT INTO images (id, application_id, kind, side, mime, bytes, sha256, created_at) VALUES (?,?,'SELFIE',NULL,'image/jpeg',?,?,?)")
    .run(`selfie-${id}`, id, new Uint8Array([1]), 'x', '2026-12-08T00:00:00Z');
}
async function scanAndConfirmIdCard(id: string, back: FieldMap = goodBack()): Promise<void> {
  const d = deps([goodFront(), back]);
  await recordScan(db, d, id, 'front', img(), quality);
  await recordScan(db, d, id, 'back', img(2), quality);
  confirmSide(db, id, 'front');
  confirmSide(db, id, 'back');
}
const setFaceBand = (band: string) =>
  db.prepare("INSERT OR REPLACE INTO demo_state (key, value) VALUES ('faceBand', ?)").run(band);

beforeEach(() => {
  db = openDb(':memory:');
  migrate(db);
});

describe('requiredSides', () => {
  it('ID card needs front and back; passport needs page', () => {
    expect(requiredSides('ID_CARD')).toEqual(['front', 'back']);
    expect(requiredSides('PASSPORT')).toEqual(['page']);
  });
});

describe('recordScan', () => {
  it('third failed attempt hands off and marks ocrUnreadable', async () => {
    const id = createApp();
    const d = deps([noMrz(), noMrz(), noMrz()]);
    const r1 = await recordScan(db, d, id, 'back', img(1), quality);
    expect(r1).toMatchObject({ attemptNo: 1, attemptsLeft: 2, sideStatus: 'NEEDS_RESCAN' });
    const r2 = await recordScan(db, d, id, 'back', img(2), quality);
    expect(r2).toMatchObject({ attemptNo: 2, attemptsLeft: 1, sideStatus: 'NEEDS_RESCAN' });
    const r3 = await recordScan(db, d, id, 'back', img(3), quality);
    expect(r3).toMatchObject({ attemptNo: 3, attemptsLeft: 0, sideStatus: 'HANDED_OFF', rescanReason: 'MRZ_NOT_FOUND' });
    expect(r3.lowConfidence).toEqual(['fullName', 'dateOfBirth', 'documentNumber', 'expiryDate']);
    const row = db.prepare('SELECT ocr_unreadable FROM applications WHERE id = ?').get(id) as { ocr_unreadable: number };
    expect(row.ocr_unreadable).toBe(1);
    const types = listEvents(db, id).map((e) => e.type);
    expect(types).toEqual(['SCAN_ATTEMPT', 'SCAN_ATTEMPT', 'SCAN_ATTEMPT', 'OCR_HANDED_OFF']);
    // a handed-off side can be confirmed
    confirmSide(db, id, 'back');
    expect(listEvents(db, id).at(-1)?.type).toBe('SCAN_CONFIRMED');
  });

  it('fourth attempt on same side is a conflict', async () => {
    const id = createApp();
    const d = deps([noMrz(), noMrz(), noMrz(), goodBack()]);
    for (let i = 0; i < 3; i++) await recordScan(db, d, id, 'back', img(i), quality);
    await expect(recordScan(db, d, id, 'back', img(4), quality)).rejects.toBeInstanceOf(ConflictError);
    const n = db.prepare('SELECT COUNT(*) AS n FROM scan_attempts WHERE application_id = ?').get(id) as { n: number };
    expect(n.n).toBe(3);
  });

  it('other conflicts: not DRAFT, wrong side for document type, no document type; unknown app is not found', async () => {
    const submitted = createApp('ID_CARD', 'SUBMITTED');
    await expect(recordScan(db, deps([goodFront()]), submitted, 'front', img(), quality)).rejects.toBeInstanceOf(ConflictError);
    const passport = createApp('PASSPORT');
    await expect(recordScan(db, deps([goodFront()]), passport, 'front', img(), quality)).rejects.toBeInstanceOf(ConflictError);
    const noType = createApp(null);
    await expect(recordScan(db, deps([goodFront()]), noType, 'page', img(), quality)).rejects.toBeInstanceOf(ConflictError);
    await expect(recordScan(db, deps([goodFront()]), 'nope', 'front', img(), quality)).rejects.toBeInstanceOf(NotFoundError);
    expect(() => confirmSide(db, 'nope', 'front')).toThrow(NotFoundError);
    await expect(submit(db, deps([]), 'nope')).rejects.toBeInstanceOf(NotFoundError);
  });

  it('rescan keeps best value per field', async () => {
    const id = createApp();
    const first: FieldMap = { ...goodBack(), documentNumber: mrz('UT1000001', 0.95, false), expiryDate: mrz(null) };
    const second: FieldMap = { ...goodBack(), documentNumber: mrz('UT1000001', 0.9, true), fullName: mrz(null) };
    const d = deps([first, second]);
    const r1 = await recordScan(db, d, id, 'back', img(1), quality);
    expect(r1.sideStatus).toBe('NEEDS_RESCAN');
    expect(r1.lowConfidence).toEqual(['documentNumber', 'expiryDate']);
    const r2 = await recordScan(db, d, id, 'back', img(2), quality);
    expect(r2.sideStatus).toBe('OK');
    expect(r2.lowConfidence).toEqual([]);
    expect(r2.merged.fullName?.value).toBe('SOK DARA'); // null in attempt 2 does not beat attempt 1
    expect(r2.merged.documentNumber).toEqual(mrz('UT1000001', 0.9, true)); // valid check digit wins
    expect(r2.merged.expiryDate?.value).toBe('2030-01-01');
  });

  it('front side only requires printed name and date of birth', async () => {
    const id = createApp();
    const r = await recordScan(db, deps([goodFront()]), id, 'front', img(), quality);
    expect(r).toMatchObject({ sideStatus: 'OK', lowConfidence: [], rescanReason: null });
    const low = await recordScan(db, deps([{ printedName: viz('SOK DARA', 0.5), printedDateOfBirth: viz('1990-01-01') }]),
      createApp(), 'front', img(), quality);
    expect(low).toMatchObject({ sideStatus: 'NEEDS_RESCAN', lowConfidence: ['printedName'], rescanReason: 'LOW_CONFIDENCE' });
  });

  it('cannot scan a side again once confirmed', async () => {
    const id = createApp();
    const d = deps([goodFront(), goodFront()]);
    await recordScan(db, d, id, 'front', img(), quality);
    confirmSide(db, id, 'front');
    await expect(recordScan(db, d, id, 'front', img(), quality)).rejects.toBeInstanceOf(ConflictError);
  });

  it('audit payloads for scan contain no field values', async () => {
    const id = createApp();
    await recordScan(db, deps([goodFront()]), id, 'front', img(1), quality);
    await recordScan(db, deps([{ ...goodBack(), expiryDate: mrz(null) }, goodBack(), goodBack()]), id, 'back', img(2), quality);
    const pp = createApp('PASSPORT');
    const d = deps([noMrz(), noMrz(), { ...goodBack(), documentNumber: mrz('UT1000001', 0.5) }]);
    for (let i = 0; i < 3; i++) await recordScan(db, d, pp, 'page', img(i + 3), quality);
    const events = listEvents(db);
    expect(events.length).toBeGreaterThan(0);
    const json = JSON.stringify(events.map((e) => e.payload));
    expect(json).not.toContain('UT1000001');
    expect(json).not.toContain('SOK DARA');
    expect(json).not.toContain('1990-01-01');
    const attempt = events.find((e) => e.type === 'SCAN_ATTEMPT')!;
    expect(Object.keys(attempt.payload).sort()).toEqual(['attemptNo', 'confidences', 'imageSha256', 'quality', 'side']);
    expect(attempt.actor).toBe(`customer:${id}`);
    expect(attempt.payload.imageSha256).toMatch(/^[0-9a-f]{64}$/);
    expect(attempt.payload.confidences).toEqual({ printedName: 0.95, printedDateOfBirth: 0.95 });
    expect(verifyChain(db).ok).toBe(true);
  });
});

describe('rescanReasonFor', () => {
  it('rescan reason: no MRZ found', async () => {
    const r = await recordScan(db, deps([noMrz()]), createApp('PASSPORT'), 'page', img(), quality);
    expect(r).toMatchObject({ sideStatus: 'NEEDS_RESCAN', rescanReason: 'MRZ_NOT_FOUND' });
    expect(rescanReasonFor('back', {}, ['fullName'])).toBe('MRZ_NOT_FOUND');
  });

  it('rescan reason: bad check digit', async () => {
    const r = await recordScan(db, deps([{ ...goodBack(), dateOfBirth: mrz('1990-01-01', 0.95, false) }]),
      createApp(), 'back', img(), quality);
    expect(r).toMatchObject({ sideStatus: 'NEEDS_RESCAN', lowConfidence: ['dateOfBirth'], rescanReason: 'CHECK_DIGIT_FAILED' });
  });

  it('low confidence MRZ read gives LOW_CONFIDENCE; front always LOW_CONFIDENCE', () => {
    const merged: FieldMap = { ...goodBack(), expiryDate: mrz('2030-01-01', 0.4) };
    expect(rescanReasonFor('page', merged, ['expiryDate'])).toBe('LOW_CONFIDENCE');
    expect(rescanReasonFor('front', {}, ['printedName'])).toBe('LOW_CONFIDENCE');
  });

  it('no MRZ-sourced required fields does not mean MRZ_NOT_FOUND', () => {
    const allViz: FieldMap = {
      fullName: viz('SOK DARA', 0.5), dateOfBirth: viz('1990-01-01'), documentNumber: viz('UT1000001'), expiryDate: viz('2030-01-01'),
    };
    expect(rescanReasonFor('page', allViz, ['fullName'])).toBe('LOW_CONFIDENCE');
  });

  it('ok side has null rescan reason', async () => {
    const r = await recordScan(db, deps([goodBack()]), createApp(), 'back', img(), quality);
    expect(r).toMatchObject({ sideStatus: 'OK', rescanReason: null, attemptNo: 1, attemptsLeft: 2 });
    expect(rescanReasonFor('back', goodBack(), [])).toBeNull();
  });
});

describe('confirmSide', () => {
  it('needs-rescan or unscanned side cannot be confirmed', async () => {
    const id = createApp();
    expect(() => confirmSide(db, id, 'front')).toThrow(ConflictError);
    await recordScan(db, deps([noMrz()]), id, 'back', img(), quality);
    expect(() => confirmSide(db, id, 'back')).toThrow(ConflictError);
    expect(() => confirmSide(db, id, 'page')).toThrow(ConflictError);
  });
});

describe('mockFaceScore', () => {
  it('maps bands to ranges, defaults to good', () => {
    for (const [band, lo, hi] of [['good', 0.9, 0.99], ['low', 0.6, 0.8], ['veryLow', 0.2, 0.45]] as const) {
      for (const r of [0, 0.5, 0.999]) {
        setFaceBand(band);
        const s = mockFaceScore(db, () => r);
        expect(s).toBeGreaterThanOrEqual(lo);
        expect(s).toBeLessThanOrEqual(hi);
      }
    }
    const s = mockFaceScore(db);
    expect(s).toBeGreaterThanOrEqual(0.9);
    expect(s).toBeLessThanOrEqual(0.99);
  });
});

describe('submit', () => {
  it('submit without confirmed sides lists missing steps', async () => {
    const id = createApp();
    await recordScan(db, deps([goodFront()]), id, 'front', img(), quality);
    confirmSide(db, id, 'front');
    const err = await submit(db, deps([]), id).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ConflictError);
    expect((err as ConflictError).missing).toEqual(['consent', 'scan:back', 'selfie', 'details']);
    const row = db.prepare('SELECT status FROM applications WHERE id = ?').get(id) as { status: string };
    expect(row.status).toBe('DRAFT');

    const noType = createApp(null);
    const err2 = await submit(db, deps([]), noType).catch((e: unknown) => e);
    expect((err2 as ConflictError).missing).toEqual(['consent', 'documentType', 'selfie', 'details']);
  });

  it('clean application submits APPROVED', async () => {
    const id = createApp();
    await scanAndConfirmIdCard(id);
    completeSteps(id);
    const res = await submit(db, deps([]), id);
    expect(res.status).toBe('APPROVED');
    expect(res.decision.outcome).toBe('APPROVE');
    expect(res.decision.firedRules).toEqual([]);
    const row = db.prepare('SELECT status, decision, face_score, submitted_at FROM applications WHERE id = ?').get(id) as
      { status: string; decision: string; face_score: number; submitted_at: string | null };
    expect(row.status).toBe('APPROVED');
    expect(JSON.parse(row.decision)).toEqual(res.decision);
    expect(row.face_score).toBeGreaterThanOrEqual(0.9);
    expect(row.submitted_at).not.toBeNull();
    const events = listEvents(db, id);
    expect(events.map((e) => e.type).slice(-2)).toEqual(['SUBMITTED', 'RULES_EVALUATED']);
    expect(events.at(-1)!.payload).toEqual({ outcome: 'APPROVE', configVersion: getActiveConfig(db).version, firedRuleIds: [] });
    expect(verifyChain(db).ok).toBe(true);
    // cannot submit twice
    await expect(submit(db, deps([]), id)).rejects.toBeInstanceOf(ConflictError);
  });

  it('demo face band applies to next submission only', async () => {
    setFaceBand('veryLow');
    const a = createApp();
    await scanAndConfirmIdCard(a, goodBack('UT1000001'));
    completeSteps(a);
    const ra = await submit(db, deps([]), a);
    expect(ra.status).toBe('REJECTED');
    expect(ra.decision.firedRules.map((r) => r.ruleId)).toEqual(['VERY_LOW_FACE_MATCH']);

    const b = createApp();
    await scanAndConfirmIdCard(b, goodBack('UT1000002'));
    completeSteps(b);
    const rb = await submit(db, deps([]), b);
    expect(rb.status).toBe('APPROVED');
    const left = db.prepare("SELECT value FROM demo_state WHERE key = 'faceBand'").get();
    expect(left).toBeUndefined();
  });

  it('failed submit leaves application DRAFT and keeps the demo face band', async () => {
    setFaceBand('low');
    const id = createApp();
    await scanAndConfirmIdCard(id);
    completeSteps(id);
    const eventsBefore = listEvents(db, id).length;
    // corrupt the active rules config so getActiveConfig throws mid-submit
    db.prepare("INSERT INTO rules_configs (version, json, created_at, created_by) VALUES (999, 'not json', 'x', 'test')").run();
    await expect(submit(db, deps([]), id)).rejects.toThrow();
    const row = db.prepare('SELECT status, face_score, decision, submitted_at FROM applications WHERE id = ?').get(id) as
      { status: string; face_score: number | null; decision: string | null; submitted_at: string | null };
    expect(row).toEqual({ status: 'DRAFT', face_score: null, decision: null, submitted_at: null });
    expect(db.prepare("SELECT value FROM demo_state WHERE key = 'faceBand'").get()).toEqual({ value: 'low' });
    expect(listEvents(db, id).length).toBe(eventsBefore);
    // retry succeeds once the config is fixed, and still uses the band
    db.prepare('DELETE FROM rules_configs WHERE version = 999').run();
    const r = await submit(db, deps([]), id);
    expect(r.status).toBe('IN_REVIEW');
    expect(r.decision.firedRules.map((x) => x.ruleId)).toEqual(['LOW_FACE_MATCH']);
  });

  it('low face band routes to review', async () => {
    setFaceBand('low');
    const a = createApp();
    await scanAndConfirmIdCard(a);
    completeSteps(a);
    const r = await submit(db, deps([]), a);
    expect(r.status).toBe('IN_REVIEW');
    expect(r.decision.firedRules.map((x) => x.ruleId)).toEqual(['LOW_FACE_MATCH']);
  });

  it('duplicate document number routes to review', async () => {
    const first = createApp();
    await scanAndConfirmIdCard(first);
    completeSteps(first);
    expect((await submit(db, deps([]), first)).status).toBe('APPROVED');

    // a rejected or draft application with the same number does not count
    const draft = createApp();
    await recordScan(db, deps([goodBack()]), draft, 'back', img(), quality);

    const second = createApp();
    await scanAndConfirmIdCard(second);
    completeSteps(second);
    expect(buildRulesInput(db, second).duplicateOfApplicationId).toBe(first);
    const r = await submit(db, deps([]), second);
    expect(r.status).toBe('IN_REVIEW');
    const dup = r.decision.firedRules.find((x) => x.ruleId === 'DUPLICATE_APPLICANT');
    expect(dup?.inputs.duplicateOfApplicationId).toBe(first);
  });

  it('handed-off application goes to review with OCR_UNREADABLE', async () => {
    const id = createApp('PASSPORT');
    const d = deps([noMrz(), noMrz(), noMrz()]);
    for (let i = 0; i < 3; i++) await recordScan(db, d, id, 'page', img(i), quality);
    confirmSide(db, id, 'page');
    completeSteps(id);
    const r = await submit(db, deps([]), id);
    expect(r.status).toBe('IN_REVIEW');
    expect(r.decision.firedRules.map((x) => x.ruleId)).toContain('OCR_UNREADABLE');
  });

  it('buildRulesInput merges all sides and reports images, selfie, watchlist', async () => {
    db.prepare('INSERT INTO watchlist (full_name, date_of_birth, reason) VALUES (?,?,?)').run('SOK DARA', null, 'test');
    const id = createApp();
    await scanAndConfirmIdCard(id);
    let input = buildRulesInput(db, id);
    expect(input).toMatchObject({
      documentType: 'ID_CARD', ocrUnreadable: false, hasDocumentImages: true, hasSelfie: false,
      faceScore: null, duplicateOfApplicationId: null,
    });
    expect(input.merged.printedName?.value).toBe('SOK DARA');
    expect(input.merged.documentNumber?.value).toBe('UT1000001');
    expect(input.watchlistMatch?.similarity).toBe(1);
    completeSteps(id);
    input = buildRulesInput(db, id);
    expect(input.hasSelfie).toBe(true);
    // threshold comes from the active rules config
    db.prepare('UPDATE watchlist SET full_name = ?').run('SOK DARO');
    expect(buildRulesInput(db, id).watchlistMatch).toBeNull(); // 0.875 < 0.90
    saveConfig(db, { ...getActiveConfig(db), watchlistSimilarityThreshold: 0.85 }, 'adm1');
    expect(buildRulesInput(db, id).watchlistMatch?.entryId).toBe(1);
  });
});
