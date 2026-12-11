import { describe, expect, it } from 'vitest';
import { t } from '../src/i18n/t.ts';
import { stepsFor } from '../src/apply/steps.ts';

describe('t', () => {
  it('substitutes vars', () => {
    expect(t('welcome.reference', { reference: 'ACC-1' })).toContain('ACC-1');
  });
  it('returns key when missing (dev safety)', () => {
    expect(t('no.such.key' as never)).toBe('no.such.key');
  });
});

describe('stepsFor', () => {
  it('follows the Figma journey with consent and both card sides kept', () => {
    expect(stepsFor('ID_CARD')).toEqual(['welcome', 'phone', 'consent', 'docType', 'scanFront', 'scanBack', 'confirm', 'selfie', 'about', 'status']);
    expect(stepsFor('PASSPORT')).toEqual(['welcome', 'phone', 'consent', 'docType', 'scanPage', 'confirm', 'selfie', 'about', 'status']);
  });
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

