import { describe, expect, it } from 'vitest';
import { t } from '../src/i18n/t.ts';
import { progressOf, stepsFor, type StepId } from '../src/apply/steps.ts';

describe('t', () => {
  it('substitutes vars', () => {
    expect(t('welcome.reference', { reference: 'ACC-1' })).toContain('ACC-1');
  });
  it('returns key when missing (dev safety)', () => {
    expect(t('no.such.key' as never)).toBe('no.such.key');
  });
});

describe('stepsFor', () => {
  it('ID_CARD includes scanFront and scanBack, not scanPage', () => {
    const s = stepsFor('ID_CARD');
    expect(s).toContain('scanFront');
    expect(s).toContain('scanBack');
    expect(s).not.toContain('scanPage');
  });
  it('PASSPORT includes scanPage only', () => {
    const s = stepsFor('PASSPORT');
    expect(s).toContain('scanPage');
    expect(s).not.toContain('scanFront');
  });
  it('null docType has no scan steps', () => {
    expect(stepsFor(null).some((x) => x.startsWith('scan'))).toBe(false);
  });
});

describe('progressOf', () => {
  it('maps steps into 6 groups', () => {
    const expected: Record<StepId, number> = {
      welcome: 1, phone: 1, otp: 1, consent: 2, docType: 3, prepare: 3,
      scanFront: 4, scanBack: 4, scanPage: 4, confirm: 4, selfie: 5,
      address: 6, work: 6, submit: 6, status: 6,
    };
    for (const [step, n] of Object.entries(expected)) {
      expect(progressOf(step as StepId)).toEqual({ n, of: 6 });
    }
  });
});
