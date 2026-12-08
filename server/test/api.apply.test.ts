import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import type { DatabaseSync } from 'node:sqlite';
import type { Express } from 'express';
import type { FieldMap, QualityMetrics, ReadField, ScanSessionReport, Side } from '@ntupeak/shared';
import { openDb, migrate } from '../src/db.js';
import { seedWatchlist } from '../src/watchlist.js';
import { listEvents } from '../src/audit.js';
import { createApp } from '../src/app.js';
import type { ocrDocumentSide } from '../src/ocr/ocrSide.js';

// ---- fixtures ----

const mrz = (value: string | null, confidence = 0.95, checkDigitValid: boolean | null = true): ReadField =>
  ({ value, confidence: value === null ? 0 : confidence, checkDigitValid, source: 'MRZ' });
const viz = (value: string | null, confidence = 0.95): ReadField =>
  ({ value, confidence: value === null ? 0 : confidence, checkDigitValid: null, source: 'VIZ' });

const goodFront = (): FieldMap => ({ printedName: viz('SOK DARA'), printedDateOfBirth: viz('1990-01-01') });
const goodBack = (): FieldMap => ({
  fullName: mrz('SOK DARA', 0.95, null), dateOfBirth: mrz('1990-01-01'), documentNumber: mrz('UT1000001'),
  expiryDate: mrz('2030-01-01'), sex: mrz('M', 0.95, null), nationality: mrz('KHM', 0.95, null),
});
const noMrz = (): FieldMap => ({
  fullName: mrz(null), dateOfBirth: mrz(null), documentNumber: mrz(null), expiryDate: mrz(null),
  sex: mrz(null), nationality: mrz(null),
});
const quality: QualityMetrics = { luminance: 0.5, glareRatio: 0.01, blurVariance: 250, cardInFrame: true };
const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01]);

/** Fake OCR: per-side queue, falling back to the good read for that side. */
function fakeOcr(queues: Partial<Record<Side, FieldMap[]>> = {}): typeof ocrDocumentSide {
  return async (_image, _type, side) => {
    const next = queues[side]?.shift();
    const fields = next ?? (side === 'front' ? goodFront() : goodBack());
    return { fields, rawText: 'RAW' };
  };
}

const TODAY = new Date('2026-12-08T00:00:00Z');
let db: DatabaseSync;
let app: Express;

function makeApp(queues: Partial<Record<Side, FieldMap[]>> = {}): void {
  app = createApp(db, { ocr: fakeOcr(queues), today: () => TODAY });
}

beforeEach(() => {
  db = openDb(':memory:');
  migrate(db);
  makeApp();
});

interface Created { id: string; reference: string; token: string }

async function create(phone = '+85512345678'): Promise<Created> {
  const res = await request(app).post('/api/applications').send({ phone, otp: '123456' });
  expect(res.status).toBe(201);
  return res.body as Created;
}

const post = (a: Created, path: string) => request(app).post(`/api/applications/${a.id}${path}`).set('X-App-Token', a.token);

const scan = (a: Created, side: Side, bytes: Buffer = JPEG, contentType = 'image/jpeg') =>
  post(a, '/scans')
    .field('side', side)
    .field('quality', JSON.stringify(quality))
    .attach('image', bytes, { filename: 'card.jpg', contentType });

async function upToScans(a: Created): Promise<void> {
  expect((await post(a, '/consent').send({})).status).toBe(204);
  expect((await post(a, '/document-type').send({ documentType: 'ID_CARD' })).status).toBe(204);
}

async function completeAll(a: Created): Promise<void> {
  await upToScans(a);
  for (const side of ['front', 'back'] as const) {
    expect((await scan(a, side)).status).toBe(200);
    expect((await post(a, `/scans/${side}/confirm`)).status).toBe(204);
  }
  const selfie = await post(a, '/selfie').attach('image', JPEG, { filename: 'me.jpg', contentType: 'image/jpeg' });
  expect(selfie.status).toBe(204);
  const details = await request(app).put(`/api/applications/${a.id}/details`).set('X-App-Token', a.token)
    .send({ address: '12 Street 271, Phnom Penh', occupation: 'EMPLOYEE', purpose: 'SAVINGS' });
  expect(details.status).toBe(204);
}

