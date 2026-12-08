import { clearSession } from '../api/session.ts';
import { clearDraft } from './detailsDraft.ts';
import { clearScanResults } from './scanResults.ts';

/**
 * Forgets the current application in this tab: the saved session, stored scan results and typed details.
 * Captured photos live in ScanResultsProvider; callers inside it also call `releaseImages()`.
 */
export function resetJourney(): void {
  clearSession();
  clearScanResults();
  clearDraft();
}
