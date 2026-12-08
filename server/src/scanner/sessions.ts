import type { DatabaseSync } from 'node:sqlite';
import { ALL_TIMEOUT_REASONS, SCAN_CHECK_PRIORITY } from '@ntupeak/shared';
import type {
  CaptureMode, ScanAction, ScanCheck, ScanSessionReport, ScanSessionView, ScannerSettingsResponse, Side, TimeoutReason,
} from '@ntupeak/shared';
import { appendEvent } from '../audit.js';
import { ConflictError, NotFoundError, ValidationError } from '../errors.js';
import { getScannerConfig } from './configStore.js';

const SIDES: Side[] = ['front', 'back', 'page'];
const ACTIONS: ScanAction[] = ['SUCCESS', 'TIMEOUT', 'CANCELLED'];
const MODES: CaptureMode[] = ['AUTO', 'MANUAL', 'UPLOAD'];
const MAX_DURATION_MS = 600_000;

const bad = (m: string): never => { throw new ValidationError(`invalid scan session report: ${m}`); };
const isNonNegInt = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 0;

function oneOf<T extends string>(v: unknown, allowed: readonly T[], name: string): T {
  if (typeof v !== 'string' || !(allowed as readonly string[]).includes(v)) bad(name);
  return v as T;
}
function nullable<T>(v: unknown, f: (x: unknown) => T): T | null {
  return v === null || v === undefined ? null : f(v);
}
function int(v: unknown, name: string): number {
  if (!isNonNegInt(v)) bad(`${name} must be a non-negative integer`);
  return v as number;
}

export function parseSessionReport(body: unknown): ScanSessionReport {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return bad('body must be an object');
  const b = body as Record<string, unknown>;
  const side = oneOf(b.side, SIDES, 'side');
  const action = oneOf(b.action, ACTIONS, 'action');
  const captureMode = nullable(b.captureMode, (x) => oneOf(x, MODES, 'captureMode'));
  const timeoutReason = nullable(b.timeoutReason, (x) => oneOf<TimeoutReason>(x, ALL_TIMEOUT_REASONS, 'timeoutReason'));
  const durationMs = int(b.durationMs, 'durationMs');
  if (durationMs > MAX_DURATION_MS) bad('durationMs too large');
  const detectedAfterMs = nullable(b.detectedAfterMs, (x) => int(x, 'detectedAfterMs'));
  const framesAnalysed = int(b.framesAnalysed, 'framesAnalysed');
  const sessionNo = int(b.sessionNo, 'sessionNo');
  const configVersion = int(b.configVersion, 'configVersion');
  const cameraResolution = nullable(b.cameraResolution, (x) => {
    if (typeof x !== 'string' || !/^\d{1,5}x\d{1,5}$/.test(x)) bad('cameraResolution');
    return x as string;
  });
  const forcedFault = nullable(b.forcedFault, (x) => oneOf<ScanCheck>(x, SCAN_CHECK_PRIORITY, 'forcedFault'));

  const cfc = b.checkFailCounts;
  if (!cfc || typeof cfc !== 'object' || Array.isArray(cfc)) bad('checkFailCounts');
  const raw = cfc as Record<string, unknown>;
  const keys = Object.keys(raw);
  if (keys.length !== SCAN_CHECK_PRIORITY.length || !SCAN_CHECK_PRIORITY.every((k) => k in raw)) {
    bad('checkFailCounts must have exactly the 5 check keys');
  }
  const checkFailCounts = {} as Record<ScanCheck, number>;
  for (const k of SCAN_CHECK_PRIORITY) checkFailCounts[k] = int(raw[k], `checkFailCounts.${k}`);

  if (action === 'TIMEOUT' && timeoutReason === null) bad('timeoutReason required for TIMEOUT');
  if (action !== 'TIMEOUT' && timeoutReason !== null) bad('timeoutReason only allowed for TIMEOUT');
  if (action === 'SUCCESS' && captureMode === null) bad('captureMode required for SUCCESS');
  if (action !== 'SUCCESS' && captureMode !== null) bad('captureMode only allowed for SUCCESS');

  return {
    side, action, captureMode, durationMs, detectedAfterMs, framesAnalysed, checkFailCounts, timeoutReason,
    sessionNo, cameraResolution, forcedFault, configVersion,
  };
}

