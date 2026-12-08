import type { DatabaseSync } from 'node:sqlite';
import { nameSimilarity, normalizeName } from '@ntupeak/shared';
import type { WatchlistEntry } from '@ntupeak/shared';

export interface WatchlistSeedEntry { fullName: string; dateOfBirth: string | null; reason: string; }

/** Insert entries not already present (same name, DOB and reason); safe to call on every start. */
export function seedWatchlist(db: DatabaseSync, entries: WatchlistSeedEntry[]): void {
  const exists = db.prepare(
    'SELECT 1 FROM watchlist WHERE full_name = ? AND date_of_birth IS ? AND reason = ?',
  );
  const insert = db.prepare('INSERT INTO watchlist (full_name, date_of_birth, reason) VALUES (?,?,?)');
  for (const e of entries) {
    if (!exists.get(e.fullName, e.dateOfBirth, e.reason)) insert.run(e.fullName, e.dateOfBirth, e.reason);
  }
}

/**
 * Best watchlist match: name similarity >= threshold AND (applicant DOB null OR entry DOB null OR DOBs equal).
 * An unknown applicant DOB matches on name alone (conservative: the hit goes to REVIEW).
 * A name that normalizes to empty (null, Khmer-only, punctuation) is treated as absent and never matches.
 * Ties go to the lowest entry id.
 */
export function matchWatchlist(
  db: DatabaseSync, fullName: string | null, dobIso: string | null, threshold: number,
): { entryId: number; similarity: number } | null {
  if (fullName === null || normalizeName(fullName) === '') return null;
  const rows = db.prepare('SELECT id, full_name, date_of_birth FROM watchlist ORDER BY id').all() as unknown as
    { id: number; full_name: string; date_of_birth: string | null }[];
  let best: { entryId: number; similarity: number } | null = null;
  for (const r of rows) {
    if (normalizeName(r.full_name) === '') continue;
    if (dobIso !== null && r.date_of_birth !== null && r.date_of_birth !== dobIso) continue;
    const similarity = nameSimilarity(fullName, r.full_name);
    if (similarity >= threshold && (best === null || similarity > best.similarity)) {
      best = { entryId: r.id, similarity };
    }
  }
  return best;
}

export function listWatchlist(db: DatabaseSync): WatchlistEntry[] {
  const rows = db.prepare('SELECT id, full_name, date_of_birth, reason FROM watchlist ORDER BY id').all() as unknown as
    { id: number; full_name: string; date_of_birth: string | null; reason: string }[];
  return rows.map((r) => ({ id: r.id, fullName: r.full_name, dateOfBirth: r.date_of_birth, reason: r.reason }));
}

export function addWatchlistEntry(db: DatabaseSync, e: WatchlistSeedEntry): WatchlistEntry {
  const info = db.prepare('INSERT INTO watchlist (full_name, date_of_birth, reason) VALUES (?,?,?)')
    .run(e.fullName, e.dateOfBirth, e.reason);
  return { id: Number(info.lastInsertRowid), ...e };
}

/** Returns false if no entry has that id. */
export function removeWatchlistEntry(db: DatabaseSync, id: number): boolean {
  return Number(db.prepare('DELETE FROM watchlist WHERE id = ?').run(id).changes) > 0;
}
