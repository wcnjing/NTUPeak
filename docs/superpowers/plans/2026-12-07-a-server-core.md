# Plan A — Server Core, Rules Engine, Audit & API Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A tested Node/TypeScript server that stores applications, runs official OCR on uploaded document images, evaluates configurable rules, keeps a hash-chained audit trail, and exposes the customer, console and demo APIs that Plans B and C consume.

**Architecture:** npm-workspaces monorepo (`shared/`, `server/`, `client/`). `shared/` holds types and pure logic used by both sides (MRZ parsing, merge, age, fuzzy names). `server/` is Express over the built-in `node:sqlite` with pure modules (`rules/engine.ts`, `audit.ts`) wrapped by thin route files.

**Tech Stack:** Node ≥ 22.13, TypeScript 5 (strict), Express 5, `node:sqlite` (`DatabaseSync`), multer (uploads), zod (validation), tesseract.js 5 (`eng` + `khm`), Vitest + supertest.

**Spec:** `docs/superpowers/specs/2026-12-07-ekyc-onboarding-design.md`

## Global Constraints

- Language: TypeScript `strict: true` everywhere; ES modules.
- Database: built-in `node:sqlite` only — no native DB dependency.
- Identity values are **never** writable by the client: no endpoint accepts name/DOB/document number/expiry; they come only from server OCR.
- The server's OCR read is official; the server owns attempt counters (max **3 attempts per side**).
- Required fields: `fullName`, `dateOfBirth`, `documentNumber`, `expiryDate`. `sex`, `nationality` informational.
- Default OCR confidence threshold **0.80**; face thresholds REVIEW < **0.85**, REJECT < **0.50**.
- Outcome severity REJECT > REVIEW > APPROVE; no rule fired → APPROVE.
- An OCR-dependent REJECT rule rejects only when its field is *trusted* (confidence ≥ threshold AND check digit valid where applicable); otherwise it fires as REVIEW with reason `could not verify <field>`.
- Audit: append-only, SHA-256 hash chain, **no personal data in payloads** (IDs, outcomes, rule IDs, confidences, thresholds, SHA-256 hashes only). No update/delete route for audit.
- Watchlist hits → REVIEW, never REJECT.
- Mock OTP code: `123456`.
- `/api/demo/*` never changes OCR'd identity values; every demo action audited as `DEMO_OVERRIDE`.
- Uploads: images only (`image/jpeg`, `image/png`, `image/webp`), max **8 MB**.
- Two-digit MRZ years: DOB → 19xx if YY > current YY else 20xx; expiry → always 20xx.

## Review Focus

1. **Actions after submit** (rescan, new selfie, details change, second submit) — expect `409 Conflict`, nothing changed. → Task A8 test `rejects changes after submit`.
2. **Image that isn't a document / OCR finds nothing** — counts as an attempt with every field confidence 0, never a 500. → Task A5 test `blank image yields zero-confidence fields`.
3. **Impossible MRZ dates** (`991340`, `000000`) — field becomes `value: null, confidence: 0`, not a crash or a bogus date. → Task A2 test `invalid date yields null field`.
4. **Wrong or missing app token / staff id** — `401`, and another applicant's application is never readable. → Task A8 test `token from another application is rejected`; Task A9 test `requires staff header`.
5. **Oversized or non-image upload** — `413` / `415`, no attempt consumed. → Task A8 test `rejects non-image upload without consuming attempt`.
6. **Garbage or hostile scan-session reports** (negative numbers, huge durations, unknown reason, extra keys with names in them) — `400`, nothing stored; stored rows never contain the raw user agent. → Task A7a tests `session report validation…`, Task A8 test `invalid session report is 400`.

---

## File Structure

```
package.json                     workspaces: shared, server, client; scripts: test, dev
tsconfig.base.json
shared/src/types.ts              all cross-boundary types (below)
shared/src/mrz.ts                checkDigit, parseTd1, parseTd3, mrzDate
shared/src/merge.ts              mergeAttempts
shared/src/names.ts              normalizeName, nameSimilarity
shared/src/dates.ts              ageOn, isExpired
shared/src/index.ts              re-exports
server/src/db.ts                 openDb, migrate
server/src/audit.ts              appendEvent, verifyChain, sha256
server/src/rules/defaultConfig.ts
server/src/rules/engine.ts       evaluate (pure)
server/src/rules/configStore.ts  getActiveConfig, saveConfig
server/src/watchlist.ts          matchWatchlist, seedWatchlist
server/src/ocr/ocrSide.ts        ocrDocumentSide
server/src/scanner/*.ts          scanner config, scan-session reports, diagnostics, deviceClass (A7a)
server/src/applications/repo.ts  application + attempt persistence
server/src/applications/service.ts  recordScan, buildRulesInput, submit
server/src/routes/apply.ts       customer API
server/src/routes/console.ts     reviewer API
server/src/routes/demo.ts        demo API
server/src/app.ts                createApp(db, opts)
server/src/main.ts               listen, seed staff + watchlist
server/test/**                   Vitest
```

## Shared Types (contract for Plans B and C)

`shared/src/types.ts` — define exactly these names:

