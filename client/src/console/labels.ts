import type { AuditEventType, CaptureMode, RuleId, TimeoutReason } from '@ntupeak/shared';
import type { APPROVE_REASONS, REJECT_REASONS } from '@ntupeak/shared';

export const RULE_LABELS: Record<RuleId, { title: string; explain: string }> = {
  UNDER_AGE: { title: 'Under minimum age', explain: 'Date of birth on the document gives an age below the minimum for opening an account.' },
  DOC_EXPIRED: { title: 'Document expired', explain: 'The document expiry date is in the past.' },
  MISSING_DOCUMENT: { title: 'Missing document or selfie', explain: 'A required document image or the selfie was not captured.' },
  OCR_UNREADABLE: { title: 'Document could not be read', explain: 'Automatic reading failed after the allowed attempts and the customer was handed off to a human. Check the images by eye.' },
  LOW_OCR_CONFIDENCE: { title: 'Low reading confidence', explain: 'One or more fields were read with confidence below the threshold. Compare them with the document image.' },
  MRZ_CHECK_FAILED: { title: 'Machine-readable zone check failed', explain: 'A check digit in the MRZ does not match. The document may be damaged, misread or altered.' },
  NAME_MISMATCH: { title: 'Name differs between sources', explain: 'The printed name and the MRZ name are not similar enough. Could be a transliteration difference or a different person.' },
  DOB_MISMATCH: { title: 'Date of birth differs between sources', explain: 'The printed date of birth and the MRZ date of birth disagree.' },
  LOW_FACE_MATCH: { title: 'Selfie only partly matches', explain: 'The selfie matches the document photo below the review threshold. Compare the two faces.' },
  VERY_LOW_FACE_MATCH: { title: 'Selfie does not match', explain: 'The selfie matches the document photo below the rejection threshold.' },
  WATCHLIST_HIT: { title: 'Possible watchlist match', explain: 'Name and date of birth closely match a watchlist entry. Fuzzy matches can be false positives — compare carefully.' },
  DUPLICATE_APPLICANT: { title: 'Possible duplicate applicant', explain: 'The same document number appears on another application.' },
};

export const EVENT_LABELS: Record<AuditEventType, string> = {
  APPLICATION_CREATED: 'Application started',
  STEP_ENTERED: 'Step entered',
  CONSENT_GIVEN: 'Consent given',
  DOCUMENT_TYPE_CHOSEN: 'Document type chosen',
  SCAN_ATTEMPT: 'Document scan attempt',
  SCAN_CONFIRMED: 'Scan confirmed by customer',
  OCR_HANDED_OFF: 'Handed off to human review (OCR)',
  SELFIE_CAPTURED: 'Selfie captured',
  DETAILS_SAVED: 'Details saved',
  SUBMITTED: 'Application submitted',
  RULES_EVALUATED: 'Rules evaluated',
  APPLICATION_VIEWED: 'Opened by staff',
  REVIEWER_DECISION: 'Reviewer decision',
  RULES_CONFIG_CHANGED: 'Rules settings changed',
  DATA_PURGED: 'Rejected data purged',
  DEMO_OVERRIDE: 'Demo override applied',
  SCAN_SESSION_ENDED: 'Scan session ended',
  SCANNER_CONFIG_CHANGED: 'Scanner settings changed',
};

export const REASON_LABELS: Record<(typeof APPROVE_REASONS)[number] | (typeof REJECT_REASONS)[number], string> = {
  DOCUMENT_VERIFIED_MANUALLY: 'Document verified manually',
  WATCHLIST_FALSE_POSITIVE: 'Watchlist match was a false positive',
  FACE_VERIFIED_MANUALLY: 'Face verified manually',
  FRAUD_SUSPECTED: 'Fraud suspected',
  DOCUMENT_INVALID: 'Document invalid',
  IDENTITY_NOT_VERIFIED: 'Identity not verified',
  WATCHLIST_CONFIRMED: 'Watchlist match confirmed',
  OTHER: 'Other (note required)',
};

export const TIMEOUT_REASON_LABELS: Record<TimeoutReason, string> = {
  NOT_IN_FRAME: 'Card not found',
  TOO_DARK: 'Too dark',
  TOO_BRIGHT: 'Too bright',
  GLARE: 'Glare',
  BLUR: 'Blurry',
  UNSTEADY: 'Never steady',
  TEXT_UNREADABLE: "Text couldn't be read",
};

export const CAPTURE_MODE_LABELS: Record<CaptureMode, string> = {
  AUTO: 'Auto',
  MANUAL: 'Manual',
  UPLOAD: 'Upload',
};
