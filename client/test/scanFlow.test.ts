import { describe, expect, it } from 'vitest';
import type { ScanResponse, SideStatus } from '@ntupeak/shared';
import { afterScan, nextStep } from '../src/apply/scanFlow.ts';
import type { ScanResults } from '../src/apply/scanResults.ts';

const resp = (sideStatus: SideStatus): ScanResponse => ({
  attemptNo: 1, attemptsLeft: 2, merged: {}, lowConfidence: [], sideStatus, rescanReason: null,
});
const r = (sideStatus: SideStatus, confirmed = false) => ({ response: resp(sideStatus), confirmed });

describe('scan flow', () => {
  it('ok front goes straight to the back scan', () => {
    expect(afterScan('ID_CARD', 'front', { front: r('OK') })).toEqual({ step: 'scanBack' });
  });
  it('ok back with front done goes to confirm', () => {
    expect(afterScan('ID_CARD', 'back', { front: r('OK'), back: r('OK') })).toEqual({ step: 'confirm' });
  });
  it('rescanning front after both were scanned returns to confirm', () => {
    expect(afterScan('ID_CARD', 'front', { front: r('OK'), back: r('OK') })).toEqual({ step: 'confirm' });
  });
  it('needs-rescan or hand-off shows that side at once', () => {
    expect(afterScan('ID_CARD', 'front', { front: r('NEEDS_RESCAN') })).toEqual({ step: 'confirm', side: 'front' });
    expect(afterScan('PASSPORT', 'page', { page: r('HANDED_OFF') })).toEqual({ step: 'confirm', side: 'page' });
  });
  it('next step: unscanned side, then unconfirmed, then selfie', () => {
    const results: ScanResults = { front: r('HANDED_OFF', true) };
    expect(nextStep('ID_CARD', results)).toEqual({ step: 'scanBack' });
    expect(nextStep('ID_CARD', { ...results, back: r('OK') })).toEqual({ step: 'confirm' });
    expect(nextStep('ID_CARD', { ...results, back: r('OK', true) })).toEqual({ step: 'selfie' });
    expect(nextStep('PASSPORT', {})).toEqual({ step: 'scanPage' });
  });
});
