import { describe, expect, it } from 'vitest';
import { suggestReasons } from '../../src/console/suggestReasons.ts';

describe('suggestReasons', () => {
  it('watchlist wins over everything else', () => {
    expect(suggestReasons(['LOW_FACE_MATCH', 'WATCHLIST_HIT'])).toEqual({ approve: 'WATCHLIST_FALSE_POSITIVE', reject: 'WATCHLIST_CONFIRMED' });
  });
  it('face rules suggest a face check', () => {
    expect(suggestReasons(['LOW_OCR_CONFIDENCE', 'LOW_FACE_MATCH'])).toEqual({ approve: 'FACE_VERIFIED_MANUALLY', reject: 'IDENTITY_NOT_VERIFIED' });
    expect(suggestReasons(['VERY_LOW_FACE_MATCH'])).toEqual({ approve: 'FACE_VERIFIED_MANUALLY', reject: 'IDENTITY_NOT_VERIFIED' });
  });
  it('duplicate applicant suggests fraud on reject', () => {
    expect(suggestReasons(['DUPLICATE_APPLICANT'])).toEqual({ approve: 'DOCUMENT_VERIFIED_MANUALLY', reject: 'FRAUD_SUSPECTED' });
  });
  it('document problems suggest document invalid', () => {
    for (const r of ['DOC_EXPIRED', 'MRZ_CHECK_FAILED', 'UNDER_AGE', 'MISSING_DOCUMENT'] as const) {
      expect(suggestReasons([r])).toEqual({ approve: 'DOCUMENT_VERIFIED_MANUALLY', reject: 'DOCUMENT_INVALID' });
    }
  });
  it('reading problems and no rules fall back to identity not verified', () => {
    expect(suggestReasons(['NAME_MISMATCH'])).toEqual({ approve: 'DOCUMENT_VERIFIED_MANUALLY', reject: 'IDENTITY_NOT_VERIFIED' });
    expect(suggestReasons([])).toEqual({ approve: 'DOCUMENT_VERIFIED_MANUALLY', reject: 'IDENTITY_NOT_VERIFIED' });
  });
});
