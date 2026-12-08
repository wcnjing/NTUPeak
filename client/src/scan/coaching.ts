import { SCAN_CHECK_PRIORITY, type QualityMetrics, type ScanCheck } from '@ntupeak/shared';
import { DEFAULT_THRESHOLDS, type Thresholds } from './thresholds';

/** coach.text is not a frame check: it follows a failed text read (see useScanSession). */
export type CoachingKey = 'coach.notInFrame' | 'coach.tooDark' | 'coach.tooBright' | 'coach.glare' | 'coach.blur' | 'coach.text';

const COACHING: Record<ScanCheck, CoachingKey> = {
  NOT_IN_FRAME: 'coach.notInFrame',
  TOO_DARK: 'coach.tooDark',
  TOO_BRIGHT: 'coach.tooBright',
  GLARE: 'coach.glare',
  BLUR: 'coach.blur',
};

/** Short coaching phrase key for a failing check. */
export function coachingKeyFor(check: ScanCheck): CoachingKey {
  return COACHING[check];
}

function fails(check: ScanCheck, m: QualityMetrics, th: Thresholds): boolean {
  switch (check) {
    case 'NOT_IN_FRAME': return !m.cardInFrame;
    case 'TOO_DARK': return m.luminance < th.luminanceMin;
    case 'TOO_BRIGHT': return m.luminance > th.luminanceMax;
    case 'GLARE': return m.glareRatio > th.glareMax;
    case 'BLUR': return m.blurVariance < th.blurMin;
  }
}

/** First failing check in SCAN_CHECK_PRIORITY order, or null when every check passes. */
export function firstFailingCheck(m: QualityMetrics, th: Thresholds = DEFAULT_THRESHOLDS): ScanCheck | null {
  return SCAN_CHECK_PRIORITY.find((c) => fails(c, m, th)) ?? null;
}

export function coachingFor(m: QualityMetrics, th: Thresholds = DEFAULT_THRESHOLDS): CoachingKey | null {
  const c = firstFailingCheck(m, th);
  return c ? coachingKeyFor(c) : null;
}
