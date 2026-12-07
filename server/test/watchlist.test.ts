import { describe, it, expect, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';
import type { DatabaseSync } from 'node:sqlite';
import { openDb, migrate } from '../src/db.js';
import { matchWatchlist, seedWatchlist } from '../src/watchlist.js';

const seed = JSON.parse(
  readFileSync(new URL('../../test-documents/out/watchlist-seed.json', import.meta.url), 'utf8'),
) as { fullName: string; dateOfBirth: string | null; reason: string }[];

let db: DatabaseSync;
beforeEach(() => {
  db = openDb(':memory:');
  migrate(db);
  seedWatchlist(db, seed);
});

const lyId = () => (db.prepare("SELECT id FROM watchlist WHERE full_name = 'LY BUNTHOEUN'").get() as { id: number }).id;

describe('watchlist', () => {
  it('matches LY BUNTHOEUN 1990-02-09 from seed', () => {
    expect(matchWatchlist(db, 'LY BUNTHOEUN', '1990-02-09', 0.9)).toEqual({ entryId: lyId(), similarity: 1 });
  });

  it('matching normalizes case and punctuation', () => {
    expect(matchWatchlist(db, 'ly  bunthoeun.', '1990-02-09', 0.9)?.entryId).toBe(lyId());
  });

  it('same name different DOB does not match', () => {
    expect(matchWatchlist(db, 'LY BUNTHOEUN', '1990-02-10', 0.9)).toBeNull();
  });

  it('near-miss spelling LY BUNTHOEURN matches at 0.90', () => {
    const m = matchWatchlist(db, 'LY BUNTHOEURN', '1990-02-09', 0.9);
    expect(m?.entryId).toBe(lyId());
    expect(m!.similarity).toBeGreaterThanOrEqual(0.9);
    expect(m!.similarity).toBeLessThan(1);
  });

  it('applicant with null DOB matches on name alone', () => {
    expect(matchWatchlist(db, 'LY BUNTHOEUN', null, 0.9)).toEqual({ entryId: lyId(), similarity: 1 });
  });

  it('dissimilar name does not match', () => {
    expect(matchWatchlist(db, 'SOK DARA', '1990-02-09', 0.9)).toBeNull();
  });

  it('entry with null DOB matches on name alone', () => {
    seedWatchlist(db, [{ fullName: 'CHAN SOPHEAP', dateOfBirth: null, reason: 'Mock (test)' }]);
    expect(matchWatchlist(db, 'CHAN SOPHEAP', '2001-01-01', 0.9)).not.toBeNull();
  });

  it('null or empty-normalized name never matches', () => {
    seedWatchlist(db, [{ fullName: 'ឈ្មោះ', dateOfBirth: null, reason: 'Mock (test)' }]);
    expect(matchWatchlist(db, null, '1990-02-09', 0.9)).toBeNull();
    expect(matchWatchlist(db, 'លី ប៊ុនធឿន', '1990-02-09', 0.9)).toBeNull();
    expect(matchWatchlist(db, '  ', null, 0.9)).toBeNull();
  });

  it('seeding twice does not duplicate entries', () => {
    seedWatchlist(db, seed);
    expect((db.prepare('SELECT COUNT(*) AS n FROM watchlist').get() as { n: number }).n).toBe(seed.length);
  });
});
