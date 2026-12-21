#!/usr/bin/env node
// Builds the whole app in Vercel's Build Output API format (.vercel/output), which Vercel deploys as-is:
//   static/          the built React client (client/dist)
//   functions/api.func   the Express API as one Node function (server/src/vercel.ts bundled by esbuild;
//                    tesseract.js stays a real package because it starts worker threads from its own files)
//   config.json      routes: /api/* → the function, everything else → the SPA's index.html
// Run after `npm run build` (the client). Usage: node scripts/build-vercel.mjs
import { cp, mkdir, rm, writeFile } from 'node:fs/promises';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { nodeFileTrace } from '@vercel/nft';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const OUT = join(ROOT, '.vercel/output');
const FUNC = join(OUT, 'functions/api.func');
const EXTERNAL = ['tesseract.js'];

await rm(OUT, { recursive: true, force: true });
await mkdir(FUNC, { recursive: true });

// 1. Static client
await cp(join(ROOT, 'client/dist'), join(OUT, 'static'), { recursive: true });

// 2. API function: one ESM bundle, plus the files the external packages need at run time
const entry = join(FUNC, 'index.mjs');
await build({
  entryPoints: [join(ROOT, 'server/src/vercel.ts')],
  outfile: entry,
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node24',
  external: EXTERNAL,
  // Express and friends are CommonJS: give the ESM bundle a require().
  banner: { js: "import { createRequire as __cr } from 'node:module'; const require = __cr(import.meta.url);" },
  logLevel: 'warning',
});
const shim = join(ROOT, '.vercel/trace-entry.mjs');
await writeFile(shim, EXTERNAL.map((p) => `import '${p}';`).join('\n'));
const { fileList } = await nodeFileTrace([shim], { base: ROOT });
const files = new Set(fileList);
// The whole tesseract packages: worker scripts and wasm cores are loaded by computed paths.
for (const pkg of ['tesseract.js', 'tesseract.js-core']) files.add(`node_modules/${pkg}`);
for (const f of files) {
  if (f === relative(ROOT, shim)) continue;
  const dest = join(FUNC, f);
  await mkdir(dirname(dest), { recursive: true });
  await cp(join(ROOT, f), dest, { recursive: true, dereference: true });
}
await rm(shim);
await writeFile(join(FUNC, 'package.json'), JSON.stringify({ type: 'module' }));
await writeFile(join(FUNC, '.vc-config.json'), JSON.stringify({
  runtime: 'nodejs24.x', handler: 'index.mjs', launcherType: 'Nodejs', shouldAddHelpers: false,
  maxDuration: 300, memory: 2048,
}, null, 2));

// 3. Routes
await writeFile(join(OUT, 'config.json'), JSON.stringify({
  version: 3,
  routes: [
    { src: '^/api(/.*)?$', dest: '/api' },
    { handle: 'filesystem' },
    { src: '/(.*)', dest: '/index.html' },
  ],
}, null, 2));

console.log(`Vercel output written to ${relative(ROOT, OUT)} (${files.size} runtime files for the API function)`);
