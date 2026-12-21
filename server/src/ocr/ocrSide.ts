// Server-side (official) OCR of one document side, using tesseract.js.
//
// Two lazily created, reused workers:
//   - 'eng'      legacy Tesseract engine, MRZ char whitelist, sparse-text layout.
//                The LSTM engine misreads the bold Courier '<' filler as 'K'/'L';
//                the legacy classifier reads it reliably.
//   - 'khm+eng'  LSTM engine for the visual inspection zone (labelled fields).
// Language data is downloaded on first use and cached under node_modules/.cache (or OCR_CACHE_DIR;
// on Vercel, /tmp, the only writable folder).
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createWorker, OEM, PSM, type Worker, type Page, type Line } from 'tesseract.js';
import { normalizeMrzLines, parseTd1, parseTd3, readFrontText } from '@ntupeak/shared';
import type { DocumentType, FieldMap, FieldName, ReadField, Side } from '@ntupeak/shared';

type WorkerKey = 'eng' | 'khm+eng';

const CACHE_ROOT = process.env.OCR_CACHE_DIR ? process.env.OCR_CACHE_DIR.replace(/\/?$/, '/')
  : process.env.VERCEL ? '/tmp/ntupeak-tesseract/'
  : fileURLToPath(new URL('../../../node_modules/.cache/ntupeak-tesseract/', import.meta.url));
const MRZ_WHITELIST = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789<';
const MRZ_CROP = 0.35; // MRZ lives in the bottom 35% of the image

const workers = new Map<WorkerKey, Promise<Worker>>();

async function makeWorker(key: WorkerKey): Promise<Worker> {
  if (key === 'eng') {
    // Separate cache dir: legacy and LSTM-only eng.traineddata share a file name.
    const cachePath = CACHE_ROOT + 'legacy';
    mkdirSync(cachePath, { recursive: true });
    const w = await createWorker('eng', OEM.TESSERACT_ONLY, { cachePath, legacyCore: true, legacyLang: true });
    await w.setParameters({ tessedit_char_whitelist: MRZ_WHITELIST, tessedit_pageseg_mode: PSM.SPARSE_TEXT });
    return w;
  }
  const cachePath = CACHE_ROOT + 'lstm';
  mkdirSync(cachePath, { recursive: true });
  return createWorker(['khm', 'eng'], OEM.LSTM_ONLY, { cachePath });
}

function getWorker(key: WorkerKey): Promise<Worker> {
  let p = workers.get(key);
  if (!p) {
    p = makeWorker(key);
    p.catch(() => workers.delete(key));
    workers.set(key, p);
  }
  return p;
}

export async function shutdownOcr(): Promise<void> {
  const all = [...workers.values()];
  workers.clear();
  await Promise.all(all.map(async (p) => (await p.catch(() => null))?.terminate()));
}

// ---- helpers ----

interface OcrLine { text: string; confidence: number }

function linesOf(page: Page): OcrLine[] {
  const out: OcrLine[] = [];
  for (const b of page.blocks ?? []) for (const p of b.paragraphs) for (const l of p.lines as Line[]) {
    const text = l.text.trim();
    if (text) out.push({ text, confidence: Math.max(0, Math.min(1, l.confidence / 100)) });
  }
  return out;
}

async function recognize(key: WorkerKey, image: Uint8Array, rectangle?: Rect): Promise<Page> {
  const w = await getWorker(key);
  const { data } = await w.recognize(Buffer.from(image), rectangle ? { rectangle } : {}, { blocks: true, text: true });
  return data;
}

interface Rect { left: number; top: number; width: number; height: number }

