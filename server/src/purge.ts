// Retention purge: personal data of REJECTED applications older than the retention period is deleted.
// Kept: the application row (status, decision, reviewer outcome), scan_sessions (no personal data) and the audit chain.
import type { DatabaseSync } from 'node:sqlite';
import { appendEvent } from './audit.js';

export const REJECTED_IMAGE_RETENTION_DAYS = 30;
const DAY_MS = 86_400_000;

/** REJECTED applications decided before the cutoff that still hold personal data. */
function candidates(db: DatabaseSync, cutoffIso: string): string[] {
  const rows = db.prepare(
    `SELECT a.id FROM applications a
     WHERE a.status = 'REJECTED' AND COALESCE(a.reviewer_decided_at, a.submitted_at, a.created_at) < ?
       AND (a.phone IS NOT NULL OR a.address IS NOT NULL OR a.reviewer_note IS NOT NULL OR a.note IS NOT NULL
            OR EXISTS (SELECT 1 FROM images i WHERE i.application_id = a.id)
            OR EXISTS (SELECT 1 FROM scan_attempts s WHERE s.application_id = a.id))
     ORDER BY a.created_at, a.id`,
  ).all(cutoffIso) as unknown as { id: string }[];
  return rows.map((r) => r.id);
}

/** Deletes images, OCR reads (scan attempts), side confirmations and personal columns; audits DATA_PURGED. */
export function purgeRejected(
  db: DatabaseSync, staffId: string, now: () => Date = () => new Date(),
): { purgedApplications: number; purgedImages: number } {
  const cutoff = new Date(now().getTime() - REJECTED_IMAGE_RETENTION_DAYS * DAY_MS).toISOString();
  let purgedImages = 0;
  let ids: string[];
  db.exec('BEGIN IMMEDIATE');
  try {
    ids = candidates(db, cutoff);
    for (const id of ids) {
      purgedImages += Number(db.prepare('DELETE FROM images WHERE application_id = ?').run(id).changes);
      db.prepare('DELETE FROM scan_attempts WHERE application_id = ?').run(id);
      db.prepare('DELETE FROM side_confirmations WHERE application_id = ?').run(id);
      db.prepare('UPDATE applications SET phone = NULL, address = NULL, note = NULL, reviewer_note = NULL WHERE id = ?').run(id);
    }
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
  const result = { purgedApplications: ids.length, purgedImages };
  appendEvent(db, {
    actor: `staff:${staffId}`, applicationId: null, type: 'DATA_PURGED',
    payload: { retentionDays: REJECTED_IMAGE_RETENTION_DAYS, ...result, applicationIds: ids },
  });
  return result;
}
