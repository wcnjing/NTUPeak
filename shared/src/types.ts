export type DocumentType = 'ID_CARD' | 'PASSPORT';
export type Side = 'front' | 'back' | 'page'; // ID_CARD: front+back; PASSPORT: page
export type FieldName =
  | 'fullName' | 'dateOfBirth' | 'documentNumber' | 'expiryDate'
  | 'sex' | 'nationality' | 'printedName' | 'printedNameKhmer' | 'printedDateOfBirth';
export const REQUIRED_FIELDS: FieldName[] = ['fullName', 'dateOfBirth', 'documentNumber', 'expiryDate'];
export interface ReadField {
  value: string | null;
  confidence: number;
  checkDigitValid: boolean | null;
  source: 'MRZ' | 'VIZ';
}
export type FieldMap = Partial<Record<FieldName, ReadField>>;
export interface QualityMetrics { luminance: number; glareRatio: number; blurVariance: number; cardInFrame: boolean; }
export type SideStatus = 'OK' | 'NEEDS_RESCAN' | 'HANDED_OFF';
export interface ScanResponse {
  attemptNo: number;
  attemptsLeft: number;
  merged: FieldMap;
  lowConfidence: FieldName[];
  sideStatus: SideStatus;
  rescanReason: RescanReason | null;
}
export type Outcome = 'APPROVE' | 'REVIEW' | 'REJECT';
export type AppStatus = 'DRAFT' | 'SUBMITTED' | 'APPROVED' | 'IN_REVIEW' | 'REJECTED';
export type RuleId =
  | 'UNDER_AGE' | 'DOC_EXPIRED' | 'MISSING_DOCUMENT' | 'OCR_UNREADABLE' | 'LOW_OCR_CONFIDENCE'
  | 'MRZ_CHECK_FAILED' | 'NAME_MISMATCH' | 'DOB_MISMATCH' | 'LOW_FACE_MATCH' | 'VERY_LOW_FACE_MATCH'
  | 'WATCHLIST_HIT' | 'DUPLICATE_APPLICANT';
export interface RulesConfig {
  version: number;
  enabled: Record<RuleId, boolean>;
  minAge: number; // 18
  ocrConfidenceThreshold: number; // 0.80
  nameSimilarityThreshold: number; // 0.90 (SOK DARA vs SOK DARO = 0.875 must fire)
  faceReviewBelow: number; // 0.85
  faceRejectBelow: number; // 0.50
  watchlistSimilarityThreshold: number; // 0.90
}
export interface RuleResult {
  ruleId: RuleId;
  outcome: Outcome;
  reason: string;
  inputs: Record<string, string | number | boolean | null>;
}
export interface Decision { outcome: Outcome; firedRules: RuleResult[]; configVersion: number; }
export interface RulesInput {
  documentType: DocumentType | null;
  merged: FieldMap; // merged across sides and attempts
  ocrUnreadable: boolean;
  hasDocumentImages: boolean;
  hasSelfie: boolean;
  faceScore: number | null;
  watchlistMatch: { entryId: number; similarity: number } | null;
  duplicateOfApplicationId: string | null;
}
export type AuditEventType =
  | 'APPLICATION_CREATED' | 'STEP_ENTERED' | 'CONSENT_GIVEN' | 'DOCUMENT_TYPE_CHOSEN'
  | 'SCAN_ATTEMPT' | 'SCAN_CONFIRMED' | 'OCR_HANDED_OFF' | 'SELFIE_CAPTURED' | 'DETAILS_SAVED' | 'SUBMITTED'
  | 'RULES_EVALUATED' | 'APPLICATION_VIEWED' | 'REVIEWER_DECISION' | 'RULES_CONFIG_CHANGED'
  | 'DATA_PURGED' | 'DEMO_OVERRIDE' | 'SCAN_SESSION_ENDED' | 'SCANNER_CONFIG_CHANGED';
export interface AuditEvent {
  id: number;
  ts: string;
  actor: string;
  applicationId: string | null;
  type: AuditEventType;
  payload: Record<string, unknown>;
  prevHash: string;
  hash: string;
}
export interface Staff { id: string; name: string; role: 'REVIEWER' | 'ADMIN'; }
export const ALL_RULE_IDS: RuleId[] = [
  'UNDER_AGE', 'DOC_EXPIRED', 'MISSING_DOCUMENT', 'OCR_UNREADABLE', 'LOW_OCR_CONFIDENCE',
  'MRZ_CHECK_FAILED', 'NAME_MISMATCH', 'DOB_MISMATCH', 'LOW_FACE_MATCH', 'VERY_LOW_FACE_MATCH',
  'WATCHLIST_HIT', 'DUPLICATE_APPLICANT',
];
export const ALL_EVENT_TYPES: AuditEventType[] = [
  'APPLICATION_CREATED', 'STEP_ENTERED', 'CONSENT_GIVEN', 'DOCUMENT_TYPE_CHOSEN',
  'SCAN_ATTEMPT', 'SCAN_CONFIRMED', 'OCR_HANDED_OFF', 'SELFIE_CAPTURED', 'DETAILS_SAVED', 'SUBMITTED',
  'RULES_EVALUATED', 'APPLICATION_VIEWED', 'REVIEWER_DECISION', 'RULES_CONFIG_CHANGED',
  'DATA_PURGED', 'DEMO_OVERRIDE', 'SCAN_SESSION_ENDED', 'SCANNER_CONFIG_CHANGED',
];
export interface QueueItem {
  id: string;
  reference: string;
  status: AppStatus;
  documentType: DocumentType | null;
  maskedDocumentNumber: string | null;
  submittedAt: string | null;
  firedRuleIds: RuleId[];
}
export interface AttemptView {
  id: string;
  side: Side;
  attemptNo: number;
  imageUrl: string;
  quality: QualityMetrics;
  fields: FieldMap;
  createdAt: string;
}
export interface ApplicationDetail {
  id: string;
  reference: string;
  status: AppStatus;
  documentType: DocumentType | null;
  ocrUnreadable: boolean;
  handedOffSides: Side[];
  merged: FieldMap;
  attempts: AttemptView[];
  selfieImageUrl: string | null;
  faceScore: number | null;
  details: { address: string; occupation: string; purpose: string } | null;
  decision: Decision | null;
  reviewerDecision: {
    staffId: string;
    staffName: string;
    outcome: 'APPROVE' | 'REJECT';
    reasonCode: string;
    note: string | null;
    decidedAt: string;
  } | null;
  createdAt: string;
  submittedAt: string | null;
  scanSessions: ScanSessionView[];
}
export interface WatchlistEntry { id: number; fullName: string; dateOfBirth: string | null; reason: string; }
export const REJECT_REASONS = ['FRAUD_SUSPECTED', 'DOCUMENT_INVALID', 'IDENTITY_NOT_VERIFIED', 'WATCHLIST_CONFIRMED', 'OTHER'] as const;
export const OCCUPATIONS = ['STUDENT', 'EMPLOYEE', 'SELF_EMPLOYED', 'BUSINESS_OWNER', 'FARMER', 'UNEMPLOYED', 'OTHER'] as const;
export const PURPOSES = ['SAVINGS', 'SALARY', 'PAYMENTS', 'BUSINESS', 'REMITTANCE'] as const;
export const APPROVE_REASONS = ['DOCUMENT_VERIFIED_MANUALLY', 'WATCHLIST_FALSE_POSITIVE', 'FACE_VERIFIED_MANUALLY', 'OTHER'] as const;

