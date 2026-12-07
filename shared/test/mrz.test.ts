import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, test } from 'vitest';
import {
  checkDigit, mrzDate, normalizeMrzLine, normalizeMrzLines, parseTd1, parseTd3,
} from '../src/mrz.ts';

const manifestPath = fileURLToPath(new URL('../../test-documents/out/manifest.json', import.meta.url));
const manifest = JSON.parse(readFileSync(manifestPath, 'utf8')) as any[];
const today = new Date('2026-12-07');

function assertFields(f: any, m: any) {
  expect(f.documentNumber?.value).toBe(m.mrzFields.documentNumber);
  expect(f.dateOfBirth?.value).toBe(m.mrzFields.dateOfBirth);
  expect(f.expiryDate?.value).toBe(m.mrzFields.expiryDate);
  expect(f.fullName?.value).toBe(`${m.mrzFields.surname} ${m.mrzFields.givenNames}`);
  expect(f.sex?.value).toBe(m.mrzFields.sex);
  expect(f.nationality?.value).toBe(m.mrzFields.nationality);
  expect(f.documentNumber?.checkDigitValid).toBe(!m.deliberatelyBadCheckDigit);
  expect(f.documentNumber?.source).toBe('MRZ');
  if (m.deliberatelyBadCheckDigit) expect(f.documentNumber?.confidence).toBeLessThanOrEqual(0.5);
}

test.each(manifest.filter((m) => m.type === 'ID_CARD'))('parseTd1 $id', (m) => {
  assertFields(parseTd1(m.mrz, today), m);
});
test.each(manifest.filter((m) => m.type === 'PASSPORT'))('parseTd3 $id', (m) => {
  assertFields(parseTd3(m.mrz, today), m);
});

test('checkDigit', () => {
  expect(checkDigit('UT1000001')).toBe(9);
  expect(checkDigit('990314')).toBe(8);
});
test('invalid date yields null field', () => {
  expect(mrzDate('991340', 'dob', today)).toBeNull();
  expect(mrzDate('000000', 'expiry', today)).toBeNull();
});
test('century rule', () => {
  expect(mrzDate('100802', 'dob', today)).toBe('2010-08-02');
  expect(mrzDate('990314', 'dob', today)).toBe('1999-03-14');
  expect(mrzDate('310630', 'expiry', today)).toBe('2031-06-30');
});
test('normalizeMrzLine fixes O/0 in digit positions', () => {
  expect(normalizeMrzLine('99O3148M31O63O5UTO<<<<<<<<<<<2', 30)).toBe('9903148M3106305UTO<<<<<<<<<<<2');
});
test('normalizeMrzLine rejects bad length, handles spaces/case', () => {
  expect(normalizeMrzLine('abc', 30)).toBeNull();
  expect(normalizeMrzLine('9903148m 3106305uto<<<<<<<<<<<2', 30)).toBe('9903148M3106305UTO<<<<<<<<<<<2');
});
test('normalizeMrzLines TD1 and per-field confidence', () => {
  const m = manifest[0];
  const raw = [m.mrz[0], '99O3148M31O63O5UTO<<<<<<<<<<<2', m.mrz[2]];
  const n = normalizeMrzLines(raw, 'TD1');
  expect(n).toEqual(m.mrz);
  const f = parseTd1(n!, today, [0.9, 0.7, 0.8]);
  expect(f.documentNumber?.confidence).toBe(0.9);
  expect(f.dateOfBirth?.confidence).toBe(0.7);
  expect(f.fullName?.confidence).toBe(0.8);
  expect(normalizeMrzLines(['x'], 'TD1')).toBeNull();
});
test('failed dob check digit caps confidence and keeps value', () => {
  const m = manifest[0];
  const l2 = '9903149' + m.mrz[1].slice(7);
  const f = parseTd1([m.mrz[0], l2, m.mrz[2]], today);
  expect(f.dateOfBirth?.checkDigitValid).toBe(false);
  expect(f.dateOfBirth?.confidence).toBe(0.5);
});
test('impossible date with valid check digit -> null value, confidence 0', () => {
  const m = manifest[0];
  const l2 = '9913404' + m.mrz[1].slice(7);
  const f = parseTd1([m.mrz[0], l2, m.mrz[2]], today);
  expect(f.dateOfBirth?.value).toBeNull();
  expect(f.dateOfBirth?.confidence).toBe(0);
  expect(f.dateOfBirth?.checkDigitValid).toBe(true);
});
test.each([
  ['missing lines', [] as string[]],
  ['one line', ['I<UTO']],
  ['empty lines', ['', '', '']],
  ['short lines', ['I<UTOUT1', '99031', 'SOK']],
  ['undefined line', [manifest[0].mrz[0], undefined as any, manifest[0].mrz[2]]],
])('parseTd1 malformed: %s', (_n, lines) => {
  const f = parseTd1(lines, today);
  for (const k of ['documentNumber', 'dateOfBirth', 'expiryDate', 'fullName'] as const) {
    expect(f[k]?.value).toBeNull();
    expect(f[k]?.confidence).toBe(0);
  }
});
test('parseTd3 malformed does not throw', () => {
  for (const l of [[], [''], ['', ''], ['P<UTO', 'x'], [undefined as any, undefined as any]]) {
    expect(parseTd3(l, today).documentNumber?.value).toBeNull();
  }
});
