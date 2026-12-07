import { expect, test } from 'vitest';
import { ageOn, isExpired } from '../src/dates.ts';

test('ageOn counts birthdays', () => {
  expect(ageOn('2008-12-08', new Date('2026-12-07'))).toBe(17);
  expect(ageOn('2008-12-07', new Date('2026-12-07'))).toBe(18);
});
test('isExpired', () => {
  expect(isExpired('2025-05-01', new Date('2026-12-07'))).toBe(true);
  expect(isExpired('2026-12-07', new Date('2026-12-07'))).toBe(false);
});
