// Data access for applications, images, scan attempts and side confirmations.
import type { DatabaseSync } from 'node:sqlite';
import type { AppStatus, DocumentType, FieldMap, QualityMetrics, Side } from '@ntupeak/shared';

export interface ApplicationRow {
  id: string;
  reference: string;
  status: AppStatus;
  document_type: DocumentType | null;
  ocr_unreadable: number;
  face_score: number | null;
  decision: string | null;
  address: string | null;
  occupation: string | null;
  purpose: string | null;
  consent_at: string | null;
  created_at: string;
  submitted_at: string | null;
  reviewer_staff_id: string | null;
  reviewer_outcome: 'APPROVE' | 'REJECT' | null;
  reviewer_reason_code: string | null;
  reviewer_note: string | null;
  reviewer_decided_at: string | null;
}

export interface AttemptRow {
  id: number;
  side: Side;
  attemptNo: number;
  imageId: string;
  quality: QualityMetrics;
  fields: FieldMap;
  createdAt: string;
}

export function getApplication(db: DatabaseSync, id: string): ApplicationRow | undefined {
  return db.prepare('SELECT * FROM applications WHERE id = ?').get(id) as ApplicationRow | undefined;
}

export function insertImage(
  db: DatabaseSync,
  img: { id: string; applicationId: string; kind: 'DOCUMENT' | 'SELFIE'; side: Side | null; mime: string; bytes: Uint8Array; sha256: string; createdAt: string },
): void {
  db.prepare('INSERT INTO images (id, application_id, kind, side, mime, bytes, sha256, created_at) VALUES (?,?,?,?,?,?,?,?)')
    .run(img.id, img.applicationId, img.kind, img.side, img.mime, img.bytes, img.sha256, img.createdAt);
}

export function insertAttempt(
  db: DatabaseSync,
  a: { applicationId: string; side: Side; attemptNo: number; imageId: string; quality: QualityMetrics; fields: FieldMap; createdAt: string },
): void {
  db.prepare('INSERT INTO scan_attempts (application_id, side, attempt_no, image_id, quality, fields, created_at) VALUES (?,?,?,?,?,?,?)')
    .run(a.applicationId, a.side, a.attemptNo, a.imageId, JSON.stringify(a.quality), JSON.stringify(a.fields), a.createdAt);
}

interface RawAttempt { id: number; side: string; attempt_no: number; image_id: string; quality: string; fields: string; created_at: string }

/** Attempts oldest first; all sides unless `side` is given. */
export function listAttempts(db: DatabaseSync, applicationId: string, side?: Side): AttemptRow[] {
  const rows = (side === undefined
    ? db.prepare('SELECT * FROM scan_attempts WHERE application_id = ? ORDER BY id').all(applicationId)
    : db.prepare('SELECT * FROM scan_attempts WHERE application_id = ? AND side = ? ORDER BY id').all(applicationId, side)
  ) as unknown as RawAttempt[];
  return rows.map((r) => ({
    id: r.id, side: r.side as Side, attemptNo: r.attempt_no, imageId: r.image_id,
    quality: JSON.parse(r.quality) as QualityMetrics, fields: JSON.parse(r.fields) as FieldMap, createdAt: r.created_at,
  }));
}

export function countAttempts(db: DatabaseSync, applicationId: string, side: Side): number {
  const r = db.prepare('SELECT COUNT(*) AS n FROM scan_attempts WHERE application_id = ? AND side = ?').get(applicationId, side) as { n: number };
  return r.n;
}

export function setOcrUnreadable(db: DatabaseSync, applicationId: string): void {
  db.prepare('UPDATE applications SET ocr_unreadable = 1 WHERE id = ?').run(applicationId);
}

export function confirmedSides(db: DatabaseSync, applicationId: string): Side[] {
  const rows = db.prepare('SELECT side FROM side_confirmations WHERE application_id = ? ORDER BY confirmed_at, side')
    .all(applicationId) as unknown as { side: string }[];
  return rows.map((r) => r.side as Side);
}

/** Returns false if the side was already confirmed. */
export function insertConfirmation(db: DatabaseSync, applicationId: string, side: Side, at: string): boolean {
  const info = db.prepare('INSERT OR IGNORE INTO side_confirmations (application_id, side, confirmed_at) VALUES (?,?,?)')
    .run(applicationId, side, at);
  return Number(info.changes) > 0;
}

export function hasSelfie(db: DatabaseSync, applicationId: string): boolean {
  return db.prepare("SELECT 1 FROM images WHERE application_id = ? AND kind = 'SELFIE' LIMIT 1").get(applicationId) !== undefined;
}

