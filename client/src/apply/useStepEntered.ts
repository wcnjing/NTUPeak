import { useEffect, useRef } from 'react';
import { loadSession, saveSession } from '../api/session.ts';
import { useApi } from './ApiContext.tsx';
import type { StepId } from './steps.ts';

/**
 * Records the step on entry: saves it into the session (for resume) and posts STEP_ENTERED once. No-op without a
 * session, or when `enabled` is false (a status lookup by reference is not a step of the saved application).
 */
export function useStepEntered(step: StepId, enabled = true): void {
  const api = useApi();
  const entered = useRef<StepId | null>(null);
  useEffect(() => {
    if (!enabled || entered.current === step) return; // StrictMode re-runs effects; post once per step
    entered.current = step;
    const s = loadSession();
    if (!s) return;
    saveSession({ ...s, step });
    api.stepEntered(step).catch(() => { /* analytics only: never block the customer */ });
  }, [api, step, enabled]);
}
