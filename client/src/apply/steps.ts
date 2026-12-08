import type { DocumentType } from '@ntupeak/shared';

export type StepId =
  | 'welcome' | 'consent' | 'phone' | 'otp' | 'docType' | 'prepare'
  | 'scanFront' | 'scanBack' | 'scanPage' | 'confirm' | 'selfie'
  | 'address' | 'work' | 'submit' | 'status';

const BEFORE_SCAN: StepId[] = ['welcome', 'phone', 'otp', 'consent', 'docType', 'prepare'];
const AFTER_SCAN: StepId[] = ['confirm', 'selfie', 'address', 'work', 'submit', 'status'];

/** Ordered journey for a document type; before one is chosen, no scan steps are listed. */
export function stepsFor(docType: DocumentType | null): StepId[] {
  const scans: StepId[] =
    docType === 'ID_CARD' ? ['scanFront', 'scanBack'] : docType === 'PASSPORT' ? ['scanPage'] : [];
  return [...BEFORE_SCAN, ...scans, ...AFTER_SCAN];
}

const GROUP: Record<StepId, number> = {
  welcome: 1, phone: 1, otp: 1,
  consent: 2,
  docType: 3, prepare: 3,
  scanFront: 4, scanBack: 4, scanPage: 4, confirm: 4,
  selfie: 5,
  address: 6, work: 6, submit: 6, status: 6,
};

/** "n of 6" progress: Phone, Consent, Document, Scan, Selfie, Details. */
export function progressOf(step: StepId): { n: number; of: 6 } {
  return { n: GROUP[step], of: 6 };
}