```ts
export type DocumentType = 'ID_CARD' | 'PASSPORT';
export type Side = 'front' | 'back' | 'page';            // ID_CARD: front+back; PASSPORT: page
export type FieldName = 'fullName' | 'dateOfBirth' | 'documentNumber' | 'expiryDate'
  | 'sex' | 'nationality' | 'printedName' | 'printedNameKhmer' | 'printedDateOfBirth';
export const REQUIRED_FIELDS: FieldName[] = ['fullName','dateOfBirth','documentNumber','expiryDate'];
export interface ReadField { value: string | null; confidence: number; checkDigitValid: boolean | null; source: 'MRZ' | 'VIZ'; }
export type FieldMap = Partial<Record<FieldName, ReadField>>;
export interface QualityMetrics { luminance: number; glareRatio: number; blurVariance: number; cardInFrame: boolean; }
export type SideStatus = 'OK' | 'NEEDS_RESCAN' | 'HANDED_OFF';
export interface ScanResponse { attemptNo: number; attemptsLeft: number; merged: FieldMap; lowConfidence: FieldName[]; sideStatus: SideStatus; }
export type Outcome = 'APPROVE' | 'REVIEW' | 'REJECT';
export type AppStatus = 'DRAFT' | 'SUBMITTED' | 'APPROVED' | 'IN_REVIEW' | 'REJECTED';
export type RuleId = 'UNDER_AGE' | 'DOC_EXPIRED' | 'MISSING_DOCUMENT' | 'OCR_UNREADABLE' | 'LOW_OCR_CONFIDENCE'
  | 'MRZ_CHECK_FAILED' | 'NAME_MISMATCH' | 'DOB_MISMATCH' | 'LOW_FACE_MATCH' | 'VERY_LOW_FACE_MATCH'
  | 'WATCHLIST_HIT' | 'DUPLICATE_APPLICANT';
export interface RulesConfig {
  version: number;
  enabled: Record<RuleId, boolean>;
  minAge: number;                 // 18
  ocrConfidenceThreshold: number; // 0.80
  nameSimilarityThreshold: number;// 0.90 (SOK DARA vs SOK DARO = 0.875 must fire)
  faceReviewBelow: number;        // 0.85
  faceRejectBelow: number;        // 0.50
  watchlistSimilarityThreshold: number; // 0.90
}
export interface RuleResult { ruleId: RuleId; outcome: Outcome; reason: string; inputs: Record<string, string | number | boolean | null>; }
export interface Decision { outcome: Outcome; firedRules: RuleResult[]; configVersion: number; }
export interface RulesInput {
  documentType: DocumentType | null;
  merged: FieldMap;               // merged across sides and attempts
  ocrUnreadable: boolean;
  hasDocumentImages: boolean;
  hasSelfie: boolean;
  faceScore: number | null;
  watchlistMatch: { entryId: number; similarity: number } | null;
  duplicateOfApplicationId: string | null;
}
export type AuditEventType = 'APPLICATION_CREATED' | 'STEP_ENTERED' | 'CONSENT_GIVEN' | 'DOCUMENT_TYPE_CHOSEN'
  | 'SCAN_ATTEMPT' | 'SCAN_CONFIRMED' | 'OCR_HANDED_OFF' | 'SELFIE_CAPTURED' | 'DETAILS_SAVED' | 'SUBMITTED'
  | 'RULES_EVALUATED' | 'APPLICATION_VIEWED' | 'REVIEWER_DECISION' | 'RULES_CONFIG_CHANGED'
  | 'DATA_PURGED' | 'DEMO_OVERRIDE';
export interface AuditEvent { id: number; ts: string; actor: string; applicationId: string | null; type: AuditEventType; payload: Record<string, unknown>; prevHash: string; hash: string; }
export interface Staff { id: string; name: string; role: 'REVIEWER' | 'ADMIN'; }
export const ALL_RULE_IDS: RuleId[] = [/* every RuleId */];
export const ALL_EVENT_TYPES: AuditEventType[] = [/* every AuditEventType */];
export interface QueueItem { id: string; reference: string; status: AppStatus; documentType: DocumentType | null; maskedDocumentNumber: string | null; submittedAt: string | null; firedRuleIds: RuleId[]; }
export interface AttemptView { id: string; side: Side; attemptNo: number; imageUrl: string; quality: QualityMetrics; fields: FieldMap; createdAt: string; }
export interface ApplicationDetail {
  id: string; reference: string; status: AppStatus; documentType: DocumentType | null;
  ocrUnreadable: boolean; handedOffSides: Side[];
  merged: FieldMap; attempts: AttemptView[];
  selfieImageUrl: string | null; faceScore: number | null;
  details: { address: string; occupation: string; purpose: string } | null;
  decision: Decision | null;
  reviewerDecision: { staffId: string; staffName: string; outcome: 'APPROVE' | 'REJECT'; reasonCode: string; note: string | null; decidedAt: string } | null;
  createdAt: string; submittedAt: string | null;
}
export interface WatchlistEntry { id: number; fullName: string; dateOfBirth: string | null; reason: string; }
export const REJECT_REASONS = ['FRAUD_SUSPECTED','DOCUMENT_INVALID','IDENTITY_NOT_VERIFIED','WATCHLIST_CONFIRMED','OTHER'] as const;
export const OCCUPATIONS = ['STUDENT','EMPLOYEE','SELF_EMPLOYED','BUSINESS_OWNER','FARMER','UNEMPLOYED','OTHER'] as const;
export const PURPOSES = ['SAVINGS','SALARY','PAYMENTS','BUSINESS','REMITTANCE'] as const;
export const APPROVE_REASONS = ['DOCUMENT_VERIFIED_MANUALLY','WATCHLIST_FALSE_POSITIVE','FACE_VERIFIED_MANUALLY','OTHER'] as const;
```

Actor strings: `customer:<applicationId>`, `system`, `staff:<staffId>`, `demo`.

### Shared type additions (revision 2026-12-08 — timeout focus, spec §1a, §7.1b–d)

A1–A5 are already merged with the types above. Task **A7a** adds the following to `shared/src/types.ts` in one commit (and appends the two new event types to `AuditEventType` and `ALL_EVENT_TYPES`):

