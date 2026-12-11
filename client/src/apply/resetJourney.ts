import { clearSession } from '../api/session.ts';
import { clearScanResults } from './scanResults.ts';

/**
 * Forgets the current application in this tab: the saved session and stored scan results.
 * Captured photos live in ScanResultsProvider; callers inside it also call `releaseImages()`.
 */
export function resetJourney(): void {
  clearSession();
  clearScanResults();
}
