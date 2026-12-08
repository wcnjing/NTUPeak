import { describe, it, expect, beforeEach } from 'vitest';
import type { DatabaseSync } from 'node:sqlite';
import type { ScanSessionReport, ScanSessionView } from '@ntupeak/shared';
import { SCANNER_PRESETS } from '@ntupeak/shared';
import { openDb, migrate } from '../src/db.js';
import { listEvents, verifyChain } from '../src/audit.js';
import { ConflictError, NotFoundError, ValidationError } from '../src/errors.js';
import { getScannerConfig, saveScannerConfig } from '../src/scanner/configStore.js';
import { deviceClassFrom } from '../src/scanner/deviceClass.js';
import {
  parseSessionReport, recordScanSession, getScannerSettings, setForcedFault, listSessions,
} from '../src/scanner/sessions.js';
import { summarize, getDiagnostics } from '../src/scanner/diagnostics.js';

let db: DatabaseSync;
beforeEach(() => {
  db = openDb(':memory:');
  migrate(db);
  const ins = db.prepare('INSERT INTO applications (id, reference, token, status, document_type, ocr_unreadable, created_at) VALUES (?,?,?,?,?,?,?)');
  ins.run('app1', 'R1', 't', 'DRAFT', 'ID_CARD', 0, '2026-12-08T00:00:00Z');
  ins.run('app2', 'R2', 't', 'SUBMITTED', 'ID_CARD', 1, '2026-12-08T00:00:00Z');
  ins.run('app3', 'R3', 't', 'DRAFT', null, 0, '2026-12-08T00:00:00Z');
  ins.run('app4', 'R4', 't', 'DRAFT', 'PASSPORT', 0, '2026-12-08T00:00:00Z');
});

const zeros = { NOT_IN_FRAME: 0, TOO_DARK: 0, TOO_BRIGHT: 0, GLARE: 0, BLUR: 0 };
const report = (o: Partial<ScanSessionReport> = {}): ScanSessionReport => ({
  side: 'front', action: 'SUCCESS', captureMode: 'AUTO', durationMs: 8000, detectedAfterMs: 1000, framesAnalysed: 50,
  checkFailCounts: { ...zeros }, timeoutReason: null, sessionNo: 1, cameraResolution: '1920x1080', forcedFault: null,
  configVersion: 1, ...o,
});
const view = (o: Partial<ScanSessionView> = {}): ScanSessionView => ({ ...report(), id: 1, deviceClass: 'Android · Chrome', createdAt: '2026-12-08T00:00:00Z', ...o });

describe('scanner config', () => {
  it('default scanner config is RECOMMENDED version 1', () => {
    expect(getScannerConfig(db)).toEqual({ version: 1, ...SCANNER_PRESETS.RECOMMENDED });
  });
  it('saving scanner config bumps version and audits before/after', () => {
    const saved = saveScannerConfig(db, { ...SCANNER_PRESETS.LEGACY_STYLE }, 's1');
    expect(saved.version).toBe(2);
    expect(getScannerConfig(db)).toEqual(saved);
    const ev = listEvents(db).filter((e) => e.type === 'SCANNER_CONFIG_CHANGED');
    expect(ev).toHaveLength(1);
    expect(ev[0].actor).toBe('staff:s1');
    expect(ev[0].payload).toMatchObject({ fromVersion: 1, toVersion: 2 });
    expect((ev[0].payload.before as any).timeoutSeconds).toBe(25);
    expect((ev[0].payload.after as any).timeoutSeconds).toBe(15);
  });
  it('invalid scanner config rejected', () => {
    expect(() => saveScannerConfig(db, { ...SCANNER_PRESETS.RECOMMENDED, timeoutSeconds: 3 }, 's1')).toThrow(ValidationError);
    expect(() => saveScannerConfig(db, { ...SCANNER_PRESETS.RECOMMENDED, manualCaptureAfterTimeouts: 0 }, 's1')).toThrow(ValidationError);
    expect(getScannerConfig(db).version).toBe(1);
  });
});

describe('deviceClass', () => {
  it('deviceClass maps Android Chrome, iPhone Safari, Facebook in-app', () => {
    expect(deviceClassFrom('Mozilla/5.0 (Linux; Android 13; SM-A135F) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36')).toBe('Android · Chrome');
    expect(deviceClassFrom('Mozilla/5.0 (iPhone; CPU iPhone OS 17_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.1 Mobile/15E148 Safari/604.1')).toBe('iOS · Safari');
    expect(deviceClassFrom('Mozilla/5.0 (Linux; Android 12; Pixel 6 Build/SD1A) AppleWebKit/537.36 Chrome/120.0 Mobile Safari/537.36 [FB_IAB/FB4A;FBAV/430.0]')).toBe('Android · In-app');
    expect(deviceClassFrom(undefined)).toBe('Other · Other');
    expect(deviceClassFrom('Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 SamsungBrowser/23.0 Chrome/115 Mobile Safari/537.36')).toBe('Android · Samsung Internet');
  });
});

