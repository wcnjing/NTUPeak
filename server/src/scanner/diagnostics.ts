import type { DatabaseSync } from 'node:sqlite';
import { ALL_TIMEOUT_REASONS } from '@ntupeak/shared';
import type { CaptureMode, DiagnosticsRateRow, DiagnosticsSummary, ScanSessionView, Side, TimeoutReason } from '@ntupeak/shared';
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

/** The one timeout-rate definition: timeouts / (successes + timeouts); cancels are left out; 0 when none. */
function rateRow(g: { sessions: number; timeouts: number; successes: number }): DiagnosticsRateRow {
  const decided = g.timeouts + g.successes;
  return { sessions: g.sessions, timeouts: g.timeouts, successes: g.successes, timeoutRate: decided ? g.timeouts / decided : 0 };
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

  const bySide = [...group((r) => r.side)].map(([side, g]) => ({ side: side as Side, ...rateRow(g) }));
  const devices = [...group((r) => r.deviceClass)]
    .map(([deviceClass, g]) => ({ deviceClass, ...rateRow(g) }))
    .sort((a, b) => b.sessions - a.sessions || a.deviceClass.localeCompare(b.deviceClass));
  const byDevice = devices.slice(0, TOP_DEVICES);
  if (devices.length > TOP_DEVICES) {
    const rest = devices.slice(TOP_DEVICES);
    const sum = (k: 'sessions' | 'timeouts' | 'successes') => rest.reduce((n, d) => n + d[k], 0);
    byDevice.push({ deviceClass: 'Other', ...rateRow({ sessions: sum('sessions'), timeouts: sum('timeouts'), successes: sum('successes') }) });
  }
  const byConfigVersion = [...group((r) => r.configVersion)]
    .map(([configVersion, g]) => ({ configVersion, ...rateRow(g) }))
    .sort((a, b) => a.configVersion - b.configVersion);

  const decided = successes.length + timeouts.length;
  // Sessions that analysed no frames (upload, or a manual photo from the timeout sheet / camera-denied
  // fallback, which opens and ends a session at once) say nothing about time to capture: left out.
  const timed = successes.filter((r) => r.framesAnalysed > 0);
  return {
    sessions: rows.length, successes: successes.length, timeouts: timeouts.length,
    cancels: rows.length - decided,
    timeoutRate: rateRow({ sessions: rows.length, timeouts: timeouts.length, successes: successes.length }).timeoutRate,
    medianSecondsToCapture: median(timed.map((r) => r.durationMs / 1000)),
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