const report = (over: Partial<ScanSessionReport> = {}): ScanSessionReport => ({
  side: 'front', action: 'SUCCESS', captureMode: 'AUTO', durationMs: 4200, detectedAfterMs: 800, framesAnalysed: 60,
  checkFailCounts: { NOT_IN_FRAME: 10, TOO_DARK: 0, TOO_BRIGHT: 0, GLARE: 3, BLUR: 2 }, timeoutReason: null,
  sessionNo: 1, cameraResolution: '1920x1080', forcedFault: null, configVersion: 1, ...over,
});

const countAttempts = (id: string) =>
  (db.prepare('SELECT COUNT(*) AS n FROM scan_attempts WHERE application_id = ?').get(id) as { n: number }).n;

// ---- tests ----

describe('customer API', () => {
  it('otp request returns the dev code', async () => {
    const res = await request(app).post('/api/otp/request').send({ phone: '+85512345678' });
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ devCode: '123456' });
  });

  it('happy path end-to-end', async () => {
    const a = await create();
    expect(a.reference).toMatch(/^PB-[A-Z0-9]{6}$/);
    expect(typeof a.token).toBe('string');
    expect(a.token.length).toBeGreaterThanOrEqual(32);
    await upToScans(a);

    const front = await scan(a, 'front');
    expect(front.status).toBe(200);
    expect(front.body).toMatchObject({ attemptNo: 1, attemptsLeft: 2, sideStatus: 'OK', lowConfidence: [], rescanReason: null });
    expect((await post(a, '/scans/front/confirm')).status).toBe(204);
    const back = await scan(a, 'back');
    expect(back.body).toMatchObject({ attemptNo: 1, sideStatus: 'OK' });
    expect(back.body.merged.fullName.value).toBe('SOK DARA');
    expect((await post(a, '/scans/back/confirm')).status).toBe(204);

    expect((await post(a, '/selfie').attach('image', JPEG, { filename: 'me.jpg', contentType: 'image/jpeg' })).status).toBe(204);
    const details = await request(app).put(`/api/applications/${a.id}/details`).set('X-App-Token', a.token)
      .send({ address: '12 Street 271, Phnom Penh', occupation: 'EMPLOYEE', purpose: 'SAVINGS' });
    expect(details.status).toBe(204);
    expect((await post(a, '/events').send({ type: 'STEP_ENTERED', step: 'review' })).status).toBe(204);

    const sub = await post(a, '/submit');
    expect(sub.status).toBe(200);
    expect(sub.body).toEqual({ status: 'APPROVED', customerMessageKey: 'status.approved' });

    const status = await request(app).get(`/api/status/${a.reference}`);
    expect(status.status).toBe(200);
    expect(status.body).toMatchObject({ status: 'APPROVED', customerMessageKey: 'status.approved' });
    expect(typeof status.body.updatedAt).toBe('string');

    const types = listEvents(db, a.id).map((e) => e.type);
    for (const t of ['APPLICATION_CREATED', 'CONSENT_GIVEN', 'DOCUMENT_TYPE_CHOSEN', 'SCAN_ATTEMPT', 'SCAN_CONFIRMED',
      'SELFIE_CAPTURED', 'DETAILS_SAVED', 'STEP_ENTERED', 'SUBMITTED', 'RULES_EVALUATED'] as const) {
      expect(types).toContain(t);
    }
    // No personal data leaks into the audit payloads.
    const payloads = JSON.stringify(listEvents(db, a.id).map((e) => e.payload));
    expect(payloads).not.toContain('+85512345678');
    expect(payloads).not.toContain('Phnom Penh');
  });

  it('wrong otp is 400', async () => {
    const res = await request(app).post('/api/applications').send({ phone: '+85512345678', otp: '000000' });
    expect(res.status).toBe(400);
    expect(typeof res.body.error).toBe('string');
    expect((await request(app).post('/api/applications').send({ phone: '012345678', otp: '123456' })).status).toBe(400);
    expect((await request(app).post('/api/otp/request').send({ phone: 'abc' })).status).toBe(400);
    expect((db.prepare('SELECT COUNT(*) AS n FROM applications').get() as { n: number }).n).toBe(0);
  });

  it('token from another application is rejected', async () => {
    const a = await create();
    const b = await create('855987654321');
    expect((await request(app).post(`/api/applications/${a.id}/consent`).set('X-App-Token', b.token).send({})).status).toBe(401);
    expect((await request(app).post(`/api/applications/${a.id}/consent`).send({})).status).toBe(401);
    expect((await request(app).get(`/api/applications/${a.id}/scanner-settings`).set('X-App-Token', b.token)).status).toBe(401);
    expect(db.prepare('SELECT consent_at FROM applications WHERE id = ?').get(a.id)).toEqual({ consent_at: null });
  });

  it('unknown application is 404', async () => {
    const a = await create();
    const res = await request(app).post('/api/applications/nope/consent').set('X-App-Token', a.token).send({});
    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: 'application not found' });
    expect((await request(app).get('/api/status/PB-ZZZZZZ')).status).toBe(404);
  });

  it('document type cannot change once a scan exists', async () => {
    const a = await create();
    await upToScans(a);
    expect((await scan(a, 'front')).status).toBe(200);
    expect((await post(a, '/document-type').send({ documentType: 'PASSPORT' })).status).toBe(409);
    expect((await post(a, '/document-type').send({ documentType: 'DRIVING_LICENCE' })).status).toBe(400);
  });

  it('details are validated against the fixed lists', async () => {
    const a = await create();
    const put = (body: object) => request(app).put(`/api/applications/${a.id}/details`).set('X-App-Token', a.token).send(body);
    expect((await put({ address: '', occupation: 'EMPLOYEE', purpose: 'SAVINGS' })).status).toBe(400);
    expect((await put({ address: 'x'.repeat(201), occupation: 'EMPLOYEE', purpose: 'SAVINGS' })).status).toBe(400);
    expect((await put({ address: 'Somewhere', occupation: 'ASTRONAUT', purpose: 'SAVINGS' })).status).toBe(400);
    expect((await put({ address: 'Somewhere', occupation: 'EMPLOYEE', purpose: 'GAMBLING' })).status).toBe(400);
    // Identity values are never writable by the client.
    expect((await put({ address: 'Somewhere', occupation: 'EMPLOYEE', purpose: 'SAVINGS', fullName: 'X' })).status).toBe(400);
    expect((await put({ address: 'Somewhere', occupation: 'EMPLOYEE', purpose: 'SAVINGS' })).status).toBe(204);
  });

  it('incomplete submit is 409 with missing steps', async () => {
    const a = await create();
    const res = await post(a, '/submit');
    expect(res.status).toBe(409);
    expect(res.body.missing).toEqual(['consent', 'documentType', 'selfie', 'details']);
    expect(typeof res.body.error).toBe('string');
  });

  it('rejects changes after submit', async () => {
    const a = await create();
    await completeAll(a);
    expect((await post(a, '/submit')).status).toBe(200);
    const attempts = countAttempts(a.id);
    const selfies = (db.prepare("SELECT COUNT(*) AS n FROM images WHERE kind = 'SELFIE'").get() as { n: number }).n;

    expect((await scan(a, 'front')).status).toBe(409);
    expect((await post(a, '/selfie').attach('image', JPEG, { filename: 'me.jpg', contentType: 'image/jpeg' })).status).toBe(409);
    const details = await request(app).put(`/api/applications/${a.id}/details`).set('X-App-Token', a.token)
      .send({ address: 'Elsewhere', occupation: 'STUDENT', purpose: 'PAYMENTS' });
    expect(details.status).toBe(409);
    expect((await post(a, '/submit')).status).toBe(409);
    expect((await post(a, '/scan-sessions').send(report())).status).toBe(409);

    expect(countAttempts(a.id)).toBe(attempts);
    expect((db.prepare("SELECT COUNT(*) AS n FROM images WHERE kind = 'SELFIE'").get() as { n: number }).n).toBe(selfies);
    expect(db.prepare('SELECT address, occupation FROM applications WHERE id = ?').get(a.id))
      .toEqual({ address: '12 Street 271, Phnom Penh', occupation: 'EMPLOYEE' });
  });

  it('rejects non-image upload without consuming attempt', async () => {
    const a = await create();
    await upToScans(a);
    const text = await scan(a, 'front', Buffer.from('hello, not an image'), 'text/plain');
    expect(text.status).toBe(415);
    // An image content type does not help when the bytes are not an image.
    const fake = await scan(a, 'front', Buffer.from('hello, not an image'), 'image/png');
    expect(fake.status).toBe(415);
    expect(countAttempts(a.id)).toBe(0);
    const ok = await scan(a, 'front');
    expect(ok.status).toBe(200);
    expect(ok.body.attemptNo).toBe(1);
  });

  it('rejects >8MB upload', async () => {
    const a = await create();
    await upToScans(a);
    const big = Buffer.alloc(8 * 1024 * 1024 + 1);
    JPEG.copy(big);
    const res = await scan(a, 'front', big);
    expect(res.status).toBe(413);
    expect(countAttempts(a.id)).toBe(0);
  });

  it('scan with bad side or quality is 400', async () => {
    const a = await create();
    await upToScans(a);
    expect((await scan(a, 'top' as Side)).status).toBe(400);
    const badQuality = await post(a, '/scans').field('side', 'front').field('quality', '{oops')
      .attach('image', JPEG, { filename: 'card.jpg', contentType: 'image/jpeg' });
    expect(badQuality.status).toBe(400);
    const noImage = await post(a, '/scans').field('side', 'front').field('quality', JSON.stringify(quality));
    expect(noImage.status).toBe(400);
    expect(countAttempts(a.id)).toBe(0);
  });

  it('status endpoint hides watchlist reason', async () => {
    seedWatchlist(db, [{ fullName: 'SOK DARA', dateOfBirth: '1990-01-01', reason: 'Mock sanctions list (test)' }]);
    const a = await create();
    await completeAll(a);
    const sub = await post(a, '/submit');
    expect(sub.body).toEqual({ status: 'IN_REVIEW', customerMessageKey: 'status.inReview' });
    const status = await request(app).get(`/api/status/${a.reference}`);
    expect(status.body).toMatchObject({ status: 'IN_REVIEW', customerMessageKey: 'status.inReview' });
    expect(Object.keys(status.body).sort()).toEqual(['customerMessageKey', 'status', 'updatedAt']);
    const text = JSON.stringify(sub.body) + JSON.stringify(status.body);
    expect(text).not.toMatch(/watchlist|sanction/i);
  });

  it('rejected status maps to a plain reason key', async () => {
    const a = await create();
    makeApp({ back: [{ ...goodBack(), dateOfBirth: mrz('2015-01-01') }] });
    await completeAll(a);
    const sub = await post(a, '/submit');
    expect(sub.body).toEqual({ status: 'REJECTED', customerMessageKey: 'status.rejected.underAge' });
  });

  it('scanner settings returned with token', async () => {
    const a = await create();
    const res = await request(app).get(`/api/applications/${a.id}/scanner-settings`).set('X-App-Token', a.token);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      config: { version: 1, timeoutSeconds: 25, timerStart: 'FIRST_DETECT', manualCaptureAfterTimeouts: 2, showTimeoutReason: true },
      forcedFault: null,
    });
  });

  it('scan session posted and device class derived from user agent', async () => {
    const a = await create();
    await upToScans(a);
    const ua = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';
    const res = await post(a, '/scan-sessions').set('User-Agent', ua).send(report());
    expect(res.status).toBe(201);
    expect(typeof res.body.id).toBe('number');
    const row = db.prepare('SELECT device_class FROM scan_sessions WHERE id = ?').get(res.body.id) as { device_class: string };
    expect(row.device_class).toBe('iOS · Safari');
  });

  it('invalid session report is 400', async () => {
    const a = await create();
    await upToScans(a);
    const bad = await post(a, '/scan-sessions').send(report({ durationMs: -5 }));
    expect(bad.status).toBe(400);
    expect(typeof bad.body.error).toBe('string');
    const reason = await post(a, '/scan-sessions').send(report({ action: 'TIMEOUT', captureMode: null, timeoutReason: 'SLEEPY' as never }));
    expect(reason.status).toBe(400);
    expect((db.prepare('SELECT COUNT(*) AS n FROM scan_sessions').get() as { n: number }).n).toBe(0);
  });

  it('scan response carries rescanReason', async () => {
    makeApp({ back: [noMrz()] });
    const a = await create();
    await upToScans(a);
    const res = await scan(a, 'back');
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ attemptNo: 1, attemptsLeft: 2, sideStatus: 'NEEDS_RESCAN', rescanReason: 'MRZ_NOT_FOUND' });
    expect((await post(a, '/scans/back/confirm')).status).toBe(409);
  });

  it('confirmed side cannot be rescanned', async () => {
    const a = await create();
    await upToScans(a);
    await scan(a, 'front');
    expect((await post(a, '/scans/front/confirm')).status).toBe(204);
    expect((await scan(a, 'front')).status).toBe(409);
    expect((await post(a, '/scans/top/confirm')).status).toBe(400);
  });

  it('malformed JSON is 400 and unknown api route is 404, without stack traces', async () => {
    const res = await request(app).post('/api/applications').set('Content-Type', 'application/json').send('{"phone":');
    expect(res.status).toBe(400);
    expect(JSON.stringify(res.body)).not.toMatch(/at .*\.(ts|js)/);
    expect((await request(app).get('/api/nothing-here')).status).toBe(404);
  });
});