describe('session reports', () => {
  it('session report validation: TIMEOUT without reason rejected; SUCCESS without captureMode rejected', () => {
    expect(() => parseSessionReport(report({ action: 'TIMEOUT', captureMode: null, timeoutReason: null }))).toThrow(ValidationError);
    expect(() => parseSessionReport(report({ action: 'SUCCESS', captureMode: null }))).toThrow(ValidationError);
    expect(() => parseSessionReport(report({ durationMs: 600001 }))).toThrow(ValidationError);
    expect(() => parseSessionReport({ ...report(), checkFailCounts: { NOT_IN_FRAME: 0 } })).toThrow(ValidationError);
    expect(() => parseSessionReport(report({ framesAnalysed: -1 }))).toThrow(ValidationError);
    expect(() => parseSessionReport(null)).toThrow(ValidationError);
    const ok = report({ action: 'TIMEOUT', captureMode: null, timeoutReason: 'GLARE' });
    expect(parseSessionReport(ok)).toEqual(ok);
    const unreadable = report({ action: 'TIMEOUT', captureMode: null, timeoutReason: 'TEXT_UNREADABLE' });
    expect(parseSessionReport(unreadable)).toEqual(unreadable);
  });

  it('recording a session audits SCAN_SESSION_ENDED without personal data', () => {
    const { id } = recordScanSession(db, 'app1', report(), 'Android · Chrome');
    expect(id).toBeGreaterThan(0);
    const ev = listEvents(db, 'app1').filter((e) => e.type === 'SCAN_SESSION_ENDED');
    expect(ev).toHaveLength(1);
    expect(ev[0].actor).toBe('customer:app1');
    expect(ev[0].payload).toMatchObject({ side: 'front', action: 'SUCCESS', captureMode: 'AUTO', durationMs: 8000, configVersion: 1, deviceClass: 'Android · Chrome' });
    expect(listSessions(db, 'app1')).toHaveLength(1);
    expect(listSessions(db, 'app1')[0]).toMatchObject({ id, deviceClass: 'Android · Chrome', side: 'front' });
  });

  it('forced fault decrements and clears', () => {
    setForcedFault(db, 'GLARE', 2);
    expect(getScannerSettings(db).forcedFault).toBe('GLARE');
    recordScanSession(db, 'app1', report({ forcedFault: 'GLARE' }), 'x');
    expect(getScannerSettings(db).forcedFault).toBe('GLARE');
    recordScanSession(db, 'app1', report({ forcedFault: 'GLARE' }), 'x');
    expect(getScannerSettings(db).forcedFault).toBeNull();
    expect(db.prepare("SELECT COUNT(*) AS n FROM demo_state WHERE key LIKE 'forcedFault%'").get()).toEqual({ n: 0 });
    setForcedFault(db, 'BLUR', 3);
    setForcedFault(db, null, 0);
    expect(getScannerSettings(db).forcedFault).toBeNull();
    expect(() => setForcedFault(db, 'BLUR', 11)).toThrow(ValidationError);
  });

  it('session after submit is a conflict', () => {
    expect(() => recordScanSession(db, 'app2', report(), 'x')).toThrow(ConflictError);
    expect(() => recordScanSession(db, 'app3', report(), 'x')).toThrow(ConflictError);
    expect(() => recordScanSession(db, 'nope', report(), 'x')).toThrow(NotFoundError);
    expect(() => recordScanSession(db, 'app1', report({ side: 'page' }), 'x')).toThrow(ConflictError);
    expect(() => recordScanSession(db, 'app4', report({ side: 'front' }), 'x')).toThrow(ConflictError);
    expect(() => recordScanSession(db, 'app4', report({ side: 'page' }), 'x')).not.toThrow();
  });
});

