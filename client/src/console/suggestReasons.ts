import type { APPROVE_REASONS, REJECT_REASONS, RuleId } from '@ntupeak/shared';

export type ApproveReason = (typeof APPROVE_REASONS)[number];
export type RejectReason = (typeof REJECT_REASONS)[number];
export interface SuggestedReasons { approve: ApproveReason; reject: RejectReason }

const DOCUMENT_RULES: RuleId[] = ['DOC_EXPIRED', 'MRZ_CHECK_FAILED', 'UNDER_AGE', 'MISSING_DOCUMENT'];

/** The reason pre-picked under Approve and Reject, from the rules that sent the application to review (most serious first). */
export function suggestReasons(ruleIds: readonly RuleId[]): SuggestedReasons {
  const has = (r: RuleId) => ruleIds.includes(r);
  if (has('WATCHLIST_HIT')) return { approve: 'WATCHLIST_FALSE_POSITIVE', reject: 'WATCHLIST_CONFIRMED' };
  if (has('LOW_FACE_MATCH') || has('VERY_LOW_FACE_MATCH')) return { approve: 'FACE_VERIFIED_MANUALLY', reject: 'IDENTITY_NOT_VERIFIED' };
  if (has('DUPLICATE_APPLICANT')) return { approve: 'DOCUMENT_VERIFIED_MANUALLY', reject: 'FRAUD_SUSPECTED' };
  if (DOCUMENT_RULES.some(has)) return { approve: 'DOCUMENT_VERIFIED_MANUALLY', reject: 'DOCUMENT_INVALID' };
  return { approve: 'DOCUMENT_VERIFIED_MANUALLY', reject: 'IDENTITY_NOT_VERIFIED' };
}