```ts
export type ScanCheck = 'NOT_IN_FRAME' | 'TOO_DARK' | 'TOO_BRIGHT' | 'GLARE' | 'BLUR';
export const SCAN_CHECK_PRIORITY: ScanCheck[] = ['NOT_IN_FRAME', 'TOO_DARK', 'TOO_BRIGHT', 'GLARE', 'BLUR'];
export type TimeoutReason = ScanCheck | 'UNSTEADY';
export const ALL_TIMEOUT_REASONS: TimeoutReason[] = [...SCAN_CHECK_PRIORITY, 'UNSTEADY'];
export type ScanAction = 'SUCCESS' | 'TIMEOUT' | 'CANCELLED';
export type CaptureMode = 'AUTO' | 'MANUAL' | 'UPLOAD';
export type RescanReason = 'MRZ_NOT_FOUND' | 'CHECK_DIGIT_FAILED' | 'LOW_CONFIDENCE';

export interface ScannerConfig {
  version: number;
  timeoutSeconds: number;                       // 5–120, default 25
  timerStart: 'CAMERA_OPEN' | 'FIRST_DETECT';   // default FIRST_DETECT
  manualCaptureAfterTimeouts: number | null;    // 1–5 or null (= never), default 2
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
  durationMs: number;                           // camera open → end
  detectedAfterMs: number | null;               // camera open → first card-in-frame frame
  framesAnalysed: number;
  checkFailCounts: Record<ScanCheck, number>;   // frames whose first failing check was X
  timeoutReason: TimeoutReason | null;          // set only when action = TIMEOUT
  sessionNo: number;                            // 1-based per application+side, counted by client for display; server stores its own count
  cameraResolution: string | null;              // e.g. "1920x1080"
  forcedFault: ScanCheck | null;
  configVersion: number;
}
export interface ScanSessionView extends ScanSessionReport { id: number; deviceClass: string; createdAt: string; }

export interface DiagnosticsSummary {
  sessions: number; successes: number; timeouts: number; cancels: number;
  timeoutRate: number;                          // timeouts / (successes + timeouts); 0 when none
  medianSecondsToCapture: number | null;        // over SUCCESS sessions
  timeoutsByReason: Record<TimeoutReason, number>;
  bySide: { side: Side; sessions: number; timeouts: number }[];
  byDevice: { deviceClass: string; sessions: number; timeouts: number }[];
  byConfigVersion: { configVersion: number; sessions: number; timeouts: number; timeoutRate: number }[];
  captureModes: Record<CaptureMode, number>;
  ocrHandOffs: number;                          // applications with ocr_unreadable = 1
  forcedSessions: number;                       // sessions with forcedFault ≠ null (shown separately)
}
```

Changes to existing types (same commit):
- `ScanResponse` gains `rescanReason: RescanReason | null` (null when `sideStatus` is `OK`).
- `ApplicationDetail` gains `scanSessions: ScanSessionView[]`.
- `AuditEventType` / `ALL_EVENT_TYPES` gain `'SCAN_SESSION_ENDED'` and `'SCANNER_CONFIG_CHANGED'`.

---

### Task A1: Monorepo scaffold + shared dates/names

**Files:**
- Create: `package.json`, `tsconfig.base.json`, `shared/package.json`, `shared/tsconfig.json`, `shared/src/types.ts`, `shared/src/dates.ts`, `shared/src/names.ts`, `shared/src/index.ts`, `server/package.json`, `server/tsconfig.json`, `server/vitest.config.ts`
- Test: `shared/test/dates.test.ts`, `shared/test/names.test.ts`

**Interfaces:**
- Produces: all types above; `ageOn(dobIso: string, today: Date): number`; `isExpired(expiryIso: string, today: Date): boolean`; `normalizeName(s: string): string` (uppercase, strip non A–Z/space, collapse spaces); `nameSimilarity(a: string, b: string): number` in [0,1] = 1 − Levenshtein(normA, normB)/max(len).
- Package name `@ntupeak/shared`; server imports it by that name.

- [ ] **Step 1: Scaffold** root `package.json` (`"workspaces": ["shared","server","client"]`, `"type":"module"`, script `"test": "npm test --workspaces --if-present"`), base tsconfig (`strict`, `module: NodeNext`, `target: ES2022`). Install `typescript vitest` at root.
- [ ] **Step 2: Write failing tests**

```ts
test('ageOn counts birthdays', () => {
  expect(ageOn('2008-12-08', new Date('2026-12-07'))).toBe(17);
  expect(ageOn('2008-12-07', new Date('2026-12-07'))).toBe(18);
});
test('isExpired', () => {
  expect(isExpired('2025-05-01', new Date('2026-12-07'))).toBe(true);
  expect(isExpired('2026-12-07', new Date('2026-12-07'))).toBe(false); // valid through expiry day
});
test('nameSimilarity', () => {
  expect(nameSimilarity('SOK DARA', 'sok  dara')).toBe(1);
  expect(nameSimilarity('SOK DARA', 'SOK DARO')).toBeCloseTo(0.875);
  expect(nameSimilarity('SOK DARA', 'LY BUNTHOEUN')).toBeLessThan(0.5);
});
```

- [ ] **Step 3: Run** `npm test -w shared` → FAIL (not defined).
- [ ] **Step 4: Implement** `types.ts`, `dates.ts`, `names.ts`, `index.ts`.
- [ ] **Step 5: Run** `npm test -w shared` → PASS.
- [ ] **Step 6: Commit** `chore: scaffold monorepo; feat(shared): dates and names`

### Task A2: MRZ parsing (shared)

**Files:**
- Create: `shared/src/mrz.ts`
- Test: `shared/test/mrz.test.ts`

