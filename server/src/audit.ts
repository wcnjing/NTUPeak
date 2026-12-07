import { createHash } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import type { AuditEvent, AuditEventType } from '@ntupeak/shared';

export function sha256(data: string | Uint8Array): string {
  return createHash('sha256').update(data).digest('hex');
}

export function canonicalJson(v: unknown): string {
  if (Array.isArray(v)) return '[' + v.map(canonicalJson).join(',') + ']';
  if (v && typeof v === 'object') {
    const o = v as Record<string, unknown>;
    return '{' + Object.keys(o).sort()
      .filter((k) => o[k] !== undefined)
      .map((k) => JSON.stringify(k) + ':' + canonicalJson(o[k])).join(',') + '}';
  }
  return JSON.stringify(v) ?? 'null';
}

const FORBIDDEN_KEYS = new Set([
  'fullName', 'dateOfBirth', 'documentNumber', 'printedName', 'printedNameKhmer', 'phone', 'address', 'rawText',
]);

/** Dev guard: forbidden keys with a string value, at any depth, are rejected. Numbers etc. are allowed. */
export function assertNoPersonalData(payload: unknown, path = 'payload'): void {
  if (Array.isArray(payload)) {
    payload.forEach((x, i) => assertNoPersonalData(x, `${path}[${i}]`));
  } else if (payload && typeof payload === 'object') {
    for (const [k, v] of Object.entries(payload as Record<string, unknown>)) {
      if (FORBIDDEN_KEYS.has(k) && typeof v === 'string') {
        throw new Error(`audit payload must not contain personal data: ${path}.${k}`);
      }
      assertNoPersonalData(v, `${path}.${k}`);
    }
  }
}

interface Row {
  id: number; ts: string; actor: string; application_id: string | null;
  type: string; payload: string; prev_hash: string; hash: string;
}

function computeHash(prevHash: string, ts: string, actor: string, applicationId: string | null, type: string, payload: unknown): string {
  return sha256(prevHash + '|' + ts + '|' + actor + '|' + (applicationId ?? '') + '|' + type + '|' + canonicalJson(payload));
}

const toEvent = (r: Row): AuditEvent => ({
  id: r.id, ts: r.ts, actor: r.actor, applicationId: r.application_id,
  type: r.type as AuditEventType, payload: JSON.parse(r.payload), prevHash: r.prev_hash, hash: r.hash,
});

export function appendEvent(
  db: DatabaseSync,
  e: { actor: string; applicationId: string | null; type: AuditEventType; payload: Record<string, unknown> },
  now: () => string = () => new Date().toISOString(),
): AuditEvent {
  assertNoPersonalData(e.payload);
  db.exec('BEGIN IMMEDIATE');
  try {
    const last = db.prepare('SELECT hash FROM audit_events ORDER BY id DESC LIMIT 1').get() as { hash: string } | undefined;
    const prevHash = last?.hash ?? 'GENESIS';
    const ts = now();
    const hash = computeHash(prevHash, ts, e.actor, e.applicationId, e.type, e.payload);
    const info = db.prepare(
      'INSERT INTO audit_events (ts, actor, application_id, type, payload, prev_hash, hash) VALUES (?,?,?,?,?,?,?)',
    ).run(ts, e.actor, e.applicationId, e.type, JSON.stringify(e.payload), prevHash, hash);
    db.exec('COMMIT');
    return { id: Number(info.lastInsertRowid), ts, actor: e.actor, applicationId: e.applicationId, type: e.type, payload: e.payload, prevHash, hash };
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

export function listEvents(db: DatabaseSync, applicationId?: string): AuditEvent[] {
  const all = applicationId === undefined
    ? (db.prepare('SELECT * FROM audit_events ORDER BY id').all() as unknown as Row[])
    : (db.prepare('SELECT * FROM audit_events WHERE application_id = ? ORDER BY id').all(applicationId) as unknown as Row[]);
  return all.map(toEvent);
}

export function verifyChain(db: DatabaseSync): { ok: true; count: number } | { ok: false; brokenAtId: number } {
  const rows = db.prepare('SELECT * FROM audit_events ORDER BY id').all() as unknown as Row[];
  let prev = 'GENESIS';
  for (const r of rows) {
    let payload: unknown;
    try { payload = JSON.parse(r.payload); } catch { return { ok: false, brokenAtId: r.id }; }
    if (r.prev_hash !== prev || r.hash !== computeHash(prev, r.ts, r.actor, r.application_id, r.type, payload)) {
      return { ok: false, brokenAtId: r.id };
    }
    prev = r.hash;
  }
  return { ok: true, count: rows.length };
}
