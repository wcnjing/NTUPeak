import { describe, expect, it } from 'vitest';
import { frontReadable, mrzFromLines, mrzReadable } from '../src/scan/previewOcr.ts';

const today = new Date('2026-12-08');

describe('preview MRZ parsing', () => {
  it('reads the 3 TD1 lines of an ID card back among other text', () => {
    const f = mrzFromLines([
      { text: 'SOME HEADER', confidence: 0.8 },
      { text: 'I<UTOUT10000019<<<<<<<<<<<<<<<', confidence: 0.9 },
      { text: '9903148M3106305UTO<<<<<<<<<<<2', confidence: 0.9 },
      { text: 'SOK<<DARA<<<<<<<<<<<<<<<<<<<<<', confidence: 0.9 },
    ], 'back', today);
    expect(f.fullName?.value).toBe('SOK DARA');
    expect(f.dateOfBirth?.value).toBe('1999-03-14');
    expect(f.documentNumber?.value).toBe('UT1000001');
  });

  it('reads the 2 TD3 lines of a passport page', () => {
    const f = mrzFromLines([
      { text: 'P<UTOPICH<<SOPHEA<<<<<<<<<<<<<<<<<<<<<<<<<<<', confidence: 0.9 },
      { text: 'UP20000085UTO9610057F3402270<<<<<<<<<<<<<<<4', confidence: 0.9 },
    ], 'page', today);
    expect(f.fullName?.value).toBe('PICH SOPHEA');
    expect(f.expiryDate?.value).toBe('2034-02-27');
  });

  it('returns nothing when no MRZ is found or for the front', () => {
    expect(mrzFromLines([{ text: 'NAME', confidence: 0.9 }], 'back', today)).toEqual({});
    expect(mrzFromLines([{ text: 'P<UTOPICH<<SOPHEA<<<<<<<<<<<<<<<<<<<<<<<<<<<', confidence: 0.9 }], 'front', today)).toEqual({});
  });
});

const TD1 = [
  { text: 'I<UTOUT10000019<<<<<<<<<<<<<<<', confidence: 0.9 },
  { text: '9903148M3106305UTO<<<<<<<<<<<2', confidence: 0.9 },
  { text: 'SOK<<DARA<<<<<<<<<<<<<<<<<<<<<', confidence: 0.9 },
];

describe('auto-capture text gate', () => {
  it('MRZ reads only when its check digits pass', () => {
    expect(mrzReadable(TD1, 'back', today)).toBe(true);
    const badDob = [TD1[0], { text: '9903158M3106305UTO<<<<<<<<<<<2', confidence: 0.9 }, TD1[2]];
    expect(mrzReadable(badDob, 'back', today)).toBe(false);
    expect(mrzReadable(TD1.slice(0, 2), 'back', today)).toBe(false); // a line missing
    expect(mrzReadable([], 'page', today)).toBe(false);
  });

  it('front reads with a Latin name and a printed date', () => {
    const lines = [
      { text: 'TEST NATIONAL IDENTITY CARD', confidence: 0.9 },
      { text: 'NAME', confidence: 0.9 },
      { text: 'SOK DARA', confidence: 0.85 },
      { text: 'DATE OF BIRTH SEX', confidence: 0.9 },
      { text: '14 MAR 1999 M', confidence: 0.8 },
    ];
    expect(frontReadable(lines, today)).toBe(true);
    expect(frontReadable(lines.filter((l) => l.text !== 'SOK DARA'), today)).toBe(false); // no name
    expect(frontReadable(lines.filter((l) => !l.text.startsWith('14')), today)).toBe(false); // no date
    expect(frontReadable(lines.map((l) => ({ ...l, confidence: 0.4 })), today)).toBe(false); // too unsure
  });
});
