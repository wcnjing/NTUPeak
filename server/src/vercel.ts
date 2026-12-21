// Vercel serverless entry: the same Express app as main.ts, without a listener.
// Vercel's file system is read-only except /tmp, so the SQLite database lives there. It is per instance
// and wiped when the instance is recycled: fine for a demo, not for real data.
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import { openDb, migrate } from './db.js';
import { seedStaff } from './staff.js';
import { seedWatchlist, type WatchlistSeedEntry } from './watchlist.js';
import { ocrDocumentSide } from './ocr/ocrSide.js';
import { createApp } from './app.js';
import watchlistSeed from '../../test-documents/out/watchlist-seed.json' with { type: 'json' };

const dbPath = process.env.DB_PATH ?? '/tmp/ntupeak/ekyc.sqlite';
mkdirSync(dirname(dbPath), { recursive: true });

const db: DatabaseSync = openDb(dbPath);
migrate(db);
seedStaff(db);
if ((db.prepare('SELECT COUNT(*) AS n FROM watchlist').get() as { n: number }).n === 0) {
  seedWatchlist(db, watchlistSeed as WatchlistSeedEntry[]);
}

export default createApp(db, { ocr: ocrDocumentSide, watchlistSeed: watchlistSeed as WatchlistSeedEntry[] });
