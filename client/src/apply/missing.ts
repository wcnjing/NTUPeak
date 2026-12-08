import type { MessageKey } from '../i18n/t.ts';
import type { StepId } from './steps.ts';

/** Where each `missing` name from a 409 on submit is fixed. Unknown names are ignored. */
const STEP_OF: Record<string, StepId> = {
  consent: 'consent', documentType: 'docType',
  'scan:front': 'scanFront', 'scan:back': 'scanBack', 'scan:page': 'scanPage',
  selfie: 'selfie', details: 'address',
};

export function missingLink(name: string): { step: StepId; label: MessageKey } | null {
  const step = STEP_OF[name];
  return step ? { step, label: `missing.${name}` as MessageKey } : null;
}