**Interfaces:**
- Produces:
  - `checkDigit(s: string): number` (ICAO 9303 weights 7-3-1, `<`=0, A=10…Z=35)
  - `mrzDate(yymmdd: string, kind: 'dob' | 'expiry', today: Date): string | null` → ISO date or null if invalid
  - `parseTd1(lines: string[], today: Date, lineConfidence?: number[]): FieldMap` (3×30)
  - `parseTd3(lines: string[], today: Date, lineConfidence?: number[]): FieldMap` (2×44)
  - Both set `source:'MRZ'`; `documentNumber`, `dateOfBirth`, `expiryDate` get `checkDigitValid`; `fullName` is `"SURNAME GIVEN NAMES"` with `<` → space; confidence per field = the confidence of its line (default 1); if a field's check digit fails its confidence is capped at 0.5.
  - `normalizeMrzLine(raw: string, width: number): string | null` — uppercase, remove spaces, map common OCR confusions in numeric positions (`O→0`, `I→1`, `B→8`, `S→5`) only where the TD format expects digits; returns null if length after cleanup is off by more than 2.

- [ ] **Step 1: Write failing tests** using `test-documents/out/manifest.json` as ground truth:

```ts
const manifest = JSON.parse(readFileSync('../test-documents/out/manifest.json','utf8'));
const today = new Date('2026-12-07');
test.each(manifest.filter(m => m.type === 'ID_CARD'))('parseTd1 $id', (m) => {
  const f = parseTd1(m.mrz, today);
  expect(f.documentNumber?.value).toBe(m.mrzFields.documentNumber);
  expect(f.dateOfBirth?.value).toBe(m.mrzFields.dateOfBirth);
  expect(f.expiryDate?.value).toBe(m.mrzFields.expiryDate);
  expect(f.fullName?.value).toBe(`${m.mrzFields.surname} ${m.mrzFields.givenNames}`);
  expect(f.documentNumber?.checkDigitValid).toBe(!m.deliberatelyBadCheckDigit);
});
test.each(manifest.filter(m => m.type === 'PASSPORT'))('parseTd3 $id', /* same assertions with parseTd3 */);
test('invalid date yields null field', () => {
  expect(mrzDate('991340', 'dob', today)).toBeNull();
  expect(mrzDate('000000', 'expiry', today)).toBeNull();
});
test('century rule', () => {
  expect(mrzDate('100802', 'dob', today)).toBe('2010-08-02');
  expect(mrzDate('990314', 'dob', today)).toBe('1999-03-14');
  expect(mrzDate('310630', 'expiry', today)).toBe('2031-06-30');
});
test('normalizeMrzLine fixes O/0 in digit positions', () => {
  expect(normalizeMrzLine('99O3148M31O63O5UTO<<<<<<<<<<<2', 30)).toBe('9903148M3106305UTO<<<<<<<<<<<2');
});
```

- [ ] **Step 2: Run** `npm test -w shared` → FAIL.
- [ ] **Step 3: Implement** `mrz.ts`. `normalizeMrzLine` needs to know digit positions per line; pass them via an internal table keyed by `(width, lineIndex)`; export a wrapper `normalizeMrzLines(lines: string[], format: 'TD1'|'TD3'): string[] | null` used by OCR.
- [ ] **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** `feat(shared): ICAO MRZ parsing with check digits`

### Task A3: Merge attempts (shared)

**Files:**
- Create: `shared/src/merge.ts`
- Test: `shared/test/merge.test.ts`

**Interfaces:**
- Produces: `mergeAttempts(attempts: FieldMap[]): FieldMap` — per field keep the read with highest confidence; on tie keep the later attempt; a read with `checkDigitValid: true` beats one with `false` regardless of confidence. `lowConfidenceFields(merged: FieldMap, fields: FieldName[], threshold: number): FieldName[]` — a field is low if missing, value null, confidence < threshold, or `checkDigitValid === false`.

- [ ] **Step 1: Write failing tests**: `keeps highest confidence per field`; `valid check digit beats higher-confidence invalid`; `lowConfidenceFields flags missing and failed-check fields` (e.g. merged without `expiryDate` and with `documentNumber.checkDigitValid=false` → `['documentNumber','expiryDate']`).
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement.** **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** `feat(shared): best-of-attempts merge`

### Task A4: Database + audit hash chain

**Files:**
- Create: `server/src/db.ts`, `server/src/audit.ts`
- Test: `server/test/audit.test.ts`

**Interfaces:**
- Produces:
  - `openDb(path: string): DatabaseSync` (use `':memory:'` in tests) and `migrate(db): void` creating tables: `applications`, `scan_attempts`, `images (id TEXT PK, application_id, kind 'DOCUMENT'|'SELFIE', side, mime, bytes BLOB, sha256, created_at)`, `audit_events`, `rules_configs (version INTEGER PK, json, created_at, created_by)`, `watchlist (id, full_name, date_of_birth, reason)`, `staff`, `demo_state (key PK, value)`.
  - `sha256(data: string | Uint8Array): string` (hex)
  - `appendEvent(db, e: { actor: string; applicationId: string | null; type: AuditEventType; payload: Record<string, unknown> }): AuditEvent` — `prevHash` = previous event's `hash` or `'GENESIS'`; `hash = sha256(prevHash + '|' + ts + '|' + actor + '|' + (applicationId ?? '') + '|' + type + '|' + canonicalJson(payload))` where `canonicalJson` sorts keys recursively.
  - `listEvents(db, applicationId?: string): AuditEvent[]`
  - `verifyChain(db): { ok: true; count: number } | { ok: false; brokenAtId: number }`
  - `assertNoPersonalData(payload)` — throws if any string value in the payload equals a known personal field shape (dev guard: forbid keys `fullName`, `dateOfBirth`, `documentNumber`, `printedName`, `printedNameKhmer`, `phone`, `address`, `rawText`). Called inside `appendEvent`.

- [ ] **Step 1: Write failing tests**: `chain verifies after appends`; `editing a payload breaks verification at that id` (raw `UPDATE audit_events SET payload=...` then `verifyChain` → `{ok:false, brokenAtId}`); `deleting a middle row breaks verification`; `appendEvent rejects personal-data keys`.
- [ ] **Step 2: Run** `npm test -w server` → FAIL. **Step 3: Implement.** **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** `feat(server): sqlite schema and hash-chained audit log`

