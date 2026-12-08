import { DEFAULT_THRESHOLDS } from './thresholds';

export function createAutoCapture(holdMs: number = DEFAULT_THRESHOLDS.autoCaptureHoldMs) {
  let since: number | null = null;
  let fired = false;
  return {
    update(pass: boolean, nowMs: number): 'WAIT' | 'CAPTURE' {
      if (fired) return 'WAIT';
      if (!pass) { since = null; return 'WAIT'; }
      if (since === null) since = nowMs;
      if (nowMs - since >= holdMs) { fired = true; return 'CAPTURE'; }
      return 'WAIT';
    },
    reset(): void { since = null; fired = false; },
  };
}
