import {
  SCAN_CHECK_PRIORITY,
  type CaptureMode, type ScanAction, type ScanCheck, type ScannerConfig, type ScanSessionReport,
  type Side, type TimeoutReason,
} from '@ntupeak/shared';
import { createAutoCapture } from './autoCapture';

const UNSTEADY_SHARE = 0.3;

export function timeoutReasonFrom(counts: Record<ScanCheck, number>, passFrames: number, totalFrames: number): TimeoutReason {
  if (totalFrames > 0 && passFrames / totalFrames >= UNSTEADY_SHARE) return 'UNSTEADY';
  let best: ScanCheck = 'NOT_IN_FRAME', bestCount = 0;
  for (const c of SCAN_CHECK_PRIORITY) {
    if (counts[c] > bestCount) { best = c; bestCount = counts[c]; }
  }
  return best;
}

export interface ScanSession {
  onFrame(check: ScanCheck | null, nowMs: number): 'WAIT' | 'CAPTURE' | 'TIMEOUT';
  /** Throws if called twice, or for SUCCESS without a capture mode (the server rejects that report). */
  finish(action: ScanAction, captureMode: CaptureMode | null, nowMs: number, cameraResolution: string | null): ScanSessionReport;
  readonly ended: boolean;
  /** When the timer runs out (ms, same clock as onFrame), or null while the timer has not started. */
  readonly deadlineMs: number | null;
}

export function createScanSession(opts: {
  side: Side; config: ScannerConfig; forcedFault: ScanCheck | null; sessionNo: number; openedAtMs: number; holdMs?: number;
}): ScanSession {
  const { side, config, forcedFault, sessionNo, openedAtMs } = opts;
  const auto = createAutoCapture(opts.holdMs);
  const counts: Record<ScanCheck, number> = { NOT_IN_FRAME: 0, TOO_DARK: 0, TOO_BRIGHT: 0, GLARE: 0, BLUR: 0 };
  // A forced fault (demo) starts the timer at camera open whatever `timerStart` says: with FIRST_DETECT
  // a forced NOT_IN_FRAME would otherwise never start the timer, so the session could never time out.
  let timerStart: number | null = config.timerStart === 'CAMERA_OPEN' || forcedFault !== null ? openedAtMs : null;
  let detectedAt: number | null = null;
  let frames = 0, timedFrames = 0, passFrames = 0;
  let ended = false, finished = false;

  return {
    get ended() { return ended; },
    get deadlineMs() { return timerStart === null ? null : timerStart + config.timeoutSeconds * 1000; },
    onFrame(rawCheck, nowMs) {
      if (ended) return 'WAIT';
      const check = forcedFault ?? rawCheck;
      frames++;
      if (check !== 'NOT_IN_FRAME') {
        if (detectedAt === null) detectedAt = nowMs;
        if (timerStart === null) timerStart = nowMs;
      }
      if (timerStart !== null) {
        timedFrames++;
        if (check === null) passFrames++; else counts[check]++;
      }
      if (auto.update(check === null, nowMs) === 'CAPTURE') { ended = true; return 'CAPTURE'; }
      if (timerStart !== null && nowMs - timerStart >= config.timeoutSeconds * 1000) {
        ended = true; return 'TIMEOUT';
      }
      return 'WAIT';
    },
    finish(action, captureMode, nowMs, cameraResolution) {
      if (finished) throw new Error('scan session already finished');
      if (action === 'SUCCESS' && captureMode === null) throw new Error('SUCCESS needs a captureMode');
      finished = true; ended = true;
      return {
        side,
        action,
        captureMode: action === 'SUCCESS' ? captureMode : null,
        durationMs: Math.max(0, Math.round(nowMs - openedAtMs)),
        detectedAfterMs: detectedAt === null ? null : Math.max(0, Math.round(detectedAt - openedAtMs)),
        framesAnalysed: frames,
        checkFailCounts: { ...counts },
        timeoutReason: action === 'TIMEOUT' ? timeoutReasonFrom(counts, passFrames, timedFrames) : null,
        sessionNo,
        cameraResolution,
        forcedFault,
        configVersion: config.version,
      };
    },
  };
}
