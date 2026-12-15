/** The same line is not said again within this long, so a hint that flips back and forth isn't repeated. */
export const REPEAT_GAP_MS = 6000;

/**
 * Decides when the voice guide speaks. Feed it the line on screen (an id; null = nothing to say) on
 * every change: it returns the id to say now, or null. A line is said when it appears, unless the
 * same line was said less than `repeatGapMs` ago. The on-screen pill is already debounced, so this
 * only guards against repeats.
 */
export function createVoiceCoach(repeatGapMs = REPEAT_GAP_MS) {
  let current: string | null = null;
  const saidAt = new Map<string, number>();
  return {
    next(id: string | null, nowMs: number): string | null {
      if (id === current) return null;
      current = id;
      if (id === null) return null;
      const last = saidAt.get(id);
      if (last !== undefined && nowMs - last < repeatGapMs) return null;
      saidAt.set(id, nowMs);
      return id;
    },
    /** Forget what was said (the guide was just switched back on): the current line is said again. */
    reset() { current = null; saidAt.clear(); },
  };
}
