import { SCANNER_PRESETS, type ScanSessionReport, type Side } from '@ntupeak/shared';
import type { ApplyApi } from './types.ts';

export type MockApi = ApplyApi & { reports: ScanSessionReport[] };

/** In-memory ApplyApi for demos and tests: first scan of a side asks for a rescan, the second succeeds. */
export function createMockApi(): MockApi {
  const attempts: Partial<Record<Side, number>> = {};
  const reports: ScanSessionReport[] = [];
  return {
    reports,
    requestOtp: async () => ({ devCode: '123456' }),
    create: async () => ({ id: 'mock-app', reference: 'MOCK-0001', token: 'mock-token' }),
    consent: async () => {},
    setDocumentType: async () => {},
    async scan(side) {
      const attemptNo = (attempts[side] = (attempts[side] ?? 0) + 1);
      const ok = attemptNo >= 2;
      return {
        attemptNo,
        attemptsLeft: Math.max(0, 3 - attemptNo),
        merged: {},
        lowConfidence: ok ? [] : ['fullName'],
        sideStatus: ok ? 'OK' : 'NEEDS_RESCAN',
        rescanReason: ok ? null : 'LOW_CONFIDENCE',
      };
    },
    confirmSide: async () => {},
    selfie: async () => {},
    saveDetails: async () => {},
    stepEntered: async () => {},
    submit: async () => ({ status: 'IN_REVIEW', customerMessageKey: 'status.inReview' }),
    status: async () => ({ status: 'IN_REVIEW', customerMessageKey: 'status.inReview', updatedAt: new Date().toISOString() }),
    scannerSettings: async () => ({ config: { version: 1, ...SCANNER_PRESETS.RECOMMENDED }, forcedFault: null }),
    async reportScanSession(r) { reports.push(r); },
  };
}
