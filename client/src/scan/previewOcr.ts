// Instant on-device OCR preview (browser tesseract.js, same major version as the server).
// MRZ only: the ID-card back (TD1) and passport page (TD3). The front would need the large Khmer model,
// so it gets no preview (empty map → the confirm screen shows a spinner until the server answers).
// tesseract.js is loaded with a dynamic import so it stays out of the main bundle; its worker, core and
// language data come from the library's default CDN on first use.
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

let worker: Promise<Worker> | null = null;

/** One reused worker: legacy engine with the MRZ whitelist (LSTM misreads the '<' filler), as on the server. */
function getWorker(): Promise<Worker> {
  if (!worker) {
    worker = (async () => {
      const mod = await import('tesseract.js');
      const T = ('default' in mod ? mod.default : mod) as typeof import('tesseract.js');
      const w = await T.createWorker('eng', T.OEM.TESSERACT_ONLY, { legacyCore: true, legacyLang: true });
      await w.setParameters({ tessedit_char_whitelist: MRZ_WHITELIST, tessedit_pageseg_mode: T.PSM.SPARSE_TEXT });
      return w;
    })();
    worker.catch(() => { worker = null; }); // retry on the next preview
  }
  return worker;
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
