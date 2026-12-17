#!/usr/bin/env node
// Fills the reviewer console's queue with demo applications, each flagged for a different reason.
// Drives the real customer API with the synthetic SPECIMEN cards in test-documents/out/png (fictional people, no real IDs),
// so the server reads every card for real. The selfie is a plain grey silhouette (no face).
//
//   node scripts/seed-review-demos.mjs            # dev server on http://localhost:3001
//   API=http://localhost:4000 node scripts/seed-review-demos.mjs
import { readFile } from 'node:fs/promises';
import { crc32, deflateSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';

const API = process.env.API ?? 'http://localhost:3001';
const DOCS = fileURLToPath(new URL('../test-documents/out/png/', import.meta.url));
const QUALITY = JSON.stringify({ luminance: 0.55, glareRatio: 0.01, blurVariance: 260, cardInFrame: true });

/** Each case ends up in review for a different reason. `band` forces the mock face match score for that one application. */
const ALL_CASES = [
  { label: 'Watchlist hit', doc: '04-watchlist-id', type: 'ID_CARD' },
  { label: 'Front name differs from MRZ name', doc: '05-name-mismatch-id', type: 'ID_CARD' },
  { label: 'Front date of birth differs from MRZ', doc: '06-dob-mismatch-id', type: 'ID_CARD' },
  { label: 'Bad document-number check digit', doc: '07-bad-checkdigit-id', type: 'ID_CARD' },
  { label: 'Selfie only partly matches (passport)', doc: '08-clean-passport', type: 'PASSPORT', band: 'low' },
  { label: 'Selfie only partly matches + duplicate card', doc: '01-clean-id', type: 'ID_CARD', band: 'low' },
];
// ONLY=4,6 runs just those cases (1-based).
const CASES = process.env.ONLY ? ALL_CASES.filter((_, i) => process.env.ONLY.split(',').map(Number).includes(i + 1)) : ALL_CASES;

/** A 240×320 grey head-and-shoulders silhouette as PNG bytes. */
function silhouettePng(w = 240, h = 320) {
  const raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) {
    raw[y * (w * 3 + 1)] = 0;
    for (let x = 0; x < w; x++) {
      const head = (x - w / 2) ** 2 / 55 ** 2 + (y - 120) ** 2 / 65 ** 2 <= 1;
      const body = y > 205 && (x - w / 2) ** 2 / 110 ** 2 + (y - 330) ** 2 / 125 ** 2 <= 1;
      const v = head || body ? 150 : 222;
      raw.fill(v, y * (w * 3 + 1) + 1 + x * 3, y * (w * 3 + 1) + 4 + x * 3);
    }
  }
  const chunk = (type, data) => {
    const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
    const td = Buffer.concat([Buffer.from(type), data]);
    const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
    return Buffer.concat([len, td, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0)),
  ]);
}

async function call(method, path, { token, json, form } = {}) {
  const headers = {};
  if (token) headers['X-App-Token'] = token;
  let body;
  if (json) { headers['Content-Type'] = 'application/json'; body = JSON.stringify(json); }
  if (form) body = form;
  const res = await fetch(`${API}/api${path}`, { method, headers, body });
  const text = await res.text();
  if (!res.ok) throw new Error(`${method} ${path} → ${res.status} ${text}`);
  return text ? JSON.parse(text) : undefined;
}

const imageForm = (bytes, name, extra = {}) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(extra)) f.set(k, v);
  f.set('image', new Blob([bytes], { type: 'image/png' }), name);
  return f;
};

async function runCase(c, i) {
  const phone = `+85512${String(900000 + i).padStart(6, '0')}`;
  const app = await call('POST', '/applications', { json: { phone, otp: '123456' } });
  const p = `/applications/${app.id}`;
  const token = app.token;
  await call('POST', `${p}/consent`, { token });
  await call('POST', `${p}/document-type`, { token, json: { documentType: c.type } });
  const sides = c.type === 'PASSPORT' ? ['page'] : ['front', 'back'];
  for (const side of sides) {
    const file = `${c.doc}-${side}.png`;
    const bytes = await readFile(DOCS + file);
    // Like a customer: rescan when the card can't be confirmed yet; after a few failed reads the server hands the side to a human.
    for (let attempt = 1; ; attempt++) {
      await call('POST', `${p}/scans`, { token, form: imageForm(bytes, file, { side, quality: QUALITY }) });
      try { await call('POST', `${p}/scans/${side}/confirm`, { token }); break; } catch (e) {
        if (attempt >= 4 || !String(e.message).includes('409')) throw e;
      }
    }
  }
  if (c.band) await call('POST', '/demo/face-band', { json: { band: c.band } });
  await call('POST', `${p}/selfie`, { token, form: imageForm(silhouettePng(), 'selfie.png') });
  await call('PUT', `${p}/details`, { token, json: { address: 'Phnom Penh, Daun Penh', occupation: 'EMPLOYEE', purpose: 'SAVINGS' } });
  const out = await call('POST', `${p}/submit`, { token });
  console.log(`${app.reference.padEnd(10)} ${out.status.padEnd(10)} ${c.label}`);
}

console.log(`Creating ${CASES.length} demo applications on ${API} …`);
for (const [i, c] of CASES.entries()) {
  try { await runCase(c, i); } catch (e) { console.error(`FAILED   ${c.label}: ${e.message}`); process.exitCode = 1; }
}
