// Application flow: official scans (max 3 per side, then hand-off), side confirmation, submission.
import { randomBytes, randomInt, randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { REQUIRED_FIELDS, lowConfidenceFields, mergeAttempts } from '@ntupeak/shared';
import type {
  AppStatus, Decision, DocumentType, FieldMap, FieldName, Outcome, QualityMetrics, RescanReason, RulesInput,
  ScanResponse, Side, SideStatus,
} from '@ntupeak/shared';
import { appendEvent, sha256 } from '../audit.js';
import { ConflictError, NotFoundError } from '../errors.js';
import { evaluate } from '../rules/engine.js';
import { getActiveConfig } from '../rules/configStore.js';
import { matchWatchlist } from '../watchlist.js';
import { clearFaceBand, peekFaceScore } from '../faceMatch.js';
import type { ocrDocumentSide } from '../ocr/ocrSide.js';
import * as repo from './repo.js';

export const MAX_ATTEMPTS_PER_SIDE = 3;

export interface ServiceDeps {
  ocr: typeof ocrDocumentSide;
  today: Date;
  now?: () => string;
}

const nowIso = (deps?: { now?: () => string }) => (deps?.now ?? (() => new Date().toISOString()))();
const customer = (appId: string) => `customer:${appId}`;

export function requiredSides(t: DocumentType): Side[] {
  return t === 'ID_CARD' ? ['front', 'back'] : ['page'];
}

/** Fields that must be confidently read for a side to be OK. */
export function requiredFieldsFor(side: Side): FieldName[] {
  return side === 'front' ? ['printedName', 'printedDateOfBirth'] : [...REQUIRED_FIELDS];
}

/** Why the customer should rescan; null when nothing is low-confidence. */
export function rescanReasonFor(side: Side, merged: FieldMap, lowConfidence: FieldName[]): RescanReason | null {
  if (lowConfidence.length === 0) return null;
  if (side === 'front') return 'LOW_CONFIDENCE';
  const required = requiredFieldsFor(side);
  const mrzSourced = required.filter((f) => merged[f] === undefined || merged[f]!.source === 'MRZ');
  if (mrzSourced.length > 0 && mrzSourced.every((f) => (merged[f]?.value ?? null) === null)) return 'MRZ_NOT_FOUND';
  if (required.some((f) => merged[f]?.checkDigitValid === false)) return 'CHECK_DIGIT_FAILED';
  return 'LOW_CONFIDENCE';
}

export interface SideState {
  attempts: number;
  merged: FieldMap;
  lowConfidence: FieldName[];
  status: SideStatus | null; // null when the side has no attempts
}

/** Current state of one side, from its stored attempts. */
export function sideState(db: DatabaseSync, appId: string, side: Side, threshold: number): SideState {
  const attempts = repo.listAttempts(db, appId, side);
  const merged = mergeAttempts(attempts.map((a) => a.fields));
  const lowConfidence = lowConfidenceFields(merged, requiredFieldsFor(side), threshold);
  let status: SideStatus | null = null;
  if (attempts.length > 0) {
    status = lowConfidence.length === 0 ? 'OK' : attempts.length >= MAX_ATTEMPTS_PER_SIDE ? 'HANDED_OFF' : 'NEEDS_RESCAN';
  }
  return { attempts: attempts.length, merged, lowConfidence, status };
}

function requireDraft(db: DatabaseSync, appId: string): repo.ApplicationRow {
  const app = repo.getApplication(db, appId);
  if (!app) throw new NotFoundError('application not found');
  if (app.status !== 'DRAFT') throw new ConflictError('application is no longer editable');
  return app;
}

function requireSide(app: repo.ApplicationRow, side: Side): void {
  if (app.document_type === null) throw new ConflictError('document type not chosen');
  if (!requiredSides(app.document_type).includes(side)) {
    throw new ConflictError(`side ${side} is not valid for ${app.document_type}`);
  }
}

/** Preconditions for a new scan; returns the attempt number it would get. */
function checkScanAllowed(db: DatabaseSync, appId: string, side: Side): number {
  const app = requireDraft(db, appId);
  requireSide(app, side);
  if (repo.confirmedSides(db, appId).includes(side)) throw new ConflictError(`side ${side} already confirmed`);
  const n = repo.countAttempts(db, appId, side);
  if (n >= MAX_ATTEMPTS_PER_SIDE) throw new ConflictError(`side ${side} already has ${MAX_ATTEMPTS_PER_SIDE} attempts`);
  return n + 1;
}

export async function recordScan(
  db: DatabaseSync, deps: ServiceDeps, appId: string, side: Side,
  image: { bytes: Uint8Array; mime: string }, quality: QualityMetrics,
): Promise<ScanResponse> {
  checkScanAllowed(db, appId, side);
  const documentType = repo.getApplication(db, appId)!.document_type!;
  const { fields } = await deps.ocr(image.bytes, documentType, side, deps.today);

  // Re-check after the async OCR; everything below is synchronous, so no other request interleaves.
  const attemptNo = checkScanAllowed(db, appId, side);
  const at = nowIso(deps);
  const imageId = randomUUID();
  const imageSha256 = sha256(image.bytes);
  db.exec('BEGIN IMMEDIATE');
  try {
    repo.insertImage(db, { id: imageId, applicationId: appId, kind: 'DOCUMENT', side, mime: image.mime, bytes: image.bytes, sha256: imageSha256, createdAt: at });
    repo.insertAttempt(db, { applicationId: appId, side, attemptNo, imageId, quality, fields, createdAt: at });
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  const threshold = getActiveConfig(db).ocrConfidenceThreshold;
  const state = sideState(db, appId, side, threshold);
  const sideStatus = state.status!;

  const confidences: Record<string, number> = {};
  for (const f of Object.keys(fields) as FieldName[]) confidences[f] = fields[f]!.confidence;
  appendEvent(db, {
    actor: customer(appId), applicationId: appId, type: 'SCAN_ATTEMPT',
    payload: { side, attemptNo, imageSha256, quality, confidences },
  });
  if (sideStatus === 'HANDED_OFF') {
    repo.setOcrUnreadable(db, appId);
    appendEvent(db, {
      actor: 'system', applicationId: appId, type: 'OCR_HANDED_OFF',
      payload: { side, attemptNo, lowConfidence: state.lowConfidence },
    });
  }

  return {
    attemptNo,
    attemptsLeft: MAX_ATTEMPTS_PER_SIDE - attemptNo,
    merged: state.merged,
    lowConfidence: state.lowConfidence,
    sideStatus,
    rescanReason: rescanReasonFor(side, state.merged, state.lowConfidence),
  };
}

/** Customer accepts a side's read. Allowed when the side is OK or HANDED_OFF; repeat confirms are no-ops. */
export function confirmSide(db: DatabaseSync, appId: string, side: Side, now?: () => string): void {
  const app = requireDraft(db, appId);
  requireSide(app, side);
  const { status } = sideState(db, appId, side, getActiveConfig(db).ocrConfidenceThreshold);
  if (status !== 'OK' && status !== 'HANDED_OFF') throw new ConflictError(`side ${side} cannot be confirmed yet`);
  if (!repo.insertConfirmation(db, appId, side, nowIso({ now }))) return;
  appendEvent(db, { actor: customer(appId), applicationId: appId, type: 'SCAN_CONFIRMED', payload: { side, sideStatus: status } });
}

const DUPLICATE_STATUSES: AppStatus[] = ['APPROVED', 'IN_REVIEW', 'SUBMITTED'];

function mergedFor(db: DatabaseSync, appId: string): FieldMap {
  return mergeAttempts(repo.listAttempts(db, appId).map((a) => a.fields));
}

/** `overrides.faceScore` replaces the stored score (submit evaluates before anything is written). */
export function buildRulesInput(db: DatabaseSync, appId: string, overrides: { faceScore?: number } = {}): RulesInput {
  const app = repo.getApplication(db, appId);
  if (!app) throw new NotFoundError('application not found');
  const config = getActiveConfig(db);
  const merged = mergedFor(db, appId);

  const scannedSides = new Set(repo.listAttempts(db, appId).map((a) => a.side));
  const hasDocumentImages = app.document_type !== null && requiredSides(app.document_type).every((s) => scannedSides.has(s));

  const docNo = merged.documentNumber?.value ?? null;
  let duplicateOfApplicationId: string | null = null;
  if (docNo !== null) {
    duplicateOfApplicationId = repo.listApplicationIdsByStatus(db, DUPLICATE_STATUSES, appId)
      .find((other) => mergedFor(db, other).documentNumber?.value === docNo) ?? null;
  }

  return {
    documentType: app.document_type,
    merged,
    ocrUnreadable: app.ocr_unreadable === 1,
    hasDocumentImages,
    hasSelfie: repo.hasSelfie(db, appId),
    faceScore: overrides.faceScore ?? app.face_score,
    watchlistMatch: matchWatchlist(db, merged.fullName?.value ?? null, merged.dateOfBirth?.value ?? null, config.watchlistSimilarityThreshold),
    duplicateOfApplicationId,
  };
}

/** Steps still missing before submission, in journey order. */
export function missingSteps(db: DatabaseSync, app: repo.ApplicationRow): string[] {
  const missing: string[] = [];
  if (app.consent_at === null) missing.push('consent');
  if (app.document_type === null) {
    missing.push('documentType');
  } else {
    const confirmed = repo.confirmedSides(db, app.id);
    for (const s of requiredSides(app.document_type)) if (!confirmed.includes(s)) missing.push(`scan:${s}`);
  }
  if (!repo.hasSelfie(db, app.id)) missing.push('selfie');
  if (app.address === null || app.occupation === null || app.purpose === null) missing.push('details');
  return missing;
}

const STATUS_FOR: Record<Outcome, AppStatus> = { APPROVE: 'APPROVED', REVIEW: 'IN_REVIEW', REJECT: 'REJECTED' };

export async function submit(
  db: DatabaseSync, deps: ServiceDeps, appId: string,
): Promise<{ status: AppStatus; decision: Decision }> {
  const app = requireDraft(db, appId);
  const missing = missingSteps(db, app);
  if (missing.length > 0) throw new ConflictError(`application incomplete: ${missing.join(', ')}`, missing);

  // Compute everything first: if config, rules input or evaluation throws, nothing has been written,
  // the application stays DRAFT and the demo face band is still set.
  const faceScore = peekFaceScore(db);
  const config = getActiveConfig(db);
  const decision = evaluate(buildRulesInput(db, appId, { faceScore }), config, deps.today);
  const status = STATUS_FOR[decision.outcome];

  db.exec('BEGIN IMMEDIATE');
  try {
    repo.markSubmitted(db, appId, faceScore, nowIso(deps));
    repo.storeDecision(db, appId, status, JSON.stringify(decision));
    clearFaceBand(db);
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
  appendEvent(db, { actor: customer(appId), applicationId: appId, type: 'SUBMITTED', payload: { faceScore } });
  appendEvent(db, {
    actor: 'system', applicationId: appId, type: 'RULES_EVALUATED',
    payload: { outcome: decision.outcome, configVersion: decision.configVersion, firedRuleIds: decision.firedRules.map((r) => r.ruleId) },
  });
  return { status, decision };
}

// ---- customer journey steps (before scanning, and after) ----

const REFERENCE_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
const newReference = () =>
  'PB-' + Array.from({ length: 6 }, () => REFERENCE_ALPHABET[randomInt(REFERENCE_ALPHABET.length)]).join('');

/** New DRAFT application. The phone is stored on the application only, never audited. */
export function createApplication(
  db: DatabaseSync, phone: string, now?: () => string,
): { id: string; reference: string; token: string } {
  const id = randomUUID();
  const token = randomBytes(32).toString('hex');
  const createdAt = nowIso({ now });
  for (let tries = 0; ; tries++) {
    const reference = newReference();
    try {
      repo.insertApplication(db, { id, reference, token, phone, createdAt });
    } catch (err) {
      // Reference collision (UNIQUE); retry a few times with a fresh one.
      if (tries < 5 && repo.getApplicationByReference(db, reference)) continue;
      throw err;
    }
    appendEvent(db, { actor: customer(id), applicationId: id, type: 'APPLICATION_CREATED', payload: {} }, now);
    return { id, reference, token };
  }
}

/** Repeat consents are no-ops. */
export function giveConsent(db: DatabaseSync, appId: string, now?: () => string): void {
  requireDraft(db, appId);
  if (!repo.setConsent(db, appId, nowIso({ now }))) return;
  appendEvent(db, { actor: customer(appId), applicationId: appId, type: 'CONSENT_GIVEN', payload: {} }, now);
}

/** The document type is fixed once any scan exists. */
export function chooseDocumentType(db: DatabaseSync, appId: string, documentType: DocumentType): void {
  requireDraft(db, appId);
  if (repo.countAllAttempts(db, appId) > 0) throw new ConflictError('document type cannot change after scanning');
  repo.setDocumentType(db, appId, documentType);
  appendEvent(db, { actor: customer(appId), applicationId: appId, type: 'DOCUMENT_TYPE_CHOSEN', payload: { documentType } });
}

/** Stores the selfie, replacing any earlier one. */
export function saveSelfie(
  db: DatabaseSync, appId: string, image: { bytes: Uint8Array; mime: string }, now?: () => string,
): void {
  requireDraft(db, appId);
  const imageSha256 = sha256(image.bytes);
  db.exec('BEGIN IMMEDIATE');
  try {
    repo.deleteSelfies(db, appId);
    repo.insertImage(db, {
      id: randomUUID(), applicationId: appId, kind: 'SELFIE', side: null, mime: image.mime, bytes: image.bytes,
      sha256: imageSha256, createdAt: nowIso({ now }),
    });
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
  appendEvent(db, { actor: customer(appId), applicationId: appId, type: 'SELFIE_CAPTURED', payload: { imageSha256 } }, now);
}

/** Address, occupation and purpose; values are already validated by the caller. Nothing of them is audited. */
export function saveDetails(
  db: DatabaseSync, appId: string, d: { address: string; occupation: string; purpose: string },
): void {
  requireDraft(db, appId);
  repo.setDetails(db, appId, d);
  appendEvent(db, { actor: customer(appId), applicationId: appId, type: 'DETAILS_SAVED', payload: {} });
}

/** Funnel tracking; allowed in any status (the status screen is a step too). */
export function recordStepEntered(db: DatabaseSync, appId: string, step: string): void {
  if (!repo.getApplication(db, appId)) throw new NotFoundError('application not found');
  appendEvent(db, { actor: customer(appId), applicationId: appId, type: 'STEP_ENTERED', payload: { step } });
}

export type CustomerMessageKey =
  | 'status.approved' | 'status.inReview' | 'status.rejected.underAge' | 'status.rejected.expired' | 'status.rejected.other';

/**
 * What the customer is told. Only the rules engine's own age/expiry rejections get a specific key;
 * everything else (watchlist, fraud, reviewer rejections) stays generic.
 */
export function customerMessageKey(status: AppStatus, decision: Decision | null): CustomerMessageKey {
  if (status === 'APPROVED') return 'status.approved';
  if (status !== 'REJECTED') return 'status.inReview';
  const rejectedBy = (id: string) => decision?.firedRules.some((r) => r.ruleId === id && r.outcome === 'REJECT') ?? false;
  if (decision?.outcome === 'REJECT') {
    if (rejectedBy('UNDER_AGE')) return 'status.rejected.underAge';
    if (rejectedBy('DOC_EXPIRED')) return 'status.rejected.expired';
  }
  return 'status.rejected.other';
}

export function statusByReference(
  db: DatabaseSync, reference: string,
): { status: AppStatus; customerMessageKey: CustomerMessageKey; updatedAt: string } {
  const app = repo.getApplicationByReference(db, reference);
  if (!app) throw new NotFoundError('application not found');
  return {
    status: app.status,
    customerMessageKey: customerMessageKey(app.status, app.decision ? (JSON.parse(app.decision) as Decision) : null),
    updatedAt: app.reviewer_decided_at ?? app.submitted_at ?? app.created_at,
  };
}

// ---- reviewer decision ----

export interface ReviewerDecisionInput { outcome: 'APPROVE' | 'REJECT'; reasonCode: string; note: string | null }

/**
 * Final reviewer decision on an IN_REVIEW application. Reason codes are validated by the caller.
 * The note is stored on the application; the audit payload carries only its SHA-256.
 */
export function decide(
  db: DatabaseSync, appId: string, staffId: string, d: ReviewerDecisionInput, now?: () => string,
): void {
  const app = repo.getApplication(db, appId);
  if (!app) throw new NotFoundError('application not found');
  const stored = repo.storeReviewerDecision(db, appId, {
    status: d.outcome === 'APPROVE' ? 'APPROVED' : 'REJECTED',
    staffId, outcome: d.outcome, reasonCode: d.reasonCode, note: d.note, at: nowIso({ now }),
  });
  if (!stored) throw new ConflictError(`application is ${app.status}, not IN_REVIEW`);
  appendEvent(db, {
    actor: `staff:${staffId}`, applicationId: appId, type: 'REVIEWER_DECISION',
    payload: { outcome: d.outcome, reasonCode: d.reasonCode, noteSha256: d.note === null ? null : sha256(d.note) },
  }, now);
}