function getState(db: DatabaseSync, key: string): string | null {
  const r = db.prepare('SELECT value FROM demo_state WHERE key = ?').get(key) as { value: string } | undefined;
  return r?.value ?? null;
}
function setState(db: DatabaseSync, key: string, value: string): void {
  db.prepare('INSERT INTO demo_state (key, value) VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run(key, value);
}
function clearForced(db: DatabaseSync): void {
  db.prepare("DELETE FROM demo_state WHERE key IN ('forcedFault','forcedFaultRemaining')").run();
}
function activeForced(db: DatabaseSync): { fault: ScanCheck; remaining: number } | null {
  const fault = getState(db, 'forcedFault');
  const remaining = Number(getState(db, 'forcedFaultRemaining') ?? 0);
  return fault && remaining > 0 ? { fault: fault as ScanCheck, remaining } : null;
}

export function getScannerSettings(db: DatabaseSync): ScannerSettingsResponse {
  return { config: getScannerConfig(db), forcedFault: activeForced(db)?.fault ?? null };
}

/** count 1-10 to force a fault for the next N sessions; null clears. */
export function setForcedFault(db: DatabaseSync, fault: ScanCheck | null, count: number): void {
  if (fault === null) { clearForced(db); return; }
  if (!(SCAN_CHECK_PRIORITY as string[]).includes(fault)) throw new ValidationError('invalid fault');
  if (!Number.isInteger(count) || count < 1 || count > 10) throw new ValidationError('count must be an integer 1-10');
  setState(db, 'forcedFault', fault);
  setState(db, 'forcedFaultRemaining', String(count));
}

export function recordScanSession(
  db: DatabaseSync, appId: string, report: ScanSessionReport, deviceClass: string,
  now: () => string = () => new Date().toISOString(),
): { id: number } {
  const app = db.prepare('SELECT status, document_type FROM applications WHERE id = ?').get(appId) as
    { status: string; document_type: string | null } | undefined;
  if (!app) throw new NotFoundError('application not found');
  if (app.status !== 'DRAFT') throw new ConflictError('application is no longer a draft');
  if (app.document_type === null) throw new ConflictError('document type not chosen');
  const valid: Side[] = app.document_type === 'PASSPORT' ? ['page'] : ['front', 'back'];
  if (!valid.includes(report.side)) throw new ConflictError(`side ${report.side} is not valid for ${app.document_type}`);

  const info = db.prepare(
    `INSERT INTO scan_sessions (application_id, side, action, capture_mode, duration_ms, detected_after_ms, frames_analysed,
       check_fail_counts_json, timeout_reason, session_no, camera_resolution, forced_fault, config_version, device_class, created_at)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
  ).run(
    appId, report.side, report.action, report.captureMode, report.durationMs, report.detectedAfterMs, report.framesAnalysed,
    JSON.stringify(report.checkFailCounts), report.timeoutReason, report.sessionNo, report.cameraResolution,
    report.forcedFault, report.configVersion, deviceClass, now(),
  );
  const id = Number(info.lastInsertRowid);

  const forced = activeForced(db);
  if (forced && report.forcedFault === forced.fault) {
    if (forced.remaining <= 1) clearForced(db);
    else setState(db, 'forcedFaultRemaining', String(forced.remaining - 1));
  }

  try {
    appendEvent(db, {
      actor: `customer:${appId}`, applicationId: appId, type: 'SCAN_SESSION_ENDED',
      payload: {
        side: report.side, action: report.action, captureMode: report.captureMode, durationMs: report.durationMs,
        timeoutReason: report.timeoutReason, sessionNo: report.sessionNo, configVersion: report.configVersion,
        deviceClass, forcedFault: report.forcedFault,
      },
    }, now);
  } catch (err) {
    db.prepare('DELETE FROM scan_sessions WHERE id = ?').run(id);
    throw err;
  }
  return { id };
}

export interface SessionRow {
  id: number; application_id: string; side: Side; action: ScanAction; capture_mode: CaptureMode | null;
  duration_ms: number; detected_after_ms: number | null; frames_analysed: number; check_fail_counts_json: string;
  timeout_reason: TimeoutReason | null; session_no: number; camera_resolution: string | null; forced_fault: ScanCheck | null;
  config_version: number; device_class: string; created_at: string;
}

export const toSessionView = (r: SessionRow): ScanSessionView => ({
  id: r.id, side: r.side, action: r.action, captureMode: r.capture_mode, durationMs: r.duration_ms,
  detectedAfterMs: r.detected_after_ms, framesAnalysed: r.frames_analysed,
  checkFailCounts: JSON.parse(r.check_fail_counts_json), timeoutReason: r.timeout_reason, sessionNo: r.session_no,
  cameraResolution: r.camera_resolution, forcedFault: r.forced_fault, configVersion: r.config_version,
  deviceClass: r.device_class, createdAt: r.created_at,
});

/** Oldest first. */
export function listSessions(db: DatabaseSync, appId: string): ScanSessionView[] {
  const rows = db.prepare('SELECT * FROM scan_sessions WHERE application_id = ? ORDER BY id').all(appId) as unknown as SessionRow[];
  return rows.map(toSessionView);
}