/** Applications other than `excludeId` in the given statuses, oldest first. */
export function listApplicationIdsByStatus(db: DatabaseSync, statuses: AppStatus[], excludeId: string): string[] {
  const marks = statuses.map(() => '?').join(',');
  const rows = db.prepare(`SELECT id FROM applications WHERE status IN (${marks}) AND id <> ? ORDER BY created_at, id`)
    .all(...statuses, excludeId) as unknown as { id: string }[];
  return rows.map((r) => r.id);
}

export function markSubmitted(db: DatabaseSync, applicationId: string, faceScore: number, at: string): void {
  db.prepare("UPDATE applications SET status = 'SUBMITTED', face_score = ?, submitted_at = ? WHERE id = ?")
    .run(faceScore, at, applicationId);
}

export function storeDecision(db: DatabaseSync, applicationId: string, status: AppStatus, decisionJson: string): void {
  db.prepare('UPDATE applications SET status = ?, decision = ? WHERE id = ?').run(status, decisionJson, applicationId);
}

// ---- customer journey steps ----

export function insertApplication(
  db: DatabaseSync, a: { id: string; reference: string; token: string; phone: string; createdAt: string },
): void {
  db.prepare('INSERT INTO applications (id, reference, token, phone, created_at) VALUES (?,?,?,?,?)')
    .run(a.id, a.reference, a.token, a.phone, a.createdAt);
}

export function getApplicationByReference(db: DatabaseSync, reference: string): ApplicationRow | undefined {
  return db.prepare('SELECT * FROM applications WHERE reference = ?').get(reference) as ApplicationRow | undefined;
}

export function getToken(db: DatabaseSync, id: string): string | undefined {
  const r = db.prepare('SELECT token FROM applications WHERE id = ?').get(id) as { token: string } | undefined;
  return r?.token;
}

/** Returns false if consent was already recorded. */
export function setConsent(db: DatabaseSync, id: string, at: string): boolean {
  const info = db.prepare('UPDATE applications SET consent_at = ? WHERE id = ? AND consent_at IS NULL').run(at, id);
  return Number(info.changes) > 0;
}

export function setDocumentType(db: DatabaseSync, id: string, documentType: DocumentType): void {
  db.prepare('UPDATE applications SET document_type = ? WHERE id = ?').run(documentType, id);
}

export function countAllAttempts(db: DatabaseSync, applicationId: string): number {
  const r = db.prepare('SELECT COUNT(*) AS n FROM scan_attempts WHERE application_id = ?').get(applicationId) as { n: number };
  return r.n;
}

export function deleteSelfies(db: DatabaseSync, applicationId: string): void {
  db.prepare("DELETE FROM images WHERE application_id = ? AND kind = 'SELFIE'").run(applicationId);
}

export function setDetails(db: DatabaseSync, id: string, d: { address: string; occupation: string; purpose: string }): void {
  db.prepare('UPDATE applications SET address = ?, occupation = ?, purpose = ? WHERE id = ?')
    .run(d.address, d.occupation, d.purpose, id);
}

// ---- console ----

/** Applications in the given status (all when undefined). Oldest submission first, drafts last by creation. */
export function listApplications(db: DatabaseSync, status?: AppStatus): ApplicationRow[] {
  const order = 'ORDER BY submitted_at IS NULL, submitted_at, created_at, id';
  return (status === undefined
    ? db.prepare(`SELECT * FROM applications ${order}`).all()
    : db.prepare(`SELECT * FROM applications WHERE status = ? ${order}`).all(status)
  ) as unknown as ApplicationRow[];
}

export function getImage(db: DatabaseSync, id: string): { mime: string; bytes: Uint8Array } | undefined {
  return db.prepare('SELECT mime, bytes FROM images WHERE id = ?').get(id) as { mime: string; bytes: Uint8Array } | undefined;
}

export function selfieImageId(db: DatabaseSync, applicationId: string): string | null {
  const r = db.prepare("SELECT id FROM images WHERE application_id = ? AND kind = 'SELFIE' ORDER BY created_at DESC LIMIT 1")
    .get(applicationId) as { id: string } | undefined;
  return r?.id ?? null;
}

/** Records the reviewer decision only if the application is still IN_REVIEW; returns false otherwise. */
export function storeReviewerDecision(
  db: DatabaseSync, id: string,
  d: { status: AppStatus; staffId: string; outcome: 'APPROVE' | 'REJECT'; reasonCode: string; note: string | null; at: string },
): boolean {
  const info = db.prepare(
    `UPDATE applications SET status = ?, reviewer_staff_id = ?, reviewer_outcome = ?, reviewer_reason_code = ?,
       reviewer_note = ?, reviewer_decided_at = ? WHERE id = ? AND status = 'IN_REVIEW'`,
  ).run(d.status, d.staffId, d.outcome, d.reasonCode, d.note, d.at, id);
  return Number(info.changes) > 0;
}
