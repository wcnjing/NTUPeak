import type { ScanCheck } from '@ntupeak/shared';

export type FaceBand = 'good' | 'low' | 'veryLow';
export interface DemoWatchlistEntry { id: number; fullName: string; dateOfBirth: string | null }

export class DemoApiError extends Error {
  constructor(public status: number, message: string) { super(message); this.name = 'DemoApiError'; }
}

export interface DemoApi {
  setScannerFault(fault: ScanCheck | null, count: number): Promise<void>;
  setFaceBand(band: FaceBand): Promise<void>;
  addWatchlist(fullName: string, dateOfBirth: string | null): Promise<DemoWatchlistEntry>;
  removeWatchlist(id: number): Promise<void>;
  reset(): Promise<void>;
}

/** Typed client for /api/demo (no auth; 404 when the server runs with DEMO=off). */
export function createDemoApi(): DemoApi {
  async function call(method: string, path: string, json?: unknown): Promise<Response> {
    const headers = new Headers();
    if (json !== undefined) headers.set('Content-Type', 'application/json');
    const res = await fetch(`/api/demo${path}`, { method, headers, body: json === undefined ? undefined : JSON.stringify(json) });
    if (!res.ok) {
      let msg = `HTTP ${res.status}`;
      try { const b = (await res.json()) as { error?: string }; if (b.error) msg = b.error; } catch { /* no body */ }
      throw new DemoApiError(res.status, msg);
    }
    return res;
  }
  return {
    async setScannerFault(fault, count) { await call('POST', '/scanner-fault', fault === null ? { fault: null } : { fault, count }); },
    async setFaceBand(band) { await call('POST', '/face-band', { band }); },
    async addWatchlist(fullName, dateOfBirth) { return (await (await call('POST', '/watchlist', { fullName, dateOfBirth })).json()) as DemoWatchlistEntry; },
    async removeWatchlist(id) { await call('DELETE', `/watchlist/${id}`); },
    async reset() { await call('POST', '/reset'); },
  };
}
