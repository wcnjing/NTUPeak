// On-device OCR (browser tesseract.js, same major version as the server).
// 1. textReadable(): the auto-capture gate. The scanner only snaps once the still it grabbed can be read:
//    MRZ with valid check digits on the ID-card back (TD1) / passport page (TD3); on the ID-card front,
//    a Latin name and a printed date of birth (Khmer is left to the server: its model is too large here).
// 2. previewOcr(): MRZ preview of a captured side (built, not wired in — Ruling 7).
// tesseract.js is loaded with a dynamic import so it stays out of the main bundle; its worker, core and
// language data come from the library's default CDN on first use (warmTextReader() starts that early).
import { normalizeMrzLines, parseTd1, parseTd3, type FieldMap, type Side } from '@ntupeak/shared';
import type { Line, Page, Worker } from 'tesseract.js';

export interface OcrLine { text: string; confidence: number }

const FORMAT: Partial<Record<Side, 'TD1' | 'TD3'>> = { back: 'TD1', page: 'TD3' };
const MRZ_WHITELIST = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789<';
const MRZ_CROP = 0.35; // MRZ lives in the bottom 35% of the image (as on the server)

function looksLikeMrz(text: string): boolean {
  const s = text.replace(/\s+/g, '');
  if (s.length < 25 || !s.includes('<')) return false;
  return (s.match(/[A-Z0-9<]/g)?.length ?? 0) / s.length >= 0.9;
}

/** Parses the MRZ out of OCR lines for a side; only fields with a value are returned ({} when none). */
export function mrzFromLines(lines: readonly OcrLine[], side: Side, today: Date): FieldMap {
  const format = FORMAT[side];
  if (!format) return {};
  const count = format === 'TD1' ? 3 : 2;
  const candidates = lines.filter((l) => looksLikeMrz(l.text)).slice(-count);
  if (candidates.length !== count) return {};
  const normalized = normalizeMrzLines(candidates.map((l) => l.text), format);
  if (!normalized) return {};
  const conf = candidates.map((l) => l.confidence);
  const fields = format === 'TD1' ? parseTd1(normalized, today, conf) : parseTd3(normalized, today, conf);
  const out: FieldMap = {};
  for (const [name, read] of Object.entries(fields) as [keyof FieldMap, FieldMap[keyof FieldMap]][]) {
    if (read && read.value !== null) out[name] = read;
  }
  return out;
}

function linesOf(page: Page): OcrLine[] {
  const out: OcrLine[] = [];
  for (const b of page.blocks ?? []) for (const p of b.paragraphs) for (const l of p.lines as Line[]) {
    const text = l.text.trim();
    if (text) out.push({ text, confidence: Math.max(0, Math.min(1, l.confidence / 100)) });
  }
  return out;
}

type WorkerKind = 'mrz' | 'latin';
const workers: Partial<Record<WorkerKind, Promise<Worker>>> = {};

/**
 * Reused workers. mrz: legacy engine with the MRZ whitelist (LSTM misreads the '<' filler), as on the
 * server. latin: LSTM English for the card front's printed Latin text.
 */
function getWorker(kind: WorkerKind = 'mrz'): Promise<Worker> {
  let w = workers[kind];
  if (!w) {
    w = (async () => {
      const mod = await import('tesseract.js');
      const T = ('default' in mod ? mod.default : mod) as typeof import('tesseract.js');
      if (kind === 'latin') return T.createWorker('eng', T.OEM.LSTM_ONLY);
      const mrz = await T.createWorker('eng', T.OEM.TESSERACT_ONLY, { legacyCore: true, legacyLang: true });
      await mrz.setParameters({ tessedit_char_whitelist: MRZ_WHITELIST, tessedit_pageseg_mode: T.PSM.SPARSE_TEXT });
      return mrz;
    })();
    w.catch(() => { delete workers[kind]; }); // retry on the next read
    workers[kind] = w;
  }
  return w;
}

/** Bottom strip holding the MRZ, or undefined when the image size can't be read here. */
async function mrzRectangle(image: Blob) {
  if (typeof createImageBitmap !== 'function') return undefined;
  try {
    const bmp = await createImageBitmap(image);
    const { width, height } = bmp;
    bmp.close();
    const top = Math.floor(height * (1 - MRZ_CROP));
    return { left: 0, top, width, height: height - top };
  } catch {
    return undefined;
  }
}

