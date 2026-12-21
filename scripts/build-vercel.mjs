#!/usr/bin/env node
// Builds the Vercel deployment in Build Output API format (.vercel/output):
//   static/      the built React client (client/dist)
//   config.json  routes: /api/* → forwarded to the API server on Render, everything else → the SPA's index.html
// The API is NOT run on Vercel: Vercel starts several server copies, each with its own SQLite file in /tmp, so an
// application made on one copy was "not found" on the next and the app jumped back to Welcome. Render runs one.
// API_ORIGIN overrides the Render address. Run after `npm run build` (the client). Usage: node scripts/build-vercel.mjs
import { cp, mkdir, rm, writeFile } from 'node:fs/promises';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const OUT = join(ROOT, '.vercel/output');
const API_ORIGIN = (process.env.API_ORIGIN ?? 'https://ntupeak-api.onrender.com').replace(/\/$/, '');

await rm(OUT, { recursive: true, force: true });
await mkdir(OUT, { recursive: true });
await cp(join(ROOT, 'client/dist'), join(OUT, 'static'), { recursive: true });
await writeFile(join(OUT, 'config.json'), JSON.stringify({
  version: 3,
  routes: [
    { src: '^/api(/.*)?$', dest: `${API_ORIGIN}/api$1` },
    { handle: 'filesystem' },
    { src: '/(.*)', dest: '/index.html' },
  ],
}, null, 2));

console.log(`Vercel output written to ${relative(ROOT, OUT)}; /api/* → ${API_ORIGIN}`);
