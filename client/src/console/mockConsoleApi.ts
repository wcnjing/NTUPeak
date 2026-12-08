import type {
  ApplicationDetail, AuditEvent, DiagnosticsSummary, QueueItem, RulesConfig, ScannerConfig, Staff, WatchlistEntry,
} from '@ntupeak/shared';
import { ALL_RULE_IDS, SCANNER_PRESETS } from '@ntupeak/shared';
import type { ConsoleApi } from './consoleApi.ts';

export const MOCK_STAFF: Staff[] = [
  { id: 'rev1', name: 'Dara Reviewer', role: 'REVIEWER' },
  { id: 'rev2', name: 'Sophea Reviewer', role: 'REVIEWER' },
  { id: 'adm1', name: 'Admin User', role: 'ADMIN' },
];

export const MOCK_QUEUE: QueueItem[] = [
  { id: 'app-1', reference: 'ACC-1001', status: 'IN_REVIEW', documentType: 'ID_CARD', maskedDocumentNumber: '•••••4567', submittedAt: '2026-12-07T09:30:00.000Z', firedRuleIds: ['WATCHLIST_HIT'] },
  { id: 'app-2', reference: 'ACC-1002', status: 'IN_REVIEW', documentType: 'PASSPORT', maskedDocumentNumber: '•••••8901', submittedAt: '2026-12-07T10:05:00.000Z', firedRuleIds: ['LOW_OCR_CONFIDENCE', 'LOW_FACE_MATCH'] },
];

export const MOCK_DETAIL: ApplicationDetail = {
  id: 'app-1', reference: 'ACC-1001', status: 'IN_REVIEW', documentType: 'ID_CARD', ocrUnreadable: false, handedOffSides: [],
  merged: {
    fullName: { value: 'SOK DARA', confidence: 0.97, checkDigitValid: null, source: 'MRZ' },
    dateOfBirth: { value: '1999-03-14', confidence: 0.95, checkDigitValid: true, source: 'MRZ' },
    documentNumber: { value: '010123456', confidence: 0.96, checkDigitValid: true, source: 'MRZ' },
    expiryDate: { value: '2030-01-01', confidence: 0.96, checkDigitValid: true, source: 'MRZ' },
  },
  attempts: [], selfieImageUrl: null, faceScore: 0.82,
  details: { address: 'Phnom Penh', occupation: 'STUDENT', purpose: 'SAVINGS' },
  decision: { outcome: 'REVIEW', configVersion: 1, firedRules: [{ ruleId: 'WATCHLIST_HIT', outcome: 'REVIEW', reason: 'Possible match', inputs: { similarity: 0.93 } }] },
  reviewerDecision: null, createdAt: '2026-12-07T09:20:00.000Z', submittedAt: '2026-12-07T09:30:00.000Z', scanSessions: [],
};

export const MOCK_RULES: RulesConfig = {
  version: 1,
  enabled: Object.fromEntries(ALL_RULE_IDS.map((r) => [r, true])) as RulesConfig['enabled'],
  minAge: 18, ocrConfidenceThreshold: 0.8, nameSimilarityThreshold: 0.9, faceReviewBelow: 0.85, faceRejectBelow: 0.5, watchlistSimilarityThreshold: 0.9,
};

export const MOCK_WATCHLIST: WatchlistEntry[] = [
  { id: 1, fullName: 'SOK DARO', dateOfBirth: '1999-03-14', reason: 'Prior fraud report (mock)' },
];

/** Two scanner config versions: v1 legacy-like (high timeout rate), v2 recommended (lower). */
export const MOCK_DIAGNOSTICS: DiagnosticsSummary = {
  sessions: 186, successes: 118, timeouts: 52, cancels: 16,
  timeoutRate: 52 / 170,
  medianSecondsToCapture: 9.4,
  timeoutsByReason: { NOT_IN_FRAME: 12, TOO_DARK: 5, TOO_BRIGHT: 1, GLARE: 22, BLUR: 4, UNSTEADY: 8, TEXT_UNREADABLE: 6 },
  bySide: [
    { side: 'back', sessions: 100, timeouts: 34, successes: 58, timeoutRate: 34 / 92 },
    { side: 'front', sessions: 86, timeouts: 18, successes: 60, timeoutRate: 18 / 78 },
  ],
  byDevice: [
    { deviceClass: 'Android · Chrome', sessions: 80, timeouts: 25, successes: 50, timeoutRate: 25 / 75 },
    { deviceClass: 'iOS · Safari', sessions: 70, timeouts: 13, successes: 52, timeoutRate: 13 / 65 },
    { deviceClass: 'Android · In-app', sessions: 36, timeouts: 14, successes: 16, timeoutRate: 14 / 30 },
  ],
  byConfigVersion: [
    { configVersion: 1, sessions: 72, timeouts: 42, successes: 24, timeoutRate: 42 / 66 },
    { configVersion: 2, sessions: 114, timeouts: 10, successes: 94, timeoutRate: 10 / 104 },
  ],
  captureModes: { AUTO: 118, MANUAL: 11, UPLOAD: 3 },
  ocrHandOffs: 6, forcedSessions: 9,
};

export const MOCK_SCANNER_CONFIG: ScannerConfig = { version: 2, ...SCANNER_PRESETS.RECOMMENDED };

export const MOCK_SCANNER_CONFIGS: ScannerConfig[] = [
  { version: 1, ...SCANNER_PRESETS.LEGACY_STYLE },
  { version: 2, ...SCANNER_PRESETS.RECOMMENDED },
];

/** In-memory ConsoleApi with canned data; pass overrides to change individual methods. */
export function createMockConsoleApi(overrides: Partial<ConsoleApi> = {}): ConsoleApi {
  const audit: AuditEvent[] = [];
  const api: ConsoleApi = {
    staff: async () => MOCK_STAFF,
    queue: async (rule) => MOCK_QUEUE.filter((q) => !rule || q.firedRuleIds.includes(rule)),
    applications: async (status) => MOCK_QUEUE.filter((q) => !status || q.status === status),
    detail: async () => MOCK_DETAIL,
    audit: async () => audit,
    decide: async () => undefined,
    rules: async () => MOCK_RULES,
    saveRules: async (c) => ({ ...c, version: MOCK_RULES.version + 1 }),
    watchlist: async () => MOCK_WATCHLIST,
    verifyChain: async () => ({ ok: true, count: 412 }),
    retention: async () => ({ rejectedImageRetentionDays: 30 }),
    purge: async () => ({ purgedApplications: 0, purgedImages: 0 }),
    funnel: async () => [{ step: 'consent', entered: 10 }, { step: 'scan', entered: 8 }],
    scannerConfig: async () => MOCK_SCANNER_CONFIG,
    scannerConfigs: async () => MOCK_SCANNER_CONFIGS,
    saveScannerConfig: async (c) => ({ ...c, version: MOCK_SCANNER_CONFIG.version + 1 }),
    diagnostics: async () => MOCK_DIAGNOSTICS,
    image: async () => new Blob(['mock'], { type: 'image/jpeg' }),
  };
  return { ...api, ...overrides };
}
