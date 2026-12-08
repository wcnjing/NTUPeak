import { useCallback } from 'react';
import { useLocation, useNavigate } from 'react-router';
import type { ScanResponse, Side } from '@ntupeak/shared';
import { ScanPage } from '../../scan/ScanPage.tsx';
import { pathOf, type StepId } from '../steps.ts';
import { useStepEntered } from '../useStepEntered.ts';

/** Router state handed to the confirm step (Task B5) after a scan upload. */
export interface ScanResultState { side: Side; response: ScanResponse; imageUrl: string }

/** Camera step for one side. Optional router state `{ lastResponse }` (e.g. "Scan again") drives the attempts label. */
export function ScanStep({ step, side }: { step: StepId; side: Side }) {
  useStepEntered(step);
  const navigate = useNavigate();
  const state = useLocation().state as { lastResponse?: ScanResponse } | null;
  const onResult = useCallback((response: ScanResponse, image: Blob) => {
    const result: ScanResultState = { side, response, imageUrl: URL.createObjectURL(image) };
    navigate(pathOf('confirm'), { state: result });
  }, [navigate, side]);
  return <ScanPage key={side} side={side} onResult={onResult} lastResponse={state?.lastResponse ?? null} />;
}