### Task A5: Rules engine (pure) + config store + watchlist

**Files:**
- Create: `server/src/rules/defaultConfig.ts`, `server/src/rules/engine.ts`, `server/src/rules/configStore.ts`, `server/src/watchlist.ts`
- Test: `server/test/rules.test.ts`, `server/test/watchlist.test.ts`

**Interfaces:**
- Consumes: `RulesInput`, `RulesConfig`, `Decision`, `ageOn`, `isExpired`, `nameSimilarity`, `lowConfidenceFields`.
- Produces:
  - `DEFAULT_RULES_CONFIG: RulesConfig` (version 1, all enabled, values from Global Constraints, `nameSimilarityThreshold: 0.90`, `watchlistSimilarityThreshold: 0.90`, `minAge: 18`).
  - `evaluate(input: RulesInput, config: RulesConfig, today: Date): Decision`
  - `getActiveConfig(db): RulesConfig` (latest version; inserts default if none); `saveConfig(db, next: Omit<RulesConfig,'version'>, staffId: string): RulesConfig` — writes new version and audits `RULES_CONFIG_CHANGED` with `{fromVersion, toVersion, changes: {key: [before, after]}}`.
  - `matchWatchlist(db, fullName: string | null, dobIso: string | null, threshold: number): { entryId: number; similarity: number } | null` — match when similarity ≥ threshold AND DOB equal (or entry DOB null); `seedWatchlist(db, entries)`.

Rule definitions (each only when `config.enabled[id]`); "trusted(f)" = field present, value non-null, confidence ≥ `ocrConfidenceThreshold`, `checkDigitValid !== false`:

| RuleId | Fires when | Outcome |
|---|---|---|
| MISSING_DOCUMENT | `!hasDocumentImages \|\| !hasSelfie` | REJECT |
| UNDER_AGE | DOB value present and `ageOn < minAge` | REJECT if trusted(dateOfBirth) else REVIEW (`could not verify dateOfBirth`) |
| DOC_EXPIRED | expiry present and `isExpired` | REJECT if trusted(expiryDate) else REVIEW |
| OCR_UNREADABLE | `ocrUnreadable` | REVIEW |
| LOW_OCR_CONFIDENCE | `lowConfidenceFields(merged, REQUIRED_FIELDS, thr)` non-empty | REVIEW (inputs list fields + confidences) |
| MRZ_CHECK_FAILED | any merged field `checkDigitValid === false` | REVIEW |
| NAME_MISMATCH | `printedName` and `fullName` both present and `nameSimilarity < nameSimilarityThreshold` | REVIEW |
| DOB_MISMATCH | `printedDateOfBirth` and `dateOfBirth` both present and differ | REVIEW |
| VERY_LOW_FACE_MATCH | `faceScore !== null && faceScore < faceRejectBelow` | REJECT |
| LOW_FACE_MATCH | `faceReviewBelow > faceScore >= faceRejectBelow` | REVIEW |
| WATCHLIST_HIT | `watchlistMatch !== null` | REVIEW |
| DUPLICATE_APPLICANT | `duplicateOfApplicationId !== null` | REVIEW |

`inputs` must contain no personal values: use ages, booleans, confidences, similarities, thresholds.

