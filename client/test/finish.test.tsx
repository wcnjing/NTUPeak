import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { createMockApi, type MockApi } from '../src/api/mock.ts';
import { loadSession, saveSession, type Session } from '../src/api/session.ts';
import { ApiError } from '../src/api/types.ts';
import { ApiProvider } from '../src/apply/ApiContext.tsx';
import { ApplyRoutes } from '../src/apply/ApplyRoutes.tsx';
import { getDraft, setDraftAddress } from '../src/apply/detailsDraft.ts';
import { saveScanResults } from '../src/apply/scanResults.ts';
import { t } from '../src/i18n/t.ts';
import { useCamera, type Camera, type CameraState } from '../src/scan/useCamera.ts';
import { measureQuality } from '../src/scan/quality.ts';

vi.mock('../src/scan/useCamera.ts', () => ({ useCamera: vi.fn() }));
vi.mock('../src/scan/quality.ts', () => ({ measureQuality: vi.fn() }));

const SESSION: Session = { id: 'app-1', token: 'tok', reference: 'ACC-1', step: 'selfie', docType: 'ID_CARD' };
const FRAME = { width: 640, height: 360, data: new Uint8ClampedArray(640 * 360 * 4) } as unknown as ImageData;
const BLOB = new Blob(['jpeg'], { type: 'image/jpeg' });
const LIGHT = { luminance: 128, glareRatio: 0, blurVariance: 500, cardInFrame: true };

let cam: Camera;
function setCamera(state: CameraState) {
  cam = {
    videoRef: { current: null }, state, resolution: state === 'ready' ? '1280x720' : null,
    grabFrame: vi.fn(() => (state === 'ready' ? FRAME : null)), capture: vi.fn(async () => BLOB),
  };
  vi.mocked(useCamera).mockReturnValue(cam);
}

beforeEach(() => {
  saveSession(SESSION);
  setCamera('ready');
  vi.mocked(measureQuality).mockReturnValue(LIGHT);
  URL.createObjectURL = vi.fn(() => 'blob:selfie');
  URL.revokeObjectURL = vi.fn();
});
afterEach(() => { cleanup(); sessionStorage.clear(); vi.restoreAllMocks(); vi.useRealTimers(); setDraftAddress(null); });

const flush = () => act(async () => { await Promise.resolve(); await Promise.resolve(); });

function renderApply(path: string, api: MockApi = createMockApi()) {
  render(
    <MemoryRouter initialEntries={[path]}>
      <ApiProvider api={api}>
        <Routes><Route path="/apply/*" element={<ApplyRoutes />} /></Routes>
      </ApiProvider>
    </MemoryRouter>,
  );
  return api;
}

