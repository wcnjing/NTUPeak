import type { DocumentType } from '@ntupeak/shared';

export type StepId =
  | 'welcome' | 'phone' | 'consent' | 'docType'
  | 'scanFront' | 'scanBack' | 'scanPage' | 'confirm' | 'selfie'
  | 'about' | 'status';

const BEFORE_SCAN: StepId[] = ['welcome', 'phone', 'consent', 'docType'];
const AFTER_SCAN: StepId[] = ['confirm', 'selfie', 'about', 'status'];

/** Steps (and URLs) from older builds that were merged into another screen. */
export const LEGACY_STEP: Readonly<Record<string, StepId>> = {
  otp: 'phone', prepare: 'docType', address: 'about', work: 'about', submit: 'about',
};

/** Ordered journey for a document type; before one is chosen, no scan steps are listed. */
export function stepsFor(docType: DocumentType | null): StepId[] {
  const scans: StepId[] =
    docType === 'ID_CARD' ? ['scanFront', 'scanBack'] : docType === 'PASSPORT' ? ['scanPage'] : [];
  return [...BEFORE_SCAN, ...scans, ...AFTER_SCAN];
}

const GROUP: Record<StepId, 1 | 2 | 3 | 4> = {
  welcome: 1, phone: 1, consent: 1,
  docType: 2, scanFront: 2, scanBack: 2, scanPage: 2, confirm: 2,
  selfie: 3,
  about: 4, status: 4,
};

/** 4 progress dots, as in the Figma: Phone, ID, Face, Done. */
export function progressOf(step: StepId): { n: 1 | 2 | 3 | 4; of: 4 } {
  return { n: GROUP[step], of: 4 };
}

/** URL for each step (absolute, under /apply). */
export const STEP_PATH: Record<StepId, string> = {
  welcome: '/apply/welcome', consent: '/apply/consent', phone: '/apply/phone',
  docType: '/apply/document',
  scanFront: '/apply/scan/front', scanBack: '/apply/scan/back', scanPage: '/apply/scan/page',
  confirm: '/apply/confirm', selfie: '/apply/selfie',
  about: '/apply/about', status: '/apply/status',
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
