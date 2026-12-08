// On-device OCR (browser tesseract.js, same major version as the server).
// 1. textReadable(): the auto-capture gate. The scanner only snaps once the still it grabbed can be read:
//    MRZ with valid check digits on the ID-card back (TD1) / passport page (TD3); on the ID-card front,
//    a Latin name and a printed date of birth (Khmer is left to the server: its model is too large here).
// 2. previewOcr(): MRZ preview of a captured side (built, not wired in — Ruling 7).
// tesseract.js is loaded with a dynamic import so it stays out of the main bundle; its worker, core and
// language data come from the library's default CDN on first use (warmTextReader() starts that early).
import { normalizeMrzLines, parseTd1, parseTd3, readFrontText, type FieldMap, type Side } from '@ntupeak/shared';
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

/** ID-card front: the shared label-free reader (same as the server) finds a Latin name and a birth date. */
export function frontReadable(lines: readonly OcrLine[], today: Date): boolean {
  const r = readFrontText(lines, today);
  return r.name !== null && r.dateOfBirth !== null;
}

/** Starts loading the OCR engine for a side, so the first read doesn't wait for the download. */
export function warmTextReader(side: Side): void {
  getWorker(side === 'front' ? 'latin' : 'mrz').catch(() => {});
}

/** Retry a tilted card at either angle inside the padded document crop. */
async function straightenedFront(image: Blob, worker: Worker): Promise<Blob | false> {
  if (typeof createImageBitmap !== 'function') return false;
  const bitmap = await createImageBitmap(image);
  try {
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    if (!ctx) return false;
    for (const angle of [-Math.PI / 18, Math.PI / 18]) {
      canvas.width = bitmap.width;
      canvas.height = bitmap.height;
      ctx.imageSmoothingQuality = 'high';
      ctx.fillStyle = '#c8c8c8';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.translate(canvas.width / 2, canvas.height / 2);
      ctx.rotate(angle);
      ctx.drawImage(bitmap, -bitmap.width / 2, -bitmap.height / 2);
      const frame = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const pixels = frame.data;
      for (let i = 0; i < pixels.length; i += 4) {
        const gray = 0.299 * pixels[i] + 0.587 * pixels[i + 1] + 0.114 * pixels[i + 2];
        pixels[i] = pixels[i + 1] = pixels[i + 2] = gray;
      }
      ctx.putImageData(frame, 0, 0);
      const still = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.95));
      if (!still) continue;
      const sparseText = { rectangle: undefined, tessedit_pageseg_mode: '11' };
      const { data } = await worker.recognize(still, sparseText, { blocks: true, text: true });
      if (frontReadable(linesOf(data), new Date())) return still;
    }
    return false;
  } finally {
    bitmap.close();
  }
}

/** Can the text on this still be read? Rejects if the OCR engine can't load (callers decide what that means). */
export async function textReadable(image: Blob, side: Side, today = new Date()): Promise<boolean | Blob> {
  if (side === 'front') {
    const w = await getWorker('latin');
    const { data } = await w.recognize(image, {}, { blocks: true, text: true });
    return frontReadable(linesOf(data), today) || straightenedFront(image, w);
  }
  const w = await getWorker('mrz');
  const rectangle = await mrzRectangle(image);
  const { data } = await w.recognize(image, rectangle ? { rectangle } : {}, { blocks: true, text: true });
  return mrzReadable(linesOf(data), side, today);
}
