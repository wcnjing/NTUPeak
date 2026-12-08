import type { QualityMetrics, ScanResponse, ScannerSettingsResponse, Side, ScanSessionReport } from '@ntupeak/shared';
import { ApiError, type ApplyApi } from './types.ts';
import type { Session } from './session.ts';

export { ApiError } from './types.ts';
export type { ApplyApi } from './types.ts';

const BASE = '/api';

/** Cambodian number as the server expects it: +855 then the national digits (no trunk 0). */
export function toE164(input: string): string {
  let d = input.replace(/\D/g, '');
  if (d.startsWith('855')) d = d.slice(3);
  if (d.startsWith('0')) d = d.slice(1);
  return `+855${d}`;
}

async function parseBody(res: Response): Promise<unknown> {
  const text = await res.text();
  if (!text) return undefined;
  try { return JSON.parse(text); } catch { return undefined; }
}

export function createFetchApi(initial: Pick<Session, 'id' | 'token'>): ApplyApi {
  let id = initial.id;
  let token = initial.token;

  async function call<T>(method: string, path: string, opts: { json?: unknown; form?: FormData; auth?: boolean; keepalive?: boolean } = {}): Promise<T> {
    const headers = new Headers();
    if (opts.auth !== false && token) headers.set('X-App-Token', token);
    let body: BodyInit | undefined;
    if (opts.form) body = opts.form; // browser sets the multipart boundary
    else if (opts.json !== undefined) { headers.set('Content-Type', 'application/json'); body = JSON.stringify(opts.json); }
    const res = await fetch(`${BASE}${path}`, { method, headers, body, ...(opts.keepalive ? { keepalive: true } : {}) });
    const data = await parseBody(res);
    if (!res.ok) {
      const b = (data ?? {}) as { error?: string; missing?: string[] };
      throw new ApiError(res.status, { error: b.error ?? `HTTP ${res.status}`, ...(b.missing ? { missing: b.missing } : {}) });
    }
    return data as T;
  }
  const app = (p: string) => `/applications/${id}${p}`;

  return {
    requestOtp: (phone) => call('POST', '/otp/request', { json: { phone: toE164(phone) }, auth: false }),
    async create(phone, otp) {
      const r = await call<{ id: string; reference: string; token: string }>('POST', '/applications', {
        json: { phone: toE164(phone), otp }, auth: false,
      });
      id = r.id;
      token = r.token;
      return r;
    },
    consent: () => call('POST', app('/consent')),
    setDocumentType: (documentType) => call('POST', app('/document-type'), { json: { documentType } }),
    scan(side: Side, image: Blob, quality: QualityMetrics) {
      const form = new FormData();
      form.set('side', side);
      form.set('quality', JSON.stringify(quality));
      form.set('image', image, 'scan.jpg');
      return call<ScanResponse>('POST', app('/scans'), { form });
    },
    confirmSide: (side) => call('POST', app(`/scans/${side}/confirm`)),
    selfie(image) {
      const form = new FormData();
      form.set('image', image, 'selfie.jpg');
      return call('POST', app('/selfie'), { form });
    },
    saveDetails: (d) => call('PUT', app('/details'), { json: d }),
    stepEntered: (step) => call('POST', app('/events'), { json: { type: 'STEP_ENTERED', step } }),
    submit: () => call('POST', app('/submit')),
    status: (reference) => call('GET', `/status/${encodeURIComponent(reference)}`, { auth: false }),
    scannerSettings: () => call<ScannerSettingsResponse>('GET', app('/scanner-settings')),
    reportScanSession: (r: ScanSessionReport, opts) => call('POST', app('/scan-sessions'), { json: r, keepalive: opts?.keepalive }),
  };
}
