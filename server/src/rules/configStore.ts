import type { DatabaseSync } from 'node:sqlite';
import { ALL_RULE_IDS } from '@ntupeak/shared';
import type { RulesConfig } from '@ntupeak/shared';
import { appendEvent } from '../audit.js';
import { DEFAULT_RULES_CONFIG } from './defaultConfig.js';

type Change = [number | boolean, number | boolean];
const NUMERIC_KEYS = [
  'minAge', 'ocrConfidenceThreshold', 'nameSimilarityThreshold',
  'faceReviewBelow', 'faceRejectBelow', 'watchlistSimilarityThreshold',
] as const;

/** Latest stored config; stores the default as version 1 if none exists. */
export function getActiveConfig(db: DatabaseSync, now: () => string = () => new Date().toISOString()): RulesConfig {
  const row = db.prepare('SELECT json FROM rules_configs ORDER BY version DESC LIMIT 1').get() as { json: string } | undefined;
  if (row) return JSON.parse(row.json) as RulesConfig;
  const def: RulesConfig = { ...DEFAULT_RULES_CONFIG, enabled: { ...DEFAULT_RULES_CONFIG.enabled } };
  db.prepare('INSERT INTO rules_configs (version, json, created_at, created_by) VALUES (?,?,?,?)')
    .run(def.version, JSON.stringify(def), now(), 'system');
  return def;
}

export function validateConfig(c: Omit<RulesConfig, 'version'>): void {
  const unit = (k: (typeof NUMERIC_KEYS)[number]) => {
    const v = c[k];
    if (typeof v !== 'number' || !Number.isFinite(v) || v < 0 || v > 1) throw new Error(`invalid ${k}: must be in [0,1]`);
  };
  if (!Number.isInteger(c.minAge) || c.minAge < 0 || c.minAge > 150) throw new Error('invalid minAge');
  for (const k of NUMERIC_KEYS) if (k !== 'minAge') unit(k);
  if (c.faceRejectBelow > c.faceReviewBelow) throw new Error('faceRejectBelow must be <= faceReviewBelow');
  if (!c.enabled || typeof c.enabled !== 'object') throw new Error('invalid enabled');
  for (const id of ALL_RULE_IDS) {
    if (typeof c.enabled[id] !== 'boolean') throw new Error(`invalid enabled.${id}`);
  }
  const extra = Object.keys(c.enabled).filter((k) => !(ALL_RULE_IDS as string[]).includes(k));
  if (extra.length) throw new Error(`unknown rule ids: ${extra.join(',')}`);
}

/** Validate, store as a new version, and audit RULES_CONFIG_CHANGED with a before/after diff. */
export function saveConfig(
  db: DatabaseSync, next: Omit<RulesConfig, 'version'>, staffId: string,
  now: () => string = () => new Date().toISOString(),
): RulesConfig {
  validateConfig(next);
  const prev = getActiveConfig(db, now);
  const saved: RulesConfig = { version: prev.version + 1, enabled: {} as RulesConfig['enabled'] } as RulesConfig;
  for (const id of ALL_RULE_IDS) saved.enabled[id] = next.enabled[id];
  for (const k of NUMERIC_KEYS) saved[k] = next[k];

  const changes: Record<string, Change> = {};
  for (const k of NUMERIC_KEYS) if (prev[k] !== saved[k]) changes[k] = [prev[k], saved[k]];
  for (const id of ALL_RULE_IDS) {
    if (prev.enabled[id] !== saved.enabled[id]) changes[`enabled.${id}`] = [prev.enabled[id], saved.enabled[id]];
  }

  const actor = `staff:${staffId}`;
  db.prepare('INSERT INTO rules_configs (version, json, created_at, created_by) VALUES (?,?,?,?)')
    .run(saved.version, JSON.stringify(saved), now(), actor);
  try {
    // appendEvent opens its own transaction, so undo the config row by hand if auditing fails:
    // a config change must never be active without its audit record.
    appendEvent(db, {
      actor, applicationId: null, type: 'RULES_CONFIG_CHANGED',
      payload: { fromVersion: prev.version, toVersion: saved.version, changes },
    }, now);
  } catch (err) {
    db.prepare('DELETE FROM rules_configs WHERE version = ?').run(saved.version);
    throw err;
  }
  return saved;
}