- [ ] **Step 1: Write failing tests** with a `cleanInput()` factory (all required fields trusted, adult, valid expiry, face 0.95, no matches):
  - `clean input approves with no fired rules`
  - one test per rule above showing it fires with the stated outcome
  - `untrusted DOB under-age gives REVIEW not REJECT`
  - `untrusted expiry gives REVIEW not REJECT`
  - `ocrUnreadable application is never auto-rejected for date rules`
  - `most severe wins` (REVIEW + REJECT → REJECT; firedRules contains both)
  - `disabled rule does not fire`
  - `inputs contain no personal values` (stringify firedRules; assert it doesn't include the test name or DOB string)
  - `decision records config version`
  - watchlist: `matches LY BUNTHOEUN 1990-02-09 from seed`; `same name different DOB does not match`; `near-miss spelling LY BUNTHOEURN matches at 0.90`
  - config store: `saveConfig bumps version and audits change`
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement.** **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** `feat(server): configurable rules engine and watchlist`

### Task A6: Server-side OCR of a document side

**Files:**
- Create: `server/src/ocr/ocrSide.ts`
- Test: `server/test/ocr.test.ts` (integration; tag slow, 60 s timeout)

**Interfaces:**
- Consumes: `normalizeMrzLines`, `parseTd1`, `parseTd3`.
- Produces: `ocrDocumentSide(image: Uint8Array, documentType: DocumentType, side: Side, today: Date): Promise<{ fields: FieldMap; rawText: string }>`; `shutdownOcr(): Promise<void>`.
  - Reuse one tesseract.js worker per language set (lazy singleton).
  - `ID_CARD/back` and `PASSPORT/page`: run `eng`, find the last 3 (TD1) / 2 (TD3) lines that look like MRZ (≥ 25 chars, mostly `[A-Z0-9<]`), normalize, parse; line confidence = Tesseract line confidence / 100.
  - `ID_CARD/front`: run `khm+eng`; `printedName` = Latin line following the "NAME" label; `printedNameKhmer` = Khmer-script line after the Khmer label; `printedDateOfBirth` = date after "DATE OF BIRTH" parsed from `DD MON YYYY`; source `VIZ`.
  - `PASSPORT/page`: also extract `printedName` = Surname + Given names labels joined.
  - Nothing found → every expected field `{ value: null, confidence: 0, checkDigitValid: null }`.

- [ ] **Step 1: Write failing tests** against the PNGs in `test-documents/out/png/`:
  - `reads MRZ from 01-clean-id-back` → `documentNumber.value === 'UT1000001'`, `checkDigitValid === true`
  - `reads MRZ from 08-clean-passport-page` → `fullName.value === 'PICH SOPHEA'`
  - `detects bad check digit on 07` → `documentNumber.checkDigitValid === false`
  - `reads printed name on 05 front` → `printedName.value === 'SOK DARO'`
  - `reads printed DOB on 06 front` → `printedDateOfBirth.value === '1997-05-10'`
  - `blank image yields zero-confidence fields` (a 400×250 white PNG generated in the test)
- [ ] **Step 2: Run** `npm test -w server -- ocr` → FAIL.
- [ ] **Step 3: Implement.** If MRZ tests fail on character accuracy, set Tesseract `tessedit_char_whitelist` to `A-Z0-9<` for the MRZ pass and crop the bottom 35% of the image before recognizing.
- [ ] **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** `feat(server): official OCR for document sides`

### Task A7: Application service (scan, handoff, submit)

**Files:**
- Create: `server/src/applications/repo.ts`, `server/src/applications/service.ts`, `server/src/faceMatch.ts`
- Test: `server/test/service.test.ts`

**Interfaces:**
- Consumes: `ocrDocumentSide` (inject as a parameter so tests pass a fake), `mergeAttempts`, `lowConfidenceFields`, `evaluate`, `getActiveConfig`, `matchWatchlist`, `appendEvent`, `sha256`.
- Produces:
  - `requiredSides(t: DocumentType): Side[]` → `['front','back']` | `['page']`
  - `recordScan(db, deps: { ocr: typeof ocrDocumentSide; today: Date }, appId: string, side: Side, image: { bytes: Uint8Array; mime: string }, quality: QualityMetrics): Promise<ScanResponse>`
    - Rejects with `ConflictError` if status ≠ DRAFT, side not valid for document type, or that side already has 3 attempts.
    - Stores image + attempt; merges that side's attempts; `sideStatus` = `OK` if no low-confidence required fields *for that side*, else `HANDED_OFF` when attemptNo = 3, else `NEEDS_RESCAN`. Required fields per side: ID front → `printedName`, `printedDateOfBirth`; ID back and passport page → `REQUIRED_FIELDS`.
    - `rescanReason` (pure helper `rescanReasonFor(side, merged, lowConfidence)`, revision 2026-12-08): `null` when OK; for back/page, `MRZ_NOT_FOUND` if every MRZ-sourced required field is null, else `CHECK_DIGIT_FAILED` if any required field has `checkDigitValid === false`, else `LOW_CONFIDENCE`; for front, `LOW_CONFIDENCE`. Also returned with `HANDED_OFF` (for the reviewer); the client ignores it there.
    - Audits `SCAN_ATTEMPT` `{side, attemptNo, imageSha256, quality, confidences: {field: number}}`; on HANDED_OFF also `OCR_HANDED_OFF` and sets `ocr_unreadable = 1`.
  - `confirmSide(db, appId, side)` — allowed when the side is `OK` or `HANDED_OFF`; audits `SCAN_CONFIRMED`.
  - `mockFaceScore(db): number` — reads `demo_state.faceBand` (`good`→0.90–0.99, `low`→0.60–0.80, `veryLow`→0.20–0.45; default good), then clears it (applies to the next submission only).
  - `buildRulesInput(db, appId): RulesInput` — merges all sides; duplicate = another application with same `documentNumber` value in status APPROVED/IN_REVIEW/SUBMITTED.
  - `submit(db, deps, appId): Promise<{ status: AppStatus; decision: Decision }>` — requires consent, all sides confirmed, selfie, details; else `ConflictError` listing missing steps. Sets face score, evaluates, maps APPROVE→APPROVED, REVIEW→IN_REVIEW, REJECT→REJECTED, stores decision JSON, audits `SUBMITTED` and `RULES_EVALUATED {outcome, configVersion, firedRuleIds}`.

- [ ] **Step 1: Write failing tests** with a fake OCR returning queued `FieldMap`s:
  - `third failed attempt hands off and marks ocrUnreadable`
  - `fourth attempt on same side is a conflict`
  - `rescan keeps best value per field`
  - `submit without confirmed sides lists missing steps`
  - `clean application submits APPROVED`
  - `demo face band applies to next submission only`
  - `duplicate document number routes to review`
  - `audit payloads for scan contain no field values` (assert payload JSON does not contain `'UT1000001'`)
  - `rescan reason: no MRZ found` / `rescan reason: bad check digit` / `ok side has null rescan reason`
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement.** **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** `feat(server): application scan, handoff and submit flow`

> **Order:** do A7a before A7 — A7 uses `rescanReason` from the updated shared types.

### Task A7a: Scanner config, scan-session reports, diagnostics (revision 2026-12-08)

**Files:**
- Modify: `shared/src/types.ts` (additions listed under "Shared type additions"), `server/src/db.ts` (migration)
- Create: `server/src/scanner/configStore.ts`, `server/src/scanner/sessions.ts`, `server/src/scanner/diagnostics.ts`, `server/src/scanner/deviceClass.ts`
- Test: `server/test/scanner.test.ts`, `shared/test/types.test.ts` (extend if present)

**Interfaces:**
- DB migration (additive, `IF NOT EXISTS`):
  - `scanner_configs (version INTEGER PRIMARY KEY, config_json TEXT NOT NULL, created_at TEXT NOT NULL, created_by TEXT NOT NULL)` — seeded with version 1 = `SCANNER_PRESETS.RECOMMENDED` when empty.
  - `scan_sessions (id INTEGER PRIMARY KEY AUTOINCREMENT, application_id TEXT NOT NULL, side TEXT NOT NULL, action TEXT NOT NULL, capture_mode TEXT, duration_ms INTEGER NOT NULL, detected_after_ms INTEGER, frames_analysed INTEGER NOT NULL, check_fail_counts_json TEXT NOT NULL, timeout_reason TEXT, session_no INTEGER NOT NULL, camera_resolution TEXT, forced_fault TEXT, config_version INTEGER NOT NULL, device_class TEXT NOT NULL, created_at TEXT NOT NULL)`.
  - `demo_state` gains keys `forcedFault` (a `ScanCheck`) and `forcedFaultRemaining` (integer) — stored as rows in the existing key/value table.
- `configStore.ts`: `getScannerConfig(db): ScannerConfig`; `saveScannerConfig(db, next: Omit<ScannerConfig,'version'>, staffId, now?): ScannerConfig` — validates (`timeoutSeconds` integer 5–120; `timerStart` enum; `manualCaptureAfterTimeouts` null or integer 1–5; `showTimeoutReason` boolean) else throws `ValidationError`; inserts version+1; audits `SCANNER_CONFIG_CHANGED {fromVersion, toVersion, before, after}` (config values only — not personal).
- `deviceClass.ts`: `deviceClassFrom(userAgent: string | undefined): string` → `"<OS> · <Browser>"` with OS ∈ Android/iOS/Windows/macOS/Linux/Other and Browser ∈ Chrome/Safari/Firefox/Samsung Internet/Edge/In-app/Other (in-app = UA contains `FBAN`, `FBAV`, `Instagram`, `Line/` or `; wv)`). Never stores the raw UA.
- `sessions.ts`:
  - `parseSessionReport(body: unknown): ScanSessionReport` — zod; all numbers non-negative integers; `checkFailCounts` has exactly the 5 `ScanCheck` keys; `timeoutReason` required iff `action = TIMEOUT`; `captureMode` required iff `action = SUCCESS`; `durationMs ≤ 600000`.
  - `recordScanSession(db, appId, report, deviceClass, now?): { id: number }` — 409 `ConflictError` if application not DRAFT or side invalid for its document type; inserts row; if `report.forcedFault` matches the stored `forcedFault` and remaining > 0, decrements remaining (clears both at 0); audits `SCAN_SESSION_ENDED {side, action, captureMode, durationMs, timeoutReason, sessionNo, configVersion, deviceClass, forcedFault}`.
  - `getScannerSettings(db): ScannerSettingsResponse` — current config + `forcedFault` if remaining > 0 else null.
  - `setForcedFault(db, fault: ScanCheck | null, count: number)` — count 1–10; null clears. (Audited by the demo route.)
  - `listSessions(db, appId): ScanSessionView[]` — oldest first.
- `diagnostics.ts`: `summarize(rows: ScanSessionView[], ocrHandOffs: number): DiagnosticsSummary` (pure) and `getDiagnostics(db, opts: { includeForced: boolean; fromIso?: string; toIso?: string }): DiagnosticsSummary`. Excludes forced sessions unless `includeForced`, but always fills `forcedSessions`. `byDevice` sorted by sessions desc, top 8 then `"Other"`. Median: middle value (mean of the two middles for even counts) of `durationMs/1000` rounded to 1 decimal.

- [ ] **Step 1: Write failing tests**:
  - `default scanner config is RECOMMENDED version 1`
  - `saving scanner config bumps version and audits before/after`
  - `invalid scanner config rejected` (timeoutSeconds 3, manualCaptureAfterTimeouts 0)
  - `deviceClass maps Android Chrome, iPhone Safari, Facebook in-app`
  - `session report validation: TIMEOUT without reason rejected; SUCCESS without captureMode rejected`
  - `recording a session audits SCAN_SESSION_ENDED without personal data`
  - `forced fault decrements and clears`
  - `session after submit is a conflict`
  - `summarize: timeout rate, reasons, by config version, median` (hand-built rows: v1 → 4 timeouts / 1 success; v2 → 1 timeout / 4 successes)
  - `forced sessions excluded by default but counted`
  - `audit chain verifies after config change and sessions`
- [ ] **Step 2: Run** `npm test -w server -- scanner` → FAIL. **Step 3: Implement.** **Step 4: Run** → PASS; also `npm test -w shared` still PASS.
- [ ] **Step 5: Commit** `feat(server): scanner settings, scan-session reports and diagnostics`

### Task A8: Customer API

**Files:**
- Create: `server/src/app.ts`, `server/src/routes/apply.ts`, `server/src/main.ts`
- Test: `server/test/api.apply.test.ts` (supertest)

**Interfaces:**
- Consumes: service functions from A7.
- Produces `createApp(db: DatabaseSync, opts: { ocr: typeof ocrDocumentSide; today?: () => Date }): Express`. Customer routes (JSON unless noted; all except create/status require header `X-App-Token`):

| Method & path | Body | Response |
|---|---|---|
| `POST /api/otp/request` | `{phone}` | `{devCode:'123456'}` |
| `POST /api/applications` | `{phone, otp}` | `201 {id, reference, token}`; `400` if otp ≠ 123456 or phone not `^\+?855\d{8,9}$` |
| `POST /api/applications/:id/consent` | `{}` | `204` |
| `POST /api/applications/:id/document-type` | `{documentType}` | `204`; `409` once any scan exists |
| `POST /api/applications/:id/scans` | multipart `image`, `side`, `quality` (JSON) | `ScanResponse` |
| `POST /api/applications/:id/scans/:side/confirm` | — | `204` |
| `POST /api/applications/:id/selfie` | multipart `image` | `204` |
| `PUT /api/applications/:id/details` | `{address, occupation, purpose}` (strings 1–200 chars; occupation/purpose from fixed lists in shared `OCCUPATIONS`, `PURPOSES`) | `204` |
| `POST /api/applications/:id/events` | `{type:'STEP_ENTERED', step: string}` | `204` |
| `POST /api/applications/:id/submit` | — | `{status, customerMessageKey}` |
| `GET /api/status/:reference` | — | `{status, customerMessageKey, updatedAt}` |
| `GET /api/applications/:id/scanner-settings` | — | `ScannerSettingsResponse` (revision 2026-12-08) |
| `POST /api/applications/:id/scan-sessions` | `ScanSessionReport` | `201 {id}`; `400` invalid report; `409` after submit. Server derives `deviceClass` from `User-Agent`. |

`customerMessageKey`: `status.approved`, `status.inReview`, `status.rejected.underAge`, `status.rejected.expired`, `status.rejected.other` — never reveal watchlist or fraud reasons to the customer. Errors: `{error: string, missing?: string[]}`. `reference` format `PB-` + 6 uppercase alphanumerics.

`main.ts`: `PORT` (default 3001), `DB_PATH` (default `./data/ekyc.sqlite`), seed staff (`rev1` Reviewer "Dara Reviewer", `rev2` Reviewer "Sophea Reviewer", `adm1` Admin "Admin User") and watchlist from `test-documents/out/watchlist-seed.json` if empty; serve `client/dist` statically when present.

- [ ] **Step 1: Write failing tests**: happy path end-to-end with fake OCR (create → consent → type → scans front/back → confirm → selfie → details → submit → `APPROVED`); `wrong otp is 400`; `token from another application is rejected` (401); `rejects changes after submit` (scan, selfie, details, submit again → 409); `rejects non-image upload without consuming attempt` (415, then a valid upload returns `attemptNo: 1`); `rejects >8MB upload` (413); `status endpoint hides watchlist reason` (watchlist case → `status.inReview`); `scanner settings returned with token`; `scan session posted and device class derived from user agent`; `invalid session report is 400`; `scan response carries rescanReason`.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement.** **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** `feat(server): customer API`

### Task A9: Console + demo API, retention purge

**Files:**
- Create: `server/src/routes/console.ts`, `server/src/routes/demo.ts`, `server/src/purge.ts`
- Test: `server/test/api.console.test.ts`, `server/test/api.demo.test.ts`

**Interfaces:**
- Console routes require header `X-Staff-Id` of a seeded staff (else 401); Admin-only marked (A) → 403 for reviewers.

| Method & path | Response |
|---|---|
| `GET /api/console/staff` (no auth) | `Staff[]` |
| `GET /api/console/queue?rule=RuleId` | `QueueItem[]`, IN_REVIEW only, oldest first; mask = all but last 3 chars → `*` |
| `GET /api/console/applications?status=` | same shape, any status |
| `GET /api/console/applications/:id` | `ApplicationDetail` (image URLs point to `/api/console/images/:id`); audits `APPLICATION_VIEWED` |
| `GET /api/console/applications/:id/audit` | `AuditEvent[]` |
| `POST /api/console/applications/:id/decision` `{outcome:'APPROVE'\|'REJECT', reasonCode, note}` | `204`; 409 unless IN_REVIEW; reasonCode must be in `APPROVE_REASONS`/`REJECT_REASONS`; note required (1–500) when reasonCode = OTHER; note stored in `applications`, payload stores only `{outcome, reasonCode, noteSha256}` |
| `GET /api/console/images/:id` | image bytes (staff only) |
| `GET /api/console/rules` / `PUT` (A) | `RulesConfig` / new `RulesConfig`; validate thresholds in [0,1], minAge 16–25 |
| `GET /api/console/watchlist` | `WatchlistEntry[]` |
| `GET /api/console/audit/verify` | `verifyChain` result |
| `GET /api/console/funnel` | `[{step, entered}]` counts of distinct applications per `STEP_ENTERED` step (for Plan C stretch) |
| `GET /api/console/scanner-config` / `PUT` (A) | `ScannerConfig` / new `ScannerConfig` (body without `version`); `400` on validation error (revision 2026-12-08) |
| `GET /api/console/diagnostics?includeForced=true&from=&to=` | `DiagnosticsSummary` |
| `GET /api/console/retention` / `POST /api/console/purge` (A) | `{rejectedImageRetentionDays: 30}` / `{purgedApplications, purgedImages}`: delete images + personal columns (name fields, phone, address, OCR values) of REJECTED applications older than N days; audits `DATA_PURGED` with counts and IDs only |

`ApplicationDetail.scanSessions` is filled from `listSessions`. Purge keeps `scan_sessions` rows: they hold no personal data and feed diagnostics.

Demo routes (no auth; disabled when `DEMO=off`): `POST /api/demo/scanner-fault {fault: ScanCheck | null, count: 1–10}` (revision 2026-12-08), `POST /api/demo/face-band {band}`, `POST /api/demo/watchlist {fullName, dateOfBirth}`, `DELETE /api/demo/watchlist/:id`, `POST /api/demo/reset` (wipe applications/attempts/images, keep audit chain, re-seed watchlist). Each audits `DEMO_OVERRIDE {action, ...non-personal}`.

- [ ] **Step 1: Write failing tests**: `requires staff header`; `queue lists only IN_REVIEW oldest first with masked doc number`; `viewing detail is audited`; `reviewer decision requires valid reason and is audited without note text`; `decision on approved application is 409`; `reviewer cannot change rules (403)`; `admin rule change bumps version`; `audit verify ok after full flow`; `purge removes old rejected images and keeps chain valid`; `demo face-band audited as DEMO_OVERRIDE`; `demo disabled returns 404`; `reviewer cannot change scanner config (403)`; `admin scanner config change bumps version`; `diagnostics excludes forced sessions unless asked`; `demo scanner-fault shows in scanner settings and is audited`; `detail includes scan sessions`.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement.** **Step 4: Run** → PASS.
- [ ] **Step 5: Run whole suite** `npm test` → all PASS.
- [ ] **Step 6: Commit** `feat(server): reviewer console API, demo controls, retention purge`