describe('selfie', () => {
  it('front flash toggles white surround and aria-pressed', () => {
    const { container } = render(
      <MemoryRouter initialEntries={['/apply/selfie']}>
        <ApiProvider api={createMockApi()}><Routes><Route path="/apply/*" element={<ApplyRoutes />} /></Routes></ApiProvider>
      </MemoryRouter>,
    );
    const root = container.querySelector('.selfie') as HTMLElement;
    const btn = screen.getByRole('button', { name: t('selfie.light') });
    expect(btn.getAttribute('aria-pressed')).toBe('false');
    expect(root.dataset.flash).toBe('off');
    expect(screen.queryByText(t('selfie.brightnessTip'))).toBeNull();
    fireEvent.click(btn);
    expect(btn.getAttribute('aria-pressed')).toBe('true');
    expect(root.dataset.flash).toBe('on');
    expect(screen.getByText(t('selfie.brightnessTip'))).toBeTruthy();
    fireEvent.click(btn);
    expect(root.dataset.flash).toBe('off');
    fireEvent.click(btn); // the tip shows once per visit
    expect(screen.queryByText(t('selfie.brightnessTip'))).toBeNull();
  });

  it('selfie shows three tips and the 4-step bar on Face', () => {
    renderApply('/apply/selfie');
    for (const k of ['selfie.tipHat', 'selfie.tipGlasses', 'selfie.tipLight'] as const) expect(screen.getByText(t(k))).toBeTruthy();
    expect(screen.getByLabelText('Step 3 of 4')).toBeTruthy();
  });

  it('too-dark selfie suggests the light button', () => {
    vi.useFakeTimers();
    vi.mocked(measureQuality).mockReturnValue({ ...LIGHT, luminance: 20 });
    renderApply('/apply/selfie');
    act(() => { vi.advanceTimersByTime(1500); });
    expect(screen.getByRole('status').textContent).toContain(t('selfie.tryLight'));
    fireEvent.click(screen.getByRole('button', { name: t('selfie.light') }));
    expect(screen.getByRole('status').textContent).not.toContain(t('selfie.tryLight'));
  });

  it('captures, previews, retakes, and uploads once', async () => {
    const api = createMockApi();
    const selfie = vi.spyOn(api, 'selfie');
    renderApply('/apply/selfie', api);
    fireEvent.click(screen.getByRole('button', { name: t('selfie.take') }));
    await flush();
    fireEvent.click(await screen.findByRole('button', { name: t('selfie.retake') }));
    expect(screen.getByRole('button', { name: t('selfie.take') })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: t('selfie.take') }));
    await flush();
    const use = await screen.findByRole('button', { name: t('selfie.use') });
    fireEvent.click(use);
    fireEvent.click(use);
    await flush();
    expect(selfie).toHaveBeenCalledTimes(1);
    expect(await screen.findByRole('heading', { name: t('address.title') })).toBeTruthy();
  });

  it('upload failure offers retry', async () => {
    const api = createMockApi();
    api.selfie = vi.fn().mockRejectedValueOnce(new Error('net')).mockResolvedValue(undefined);
    renderApply('/apply/selfie', api);
    fireEvent.click(screen.getByRole('button', { name: t('selfie.take') }));
    await flush();
    fireEvent.click(await screen.findByRole('button', { name: t('selfie.use') }));
    await flush();
    expect(screen.getByRole('alert').textContent).toContain(t('selfie.sendFailed'));
    fireEvent.click(screen.getByRole('button', { name: t('selfie.use') }));
    await flush();
    expect(await screen.findByRole('heading', { name: t('address.title') })).toBeTruthy();
  });

  it('denied camera shows a front-camera file fallback', () => {
    setCamera('denied');
    const { container } = render(
      <MemoryRouter initialEntries={['/apply/selfie']}>
        <ApiProvider api={createMockApi()}><Routes><Route path="/apply/*" element={<ApplyRoutes />} /></Routes></ApiProvider>
      </MemoryRouter>,
    );
    const input = container.querySelector('input[type=file]') as HTMLInputElement;
    expect(input.getAttribute('accept')).toBe('image/*');
    expect(input.getAttribute('capture')).toBe('user');
  });
});

describe('details', () => {
  it('address then work saves details once', async () => {
    const api = createMockApi();
    const save = vi.spyOn(api, 'saveDetails');
    renderApply('/apply/address', api);
    const ta = screen.getByLabelText(t('address.label')) as HTMLTextAreaElement;
    expect(screen.getByRole('button', { name: t('common.continue') }).hasAttribute('disabled')).toBe(true);
    fireEvent.change(ta, { target: { value: '12 Street 51, Phnom Penh' } });
    fireEvent.click(screen.getByRole('button', { name: t('common.continue') }));
    expect(await screen.findByRole('heading', { name: t('work.title') })).toBeTruthy();
    fireEvent.click(screen.getByRole('radio', { name: t('occupation.EMPLOYEE') }));
    fireEvent.click(screen.getByRole('radio', { name: t('purpose.SALARY') }));
    const go = screen.getByRole('button', { name: t('common.continue') });
    fireEvent.click(go);
    fireEvent.click(go);
    await flush();
    expect(save).toHaveBeenCalledTimes(1);
    expect(save).toHaveBeenCalledWith({ address: '12 Street 51, Phnom Penh', occupation: 'EMPLOYEE', purpose: 'SALARY' });
    expect(await screen.findByRole('heading', { name: t('submit.title') })).toBeTruthy();
  });

  it('work page has exactly two inputs', () => {
    setDraftAddress('x');
    const { container } = render(
      <MemoryRouter initialEntries={['/apply/work']}>
        <ApiProvider api={createMockApi()}><Routes><Route path="/apply/*" element={<ApplyRoutes />} /></Routes></ApiProvider>
      </MemoryRouter>,
    );
    expect(screen.getAllByRole('radiogroup')).toHaveLength(2);
    expect(container.querySelectorAll('input, textarea, select')).toHaveLength(0);
  });
});

