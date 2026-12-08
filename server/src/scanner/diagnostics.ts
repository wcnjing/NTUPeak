import type { DatabaseSync } from 'node:sqlite';
import { ALL_TIMEOUT_REASONS } from '@ntupeak/shared';
import type { CaptureMode, DiagnosticsSummary, ScanSessionView, Side, TimeoutReason } from '@ntupeak/shared';
import { toSessionView } from './sessions.js';
import type { SessionRow } from './sessions.js';

const TOP_DEVICES = 8;

function median(xs: number[]): number | null {
  if (xs.length === 0) return null;
  const s = [...xs].sort((a, b) => a - b);
  const mid = s.length >> 1;
  const m = s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
  return Math.round(m * 10) / 10;
}

export function summarize(rows: ScanSessionView[], ocrHandOffs: number): DiagnosticsSummary {
  const successes = rows.filter((r) => r.action === 'SUCCESS');
  const timeouts = rows.filter((r) => r.action === 'TIMEOUT');
  const timeoutsByReason = Object.fromEntries(ALL_TIMEOUT_REASONS.map((r) => [r, 0])) as Record<TimeoutReason, number>;
  for (const r of timeouts) if (r.timeoutReason) timeoutsByReason[r.timeoutReason]++;
  const captureModes: Record<CaptureMode, number> = { AUTO: 0, MANUAL: 0, UPLOAD: 0 };
  for (const r of successes) if (r.captureMode) captureModes[r.captureMode]++;

  const group = <K extends string | number>(key: (r: ScanSessionView) => K) => {
    const m = new Map<K, { sessions: number; timeouts: number; successes: number }>();
    for (const r of rows) {
      const g = m.get(key(r)) ?? { sessions: 0, timeouts: 0, successes: 0 };
      g.sessions++;
      if (r.action === 'TIMEOUT') g.timeouts++;
      if (r.action === 'SUCCESS') g.successes++;
      m.set(key(r), g);
    }
    return m;
  };

  const bySide = [...group((r) => r.side)].map(([side, g]) => ({ side: side as Side, sessions: g.sessions, timeouts: g.timeouts }));
  const devices = [...group((r) => r.deviceClass)]
    .map(([deviceClass, g]) => ({ deviceClass, sessions: g.sessions, timeouts: g.timeouts }))
    .sort((a, b) => b.sessions - a.sessions || a.deviceClass.localeCompare(b.deviceClass));
  const byDevice = devices.slice(0, TOP_DEVICES);
  if (devices.length > TOP_DEVICES) {
    const rest = devices.slice(TOP_DEVICES);
    byDevice.push({
      deviceClass: 'Other',
      sessions: rest.reduce((n, d) => n + d.sessions, 0),
      timeouts: rest.reduce((n, d) => n + d.timeouts, 0),
    });
  }
  const byConfigVersion = [...group((r) => r.configVersion)]
    .map(([configVersion, g]) => {
      const decided = g.timeouts + g.successes;
      return { configVersion, sessions: g.sessions, timeouts: g.timeouts, timeoutRate: decided ? g.timeouts / decided : 0 };
    })
    .sort((a, b) => a.configVersion - b.configVersion);

  const decided = successes.length + timeouts.length;
  return {
    sessions: rows.length, successes: successes.length, timeouts: timeouts.length,
    cancels: rows.length - decided,
    timeoutRate: decided ? timeouts.length / decided : 0,
    medianSecondsToCapture: median(successes.map((r) => r.durationMs / 1000)),
    timeoutsByReason, bySide, byDevice, byConfigVersion, captureModes, ocrHandOffs,
    forcedSessions: rows.filter((r) => r.forcedFault !== null).length,
  };
}

export function getDiagnostics(
  db: DatabaseSync, opts: { includeForced: boolean; fromIso?: string; toIso?: string },
): DiagnosticsSummary {
  const where: string[] = [];
  const args: string[] = [];
  if (opts.fromIso) { where.push('created_at >= ?'); args.push(opts.fromIso); }
  if (opts.toIso) { where.push('created_at <= ?'); args.push(opts.toIso); }
  const sql = `SELECT * FROM scan_sessions${where.length ? ' WHERE ' + where.join(' AND ') : ''} ORDER BY id`;
  const all = (db.prepare(sql).all(...args) as unknown as SessionRow[]).map(toSessionView);
  const used = opts.includeForced ? all : all.filter((r) => r.forcedFault === null);
  const ocr = db.prepare('SELECT COUNT(*) AS n FROM applications WHERE ocr_unreadable = 1').get() as { n: number };
  return { ...summarize(used, ocr.n), forcedSessions: all.filter((r) => r.forcedFault !== null).length };
}
