import type { DocumentType } from '@ntupeak/shared';
import type { StepId } from '../apply/steps.ts';

/** `step` is whatever was stored: validate it with `isStepId` before routing. `docType` is set once chosen. */
export interface Session { id: string; token: string; reference: string; step: StepId; docType?: DocumentType; }

const KEY = 'ntupeak.session';

/** Saved journey from sessionStorage, or null (also when storage is blocked or the data is malformed). */
export function loadSession(): Session | null {
  try {
    const raw = sessionStorage.getItem(KEY);
    if (!raw) return null;
    const s = JSON.parse(raw) as Partial<Session> | null;
    if (!s || typeof s.id !== 'string' || typeof s.token !== 'string'
      || typeof s.reference !== 'string' || typeof s.step !== 'string') return null;
    const session: Session = { id: s.id, token: s.token, reference: s.reference, step: s.step as StepId };
    if (s.docType === 'ID_CARD' || s.docType === 'PASSPORT') session.docType = s.docType;
    return session;
  } catch {
    return null;
  }
}

export function saveSession(s: Session): void {
  try { sessionStorage.setItem(KEY, JSON.stringify(s)); } catch { /* storage blocked: journey just won't resume */ }
}

export function clearSession(): void {
  try { sessionStorage.removeItem(KEY); } catch { /* storage blocked */ }
}
