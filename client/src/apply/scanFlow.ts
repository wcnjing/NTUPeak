import type { DocumentType, Side } from '@ntupeak/shared';
import type { ScanResults } from './scanResults.ts';
import type { StepId } from './steps.ts';

/** Sides to scan for each document, in order. */
export const SIDES_OF: Record<DocumentType, readonly Side[]> = { ID_CARD: ['front', 'back'], PASSPORT: ['page'] };

export const SCAN_STEP_OF: Record<Side, StepId> = { front: 'scanFront', back: 'scanBack', page: 'scanPage' };

/** Where to go next; `side` (confirm only) shows that one side on its own. */
export interface Next { step: StepId; side?: Side }

/** After a confirmation (or to resume): the first unscanned side, else confirm what's left, else the selfie. */
export function nextStep(docType: DocumentType, results: ScanResults): Next {
  const sides = SIDES_OF[docType];
  const unscanned = sides.find((s) => !results[s]);
  if (unscanned) return { step: SCAN_STEP_OF[unscanned] };
  if (sides.some((s) => !results[s]!.confirmed)) return { step: 'confirm' };
  return { step: 'selfie' };
}

/** After a side's upload (`results` already holds it): a rescan / hand-off is shown at once; an OK side moves on. */
export function afterScan(docType: DocumentType, side: Side, results: ScanResults): Next {
  if (results[side] && results[side].response.sideStatus !== 'OK') return { step: 'confirm', side };
  return nextStep(docType, results);
}
