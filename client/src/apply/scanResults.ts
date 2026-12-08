import type { ScanResponse, Side } from '@ntupeak/shared';

/** Latest server result for one side, and whether the customer has confirmed it. */
export interface SideResult { response: ScanResponse; confirmed: boolean }
export type ScanResults = Partial<Record<Side, SideResult>>;

const KEY = 'ntupeak.scans';
const SIDES: readonly Side[] = ['front', 'back', 'page'];

function isSideResult(v: unknown): v is SideResult {
  if (!v || typeof v !== 'object') return false;
  const r = v as Partial<SideResult>;
  return typeof r.confirmed === 'boolean' && !!r.response && typeof r.response === 'object'
    && typeof r.response.sideStatus === 'string' && !!r.response.merged && Array.isArray(r.response.lowConfidence);
}

/**
 * Scan results saved for this application (sessionStorage, so they survive a reload; photos do not).
 * Results saved for a different application are ignored.
 */
export function loadScanResults(appId: string): ScanResults {
  try {
    const raw = sessionStorage.getItem(KEY);
    if (!raw) return {};
    const saved = JSON.parse(raw) as { appId?: unknown; sides?: Record<string, unknown> } | null;
    if (!saved || saved.appId !== appId || !saved.sides) return {};
    const out: ScanResults = {};
    for (const side of SIDES) {
      const r = saved.sides[side];
      if (isSideResult(r)) out[side] = { response: r.response, confirmed: r.confirmed };
    }
    return out;
  } catch {
    return {};
  }
}

export function saveScanResults(appId: string, sides: ScanResults): void {
  try { sessionStorage.setItem(KEY, JSON.stringify({ appId, sides })); } catch { /* storage blocked: results live in memory only */ }
}

/** Removes every saved scan result (after submit: extracted identity values must not linger in the browser). */
export function clearScanResults(): void {
  try { sessionStorage.removeItem(KEY); } catch { /* storage blocked */ }
}