describe('submit', () => {
  it('submit sends once on double tap, then clears stored scan data', async () => {
    saveScanResults('app-1', {});
    sessionStorage.setItem('ntupeak.scans', '{"appId":"app-1","sides":{}}');
    setDraftAddress('12 Street 51');
    const api = createMockApi();
    const submit = vi.spyOn(api, 'submit');
    renderApply('/apply/submit', api);
    const btn = screen.getByRole('button', { name: t('submit.send') });
    fireEvent.click(btn);
    fireEvent.click(btn);
    await flush();
    expect(submit).toHaveBeenCalledTimes(1);
    expect(await screen.findByText(t('status.inReview'))).toBeTruthy();
    expect(sessionStorage.getItem('ntupeak.scans')).toBeNull();
    expect(loadSession()?.reference).toBe('ACC-1');
  });

  it('409 missing steps are linked', async () => {
    const api = createMockApi();
    api.submit = vi.fn().mockRejectedValue(new ApiError(409, { error: 'incomplete', missing: ['selfie', 'scan:back', 'details'] }));
    renderApply('/apply/submit', api);
    fireEvent.click(screen.getByRole('button', { name: t('submit.send') }));
    await flush();
    const hrefOf = (name: string) => screen.getByRole('link', { name }).getAttribute('href');
    expect(hrefOf(t('missing.selfie'))).toBe('/apply/selfie');
    expect(hrefOf(t('missing.scan:back'))).toBe('/apply/scan/back');
    expect(hrefOf(t('missing.details'))).toBe('/apply/address');
  });
});

describe('status', () => {
  it('status page shows in-review message for watchlist case without mentioning watchlist', async () => {
    const api = createMockApi();
    // The server answers with the generic in-review key even when a watchlist rule fired.
    api.submit = vi.fn(async () => ({ status: 'IN_REVIEW' as const, customerMessageKey: 'status.inReview' }));
    renderApply('/apply/submit', api);
    fireEvent.click(screen.getByRole('button', { name: t('submit.send') }));
    await flush();
    expect(await screen.findByText(t('status.inReview'))).toBeTruthy();
    expect(screen.getByText('ACC-1')).toBeTruthy();
    expect(document.body.textContent?.toLowerCase()).not.toMatch(/watchlist|fraud|sanction/);
  });

  it('status lookup by reference route', async () => {
    sessionStorage.clear(); // no session at all
    const api = createMockApi();
    api.status = vi.fn(async () => ({ status: 'REJECTED' as const, customerMessageKey: 'status.rejected.underAge', updatedAt: '2026-12-08T00:00:00Z' }));
    renderApply('/apply/status/ACC-9', api);
    await flush();
    expect(api.status).toHaveBeenCalledWith('ACC-9');
    expect(await screen.findByText(t('status.rejected.underAge'))).toBeTruthy();
    expect(screen.getByText('ACC-9')).toBeTruthy();
    const check = screen.getByRole('button', { name: t('status.check') });
    fireEvent.click(check);
    fireEvent.click(check);
    await flush();
    expect(api.status).toHaveBeenCalledTimes(2);
  });
});

describe('submit conflicts without a usable missing list', () => {
  it('empty missing list shows the generic error with retry, not a dead end', async () => {
    const api = createMockApi();
    api.submit = vi.fn().mockRejectedValue(new ApiError(409, { error: 'incomplete', missing: [] }));
    renderApply('/apply/submit', api);
    fireEvent.click(screen.getByRole('button', { name: t('submit.send') }));
    await flush();
    expect(screen.getByRole('alert').textContent).toContain(t('error.generic'));
    expect(screen.queryByText(t('submit.missingTitle'))).toBeNull();
    expect((screen.getByRole('button', { name: t('submit.send') }) as HTMLButtonElement).disabled).toBe(false);
  });

  it('already submitted goes to the status page', async () => {
    const api = createMockApi();
    api.submit = vi.fn().mockRejectedValue(new ApiError(409, { error: 'application is no longer editable' }));
    renderApply('/apply/submit', api);
    fireEvent.click(screen.getByRole('button', { name: t('submit.send') }));
    await flush();
    expect(await screen.findByText(t('status.inReview'))).toBeTruthy();
    expect(screen.getByText('ACC-1')).toBeTruthy();
  });
  it('already submitted also drops stored scan results and typed details', async () => {
    sessionStorage.setItem('ntupeak.scans', '{"appId":"app-1","sides":{}}');
    setDraftAddress('12 Street 51');
    const api = createMockApi();
    api.submit = vi.fn().mockRejectedValue(new ApiError(409, { error: 'application is no longer editable' }));
    renderApply('/apply/submit', api);
    fireEvent.click(screen.getByRole('button', { name: t('submit.send') }));
    await flush();
    expect(await screen.findByText(t('status.inReview'))).toBeTruthy();
    expect(sessionStorage.getItem('ntupeak.scans')).toBeNull();
    expect(getDraft()).toEqual({});
    expect(loadSession()?.reference).toBe('ACC-1');
  });
});