/**
 * Best-effort preview of a captured side, shown greyed while the server reads it. Never relied on: the server's
 * `merged` replaces it entirely, and callers treat a rejection like "no preview".
 */
export async function previewOcr(image: Blob, side: Side): Promise<FieldMap> {
  if (!FORMAT[side]) return {};
  const w = await getWorker();
  const rectangle = await mrzRectangle(image);
  const { data } = await w.recognize(image, rectangle ? { rectangle } : {}, { blocks: true, text: true });
  return mrzFromLines(linesOf(data), side, new Date());
}

// ---- auto-capture gate ----

const MRZ_CHECKED = ['documentNumber', 'dateOfBirth', 'expiryDate'] as const;

/** Back / passport page: the MRZ parses, its check digits for number, birth and expiry all pass, and a name is read. */
export function mrzReadable(lines: readonly OcrLine[], side: Side, today: Date): boolean {
  const f = mrzFromLines(lines, side, today);
  return MRZ_CHECKED.every((n) => f[n]?.checkDigitValid === true) && !!f.fullName?.value;
}

const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
const MIN_LINE_CONFIDENCE = 0.6;
/** Words that make a capitalised line a label or header, not a name. */
const NOT_NAME = new Set([
  'NAME', 'DATE', 'OF', 'BIRTH', 'SEX', 'EXPIRY', 'ID', 'NO', 'TEST', 'NATIONAL', 'IDENTITY', 'CARD', 'SPECIMEN',
  'DOCUMENT', 'NOT', 'VALID', 'FOR', 'IDENTIFICATION', 'KINGDOM', 'CAMBODIA', 'ADDRESS', 'ISSUED', 'BY', 'KHMER',
]);

/** A real calendar date printed as `DD MON YYYY` or `DD.MM.YYYY` (also `-` or `/`). */
export function hasPrintedDate(text: string): boolean {
  const u = text.toUpperCase();
  let m = /\b(\d{1,2})\s+([A-Z]{3})\s+(\d{4})\b/.exec(u);
  let day: number, month: number, year: number;
  if (m) { day = Number(m[1]); month = MONTHS.indexOf(m[2]) + 1; year = Number(m[3]); }
  else {
    m = /\b(\d{1,2})[./-](\d{1,2})[./-](\d{4})\b/.exec(u);
    if (!m) return false;
    day = Number(m[1]); month = Number(m[2]); year = Number(m[3]);
  }
  if (month < 1 || month > 12 || year < 1900 || year > 2100) return false;
  const d = new Date(Date.UTC(year, month - 1, day));
  return d.getUTCMonth() === month - 1 && d.getUTCDate() === day;
}

/** Two or more capitalised Latin words, none of them a label word (e.g. "SOK DARA"). */
export function isLatinName(text: string): boolean {
  const words = text.trim().split(/\s+/);
  return words.length >= 2 && words.every((w) => /^[A-Z][A-Z'-]+$/.test(w) && !NOT_NAME.has(w));
}

/** ID-card front: a Latin name line and a printed date, each read with reasonable confidence. */
export function frontReadable(lines: readonly OcrLine[]): boolean {
  const sure = lines.filter((l) => l.confidence >= MIN_LINE_CONFIDENCE);
  return sure.some((l) => isLatinName(l.text)) && sure.some((l) => hasPrintedDate(l.text));
}

/** Starts loading the OCR engine for a side, so the first read doesn't wait for the download. */
export function warmTextReader(side: Side): void {
  getWorker(side === 'front' ? 'latin' : 'mrz').catch(() => {});
}

/** Can the text on this still be read? Rejects if the OCR engine can't load (callers decide what that means). */
export async function textReadable(image: Blob, side: Side, today = new Date()): Promise<boolean> {
  if (side === 'front') {
    const w = await getWorker('latin');
    const { data } = await w.recognize(image, {}, { blocks: true, text: true });
    return frontReadable(linesOf(data));
  }
  const w = await getWorker('mrz');
  const rectangle = await mrzRectangle(image);
  const { data } = await w.recognize(image, rectangle ? { rectangle } : {}, { blocks: true, text: true });
  return mrzReadable(linesOf(data), side, today);
}