/** Pixel size from the PNG / JPEG / WebP header, or null if unrecognised. */
export function imageSize(b: Uint8Array): { width: number; height: number } | null {
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const ascii = (o: number, n: number) => String.fromCharCode(...b.subarray(o, o + n));
  if (b.length >= 24 && b[0] === 0x89 && ascii(1, 3) === 'PNG') {
    return { width: dv.getUint32(16), height: dv.getUint32(20) };
  }
  if (b.length >= 4 && b[0] === 0xff && b[1] === 0xd8) {
    let o = 2;
    while (o + 9 < b.length) {
      if (b[o] !== 0xff) { o++; continue; }
      const marker = b[o + 1];
      if (marker === 0xff) { o++; continue; }
      if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) { o += 2; continue; }
      const len = dv.getUint16(o + 2);
      if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
        return { height: dv.getUint16(o + 5), width: dv.getUint16(o + 7) };
      }
      o += 2 + len;
    }
    return null;
  }
  if (b.length >= 30 && ascii(0, 4) === 'RIFF' && ascii(8, 4) === 'WEBP') {
    const chunk = ascii(12, 4);
    if (chunk === 'VP8 ') return { width: dv.getUint16(26, true) & 0x3fff, height: dv.getUint16(28, true) & 0x3fff };
    if (chunk === 'VP8L') {
      const bits = dv.getUint32(21, true);
      return { width: (bits & 0x3fff) + 1, height: ((bits >> 14) & 0x3fff) + 1 };
    }
    if (chunk === 'VP8X') {
      const u24 = (o: number) => b[o] | (b[o + 1] << 8) | (b[o + 2] << 16);
      return { width: u24(24) + 1, height: u24(27) + 1 };
    }
  }
  return null;
}

// ---- MRZ ----

const MRZ_CHARS = /[A-Z0-9<]/g;

function looksLikeMrz(text: string): boolean {
  const s = text.replace(/\s+/g, '');
  if (s.length < 25 || !s.includes('<')) return false;
  return (s.match(MRZ_CHARS)?.length ?? 0) / s.length >= 0.9;
}

// Country-code positions are letters; map common digit misreads back.
const TO_LETTER: Record<string, string> = { '0': 'O', '1': 'I', '5': 'S', '8': 'B' };
const LETTER_POS: Record<'TD1' | 'TD3', number[][]> = {
  TD1: [[2, 3, 4], [15, 16, 17], []],
  TD3: [[2, 3, 4], [10, 11, 12]],
};

function repairLetters(lines: string[], format: 'TD1' | 'TD3'): string[] {
  return lines.map((line, i) => {
    const chars = [...line];
    for (const p of LETTER_POS[format][i]) chars[p] = TO_LETTER[chars[p]] ?? chars[p];
    return chars.join('');
  });
}

const MRZ_FIELDS: FieldName[] = ['fullName', 'dateOfBirth', 'documentNumber', 'expiryDate', 'sex', 'nationality'];

function parseMrz(lines: OcrLine[], format: 'TD1' | 'TD3', today: Date): FieldMap | null {
  const count = format === 'TD1' ? 3 : 2;
  const candidates = lines.filter((l) => looksLikeMrz(l.text)).slice(-count);
  if (candidates.length !== count) return null;
  const normalized = normalizeMrzLines(candidates.map((l) => l.text), format);
  if (!normalized) return null;
  const repaired = repairLetters(normalized, format);
  const conf = candidates.map((l) => l.confidence);
  return format === 'TD1' ? parseTd1(repaired, today, conf) : parseTd3(repaired, today, conf);
}

async function readMrz(image: Uint8Array, format: 'TD1' | 'TD3', today: Date): Promise<{ fields: FieldMap | null; text: string }> {
  const size = imageSize(image);
  if (size) {
    const top = Math.floor(size.height * (1 - MRZ_CROP));
    const page = await recognize('eng', image, { left: 0, top, width: size.width, height: size.height - top });
    const fields = parseMrz(linesOf(page), format, today);
    if (fields) return { fields, text: page.text };
  }
  // Unknown format or MRZ not in the bottom crop: try the whole image.
  const page = await recognize('eng', image);
  return { fields: parseMrz(linesOf(page), format, today), text: page.text };
}

// ---- visual inspection zone ----

const KHMER = /[ក-៿]/;
const KHMER_RUN = /[ក-៿][ក-៿\s]*/;
const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];

const viz = (value: string | null, confidence: number): ReadField =>
  ({ value, confidence: value === null ? 0 : confidence, checkDigitValid: null, source: 'VIZ' });

const label = (text: string) => text.toUpperCase().replace(/[^A-Z ]/g, ' ').replace(/\s+/g, ' ').trim();

/** Line after the first line satisfying `isLabel`, or null. */
function after(lines: OcrLine[], isLabel: (l: OcrLine) => boolean): OcrLine | null {
  const i = lines.findIndex(isLabel);
  return i >= 0 && i + 1 < lines.length ? lines[i + 1] : null;
}

