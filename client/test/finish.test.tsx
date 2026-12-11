import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { createMockApi, type MockApi } from '../src/api/mock.ts';
import { loadSession, saveSession, type Session } from '../src/api/session.ts';
import { ApiError } from '../src/api/types.ts';
import { ApiProvider } from '../src/apply/ApiContext.tsx';
import { ApplyRoutes } from '../src/apply/ApplyRoutes.tsx';
import { PROVINCES } from '../src/apply/provinces.ts';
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
afterEach(() => { cleanup(); sessionStorage.clear(); vi.restoreAllMocks(); vi.useRealTimers(); });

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
    expect(await screen.findByRole('heading', { name: t('about.title') })).toBeTruthy();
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
    expect(await screen.findByRole('heading', { name: t('about.title') })).toBeTruthy();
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

/** Fills the About-you screen (Phnom Penh, employee, savings) and taps Send twice. */
async function sendAbout(api: MockApi) {
  renderApply('/apply/about', api);
  fireEvent.change(screen.getByLabelText(t('about.province')), { target: { value: 'Phnom Penh' } });
  fireEvent.click(screen.getByRole('radio', { name: t('occupation.EMPLOYEE') }));
  fireEvent.click(screen.getByRole('radio', { name: t('purpose.SAVINGS') }));
  const send = screen.getByRole('button', { name: t('about.send') });
  fireEvent.click(send);
  fireEvent.click(send);
  await flush();
}

describe('about you', () => {
  it('saves details then submits once on double tap, then clears stored scan data', async () => {
    sessionStorage.setItem('ntupeak.scans', '{"appId":"app-1","sides":{}}');
    const api = createMockApi();
    const save = vi.spyOn(api, 'saveDetails');
    const submit = vi.spyOn(api, 'submit');
    await sendAbout(api);
    expect(save).toHaveBeenCalledTimes(1);
    expect(save).toHaveBeenCalledWith({ address: 'Phnom Penh', occupation: 'EMPLOYEE', purpose: 'SAVINGS' });
    expect(submit).toHaveBeenCalledTimes(1);
    expect(await screen.findByText(t('status.inReview'))).toBeTruthy();
    expect(sessionStorage.getItem('ntupeak.scans')).toBeNull();
    expect(loadSession()?.reference).toBe('ACC-1');
  });

  it('send is disabled until province, job and purpose are chosen', () => {
    const { container } = render(
      <MemoryRouter initialEntries={['/apply/about']}>
        <ApiProvider api={createMockApi()}><Routes><Route path="/apply/*" element={<ApplyRoutes />} /></Routes></ApiProvider>
      </MemoryRouter>,
    );
    const send = () => screen.getByRole('button', { name: t('about.send') }) as HTMLButtonElement;
    expect(send().disabled).toBe(true);
    fireEvent.change(screen.getByLabelText(t('about.province')), { target: { value: 'Kampot' } });
    fireEvent.click(screen.getByRole('radio', { name: t('occupation.FARMER') }));
    expect(send().disabled).toBe(true);
    fireEvent.click(screen.getByRole('radio', { name: t('purpose.SAVINGS') }));
    expect(send().disabled).toBe(false);
    expect(screen.getAllByRole('radiogroup')).toHaveLength(2);
    expect(container.querySelectorAll('input, textarea')).toHaveLength(0);
  });

  it('provinces has 25 unique entries starting with Phnom Penh', () => {
    expect(PROVINCES).toHaveLength(25);
    expect(new Set(PROVINCES).size).toBe(25);
    expect(PROVINCES[0]).toBe('Phnom Penh');
  });

  it('409 missing steps are linked', async () => {
    const api = createMockApi();
    api.submit = vi.fn().mockRejectedValue(new ApiError(409, { error: 'incomplete', missing: ['selfie', 'scan:back', 'details'] }));
    await sendAbout(api);
    const hrefOf = (name: string) => screen.getByRole('link', { name }).getAttribute('href');
    expect(hrefOf(t('missing.selfie'))).toBe('/apply/selfie');
    expect(hrefOf(t('missing.scan:back'))).toBe('/apply/scan/back');
    expect(hrefOf(t('missing.details'))).toBe('/apply/about');
  });

  it('old address, work and submit URLs open About you', () => {
    for (const path of ['/apply/address', '/apply/work', '/apply/submit']) {
      renderApply(path);
      expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(t('about.title'));
      cleanup();
    }
  });
});

