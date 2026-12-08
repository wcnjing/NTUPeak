import type { CoachingKey } from './coaching';

export interface CoachingDisplay {
  /** Feed the current frame's coaching key (null = all checks pass); returns the message to show (null = none). */
  update(key: CoachingKey | null, nowMs: number): CoachingKey | null;
}

/**
 * Anti-flicker rules for the coaching label (spec §7.1 "Presentation"): a change (a new problem, or
 * passing = null) must persist `showAfterMs` before it is displayed, and whatever is displayed stays
 * at least `minShowMs`. A brief blip back to the displayed key cancels a pending change.
 */
export function createCoachingDisplay({ showAfterMs = 600, minShowMs = 1200 }: { showAfterMs?: number; minShowMs?: number } = {}): CoachingDisplay {
  let shown: CoachingKey | null = null;
  let shownSince = Number.NEGATIVE_INFINITY;
  let candidate: CoachingKey | null = null;
  let candidateSince = 0;
  let pending = false;

  return {
    update(key, nowMs) {
      if (key === shown) { pending = false; return shown; }
      if (!pending || key !== candidate) { pending = true; candidate = key; candidateSince = nowMs; }
      const persisted = nowMs - candidateSince >= showAfterMs;
      const shownLongEnough = shown === null || nowMs - shownSince >= minShowMs;
      if (persisted && shownLongEnough) {
        shown = candidate; shownSince = nowMs; pending = false;
      }
      return shown;
    },
  };
}
