// Read models for the reviewer console: queue rows (masked) and the full application detail.
import type { DatabaseSync } from 'node:sqlite';
import { mergeAttempts } from '@ntupeak/shared';
import type { ApplicationDetail, AppStatus, Decision, QueueItem, RuleId, Side } from '@ntupeak/shared';
import { listEvents } from '../audit.js';
import { NotFoundError } from '../errors.js';
import { listSessions } from '../scanner/sessions.js';
import { getStaff } from '../staff.js';
import * as repo from './repo.js';

export const imageUrl = (imageId: string) => `/api/console/images/${imageId}`;

/** All but the last 3 characters replaced with `*`. */
export function maskDocumentNumber(n: string | null): string | null {
  if (n === null) return null;
  return '*'.repeat(Math.max(0, n.length - 3)) + n.slice(-3);
}

const parseDecision = (row: repo.ApplicationRow): Decision | null =>
  row.decision ? (JSON.parse(row.decision) as Decision) : null;

function toQueueItem(db: DatabaseSync, row: repo.ApplicationRow): QueueItem {
  const merged = mergeAttempts(repo.listAttempts(db, row.id).map((a) => a.fields));
  return {
    id: row.id,
    reference: row.reference,
    status: row.status,
    documentType: row.document_type,
    maskedDocumentNumber: maskDocumentNumber(merged.documentNumber?.value ?? null),
    submittedAt: row.submitted_at,
    firedRuleIds: parseDecision(row)?.firedRules.map((r) => r.ruleId) ?? [],
  };
}

/** Oldest submission first; `rule` keeps only applications where that rule fired. */
export function listQueueItems(db: DatabaseSync, opts: { status?: AppStatus; rule?: RuleId }): QueueItem[] {
  const items = repo.listApplications(db, opts.status).map((row) => toQueueItem(db, row));
  return opts.rule === undefined ? items : items.filter((i) => i.firedRuleIds.includes(opts.rule!));
}

export function getApplicationDetail(db: DatabaseSync, id: string): ApplicationDetail {
  const row = repo.getApplication(db, id);
  if (!row) throw new NotFoundError('application not found');
  const attempts = repo.listAttempts(db, id);
  const selfieId = repo.selfieImageId(db, id);
  const handedOffSides = listEvents(db, id)
    .filter((e) => e.type === 'OCR_HANDED_OFF')
    .map((e) => e.payload.side as Side);
  const reviewer = row.reviewer_staff_id ? getStaff(db, row.reviewer_staff_id) : undefined;

  return {
    id: row.id,
    reference: row.reference,
    status: row.status,
    documentType: row.document_type,
    ocrUnreadable: row.ocr_unreadable === 1,
    handedOffSides: [...new Set(handedOffSides)],
    merged: mergeAttempts(attempts.map((a) => a.fields)),
    attempts: attempts.map((a) => ({
      id: String(a.id), side: a.side, attemptNo: a.attemptNo, imageUrl: imageUrl(a.imageId),
      quality: a.quality, fields: a.fields, createdAt: a.createdAt,
    })),
    selfieImageUrl: selfieId ? imageUrl(selfieId) : null,
    faceScore: row.face_score,
    details: row.address !== null && row.occupation !== null && row.purpose !== null
      ? { address: row.address, occupation: row.occupation, purpose: row.purpose }
      : null,
    decision: parseDecision(row),
    reviewerDecision: row.reviewer_staff_id && row.reviewer_outcome && row.reviewer_reason_code && row.reviewer_decided_at
      ? {
        staffId: row.reviewer_staff_id,
        staffName: reviewer?.name ?? row.reviewer_staff_id,
        outcome: row.reviewer_outcome,
        reasonCode: row.reviewer_reason_code,
        note: row.reviewer_note,
        decidedAt: row.reviewer_decided_at,
      }
      : null,
    createdAt: row.created_at,
    submittedAt: row.submitted_at,
    scanSessions: listSessions(db, id),
  };
}
