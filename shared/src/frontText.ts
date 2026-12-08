// Label-free reading of an ID-card front from OCR text lines. Used by both the phone's auto-capture
// check and the server, so a photo the phone accepts is one the server can read. Webcam and phone
// stills lose the small field labels ("NAME", "DATE OF BIRTH"); the large values survive.

export interface TextLine { text: string; confidence: number }
export interface TextRead { value: string; confidence: number }
export interface FrontText { name: TextRead | null; dateOfBirth: TextRead | null; khmerName: TextRead | null }

/** Lines read with less confidence than this are ignored. */
export const MIN_LINE_CONFIDENCE = 0.6;

const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
/** Words that make a capitalised line a label or header, not a name. */
const NOT_NAME = new Set([
  'NAME', 'DATE', 'OF', 'BIRTH', 'SEX', 'EXPIRY', 'ID', 'NO', 'TEST', 'NATIONAL', 'IDENTITY', 'CARD', 'SPECIMEN',
  'DOCUMENT', 'NOT', 'VALID', 'FOR', 'IDENTIFICATION', 'KINGDOM', 'CAMBODIA', 'ADDRESS', 'ISSUED', 'BY', 'KHMER',
]);
const KHMER_RUN = /[ក-៿][ក-៿\s]*/;

/** First real calendar date printed as `DD MON YYYY` or `DD.MM.YYYY` (also `-` or `/`), as ISO; else null. */
export function printedDateIso(text: string): string | null {
  const u = text.toUpperCase();
  let day: number, month: number, year: number;
  const named = /\b(\d{1,2})\s+([A-Z]{3})\s+(\d{4})\b/.exec(u);
  if (named) {
    day = Number(named[1]); month = MONTHS.indexOf(named[2]) + 1; year = Number(named[3]);
  } else {
    const numeric = /\b(\d{1,2})[./-](\d{1,2})[./-](\d{4})\b/.exec(u);
    if (!numeric) return null;
    day = Number(numeric[1]); month = Number(numeric[2]); year = Number(numeric[3]);
  }
  if (month < 1 || month > 12 || year < 1900 || year > 2100) return null;
  const d = new Date(Date.UTC(year, month - 1, day));
  if (d.getUTCMonth() !== month - 1 || d.getUTCDate() !== day) return null;
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

/** Two or more capitalised Latin words, none of them a label word (e.g. "SOK DARA"). */
export function isLatinName(text: string): boolean {
  const words = text.trim().split(/\s+/);
  return words.length >= 2 && words.every((w) => /^[A-Z][A-Z'-]+$/.test(w) && !NOT_NAME.has(w));
}

/**
 * Name: the most confident Latin-name line. Date of birth: the earliest printed date before `today`
 * (expiry dates are in the future, issue dates come after birth). Khmer name: the Khmer text on the
 * line just before the Latin name, where the card prints it.
 */
export function readFrontText(lines: readonly TextLine[], today: Date): FrontText {
  const sure = lines.filter((l) => l.confidence >= MIN_LINE_CONFIDENCE);

  let nameAt = -1;
  sure.forEach((l, i) => {
    if (isLatinName(l.text.trim()) && (nameAt < 0 || l.confidence > sure[nameAt].confidence)) nameAt = i;
  });
  const name = nameAt < 0 ? null
    : { value: sure[nameAt].text.trim().replace(/\s+/g, ' '), confidence: sure[nameAt].confidence };

  let dateOfBirth: TextRead | null = null;
  const todayIso = today.toISOString().slice(0, 10);
  for (const l of sure) {
    const iso = printedDateIso(l.text);
    if (iso && iso < todayIso && (!dateOfBirth || iso < dateOfBirth.value)) dateOfBirth = { value: iso, confidence: l.confidence };
  }

  let khmerName: TextRead | null = null;
  const before = nameAt > 0 ? sure[nameAt - 1] : null;
  const run = before ? KHMER_RUN.exec(before.text) : null;
  if (before && run) khmerName = { value: run[0].replace(/\s+/g, ' ').trim(), confidence: before.confidence };

  return { name, dateOfBirth, khmerName };
}
