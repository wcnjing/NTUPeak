import { describe, it, expect } from 'vitest';
import { mergeAttempts, lowConfidenceFields } from '../src/merge.ts';
import type { FieldMap, ReadField } from '../src/types.ts';

const f = (value: string | null, confidence: number, checkDigitValid: boolean | null = null): ReadField =>
  ({ value, confidence, checkDigitValid, source: 'MRZ' });

describe('mergeAttempts', () => {
  it('keeps highest confidence per field', () => {
    const a: FieldMap = { fullName: f('SOK DARO', 0.6), dateOfBirth: f('2000-01-01', 0.9) };
    const b: FieldMap = { fullName: f('SOK DARA', 0.9), dateOfBirth: f('2000-01-02', 0.5) };
    const m = mergeAttempts([a, b]);
    expect(m.fullName?.value).toBe('SOK DARA');
    expect(m.dateOfBirth?.value).toBe('2000-01-01');
  });
  it('on tie keeps the later attempt', () => {
    const m = mergeAttempts([{ fullName: f('A', 0.8) }, { fullName: f('B', 0.8) }]);
    expect(m.fullName?.value).toBe('B');
  });
  it('valid check digit beats higher-confidence invalid', () => {
    const m = mergeAttempts([{ documentNumber: f('X1', 0.7, true) }, { documentNumber: f('X2', 0.95, false) }]);
    expect(m.documentNumber?.value).toBe('X1');
  });
  it('null-value read never beats a non-null read', () => {
    const m = mergeAttempts([{ fullName: f('A', 0.3) }, { fullName: f(null, 0) }, { fullName: f(null, 1, true) }]);
    expect(m.fullName?.value).toBe('A');
  });
  it('keeps a null read when nothing better exists', () => {
    expect(mergeAttempts([{ fullName: f(null, 0) }]).fullName?.value).toBeNull();
  });
});

describe('lowConfidenceFields', () => {
  it('flags missing and failed-check fields', () => {
    const merged: FieldMap = {
      fullName: f('A', 0.95), dateOfBirth: f('2000-01-01', 0.9),
      documentNumber: f('X', 0.99, false),
    };
    expect(lowConfidenceFields(merged, ['fullName', 'dateOfBirth', 'documentNumber', 'expiryDate'], 0.8))
      .toEqual(['documentNumber', 'expiryDate']);
  });
  it('flags null value and below-threshold', () => {
    const merged: FieldMap = { fullName: f(null, 0.9), dateOfBirth: f('x', 0.79), expiryDate: f('y', 0.8) };
    expect(lowConfidenceFields(merged, ['fullName', 'dateOfBirth', 'expiryDate'], 0.8))
      .toEqual(['fullName', 'dateOfBirth']);
  });
});
