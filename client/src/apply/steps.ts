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

const GROUP: Record<StepId, 1 | 2 | 3 | 4> = {
  welcome: 1, phone: 1, otp: 1, consent: 1,
  docType: 2, prepare: 2, scanFront: 2, scanBack: 2, scanPage: 2, confirm: 2,
  selfie: 3,
  address: 4, work: 4, submit: 4, status: 4,
};

/** 4 progress dots, as in the Figma: Phone, ID, Face, Done. */
export function progressOf(step: StepId): { n: 1 | 2 | 3 | 4; of: 4 } {
  return { n: GROUP[step], of: 4 };
}

/** URL for each step (absolute, under /apply). */
export const STEP_PATH: Record<StepId, string> = {
  welcome: '/apply/welcome', consent: '/apply/consent', phone: '/apply/phone', otp: '/apply/otp',
  docType: '/apply/document', prepare: '/apply/prepare',
  scanFront: '/apply/scan/front', scanBack: '/apply/scan/back', scanPage: '/apply/scan/page',
  confirm: '/apply/confirm', selfie: '/apply/selfie',
  address: '/apply/address', work: '/apply/work', submit: '/apply/submit', status: '/apply/status',
};

export function pathOf(step: StepId): string {
  return STEP_PATH[step];
}

/** Guards values read from storage or URLs (a stale build may have saved a step that no longer exists). */
export function isStepId(value: unknown): value is StepId {
  return typeof value === 'string' && Object.hasOwn(STEP_PATH, value);
}

const SCAN_STEPS: readonly StepId[] = ['scanFront', 'scanBack', 'scanPage'];

/** First camera step for the chosen document (null before a document is chosen). */
export function firstScanStep(docType: DocumentType | null): StepId | null {
  return stepsFor(docType).find((s) => SCAN_STEPS.includes(s)) ?? null;
}
