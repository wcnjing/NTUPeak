import { describe, it, expect, beforeEach } from 'vitest';
import type { DatabaseSync } from 'node:sqlite';
import { openDb, migrate } from '../src/db.js';
import { appendEvent, listEvents, verifyChain, assertNoPersonalData, sha256 } from '../src/audit.js';

let db: DatabaseSync;
let n = 0;
const clock = () => new Date(Date.UTC(2026, 0, 1, 0, 0, n++)).toISOString();
const ev = (applicationId: string | null = 'a1', payload: Record<string, unknown> = { step: 1 }) =>
  appendEvent(db, { actor: 'system', applicationId, type: 'STEP_ENTERED', payload }, clock);

beforeEach(() => {
  n = 0;
  db = openDb(':memory:');
  migrate(db);
});

describe('audit chain', () => {
  it('chain verifies after appends', () => {
    const e1 = ev();
    const e2 = ev('a2', { b: 2, a: { z: 1, y: 2 } });
    ev();
    expect(e1.prevHash).toBe('GENESIS');
    expect(e2.prevHash).toBe(e1.hash);
    expect(verifyChain(db)).toEqual({ ok: true, count: 3 });
    expect(listEvents(db)).toHaveLength(3);
    expect(listEvents(db, 'a2').map((e) => e.id)).toEqual([e2.id]);
    expect(listEvents(db)[1]).toEqual(e2);
    expect(sha256('abc')).toMatch(/^ba7816bf/);
  });

  it('empty chain verifies', () => {
    expect(verifyChain(db)).toEqual({ ok: true, count: 0 });
  });

  it('editing a payload breaks verification at that id', () => {
    ev(); const e2 = ev(); ev();
    db.prepare('UPDATE audit_events SET payload=? WHERE id=?').run('{"step":99}', e2.id);
    expect(verifyChain(db)).toEqual({ ok: false, brokenAtId: e2.id });
  });

  it('deleting a middle row breaks verification', () => {
    ev(); const e2 = ev(); const e3 = ev();
    db.prepare('DELETE FROM audit_events WHERE id=?').run(e2.id);
    expect(verifyChain(db)).toEqual({ ok: false, brokenAtId: e3.id });
  });

  it('appendEvent rejects personal-data keys', () => {
    expect(() => ev('a1', { fullName: 'SOK DARA' })).toThrow();
    expect(() => ev('a1', { nested: { list: [{ phone: '012345678' }] } })).toThrow();
    expect(listEvents(db)).toHaveLength(0);
  });

  it('allows numeric values under forbidden keys (R2)', () => {
    expect(() => assertNoPersonalData({ confidences: { fullName: 0.92, dateOfBirth: 0.9 } })).not.toThrow();
    expect(() => ev('a1', { confidences: { fullName: 0.92 } })).not.toThrow();
  });
});