describe('status', () => {
  it('status page shows in-review message for watchlist case without mentioning watchlist', async () => {
    const api = createMockApi();
    // The server answers with the generic in-review key even when a watchlist rule fired.
    api.submit = vi.fn(async () => ({ status: 'IN_REVIEW' as const, customerMessageKey: 'status.inReview' }));
    await sendAbout(api);
    expect(await screen.findByText(t('status.inReview'))).toBeTruthy();
    expect(screen.getByText('ACC-1')).toBeTruthy();
    expect(document.body.textContent?.toLowerCase()).not.toMatch(/watchlist|fraud|sanction/);
  });

  it('approved shows the account number and the SMS line', async () => {
    const api = createMockApi();
    api.status = vi.fn(async () => ({ status: 'APPROVED' as const, customerMessageKey: 'status.approved', updatedAt: '2026-12-08T00:00:00Z' }));
    const { container } = render(
      <MemoryRouter initialEntries={['/apply/status/ACC-7']}>
        <ApiProvider api={api}><Routes><Route path="/apply/*" element={<ApplyRoutes />} /></Routes></ApiProvider>
      </MemoryRouter>,
    );
    await flush();
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(t('status.approved.title'));
    expect(screen.getByText(t('status.accountNumber'))).toBeTruthy();
    expect(screen.getByText('ACC-7')).toBeTruthy();
    expect(screen.getByText(t('status.sms'))).toBeTruthy();
    expect(container.querySelector('.badge.green')).toBeTruthy();
  });

  it('rejected offers try another ID and visit a branch', async () => {
    const api = createMockApi();
    api.status = vi.fn(async () => ({ status: 'REJECTED' as const, customerMessageKey: 'status.rejected.expired', updatedAt: '2026-12-08T00:00:00Z' }));
    renderApply('/apply/status/ACC-8', api);
    await flush();
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(t('status.rejected.title'));
    expect(screen.getByText(t('status.rejected.expired'))).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: t('status.branch') }));
    expect(screen.getByRole('dialog')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: t('common.close') }));
    fireEvent.click(screen.getByRole('button', { name: t('status.tryAnother') }));
    await flush();
    expect(screen.getByText(t('welcome.title'))).toBeTruthy();
  });

  it('in review says we will SMS within a day', async () => {
    renderApply('/apply/status/ACC-9');
    await flush();
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(t('status.inReview.title'));
    expect(screen.getByText(t('status.smsSoon'))).toBeTruthy();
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
  });

  it('check status in review asks the server again, once per tap pair', async () => {
    sessionStorage.clear();
    const api = createMockApi();
    const status = vi.spyOn(api, 'status');
    renderApply('/apply/status/ACC-9', api);
    await flush();
    const check = screen.getByRole('button', { name: t('status.check') });
    fireEvent.click(check);
    fireEvent.click(check);
    await flush();
    expect(status).toHaveBeenCalledTimes(2);
  });
});

describe('submit conflicts without a usable missing list', () => {
  it('empty missing list shows the generic error with retry, not a dead end', async () => {
    const api = createMockApi();
    api.submit = vi.fn().mockRejectedValue(new ApiError(409, { error: 'incomplete', missing: [] }));
    await sendAbout(api);
    expect(screen.getByRole('alert').textContent).toContain(t('error.generic'));
    expect(screen.queryByText(t('submit.missingTitle'))).toBeNull();
    expect((screen.getByRole('button', { name: t('about.send') }) as HTMLButtonElement).disabled).toBe(false);
  });

  it('already submitted goes to the status page', async () => {
    const api = createMockApi();
    api.submit = vi.fn().mockRejectedValue(new ApiError(409, { error: 'application is no longer editable' }));
    await sendAbout(api);
    expect(await screen.findByText(t('status.inReview'))).toBeTruthy();
    expect(screen.getByText('ACC-1')).toBeTruthy();
  });
  it('already submitted also drops stored scan results', async () => {
    sessionStorage.setItem('ntupeak.scans', '{"appId":"app-1","sides":{}}');
    const api = createMockApi();
    api.submit = vi.fn().mockRejectedValue(new ApiError(409, { error: 'application is no longer editable' }));
    await sendAbout(api);
    expect(await screen.findByText(t('status.inReview'))).toBeTruthy();
    expect(sessionStorage.getItem('ntupeak.scans')).toBeNull();
    expect(loadSession()?.reference).toBe('ACC-1');
  });
});