describe('diagnostics', () => {
  it('summarize: timeout rate, reasons, by config version, median', () => {
    const t = (v: number, reason: any = 'GLARE') => view({ action: 'TIMEOUT', captureMode: null, timeoutReason: reason, configVersion: v, durationMs: 15000 });
    const s = (v: number, ms: number) => view({ configVersion: v, durationMs: ms });
    const rows = [t(1), t(1), t(1, 'BLUR'), t(1, 'UNSTEADY'), s(1, 9000), t(2), s(2, 4000), s(2, 6000), s(2, 7000), s(2, 12000)];
    const d = summarize(rows, 3);
    expect(d).toMatchObject({ sessions: 10, successes: 5, timeouts: 5, cancels: 0, timeoutRate: 0.5, ocrHandOffs: 3, forcedSessions: 0 });
    expect(d.medianSecondsToCapture).toBe(7);
    expect(d.timeoutsByReason).toEqual({ NOT_IN_FRAME: 0, TOO_DARK: 0, TOO_BRIGHT: 0, GLARE: 3, BLUR: 1, UNSTEADY: 1, TEXT_UNREADABLE: 0 });
    expect(d.byConfigVersion).toEqual([
      { configVersion: 1, sessions: 5, timeouts: 4, successes: 1, timeoutRate: 0.8 },
      { configVersion: 2, sessions: 5, timeouts: 1, successes: 4, timeoutRate: 0.2 },
    ]);
    expect(d.captureModes).toEqual({ AUTO: 5, MANUAL: 0, UPLOAD: 0 });
    expect(d.bySide).toEqual([{ side: 'front', sessions: 10, timeouts: 5, successes: 5, timeoutRate: 0.5 }]);
    expect(summarize([view({ durationMs: 1000 }), view({ durationMs: 2000 })], 0).medianSecondsToCapture).toBe(1.5);
    expect(summarize([], 0)).toMatchObject({ timeoutRate: 0, medianSecondsToCapture: null });
  });

  it('summarize: byDevice top 8 then Other', () => {
    const rows = Array.from({ length: 10 }, (_, i) => view({ deviceClass: `D${i}` }));
    const d = summarize(rows, 0);
    expect(d.byDevice).toHaveLength(9);
    expect(d.byDevice[8]).toEqual({ deviceClass: 'Other', sessions: 2, timeouts: 0, successes: 2, timeoutRate: 0 });
  });

  it('summarize: side and device rates use the same definition as the totals (cancels excluded)', () => {
    const rows = [
      view({ side: 'back', action: 'TIMEOUT', captureMode: null, timeoutReason: 'GLARE' }),
      view({ side: 'back' }),
      view({ side: 'back', action: 'CANCELLED', captureMode: null }),
      view({ side: 'back', action: 'CANCELLED', captureMode: null }),
    ];
    const d = summarize(rows, 0);
    expect(d.timeoutRate).toBe(0.5);
    expect(d.bySide).toEqual([{ side: 'back', sessions: 4, timeouts: 1, successes: 1, timeoutRate: 0.5 }]);
    expect(d.byDevice).toEqual([{ deviceClass: 'Android · Chrome', sessions: 4, timeouts: 1, successes: 1, timeoutRate: 0.5 }]);
  });

  it('summarize: median seconds to capture ignores sessions that analysed no frames', () => {
    // Manual photo from the timeout sheet / upload: a session that ends at once (framesAnalysed 0).
    const rows = [
      view({ durationMs: 8000, framesAnalysed: 40 }),
      view({ durationMs: 10000, framesAnalysed: 50 }),
      view({ durationMs: 0, framesAnalysed: 0, captureMode: 'MANUAL' }),
      view({ durationMs: 0, framesAnalysed: 0, captureMode: 'UPLOAD', cameraResolution: null }),
      view({ durationMs: 0, framesAnalysed: 0, captureMode: 'UPLOAD', cameraResolution: null }),
    ];
    const d = summarize(rows, 0);
    expect(d.medianSecondsToCapture).toBe(9);
    expect(d.successes).toBe(5); // still counted as successes
    expect(summarize([view({ durationMs: 0, framesAnalysed: 0, captureMode: 'UPLOAD' })], 0).medianSecondsToCapture).toBeNull();
  });

  it('forced sessions excluded by default but counted', () => {
    recordScanSession(db, 'app1', report(), 'Android · Chrome');
    recordScanSession(db, 'app1', report({ forcedFault: 'GLARE', action: 'TIMEOUT', captureMode: null, timeoutReason: 'GLARE' }), 'Android · Chrome');
    const d = getDiagnostics(db, { includeForced: false });
    expect(d.sessions).toBe(1);
    expect(d.forcedSessions).toBe(1);
    expect(d.ocrHandOffs).toBe(1);
    const all = getDiagnostics(db, { includeForced: true });
    expect(all.sessions).toBe(2);
    expect(all.forcedSessions).toBe(1);
    expect(getDiagnostics(db, { includeForced: true, fromIso: '2999-01-01T00:00:00Z' }).sessions).toBe(0);
  });

  it('audit chain verifies after config change and sessions', () => {
    saveScannerConfig(db, { ...SCANNER_PRESETS.LEGACY_STYLE }, 's1');
    recordScanSession(db, 'app1', report(), 'iOS · Safari');
    recordScanSession(db, 'app1', report({ side: 'back' }), 'iOS · Safari');
    expect(verifyChain(db)).toEqual({ ok: true, count: 3 });
  });
});
