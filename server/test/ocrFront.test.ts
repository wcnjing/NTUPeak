import { describe, expect, it } from 'vitest';
import { frontFields } from '../src/ocr/ocrSide.js';

const TODAY = new Date('2026-12-08T00:00:00Z');

describe('frontFields (ID card front, from OCR lines)', () => {
  it('uses the labels when they were read', () => {
    const f = frontFields([
      { text: 'ឈ្មោះ / NAME (KHMER)', confidence: 0.9 },
      { text: 'សុខ ដារ៉ា', confidence: 0.8 },
      { text: 'NAME', confidence: 0.9 },
      { text: 'SOK DARA', confidence: 0.95 },
      { text: 'DATE OF BIRTH SEX', confidence: 0.9 },
      { text: '14 MAR 1999 M', confidence: 0.85 },
    ], TODAY);
    expect(f.printedName?.value).toBe('SOK DARA');
    expect(f.printedNameKhmer?.value).toBe('សុខ ដារ៉ា');
    expect(f.printedDateOfBirth?.value).toBe('1999-03-14');
  });

  it('falls back to label-free reading when the small labels are lost (real webcam still)', () => {
    const f = frontFields([
      { text: '45 TEST DOCUMENT Nor បប FOR IDENTIFICATION', confidence: 0.9 },
      { text: 'TEST NATIONAL IDENTITY CARD', confidence: 0.9 },
      { text: 'សុខ ដារ៉ា pay', confidence: 0.82 },
      { text: 'SOK DARA', confidence: 0.96 },
      { text: '14 MAR 1999 ក', confidence: 0.9 },
      { text: 'UT1000001 30 JUN 2031', confidence: 0.9 },
    ], TODAY);
    expect(f.printedName).toMatchObject({ value: 'SOK DARA', confidence: 0.96, source: 'VIZ' });
    expect(f.printedNameKhmer).toMatchObject({ value: 'សុខ ដារ៉ា', source: 'VIZ' });
    expect(f.printedDateOfBirth).toMatchObject({ value: '1999-03-14', confidence: 0.9, source: 'VIZ' });
  });

  it('nothing readable → null fields with zero confidence', () => {
    const f = frontFields([{ text: 'xx', confidence: 0.3 }], TODAY);
    expect(f.printedName).toMatchObject({ value: null, confidence: 0 });
    expect(f.printedDateOfBirth).toMatchObject({ value: null, confidence: 0 });
  });
});
