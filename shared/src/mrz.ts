import type { FieldMap, ReadField } from './types.ts';

const WEIGHTS = [7, 3, 1];

function charValue(c: string): number {
  if (c === '<') return 0;
  if (c >= '0' && c <= '9') return c.charCodeAt(0) - 48;
  if (c >= 'A' && c <= 'Z') return c.charCodeAt(0) - 55;
  return 0;
}

/** ICAO 9303 check digit (weights 7-3-1; '<'=0, A=10..Z=35). */
export function checkDigit(s: string): number {
  let sum = 0;
  for (let i = 0; i < s.length; i++) sum += charValue(s[i]) * WEIGHTS[i % 3];
  return sum % 10;
}

/** MRZ YYMMDD -> ISO date, or null if not a real calendar date. */
export function mrzDate(yymmdd: string, kind: 'dob' | 'expiry', today: Date): string | null {
  if (!/^\d{6}$/.test(yymmdd)) return null;
  const yy = Number(yymmdd.slice(0, 2));
  const mm = Number(yymmdd.slice(2, 4));
  const dd = Number(yymmdd.slice(4, 6));
  let year = 2000 + yy;
  if (kind === 'dob') {
    const cand = Date.UTC(year, mm - 1, dd);
    if (cand > today.getTime()) year -= 100;
  }
  const t = new Date(Date.UTC(year, mm - 1, dd));
  if (t.getUTCFullYear() !== year || t.getUTCMonth() !== mm - 1 || t.getUTCDate() !== dd) return null;
  const p = (n: number, w: number) => String(n).padStart(w, '0');
  return `${p(year, 4)}-${p(mm, 2)}-${p(dd, 2)}`;
}

// ---- normalization ----

// Digit positions (0-based) per format and line index.
const DIGIT_POS: Record<string, Set<number>[]> = {
  TD1: [
    new Set([14]),
    new Set([0, 1, 2, 3, 4, 5, 6, 8, 9, 10, 11, 12, 13, 14, 29]),
    new Set(),
  ],
  TD3: [
    new Set(),
    new Set([9, 13, 14, 15, 16, 17, 18, 19, 21, 22, 23, 24, 25, 26, 27, 42, 43]),
  ],
};

const TO_DIGIT: Record<string, string> = { O: '0', I: '1', B: '8', S: '5' };

function normalizeWith(raw: string, width: number, digits: Set<number>): string | null {
  let s = raw.toUpperCase().replace(/\s+/g, '');
  if (Math.abs(s.length - width) > 2) return null;
  if (s.length > width) s = s.slice(0, width);
  else s = s.padEnd(width, '<');
  let out = '';
  for (let i = 0; i < s.length; i++) out += digits.has(i) && TO_DIGIT[s[i]] ? TO_DIGIT[s[i]] : s[i];
  return out;
}

/** Normalize one line. Digit-position table is chosen by width (30=TD1, 44=TD3) and line index. */
export function normalizeMrzLine(raw: string, width: number, lineIndex = 1): string | null {
  const table = width === 30 ? DIGIT_POS.TD1 : width === 44 ? DIGIT_POS.TD3 : undefined;
  return normalizeWith(raw, width, table?.[lineIndex] ?? new Set());
}

export function normalizeMrzLines(lines: string[], format: 'TD1' | 'TD3'): string[] | null {
  const width = format === 'TD1' ? 30 : 44;
  const count = format === 'TD1' ? 3 : 2;
  if (lines.length !== count) return null;
  const out: string[] = [];
  for (let i = 0; i < count; i++) {
    const n = normalizeWith(lines[i], width, DIGIT_POS[format][i]);
    if (n === null) return null;
    out.push(n);
  }
  return out;
}

// ---- parsing ----

function field(value: string | null, conf: number, valid: boolean | null): ReadField {
  return {
    value,
    confidence: value === null ? 0 : valid === false ? Math.min(conf, 0.5) : conf,
    checkDigitValid: valid,
    source: 'MRZ',
  };
}

function cleanName(s: string): string {
  return s.replace(/</g, ' ').replace(/\s+/g, ' ').trim();
}

function sexOf(c: string): 'M' | 'F' | null {
  return c === 'M' ? 'M' : c === 'F' ? 'F' : null;
}

function checked(data: string, cd: string): boolean {
  return /^\d$/.test(cd) && checkDigit(data) === Number(cd);
}

function common(
  docNo: string, docCd: string, dob: string, dobCd: string, sex: string,
  exp: string, expCd: string, nat: string, name: string,
  confs: { doc: number; l2: number; name: number }, today: Date,
): FieldMap {
  return {
    documentNumber: field(docNo.replace(/</g, '') || null, confs.doc, checked(docNo, docCd)),
    dateOfBirth: field(mrzDate(dob, 'dob', today), confs.l2, checked(dob, dobCd)),
    expiryDate: field(mrzDate(exp, 'expiry', today), confs.l2, checked(exp, expCd)),
    sex: field(sexOf(sex), confs.l2, null),
    nationality: field(nat.replace(/</g, '') || null, confs.l2, null),
    fullName: field(cleanName(name) || null, confs.name, null),
  };
}

const FIELD_NAMES = ['documentNumber', 'dateOfBirth', 'expiryDate', 'sex', 'nationality', 'fullName'] as const;

function emptyFields(): FieldMap {
  const out: FieldMap = {};
  for (const n of FIELD_NAMES) out[n] = { value: null, confidence: 0, checkDigitValid: null, source: 'MRZ' };
  return out;
}

function safeLines(lines: unknown, format: 'TD1' | 'TD3'): string[] | null {
  if (!Array.isArray(lines) || lines.some((l) => typeof l !== 'string')) return null;
  return normalizeMrzLines(lines as string[], format);
}

/** TD1: 3 lines x 30 chars (ID card). Malformed input yields null/0-confidence fields. */
export function parseTd1(rawLines: string[], today: Date, lineConfidence?: number[]): FieldMap {
  const lines = safeLines(rawLines, 'TD1');
  if (!lines) return emptyFields();
  const [l1, l2, l3] = lines;
  const c = (i: number) => lineConfidence?.[i] ?? 1;
  return common(
    l1.slice(5, 14), l1[14],
    l2.slice(0, 6), l2[6], l2[7],
    l2.slice(8, 14), l2[14], l2.slice(15, 18), l3,
    { doc: c(0), l2: c(1), name: c(2) }, today,
  );
}

/** TD3: 2 lines x 44 chars (passport). Malformed input yields null/0-confidence fields. */
export function parseTd3(rawLines: string[], today: Date, lineConfidence?: number[]): FieldMap {
  const lines = safeLines(rawLines, 'TD3');
  if (!lines) return emptyFields();
  const [l1, l2] = lines;
  const c = (i: number) => lineConfidence?.[i] ?? 1;
  return common(
    l2.slice(0, 9), l2[9],
    l2.slice(13, 19), l2[19], l2[20],
    l2.slice(21, 27), l2[27], l2.slice(10, 13), l1.slice(5),
    { doc: c(1), l2: c(1), name: c(0) }, today,
  );
}
