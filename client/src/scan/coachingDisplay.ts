import type { CoachingKey } from './coaching';

/** What the frame shows: white corners (looking), orange (adjust), green (hold / done). */
export type ScanVisual = 'looking' | 'adjust' | 'hold' | 'reading' | 'done';

export interface CoachingDisplay {
  /** Feed the current frame's coaching key (null = all checks pass); returns the message to show (null = none). */
  update(key: CoachingKey | null, nowMs: number): CoachingKey | null;
  /** How long the current message has been shown (Infinity when none is shown). */
  shownForMs(nowMs: number): number;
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
    shownForMs(nowMs) {
      return shown === null ? Number.POSITIVE_INFINITY : nowMs - shownSince;
    },
  };
}

/** Consecutive passing ticks (200 ms apart) before the frame turns green: one stray pass frame is not a hold. */
export const HOLD_ENTER_TICKS = 2;

export interface CoachingView { visual: Exclude<ScanVisual, 'done' | 'reading'>; coachKey: CoachingKey | null }

/**
 * Stable frame state (corner colour + pill) from per-frame coaching keys, so alternating pass/fail
 * frames don't flicker:
 * - `hold` (green, "Hold still…") starts after HOLD_ENTER_TICKS passing frames in a row, and only once
 *   a shown problem message (orange) has had its minimum show time;
 * - `hold` ends only when a failure has lasted `showAfterMs` (a short blip keeps it green);
 * - otherwise the last stable message is shown — a problem still pending its 0.6 s keeps the previous
 *   state instead of falling back to "Place the card inside the frame".
 * Auto-capture timing is the scan session's job; this only decides what is drawn.
 */
export function createCoachingView(opts: { showAfterMs?: number; minShowMs?: number } = {}) {
  const showAfterMs = opts.showAfterMs ?? 600;
  const minShowMs = opts.minShowMs ?? 1200;
  const display = createCoachingDisplay({ showAfterMs, minShowMs });
  let passTicks = 0;
  let failSince: number | null = null;
  let hold = false;
  let stable: CoachingView = { visual: 'looking', coachKey: null };

  return {
    update(key: CoachingKey | null, nowMs: number): CoachingView {
      if (key === null) { passTicks++; failSince = null; } else { passTicks = 0; failSince ??= nowMs; }
      const shown = display.update(key, nowMs);
      if (shown !== null) stable = { visual: shown === 'coach.notInFrame' ? 'looking' : 'adjust', coachKey: shown };

      const adjustDue = stable.visual === 'adjust' && display.shownForMs(nowMs) < minShowMs;
      if (!hold && passTicks >= HOLD_ENTER_TICKS && !adjustDue) hold = true;
      else if (hold && failSince !== null && nowMs - failSince >= showAfterMs) hold = false;
      return hold ? { visual: 'hold', coachKey: null } : stable;
    },
  };
}