export type ScanCheck = 'NOT_IN_FRAME' | 'TOO_DARK' | 'TOO_BRIGHT' | 'GLARE' | 'BLUR';
export const SCAN_CHECK_PRIORITY: ScanCheck[] = ['NOT_IN_FRAME', 'TOO_DARK', 'TOO_BRIGHT', 'GLARE', 'BLUR'];
/** UNSTEADY: the picture kept passing but never long enough; TEXT_UNREADABLE: it passed, but the text could not be read. */
export type TimeoutReason = ScanCheck | 'UNSTEADY' | 'TEXT_UNREADABLE';
export const ALL_TIMEOUT_REASONS: TimeoutReason[] = [...SCAN_CHECK_PRIORITY, 'UNSTEADY', 'TEXT_UNREADABLE'];
export type ScanAction = 'SUCCESS' | 'TIMEOUT' | 'CANCELLED';
export type CaptureMode = 'AUTO' | 'MANUAL' | 'UPLOAD';
export type RescanReason = 'MRZ_NOT_FOUND' | 'CHECK_DIGIT_FAILED' | 'LOW_CONFIDENCE';

export interface ScannerConfig {
  version: number;
  timeoutSeconds: number;                       // 5-120, default 25
  timerStart: 'CAMERA_OPEN' | 'FIRST_DETECT';   // default FIRST_DETECT
  manualCaptureAfterTimeouts: number | null;    // 1-5 or null (= never), default 2
  showTimeoutReason: boolean;                   // default true
}
export const SCANNER_PRESETS: Record<'RECOMMENDED' | 'LEGACY_STYLE', Omit<ScannerConfig, 'version'>> = {
  RECOMMENDED:  { timeoutSeconds: 25, timerStart: 'FIRST_DETECT', manualCaptureAfterTimeouts: 2,    showTimeoutReason: true },
  LEGACY_STYLE: { timeoutSeconds: 15, timerStart: 'CAMERA_OPEN',  manualCaptureAfterTimeouts: null, showTimeoutReason: false },
};
export interface ScannerSettingsResponse { config: ScannerConfig; forcedFault: ScanCheck | null; }

export interface ScanSessionReport {
  side: Side;
  action: ScanAction;
  captureMode: CaptureMode | null;              // null unless SUCCESS
  durationMs: number;                           // camera open -> end
  detectedAfterMs: number | null;               // camera open -> first card-in-frame frame
  framesAnalysed: number;
  checkFailCounts: Record<ScanCheck, number>;   // frames whose first failing check was X
  timeoutReason: TimeoutReason | null;          // set only when action = TIMEOUT
  sessionNo: number;                            // 1-based per application+side, counted by client for display; server stores its own count
  cameraResolution: string | null;              // e.g. "1920x1080"
  forcedFault: ScanCheck | null;
  configVersion: number;
}
export interface ScanSessionView extends ScanSessionReport { id: number; deviceClass: string; createdAt: string; }

/** One breakdown row of the scan diagnostics. */
export interface DiagnosticsRateRow { sessions: number; timeouts: number; successes: number; timeoutRate: number }

export interface DiagnosticsSummary {
  sessions: number; successes: number; timeouts: number; cancels: number;
  // Every timeoutRate here (totals and each breakdown row) is timeouts / (successes + timeouts); 0 when none.
  // Cancelled sessions count in `sessions` but not in any rate.
  timeoutRate: number;
  medianSecondsToCapture: number | null;        // over SUCCESS sessions that analysed at least one frame
  timeoutsByReason: Record<TimeoutReason, number>;
  bySide: ({ side: Side } & DiagnosticsRateRow)[];
  byDevice: ({ deviceClass: string } & DiagnosticsRateRow)[];
  byConfigVersion: ({ configVersion: number } & DiagnosticsRateRow)[];
  captureModes: Record<CaptureMode, number>;
  ocrHandOffs: number;                          // applications with ocr_unreadable = 1
  forcedSessions: number;                       // sessions with forcedFault != null (shown separately)
}
