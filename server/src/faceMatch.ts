// Mock selfie-to-document face match. The demo can pick the band for the next submission.
import type { DatabaseSync } from 'node:sqlite';

export type FaceBand = 'good' | 'low' | 'veryLow';
export const FACE_BANDS: Record<FaceBand, [number, number]> = {
  good: [0.90, 0.99],
  low: [0.60, 0.80],
  veryLow: [0.20, 0.45],
};

/** Score from `demo_state.faceBand` (default good); the band is then cleared so it applies once. */
export function mockFaceScore(db: DatabaseSync, rng: () => number = Math.random): number {
  const row = db.prepare("SELECT value FROM demo_state WHERE key = 'faceBand'").get() as { value: string } | undefined;
  db.prepare("DELETE FROM demo_state WHERE key = 'faceBand'").run();
  const band: FaceBand = row && Object.hasOwn(FACE_BANDS, row.value) ? (row.value as FaceBand) : 'good';
  const [lo, hi] = FACE_BANDS[band];
  const score = Math.round((lo + rng() * (hi - lo)) * 1000) / 1000;
  return Math.min(hi, Math.max(lo, score));
}
