import { describe, expect, it } from 'vitest';
import { isLatinName, printedDateIso, readFrontText } from '../src/frontText.ts';

const today = new Date('2026-12-08');

// Text lines OCR read from a real webcam still of test card 01 (front): the small labels are lost.
const WEBCAM_LINES = [
  { text: '45 TEST DOCUMENT Nor បប FOR IDENTIFICATION', confidence: 0.9 },
  { text: 'TEST NATIONAL IDENTITY CARD', confidence: 0.9 },
  { text: 'សុខ ដារ៉ា pay', confidence: 0.82 },
  { text: 'SOK DARA', confidence: 0.96 },
  { text: '14 MAR 1999 ក', confidence: 0.9 },
  { text: 'UT1000001 30 JUN 2031', confidence: 0.9 },
];

describe('readFrontText (label-free ID front reading)', () => {
  it('reads name, Khmer name and date of birth from a webcam still with no readable labels', () => {
    const r = readFrontText(WEBCAM_LINES, today);
    expect(r.name).toEqual({ value: 'SOK DARA', confidence: 0.96 });
    expect(r.dateOfBirth).toEqual({ value: '1999-03-14', confidence: 0.9 });
    expect(r.khmerName).toEqual({ value: 'សុខ ដារ៉ា', confidence: 0.82 });
  });

  it('takes the earliest past date as the birth date (not expiry or issue dates)', () => {
    const r = readFrontText([
      { text: 'SOK DARA', confidence: 0.9 },
      { text: 'ISSUED 02.01.2020', confidence: 0.9 },
      { text: 'EXPIRY 30 JUN 2031', confidence: 0.9 },
      { text: '14.03.1999', confidence: 0.9 },
    ], today);
    expect(r.dateOfBirth?.value).toBe('1999-03-14');
  });

  it('prefers the most confident name line', () => {
    const r = readFrontText([
      { text: 'SE SOK DARA', confidence: 0.73 },
      { text: 'SOK DARA', confidence: 0.9 },
      { text: '14 MAR 1999', confidence: 0.9 },
    ], today);
    expect(r.name?.value).toBe('SOK DARA');
  });

  it('ignores lines read with low confidence, and returns nulls when nothing fits', () => {
    const unsure = readFrontText(WEBCAM_LINES.map((l) => ({ ...l, confidence: 0.4 })), today);
    expect(unsure).toEqual({ name: null, dateOfBirth: null, khmerName: null });
    expect(readFrontText([], today)).toEqual({ name: null, dateOfBirth: null, khmerName: null });
  });

  it('no Khmer name when the line before the name has no Khmer', () => {
    const r = readFrontText([{ text: 'NAME', confidence: 0.9 }, { text: 'SOK DARA', confidence: 0.9 }], today);
    expect(r.khmerName).toBeNull();
  });
});

describe('printedDateIso', () => {
  it('reads DD MON YYYY and DD.MM.YYYY (also - and /), real calendar dates only', () => {
    expect(printedDateIso('14 MAR 1999')).toBe('1999-03-14');
    expect(printedDateIso('born 14.03.1999')).toBe('1999-03-14');
    expect(printedDateIso('14/03/1999')).toBe('1999-03-14');
    expect(printedDateIso('31 FEB 1999')).toBeNull();
    expect(printedDateIso('14 XYZ 1999')).toBeNull();
    expect(printedDateIso('14.13.1999')).toBeNull();
    expect(printedDateIso('UT1000001')).toBeNull();
  });
});

describe('isLatinName', () => {
  it('2+ capitalised words, none a label word', () => {
    expect(isLatinName('SOK DARA')).toBe(true);
    expect(isLatinName("O'NEIL MARY-ANN")).toBe(true);
    expect(isLatinName('DARA')).toBe(false);
    expect(isLatinName('DATE OF BIRTH')).toBe(false);
    expect(isLatinName('TEST NATIONAL IDENTITY CARD')).toBe(false);
    expect(isLatinName('Sok Dara')).toBe(false);
  });
});
