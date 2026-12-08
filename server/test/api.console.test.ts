import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import { createHash } from 'node:crypto';
import { listEvents, verifyChain } from '../src/audit.js';
import { ADMIN, REVIEWER, harness, report } from './fixtures/consoleFixtures.js';
import type { Harness } from './fixtures/consoleFixtures.js';

let h: Harness;
beforeEach(() => { h = harness(); });

const get = (path: string, staff?: string) => {
  const r = request(h.app).get(`/api/console${path}`);
  return staff ? r.set('X-Staff-Id', staff) : r;
};
const send = (method: 'post' | 'put', path: string, staff: string, body: object = {}) =>
  request(h.app)[method](`/api/console${path}`).set('X-Staff-Id', staff).send(body);

const backdate = (id: string, days: number) => {
  const old = new Date(Date.now() - days * 86_400_000).toISOString();
  h.db.prepare('UPDATE applications SET created_at = ?, submitted_at = ? WHERE id = ?').run(old, old, id);
};
const countImages = (id: string) =>
  (h.db.prepare('SELECT COUNT(*) AS n FROM images WHERE application_id = ?').get(id) as { n: number }).n;

describe('console API', () => {
  it('requires staff header', async () => {
    const staff = await get('/staff');
    expect(staff.status).toBe(200);
    expect(staff.body).toContainEqual({ id: 'adm1', name: 'Admin User', role: 'ADMIN' });
    expect((await get('/queue')).status).toBe(401);
    expect((await get('/queue', 'nobody')).status).toBe(401);
    expect((await get('/queue', REVIEWER)).status).toBe(200);
  });

  it('queue lists only IN_REVIEW oldest first with masked doc number', async () => {
    const first = await h.submitted('low', { documentNumber: 'UT1000001' });
    await h.submitted('good', { documentNumber: 'UT1000002' });
    const second = await h.submitted('low', { documentNumber: 'UT1000003' });
    h.db.prepare("UPDATE applications SET submitted_at = '2026-12-01T00:00:00.000Z' WHERE id = ?").run(first.id);
    h.db.prepare("UPDATE applications SET submitted_at = '2026-12-02T00:00:00.000Z' WHERE id = ?").run(second.id);

    const res = await get('/queue', REVIEWER);
    expect(res.status).toBe(200);
    expect(res.body.map((q: { id: string }) => q.id)).toEqual([first.id, second.id]);
    expect(res.body[0]).toEqual({
      id: first.id, reference: first.reference, status: 'IN_REVIEW', documentType: 'ID_CARD',
      maskedDocumentNumber: '******001', submittedAt: '2026-12-01T00:00:00.000Z', firedRuleIds: ['LOW_FACE_MATCH'],
    });

    expect((await get('/queue?rule=WATCHLIST_HIT', REVIEWER)).body).toEqual([]);
    expect((await get('/queue?rule=LOW_FACE_MATCH', REVIEWER)).body).toHaveLength(2);
    expect((await get('/queue?rule=NOPE', REVIEWER)).status).toBe(400);

    const all = await get('/applications', REVIEWER);
    expect(all.body).toHaveLength(3);
    const approved = await get('/applications?status=APPROVED', REVIEWER);
    expect(approved.body.map((q: { status: string }) => q.status)).toEqual(['APPROVED']);
    expect((await get('/applications?status=NOPE', REVIEWER)).status).toBe(400);
  });

  it('viewing detail is audited', async () => {
    const a = await h.submitted('low');
    const res = await get(`/applications/${a.id}`, REVIEWER);
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      id: a.id, reference: a.reference, status: 'IN_REVIEW', documentType: 'ID_CARD', ocrUnreadable: false,
      handedOffSides: [], details: { address: '12 Street 271, Phnom Penh', occupation: 'EMPLOYEE', purpose: 'SAVINGS' },
      reviewerDecision: null,
    });
    expect(res.body.merged.fullName.value).toBe('SOK DARA');
    expect(res.body.attempts).toHaveLength(2);
    expect(res.body.attempts[0].imageUrl).toMatch(/^\/api\/console\/images\/[\w-]+$/);
    expect(res.body.selfieImageUrl).toMatch(/^\/api\/console\/images\/[\w-]+$/);
    expect(res.body.decision.outcome).toBe('REVIEW');

    const viewed = listEvents(h.db, a.id).filter((e) => e.type === 'APPLICATION_VIEWED');
    expect(viewed).toHaveLength(1);
    expect(viewed[0]).toMatchObject({ actor: 'staff:rev1', payload: {} });

    const img = await get(res.body.attempts[0].imageUrl.replace('/api/console', ''), REVIEWER);
    expect(img.status).toBe(200);
    expect(img.headers['content-type']).toBe('image/jpeg');
    expect((await get(res.body.attempts[0].imageUrl.replace('/api/console', ''))).status).toBe(401);
    expect((await get('/images/missing', REVIEWER)).status).toBe(404);
    expect((await get('/applications/missing', REVIEWER)).status).toBe(404);

    const audit = await get(`/applications/${a.id}/audit`, REVIEWER);
    expect(audit.body.map((e: { type: string }) => e.type)).toContain('APPLICATION_VIEWED');
  });

  it('detail includes scan sessions', async () => {
    const a = await h.submitted('low', { withSession: true });
    const res = await get(`/applications/${a.id}`, REVIEWER);
    expect(res.body.scanSessions).toHaveLength(1);
    expect(res.body.scanSessions[0]).toMatchObject({ side: 'front', action: 'SUCCESS', captureMode: 'AUTO', durationMs: 4200 });
  });

  it('reviewer decision requires valid reason and is audited without note text', async () => {
    const a = await h.submitted('low');
    const path = `/applications/${a.id}/decision`;
    expect((await send('post', path, REVIEWER, { outcome: 'APPROVE', reasonCode: 'FRAUD_SUSPECTED' })).status).toBe(400);
    expect((await send('post', path, REVIEWER, { outcome: 'MAYBE', reasonCode: 'OTHER', note: 'x' })).status).toBe(400);
    expect((await send('post', path, REVIEWER, { outcome: 'REJECT', reasonCode: 'OTHER' })).status).toBe(400);
    expect((await send('post', path, REVIEWER, { outcome: 'REJECT', reasonCode: 'OTHER', note: 'x'.repeat(501) })).status).toBe(400);

    const note = 'Selfie lighting poor; ID photo checked by hand';
    const ok = await send('post', path, REVIEWER, { outcome: 'APPROVE', reasonCode: 'OTHER', note });
    expect(ok.status).toBe(204);

    const row = h.db.prepare('SELECT status, reviewer_staff_id, reviewer_note FROM applications WHERE id = ?').get(a.id);
    expect(row).toEqual({ status: 'APPROVED', reviewer_staff_id: 'rev1', reviewer_note: note });
    const ev = listEvents(h.db, a.id).find((e) => e.type === 'REVIEWER_DECISION')!;
    expect(ev.actor).toBe('staff:rev1');
    expect(ev.payload).toEqual({
      outcome: 'APPROVE', reasonCode: 'OTHER', noteSha256: createHash('sha256').update(note).digest('hex'),
    });
    expect(JSON.stringify(listEvents(h.db))).not.toContain('Selfie lighting');

    const detail = await get(`/applications/${a.id}`, REVIEWER);
    expect(detail.body.reviewerDecision).toMatchObject({
      staffId: 'rev1', staffName: 'Dara Reviewer', outcome: 'APPROVE', reasonCode: 'OTHER', note,
    });
  });

  it('decision on approved application is 409', async () => {
    const a = await h.submitted('good');
    const res = await send('post', `/applications/${a.id}/decision`, REVIEWER, { outcome: 'REJECT', reasonCode: 'FRAUD_SUSPECTED' });
    expect(res.status).toBe(409);
    const missing = await send('post', '/applications/missing/decision', REVIEWER, { outcome: 'REJECT', reasonCode: 'FRAUD_SUSPECTED' });
    expect(missing.status).toBe(404);
  });

  it('reviewer cannot change rules (403)', async () => {
    const rules = await get('/rules', REVIEWER);
    expect(rules.status).toBe(200);
    const { version: _v, ...body } = rules.body;
    expect((await send('put', '/rules', REVIEWER, { ...body, minAge: 21 })).status).toBe(403);
    expect((await get('/rules', REVIEWER)).body.version).toBe(1);
  });

  it('admin rule change bumps version', async () => {
    const { version: _v, ...body } = (await get('/rules', ADMIN)).body;
    expect((await send('put', '/rules', ADMIN, { ...body, minAge: 15 })).status).toBe(400);
    expect((await send('put', '/rules', ADMIN, { ...body, minAge: 26 })).status).toBe(400);
    expect((await send('put', '/rules', ADMIN, { ...body, faceReviewBelow: 1.2 })).status).toBe(400);
    const res = await send('put', '/rules', ADMIN, { ...body, minAge: 21 });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ version: 2, minAge: 21 });
    expect((await get('/rules', REVIEWER)).body.version).toBe(2);
    const ev = listEvents(h.db).find((e) => e.type === 'RULES_CONFIG_CHANGED')!;
    expect(ev.actor).toBe('staff:adm1');
  });

  it('reviewer cannot change scanner config (403)', async () => {
    const cfg = await get('/scanner-config', REVIEWER);
    expect(cfg.status).toBe(200);
    expect(cfg.body.version).toBe(1);
    const res = await send('put', '/scanner-config', REVIEWER, { ...cfg.body, version: undefined, timeoutSeconds: 40 });
    expect(res.status).toBe(403);
  });

  it('admin scanner config change bumps version', async () => {
    const body = { timeoutSeconds: 15, timerStart: 'CAMERA_OPEN', manualCaptureAfterTimeouts: null, showTimeoutReason: false };
    expect((await send('put', '/scanner-config', ADMIN, { ...body, timeoutSeconds: 3 })).status).toBe(400);
    const res = await send('put', '/scanner-config', ADMIN, body);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ version: 2, ...body });
    expect((await get('/scanner-config', REVIEWER)).body.version).toBe(2);
    expect(listEvents(h.db).some((e) => e.type === 'SCANNER_CONFIG_CHANGED' && e.actor === 'staff:adm1')).toBe(true);
  });

  it('scanner-configs lists all versions for any staff', async () => {
    expect((await get('/scanner-configs')).status).toBe(401);
    const body = { timeoutSeconds: 15, timerStart: 'CAMERA_OPEN', manualCaptureAfterTimeouts: null, showTimeoutReason: false };
    await get('/scanner-config', REVIEWER); // seeds v1
    expect((await send('put', '/scanner-config', ADMIN, body)).status).toBe(200);
    const res = await get('/scanner-configs', REVIEWER);
    expect(res.status).toBe(200);
    expect(res.body.map((c: { version: number }) => c.version)).toEqual([1, 2]);
    expect(res.body[1]).toEqual({ version: 2, ...body });
  });

  it('diagnostics excludes forced sessions unless asked', async () => {
    const a = await h.draft();
    const path = `/api/applications/${a.id}/scan-sessions`;
    await request(h.app).post(path).set('X-App-Token', a.token).send(report()).expect(201);
    await request(h.app).post(path).set('X-App-Token', a.token)
      .send(report({ action: 'TIMEOUT', captureMode: null, timeoutReason: 'GLARE', forcedFault: 'GLARE' })).expect(201);

    const normal = await get('/diagnostics', REVIEWER);
    expect(normal.status).toBe(200);
    expect(normal.body).toMatchObject({ sessions: 1, timeouts: 0, forcedSessions: 1 });
    const forced = await get('/diagnostics?includeForced=true', REVIEWER);
    expect(forced.body).toMatchObject({ sessions: 2, timeouts: 1, forcedSessions: 1 });
    const future = await get('/diagnostics?from=2999-01-01T00:00:00.000Z', REVIEWER);
    expect(future.body.sessions).toBe(0);
    expect((await get('/diagnostics?from=yesterday', REVIEWER)).status).toBe(400);
  });

  it('watchlist and funnel are listed for staff', async () => {
    h.db.prepare("INSERT INTO watchlist (full_name, date_of_birth, reason) VALUES ('KEO VISNA', NULL, 'Mock list')").run();
    const wl = await get('/watchlist', REVIEWER);
    expect(wl.body).toEqual([{ id: 1, fullName: 'KEO VISNA', dateOfBirth: null, reason: 'Mock list' }]);

    const a = await h.draft();
    const b = await h.draft();
    for (const [x, step] of [[a, 'phone'], [a, 'phone'], [a, 'consent'], [b, 'phone']] as const) {
      await request(h.app).post(`/api/applications/${x.id}/events`).set('X-App-Token', x.token)
        .send({ type: 'STEP_ENTERED', step }).expect(204);
    }
    const funnel = await get('/funnel', REVIEWER);
    expect(funnel.body).toEqual([{ step: 'phone', entered: 2 }, { step: 'consent', entered: 1 }]);
  });

  it('audit verify ok after full flow', async () => {
    const a = await h.submitted('low');
    await get(`/applications/${a.id}`, REVIEWER);
    await send('post', `/applications/${a.id}/decision`, REVIEWER, { outcome: 'REJECT', reasonCode: 'IDENTITY_NOT_VERIFIED' }).expect(204);
    const res = await get('/audit/verify', REVIEWER);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ ok: true, count: listEvents(h.db).length });
  });

  it('purge removes old rejected images and keeps chain valid', async () => {
    expect((await get('/retention', REVIEWER)).body).toEqual({ rejectedImageRetentionDays: 30 });
    const old = await h.submitted('veryLow');
    const recent = await h.submitted('veryLow');
    const review = await h.submitted('low');
    backdate(old.id, 31);
    backdate(review.id, 31);
    expect(countImages(old.id)).toBe(3);

    expect((await send('post', '/purge', REVIEWER)).status).toBe(403);
    const res = await send('post', '/purge', ADMIN);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ purgedApplications: 1, purgedImages: 3 });

    expect(countImages(old.id)).toBe(0);
    expect(countImages(recent.id)).toBe(3);
    expect(countImages(review.id)).toBe(3);
    const row = h.db.prepare('SELECT status, phone, address FROM applications WHERE id = ?').get(old.id);
    expect(row).toEqual({ status: 'REJECTED', phone: null, address: null });
    const left = (t: string) =>
      (h.db.prepare(`SELECT COUNT(*) AS n FROM ${t} WHERE application_id = ?`).get(old.id) as { n: number }).n;
    expect(left('scan_attempts')).toBe(0);
    expect(left('side_confirmations')).toBe(0);

    const ev = listEvents(h.db).find((e) => e.type === 'DATA_PURGED')!;
    expect(ev).toMatchObject({ actor: 'staff:adm1', applicationId: null });
    expect(ev.payload).toEqual({ retentionDays: 30, purgedApplications: 1, purgedImages: 3, applicationIds: [old.id] });
    expect(verifyChain(h.db).ok).toBe(true);

    const again = await send('post', '/purge', ADMIN);
    expect(again.body).toEqual({ purgedApplications: 0, purgedImages: 0 });
    const detail = await get(`/applications/${old.id}`, REVIEWER);
    expect(detail.status).toBe(200);
    expect(detail.body.attempts).toEqual([]);
    expect(detail.body.selfieImageUrl).toBeNull();
  });
});
