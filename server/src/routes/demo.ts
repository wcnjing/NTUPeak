// Demo presenter panel routes (no auth; not mounted when DEMO=off). They never touch OCR'd identity values.
// Every action is audited as DEMO_OVERRIDE with a non-personal payload.
import type { DatabaseSync } from 'node:sqlite';
import { Router } from 'express';
import { z } from 'zod';
import { SCAN_CHECK_PRIORITY } from '@ntupeak/shared';
import type { ScanCheck } from '@ntupeak/shared';
import { appendEvent } from '../audit.js';
import { NotFoundError, ValidationError } from '../errors.js';
import { FACE_BANDS, setFaceBand } from '../faceMatch.js';
import type { FaceBand } from '../faceMatch.js';
import { setForcedFault } from '../scanner/sessions.js';
import { addWatchlistEntry, removeWatchlistEntry, seedWatchlist } from '../watchlist.js';
import type { WatchlistSeedEntry } from '../watchlist.js';

export const DEMO_WATCHLIST_REASON = 'Demo entry';

const schemas = {
  scannerFault: z.union([
    z.strictObject({ fault: z.null(), count: z.number().optional() }),
    z.strictObject({ fault: z.enum(SCAN_CHECK_PRIORITY as [ScanCheck, ...ScanCheck[]]), count: z.number().int().min(1).max(10) }),
  ]),
  faceBand: z.strictObject({ band: z.enum(Object.keys(FACE_BANDS) as [FaceBand, ...FaceBand[]]) }),
  watchlist: z.strictObject({
    fullName: z.string().trim().min(1).max(100),
    dateOfBirth: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'dateOfBirth must be YYYY-MM-DD').nullable(),
  }),
  entryId: z.coerce.number().int().positive(),
};

function parse<T>(schema: z.ZodType<T>, data: unknown): T {
  const r = schema.safeParse(data);
  if (r.success) return r.data;
  const issue = r.error.issues[0]!;
  const where = issue.path.length > 0 ? `${issue.path.join('.')}: ` : '';
  throw new ValidationError(`invalid request: ${where}${issue.message}`);
}

/** Wipes applications and everything attached to them, plus demo toggles. Keeps audit, configs, staff and scan_sessions. */
function resetDemoData(db: DatabaseSync, watchlistSeed: WatchlistSeedEntry[]): number {
  db.exec('BEGIN IMMEDIATE');
  try {
    const n = (db.prepare('SELECT COUNT(*) AS n FROM applications').get() as { n: number }).n;
    for (const t of ['images', 'scan_attempts', 'side_confirmations', 'applications', 'demo_state', 'watchlist']) {
      db.prepare(`DELETE FROM ${t}`).run();
    }
    seedWatchlist(db, watchlistSeed);
    db.exec('COMMIT');
    return n;
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

export function demoRouter(db: DatabaseSync, opts: { watchlistSeed: WatchlistSeedEntry[] }): Router {
  const r = Router();
  const audit = (payload: Record<string, unknown>) =>
    appendEvent(db, { actor: 'demo', applicationId: null, type: 'DEMO_OVERRIDE', payload });

  r.post('/scanner-fault', (req, res) => {
    const body = parse(schemas.scannerFault, req.body);
    const count = body.fault === null ? 0 : body.count;
    setForcedFault(db, body.fault, count);
    audit({ action: 'SCANNER_FAULT', fault: body.fault, count });
    res.status(204).end();
  });

  r.post('/face-band', (req, res) => {
    const { band } = parse(schemas.faceBand, req.body);
    setFaceBand(db, band);
    audit({ action: 'FACE_BAND', band });
    res.status(204).end();
  });

  r.post('/watchlist', (req, res) => {
    const { fullName, dateOfBirth } = parse(schemas.watchlist, req.body);
    const entry = addWatchlistEntry(db, { fullName, dateOfBirth, reason: DEMO_WATCHLIST_REASON });
    audit({ action: 'WATCHLIST_ADD', entryId: entry.id });
    res.status(201).json(entry);
  });

  r.delete('/watchlist/:id', (req, res) => {
    const entryId = parse(schemas.entryId, req.params.id);
    if (!removeWatchlistEntry(db, entryId)) throw new NotFoundError('watchlist entry not found');
    audit({ action: 'WATCHLIST_REMOVE', entryId });
    res.status(204).end();
  });

  r.post('/reset', (_req, res) => {
    const deletedApplications = resetDemoData(db, opts.watchlistSeed);
    audit({ action: 'RESET', deletedApplications });
    res.status(204).end();
  });

  return r;
}
