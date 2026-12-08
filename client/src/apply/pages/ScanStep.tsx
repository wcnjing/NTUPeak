import { useCallback } from 'react';
import { useLocation, useNavigate } from 'react-router';
import type { ScanResponse, Side } from '@ntupeak/shared';
import { loadSession } from '../../api/session.ts';
import { ScanPage } from '../../scan/ScanPage.tsx';
import { afterScan } from '../scanFlow.ts';
import { useScanResults } from '../ScanResultsContext.tsx';
import { pathOf, type StepId } from '../steps.ts';
import { useStepEntered } from '../useStepEntered.ts';

/**
 * Camera step for one side. The result and photo go into the scan-results store; then a rescan / hand-off shows
 * that side's confirm page at once, while an OK side moves on to the next scan (or to confirm when all are done).
 * Optional router state `{ lastResponse }` (from "Scan again") drives the attempts label.
 */
export function ScanStep({ step, side }: { step: StepId; side: Side }) {
  useStepEntered(step);
  const navigate = useNavigate();
  const { record } = useScanResults();
  const state = useLocation().state as { lastResponse?: ScanResponse } | null;
  const onResult = useCallback((response: ScanResponse, image: Blob) => {
    const results = record(side, response, image);
    const docType = loadSession()?.docType ?? (side === 'page' ? 'PASSPORT' : 'ID_CARD');
    const next = afterScan(docType, side, results);
    navigate(pathOf(next.step), { state: next.side ? { side: next.side } : null });
  }, [navigate, record, side]);
  return <ScanPage key={side} side={side} onResult={onResult} lastResponse={state?.lastResponse ?? null} />;
}
