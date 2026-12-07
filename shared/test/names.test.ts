import { expect, test } from 'vitest';
import { nameSimilarity, normalizeName } from '../src/names.ts';

test('normalizeName', () => {
  expect(normalizeName(' sok  dara-1 ')).toBe('SOK DARA');
});
test('nameSimilarity', () => {
  expect(nameSimilarity('SOK DARA', 'sok  dara')).toBe(1);
  expect(nameSimilarity('SOK DARA', 'SOK DARO')).toBeCloseTo(0.875);
  expect(nameSimilarity('SOK DARA', 'LY BUNTHOEUN')).toBeLessThan(0.5);
});
