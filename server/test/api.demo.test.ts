import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import { listEvents, verifyChain } from '../src/audit.js';
import { harness } from './fixtures/consoleFixtures.js';
import type { Harness } from './fixtures/consoleFixtures.js';

let h: Harness;
beforeEach(() => { h = harness(); });

const demo = (method: 'post' | 'delete', path: string, body: object = {}) =>
  request(h.app)[method](`/api/demo${path}`).send(body);
const demoEvents = () => listEvents(h.db).filter((e) => e.type === 'DEMO_OVERRIDE');
const count = (table: string) => (h.db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get() as { n: number }).n;

describe('demo API', () => {
  it('demo face-band audited as DEMO_OVERRIDE', async () => {
    expect((await demo('post', '/face-band', { band: 'veryLow' })).status).toBe(204);
    expect(h.db.prepare("SELECT value FROM demo_state WHERE key = 'faceBand'").get()).toEqual({ value: 'veryLow' });
    expect(demoEvents()).toHaveLength(1);
    expect(demoEvents()[0]).toMatchObject({ actor: 'demo', applicationId: null, payload: { action: 'FACE_BAND', band: 'veryLow' } });
    expect((await demo('post', '/face-band', { band: 'perfect' })).status).toBe(400);
    expect(demoEvents()).toHaveLength(1);
  });

  it('demo disabled returns 404', async () => {
    h.remake({ demo: false });
    expect((await demo('post', '/face-band', { band: 'low' })).status).toBe(404);
    expect((await demo('post', '/reset')).status).toBe(404);
    expect(demoEvents()).toHaveLength(0);
  });

  it('demo scanner-fault shows in scanner settings and is audited', async () => {
    const a = await h.draft();
    const settings = () =>
      request(h.app).get(`/api/applications/${a.id}/scanner-settings`).set('X-App-Token', a.token);
    expect((await demo('post', '/scanner-fault', { fault: 'GLARE', count: 2 })).status).toBe(204);
    expect((await settings()).body.forcedFault).toBe('GLARE');
    expect(demoEvents().at(-1)!.payload).toEqual({ action: 'SCANNER_FAULT', fault: 'GLARE', count: 2 });

    expect((await demo('post', '/scanner-fault', { fault: 'GLARE', count: 11 })).status).toBe(400);
    expect((await demo('post', '/scanner-fault', { fault: 'SLEEPY', count: 1 })).status).toBe(400);

    expect((await demo('post', '/scanner-fault', { fault: null })).status).toBe(204);
    expect((await settings()).body.forcedFault).toBeNull();
    expect(demoEvents().at(-1)!.payload).toEqual({ action: 'SCANNER_FAULT', fault: null, count: 0 });
  });

  it('demo watchlist add and remove are audited by entry id only', async () => {
    const add = await demo('post', '/watchlist', { fullName: 'CHAN SOPHEAP', dateOfBirth: '1985-03-04' });
    expect(add.status).toBe(201);
    expect(add.body).toMatchObject({ fullName: 'CHAN SOPHEAP', dateOfBirth: '1985-03-04' });
    const id = add.body.id as number;
    expect(demoEvents().at(-1)!.payload).toEqual({ action: 'WATCHLIST_ADD', entryId: id });
    expect(JSON.stringify(listEvents(h.db))).not.toContain('SOPHEAP');

    expect((await demo('post', '/watchlist', { fullName: '', dateOfBirth: null })).status).toBe(400);
    expect((await demo('post', '/watchlist', { fullName: 'X', dateOfBirth: '04/03/1985' })).status).toBe(400);

    expect((await demo('delete', `/watchlist/${id}`)).status).toBe(204);
    expect(count('watchlist')).toBe(0);
    expect(demoEvents().at(-1)!.payload).toEqual({ action: 'WATCHLIST_REMOVE', entryId: id });
    expect((await demo('delete', `/watchlist/${id}`)).status).toBe(404);
  });

  it('demo reset wipes applications, keeps audit chain and scan sessions, re-seeds watchlist', async () => {
    h.remake({ watchlistSeed: [{ fullName: 'KEO VISNA', dateOfBirth: null, reason: 'Mock list' }] });
    const a = await h.submitted('low', { withSession: true });
    await demo('post', '/watchlist', { fullName: 'CHAN SOPHEAP', dateOfBirth: null });
    await demo('post', '/face-band', { band: 'low' });
    const eventsBefore = listEvents(h.db).length;

    expect((await demo('post', '/reset')).status).toBe(204);
    for (const t of ['applications', 'scan_attempts', 'images', 'side_confirmations', 'demo_state']) expect(count(t)).toBe(0);
    expect(count('scan_sessions')).toBe(1);
    const names = h.db.prepare('SELECT full_name FROM watchlist').all().map((r) => (r as { full_name: string }).full_name);
    expect(names).toEqual(['KEO VISNA']);
    expect(listEvents(h.db).length).toBe(eventsBefore + 1);
    expect(listEvents(h.db, a.id).length).toBeGreaterThan(0);
    expect(demoEvents().at(-1)!.payload).toEqual({ action: 'RESET', deletedApplications: 1 });
    expect(verifyChain(h.db).ok).toBe(true);
  });

});
