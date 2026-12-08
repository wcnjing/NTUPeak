import type { DatabaseSync } from 'node:sqlite';
import { SCANNER_PRESETS } from '@ntupeak/shared';
import type { ScannerConfig } from '@ntupeak/shared';
import { appendEvent } from '../audit.js';
import { ValidationError } from '../errors.js';

/** Latest stored scanner config; stores RECOMMENDED as version 1 if the table is empty. */
export function getScannerConfig(db: DatabaseSync, now: () => string = () => new Date().toISOString()): ScannerConfig {
  const row = db.prepare('SELECT config_json FROM scanner_configs ORDER BY version DESC LIMIT 1').get() as { config_json: string } | undefined;
  if (row) return JSON.parse(row.config_json) as ScannerConfig;
  const def: ScannerConfig = { version: 1, ...SCANNER_PRESETS.RECOMMENDED };
  db.prepare('INSERT INTO scanner_configs (version, config_json, created_at, created_by) VALUES (?,?,?,?)')
    .run(1, JSON.stringify(def), now(), 'system');
  return def;
}

export function validateScannerConfig(c: Omit<ScannerConfig, 'version'>): void {
  if (!c || typeof c !== 'object') throw new ValidationError('invalid scanner config');
  if (!Number.isInteger(c.timeoutSeconds) || c.timeoutSeconds < 5 || c.timeoutSeconds > 120) {
    throw new ValidationError('invalid timeoutSeconds: integer 5-120');
  }
  if (c.timerStart !== 'CAMERA_OPEN' && c.timerStart !== 'FIRST_DETECT') throw new ValidationError('invalid timerStart');
  const m = c.manualCaptureAfterTimeouts;
  if (m !== null && (!Number.isInteger(m) || m < 1 || m > 5)) {
    throw new ValidationError('invalid manualCaptureAfterTimeouts: null or integer 1-5');
  }
  if (typeof c.showTimeoutReason !== 'boolean') throw new ValidationError('invalid showTimeoutReason');
}

/** Validate, store as a new version, and audit SCANNER_CONFIG_CHANGED with before/after. */
export function saveScannerConfig(
  db: DatabaseSync, next: Omit<ScannerConfig, 'version'>, staffId: string,
  now: () => string = () => new Date().toISOString(),
): ScannerConfig {
  validateScannerConfig(next);
  const prev = getScannerConfig(db, now);
  const saved: ScannerConfig = {
    version: prev.version + 1,
    timeoutSeconds: next.timeoutSeconds,
    timerStart: next.timerStart,
    manualCaptureAfterTimeouts: next.manualCaptureAfterTimeouts,
    showTimeoutReason: next.showTimeoutReason,
  };
  const strip = ({ version: _v, ...rest }: ScannerConfig) => rest;
  const actor = `staff:${staffId}`;
  db.prepare('INSERT INTO scanner_configs (version, config_json, created_at, created_by) VALUES (?,?,?,?)')
    .run(saved.version, JSON.stringify(saved), now(), actor);
  try {
    appendEvent(db, {
      actor, applicationId: null, type: 'SCANNER_CONFIG_CHANGED',
      payload: { fromVersion: prev.version, toVersion: saved.version, before: strip(prev), after: strip(saved) },
    }, now);
  } catch (err) {
    db.prepare('DELETE FROM scanner_configs WHERE version = ?').run(saved.version);
    throw err;
  }
  return saved;
}

/** Every stored scanner config, oldest version first (read-only; used to name versions in diagnostics). */
export function listScannerConfigs(db: DatabaseSync): ScannerConfig[] {
  getScannerConfig(db); // ensure v1 exists
  const rows = db.prepare('SELECT config_json FROM scanner_configs ORDER BY version ASC').all() as { config_json: string }[];
  return rows.map((r) => JSON.parse(r.config_json) as ScannerConfig);
}
