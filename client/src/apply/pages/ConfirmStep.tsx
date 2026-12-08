import { Navigate, useLocation, useNavigate } from 'react-router';
import type { Side } from '@ntupeak/shared';
import { loadSession } from '../../api/session.ts';
import { ConfirmPage } from '../../scan/ConfirmPage.tsx';
import { nextStep, SCAN_STEP_OF, SIDES_OF, type Next } from '../scanFlow.ts';
import type { ScanResults } from '../scanResults.ts';
import { useScanResults } from '../ScanResultsContext.tsx';
import { pathOf } from '../steps.ts';
import { ConfirmAll } from './ConfirmAll.tsx';

/** Router state for the confirm step: show this one side (a rescan or hand-off right after its scan). */
export interface ConfirmState { side?: Side }

/**
 * The confirm step. A side that needs a rescan or was handed off is shown on its own (ConfirmPage); otherwise all
 * scanned sides are listed together. Without results (e.g. a new tab), the customer goes back to the scan step.
 * Photos only exist in this tab's memory: after a reload the values are shown without the photo.
 */
export function ConfirmStep() {
  const navigate = useNavigate();
  const state = useLocation().state as ConfirmState | null;
  const store = useScanResults();
  const docType = loadSession()?.docType;
  if (!docType) return <Navigate to={pathOf('docType')} replace />;

  const sides = SIDES_OF[docType];
  const { results, images } = store;
  const unresolved = (s: Side) => {
    const r = results[s];
    return !!r && !r.confirmed && r.response.sideStatus !== 'OK';
  };
  const focus = state?.side && sides.includes(state.side) && unresolved(state.side) ? state.side : sides.find(unresolved);

  const go = (next: Next) => {
    if (next.step === 'selfie') store.releaseImages();
    navigate(pathOf(next.step), { state: next.side ? { side: next.side } : null });
  };
  const rescan = (side: Side) => navigate(pathOf(SCAN_STEP_OF[side]), { state: { lastResponse: results[side]?.response } });
  let latest: ScanResults = results; // updated as sides are confirmed, so the next step sees them
  const confirmed = (side: Side): ScanResults => (latest = store.markConfirmed(side));

  const unscanned = sides.find((s) => !results[s]);
  if (!focus && unscanned) return <Navigate to={pathOf(SCAN_STEP_OF[unscanned])} replace />;

  const single = focus ?? (sides.length === 1 ? sides[0] : null);
  if (single) {
    return (
      <ConfirmPage
        key={single} side={single} response={results[single]!.response} imageUrl={images[single] ?? null}
        onRescan={() => rescan(single)} onConfirmed={() => go(nextStep(docType, confirmed(single)))}
      />
    );
  }
  return (
    <ConfirmAll
      sides={sides} results={results} images={images} onRescan={rescan}
      onSideConfirmed={confirmed} onDone={() => go(nextStep(docType, latest))}
    />
  );
}
