import { afterEach, describe, expect, it, vi } from 'vitest';
import { createFetchApi, ApiError } from '../src/api/client.ts';
import { createMockApi } from '../src/api/mock.ts';
import type { ScanSessionReport } from '@ntupeak/shared';

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const empty = () => new Response(null, { status: 204 });
const blank = { id: '', token: '', reference: '', step: 'welcome' as const };
const quality = { luminance: 120, glareRatio: 0, blurVariance: 300, cardInFrame: true };

afterEach(() => vi.unstubAllGlobals());

describe('fetch api', () => {
  it('sends X-App-Token after create, and +855 phone', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(json(201, { id: 'a1', reference: 'R1', token: 'secret' }))
      .mockResolvedValueOnce(empty());
    vi.stubGlobal('fetch', fetchMock);
    const api = createFetchApi(blank);
    const created = await api.create('012 345 678', '123456');
    expect(created.token).toBe('secret');
    expect(JSON.parse(fetchMock.mock.calls[0]![1].body)).toEqual({ phone: '+85512345678', otp: '123456' });
    await api.consent();
    const [url, init] = fetchMock.mock.calls[1]!;
    expect(url).toBe('/api/applications/a1/consent');
    expect(new Headers(init.headers).get('X-App-Token')).toBe('secret');
  });

  it('uploads scans as multipart with side and quality', async () => {
    const fetchMock = vi.fn().mockResolvedValue(json(200, { sideStatus: 'OK' }));
    vi.stubGlobal('fetch', fetchMock);
    const api = createFetchApi({ ...blank, id: 'a1', token: 'tk' });
    await api.scan('front', new Blob(['x'], { type: 'image/jpeg' }), quality);
    const init = fetchMock.mock.calls[0]![1];
    const body = init.body as FormData;
    expect(body.get('side')).toBe('front');
    expect(JSON.parse(String(body.get('quality')))).toEqual(quality);
    expect(body.get('image')).toBeInstanceOf(Blob);
    expect(new Headers(init.headers).has('Content-Type')).toBe(false);
  });

  it('raises ApiError with missing list on 409', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(json(409, { error: 'incomplete', missing: ['selfie', 'details'] })));
    const api = createFetchApi({ ...blank, id: 'a1', token: 'tk' });
    const err = await api.submit().catch((e) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect(err.status).toBe(409);
    expect(err.body.missing).toEqual(['selfie', 'details']);
  });

  it('reportScanSession passes keepalive', async () => {
    const fetchMock = vi.fn().mockImplementation(async () => json(201, {}));
    vi.stubGlobal('fetch', fetchMock);
    const api = createFetchApi({ ...blank, id: 'a1', token: 'tk' });
    await api.reportScanSession({ side: 'front' } as ScanSessionReport, { keepalive: true });
    expect(fetchMock.mock.calls[0]![0]).toBe('/api/applications/a1/scan-sessions');
    expect(fetchMock.mock.calls[0]![1].keepalive).toBe(true);
    await api.reportScanSession({ side: 'front' } as ScanSessionReport);
    expect(fetchMock.mock.calls[1]![1].keepalive).toBeFalsy();
  });

  it('status needs no token', async () => {
    const fetchMock = vi.fn().mockResolvedValue(json(200, { status: 'APPROVED', customerMessageKey: 'k', updatedAt: 'x' }));
    vi.stubGlobal('fetch', fetchMock);
    await createFetchApi(blank).status('R1');
    expect(fetchMock.mock.calls[0]![0]).toBe('/api/status/R1');
  });
});

describe('mock api', () => {
  it('rescans on attempt 1 then OK on attempt 2', async () => {
    const api = createMockApi();
    const a = await api.scan('front', new Blob(), quality);
    expect(a).toMatchObject({ attemptNo: 1, sideStatus: 'NEEDS_RESCAN', rescanReason: 'LOW_CONFIDENCE' });
    const b = await api.scan('front', new Blob(), quality);
    expect(b).toMatchObject({ attemptNo: 2, sideStatus: 'OK' });
  });

  it('records scan session reports', async () => {
    const api = createMockApi();
    const s = await api.scannerSettings();
    expect(s.config.version).toBe(1);
    expect(s.forcedFault).toBeNull();
    const r = { side: 'front', action: 'CANCELLED' } as ScanSessionReport;
    await api.reportScanSession(r, { keepalive: true });
    expect(api.reports).toEqual([r]);
  });
});