function latinName(line: OcrLine | null): { value: string; confidence: number } | null {
  if (!line) return null;
  const value = line.text.toUpperCase().replace(/\s+/g, ' ').trim();
  return /^[A-Z][A-Z' -]*$/.test(value) ? { value, confidence: line.confidence } : null;
}

/** `DD MON YYYY` → ISO date, or null if absent / not a calendar date. */
export function parsePrintedDate(text: string): string | null {
  const m = /\b(\d{1,2})\s+([A-Z]{3})\s+(\d{4})\b/.exec(text.toUpperCase());
  if (!m) return null;
  const day = Number(m[1]);
  const month = MONTHS.indexOf(m[2]) + 1;
  const year = Number(m[3]);
  if (month === 0) return null;
  const d = new Date(Date.UTC(year, month - 1, day));
  if (d.getUTCFullYear() !== year || d.getUTCMonth() !== month - 1 || d.getUTCDate() !== day) return null;
  return `${m[3]}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

/**
 * ID-card front fields from OCR lines: the labelled layout first ("NAME" → next line), then, for
 * anything the labels didn't give, the shared label-free reader — the same one the phone's
 * auto-capture check uses, so a still the phone accepts is one the server can read.
 */
export function frontFields(lines: readonly OcrLine[], today: Date): FieldMap {
  const ls = [...lines];
  const name = latinName(after(ls, (l) => label(l.text) === 'NAME'));

  const khLine = after(ls, (l) => l.text.includes('ឈ្មោះ'));
  const khMatch = khLine && !khLine.text.includes('ឈ្មោះ') ? KHMER_RUN.exec(khLine.text) : null;
  const khmer = khMatch && KHMER.test(khMatch[0]) ? khMatch[0].replace(/\s+/g, ' ').trim() : null;

  const dobLine = after(ls, (l) => label(l.text).startsWith('DATE OF BIRTH'));
  const dob = dobLine ? parsePrintedDate(dobLine.text) : null;

  const free = readFrontText(lines, today);
  return {
    printedName: name ? viz(name.value, name.confidence) : viz(free.name?.value ?? null, free.name?.confidence ?? 0),
    printedNameKhmer: khmer ? viz(khmer, khLine?.confidence ?? 0)
      : viz(free.khmerName?.value ?? null, free.khmerName?.confidence ?? 0),
    printedDateOfBirth: dob ? viz(dob, dobLine?.confidence ?? 0)
      : viz(free.dateOfBirth?.value ?? null, free.dateOfBirth?.confidence ?? 0),
  };
}

function passportName(lines: OcrLine[]): ReadField {
  const surname = latinName(after(lines, (l) => label(l.text) === 'SURNAME'));
  const given = latinName(after(lines, (l) => label(l.text) === 'GIVEN NAMES'));
  if (!surname || !given) return viz(null, 0);
  return viz(`${surname.value} ${given.value}`, Math.min(surname.confidence, given.confidence));
}

function emptyMrz(): FieldMap {
  const out: FieldMap = {};
  for (const n of MRZ_FIELDS) out[n] = { value: null, confidence: 0, checkDigitValid: null, source: 'MRZ' };
  return out;
}

// ---- entry point ----

export async function ocrDocumentSide(
  image: Uint8Array, documentType: DocumentType, side: Side, today: Date,
): Promise<{ fields: FieldMap; rawText: string }> {
  if (documentType === 'ID_CARD' && side === 'front') {
    const page = await recognize('khm+eng', image);
    return { fields: frontFields(linesOf(page), today), rawText: page.text };
  }
  if (documentType === 'ID_CARD' && side === 'back') {
    const mrz = await readMrz(image, 'TD1', today);
    return { fields: mrz.fields ?? emptyMrz(), rawText: mrz.text };
  }
  if (documentType === 'PASSPORT' && side === 'page') {
    const mrz = await readMrz(image, 'TD3', today);
    const page = await recognize('khm+eng', image);
    return {
      fields: { ...(mrz.fields ?? emptyMrz()), printedName: passportName(linesOf(page)) },
      rawText: `${page.text}\n${mrz.text}`,
    };
  }
  throw new Error(`invalid side ${side} for ${documentType}`);
}
