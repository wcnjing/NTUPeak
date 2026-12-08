// Server entry point: open the database, seed staff and watchlist, serve the API (and the built client if present).
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { DatabaseSync } from 'node:sqlite';
import express from 'express';
import { openDb, migrate } from './db.js';
import { seedStaff } from './staff.js';
import { seedWatchlist, type WatchlistSeedEntry } from './watchlist.js';
import { ocrDocumentSide, shutdownOcr } from './ocr/ocrSide.js';
import { createApp } from './app.js';

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const WATCHLIST_SEED = join(REPO_ROOT, 'test-documents/out/watchlist-seed.json');
const CLIENT_DIST = join(REPO_ROOT, 'client/dist');

function loadWatchlistSeed(): WatchlistSeedEntry[] {
  if (existsSync(WATCHLIST_SEED)) return JSON.parse(readFileSync(WATCHLIST_SEED, 'utf8')) as WatchlistSeedEntry[];
  console.warn(`watchlist seed not found at ${WATCHLIST_SEED}; watchlist is empty`);
  return [];
}

function seed(db: DatabaseSync, watchlistSeed: WatchlistSeedEntry[]): void {
  seedStaff(db);
  const watchlistEmpty = (db.prepare('SELECT COUNT(*) AS n FROM watchlist').get() as { n: number }).n === 0;
  if (watchlistEmpty) seedWatchlist(db, watchlistSeed);
}

const port = Number(process.env.PORT ?? 3001);
const dbPath = process.env.DB_PATH ?? './data/ekyc.sqlite';
if (dbPath !== ':memory:') mkdirSync(dirname(resolve(dbPath)), { recursive: true });

const db = openDb(dbPath);
migrate(db);
const watchlistSeed = loadWatchlistSeed();
seed(db, watchlistSeed);

const app = createApp(db, { ocr: ocrDocumentSide, watchlistSeed });
if (existsSync(CLIENT_DIST)) {
  app.use(express.static(CLIENT_DIST));
  // Single-page app: unknown non-API paths get index.html (/api/* already ends in createApp's 404).
  app.get('/{*path}', (_req, res) => res.sendFile(join(CLIENT_DIST, 'index.html')));
}

const server = app.listen(port, () => console.log(`eKYC server listening on http://localhost:${port}`));

async function shutdown(): Promise<void> {
  server.close();
  await shutdownOcr();
  db.close();
  process.exit(0);
}
process.on('SIGINT', () => void shutdown());
process.on('SIGTERM', () => void shutdown());
