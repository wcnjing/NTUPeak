import type {
  AppStatus, ApplicationDetail, AuditEvent, DiagnosticsSummary, QueueItem, RuleId, RulesConfig,
  ScannerConfig, Staff, WatchlistEntry,
} from '@ntupeak/shared';

export class ConsoleApiError extends Error {
  constructor(public status: number, public body: { error: string }) {
    super(body.error);
    this.name = 'ConsoleApiError';
  }
}

export interface ConsoleDecision { outcome: 'APPROVE' | 'REJECT'; reasonCode: string; note?: string }
export type ChainStatus = { ok: boolean; count?: number; brokenAtId?: number };

/** Typed client for /api/console. Every method except `staff()` sends X-Staff-Id. */
export interface ConsoleApi {
  staff(): Promise<Staff[]>;
  queue(rule?: RuleId): Promise<QueueItem[]>;
  applications(status?: AppStatus): Promise<QueueItem[]>;
  detail(id: string): Promise<ApplicationDetail>;
  audit(id: string): Promise<AuditEvent[]>;
  decide(id: string, d: ConsoleDecision): Promise<void>;
  rules(): Promise<RulesConfig>;
  saveRules(c: Omit<RulesConfig, 'version'>): Promise<RulesConfig>;
  watchlist(): Promise<WatchlistEntry[]>;
  verifyChain(): Promise<ChainStatus>;
  retention(): Promise<{ rejectedImageRetentionDays: number }>;
  purge(): Promise<{ purgedApplications: number; purgedImages: number }>;
  funnel(): Promise<{ step: string; entered: number }[]>;
  scannerConfig(): Promise<ScannerConfig>;
  saveScannerConfig(c: Omit<ScannerConfig, 'version'>): Promise<ScannerConfig>;
  /** All stored scanner config versions, oldest first (names versions in diagnostics). */
  scannerConfigs(): Promise<ScannerConfig[]>;
  diagnostics(opts?: { includeForced?: boolean }): Promise<DiagnosticsSummary>;
  /** Fetches a staff-only image (detail `imageUrl`s are `/api/console/images/:id`) as a Blob. */
  image(url: string): Promise<Blob>;
}

const BASE = '/api/console';

async function parseBody(res: Response): Promise<unknown> {
  const text = await res.text();
  if (!text) return undefined;
  try { return JSON.parse(text); } catch { return undefined; }
}

function qs(params: Record<string, string | undefined>): string {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== undefined) q.set(k, v);
  const s = q.toString();
  return s ? `?${s}` : '';
}

/** `getStaffId` is read per request, so login/logout take effect without rebuilding the client. */
export function createConsoleApi(getStaffId: () => string | null): ConsoleApi {
  async function send(method: string, path: string, opts: { json?: unknown; auth?: boolean } = {}): Promise<Response> {
    const headers = new Headers();
    const id = getStaffId();
    if (opts.auth !== false && id) headers.set('X-Staff-Id', id);
    let body: BodyInit | undefined;
    if (opts.json !== undefined) { headers.set('Content-Type', 'application/json'); body = JSON.stringify(opts.json); }
    return fetch(path.startsWith('/api/') ? path : `${BASE}${path}`, { method, headers, body });
  }
  async function fail(res: Response): Promise<never> {
    const b = (await parseBody(res) ?? {}) as { error?: string };
    throw new ConsoleApiError(res.status, { error: b.error ?? `HTTP ${res.status}` });
  }
  async function call<T>(method: string, path: string, opts: { json?: unknown; auth?: boolean } = {}): Promise<T> {
    const res = await send(method, path, opts);
    if (!res.ok) return fail(res);
    return (await parseBody(res)) as T;
  }
  const app = (id: string) => `/applications/${encodeURIComponent(id)}`;

  return {
    staff: () => call('GET', '/staff', { auth: false }),
    queue: (rule) => call('GET', `/queue${qs({ rule })}`),
    applications: (status) => call('GET', `/applications${qs({ status })}`),
    detail: (id) => call('GET', app(id)),
    audit: (id) => call('GET', `${app(id)}/audit`),
    decide: (id, d) => call('POST', `${app(id)}/decision`, { json: d }),
    rules: () => call('GET', '/rules'),
    saveRules: (c) => call('PUT', '/rules', { json: c }),
    watchlist: () => call('GET', '/watchlist'),
    verifyChain: () => call('GET', '/audit/verify'),
    retention: () => call('GET', '/retention'),
    purge: () => call('POST', '/purge'),
    funnel: () => call('GET', '/funnel'),
    scannerConfig: () => call('GET', '/scanner-config'),
    scannerConfigs: () => call('GET', '/scanner-configs'),
    saveScannerConfig: (c) => call('PUT', '/scanner-config', { json: c }),
    diagnostics: (opts) => call('GET', `/diagnostics${qs({ includeForced: opts?.includeForced ? 'true' : undefined })}`),
    async image(url) {
      const res = await send('GET', url);
      if (!res.ok) return fail(res);
      return res.blob();
    },
  };
}
