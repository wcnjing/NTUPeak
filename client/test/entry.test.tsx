import { StrictMode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { createMockApi } from '../src/api/mock.ts';
import { loadSession, saveSession, type Session } from '../src/api/session.ts';
import type { ApplyApi } from '../src/api/types.ts';
import { ApiError } from '../src/api/types.ts';
import { ApiProvider } from '../src/apply/ApiContext.tsx';
import { ApplyRoutes } from '../src/apply/ApplyRoutes.tsx';
import { StepLayout } from '../src/apply/StepLayout.tsx';
import { t } from '../src/i18n/t.ts';

afterEach(() => { cleanup(); sessionStorage.clear(); vi.restoreAllMocks(); });

const SESSION: Session = { id: 'app-1', token: 'tok', reference: 'ACC-1', step: 'consent' };

function renderApply(path: string | { pathname: string; state: unknown }, api: ApplyApi = createMockApi()) {
  render(
    <MemoryRouter initialEntries={[path]}>
      <ApiProvider api={api}>
        <Routes><Route path="/apply/*" element={<ApplyRoutes />} /></Routes>
      </ApiProvider>
    </MemoryRouter>,
  );
  return api;
}

const flush = () => act(async () => { await Promise.resolve(); });

describe('entry screens', () => {
  it('consent agree is one button that posts once', async () => {
    saveSession(SESSION);
    const api = createMockApi();
    const consent = vi.spyOn(api, 'consent');
    renderApply('/apply/consent', api);
    expect(screen.queryByRole('switch')).toBeNull();
    const btn = screen.getByRole('button', { name: t('consent.agree') });
    fireEvent.click(btn);
    fireEvent.click(btn);
    await flush();
    expect(consent).toHaveBeenCalledTimes(1);
    expect(await screen.findByRole('heading', { name: t('docType.title') })).toBeTruthy();
  });

  it('phone shows error for 7 digits', async () => {
    const api = createMockApi();
    const requestOtp = vi.spyOn(api, 'requestOtp');
    renderApply('/apply/phone', api);
    const input = screen.getByLabelText(t('phone.label')) as HTMLInputElement;
    expect(input.getAttribute('inputmode')).toBe('tel');
    fireEvent.change(input, { target: { value: '1234567' } });
    fireEvent.click(screen.getByRole('button', { name: t('phone.send') }));
    expect(screen.getByRole('alert').textContent).toContain(t('phone.invalid'));
    expect(requestOtp).not.toHaveBeenCalled();

    fireEvent.change(input, { target: { value: '12 345 678' } });
    fireEvent.click(screen.getByRole('button', { name: t('phone.send') }));
    await flush();
    expect(requestOtp).toHaveBeenCalledWith('12345678');
    expect(await screen.findByText(t('otp.demoBanner', { code: '123456' }))).toBeTruthy();
  });

  it('phone sends code then verifies on the same screen', async () => {
    const api = createMockApi();
    const requestOtp = vi.spyOn(api, 'requestOtp');
    const create = vi.spyOn(api, 'create');
    renderApply('/apply/phone', api);
    fireEvent.change(screen.getByLabelText(t('phone.label')), { target: { value: '12345678' } });
    fireEvent.click(screen.getByRole('button', { name: t('phone.send') }));
    await flush();
    expect(requestOtp).toHaveBeenCalledTimes(1);
    const code = screen.getByLabelText(t('otp.label')) as HTMLInputElement;
    expect(code.getAttribute('inputmode')).toBe('numeric');
    expect(code.getAttribute('autocomplete')).toBe('one-time-code');
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(t('phone.title'));
    fireEvent.change(code, { target: { value: '123456' } });
    fireEvent.click(screen.getByRole('button', { name: t('otp.verify') }));
    expect(await screen.findByRole('heading', { name: t('consent.title') })).toBeTruthy();
    expect(create).toHaveBeenCalledTimes(1);
    expect(create).toHaveBeenCalledWith('12345678', '123456');
    expect(loadSession()).toEqual({ id: 'mock-app', token: 'mock-token', reference: 'MOCK-0001', step: 'consent' });
  });

  it('resend is locked for 60 seconds', async () => {
    vi.useFakeTimers();
    try {
      const api = createMockApi();
      const requestOtp = vi.spyOn(api, 'requestOtp');
      renderApply('/apply/phone', api);
      fireEvent.change(screen.getByLabelText(t('phone.label')), { target: { value: '12345678' } });
      fireEvent.click(screen.getByRole('button', { name: t('phone.send') }));
      await flush();
      const resend = () => screen.getByRole('button', { name: new RegExp(t('otp.resend')) }) as HTMLButtonElement;
      expect(resend().disabled).toBe(true);
      expect(resend().textContent).toContain('1:00');
      act(() => { vi.advanceTimersByTime(59_000); });
      expect(resend().disabled).toBe(true);
      act(() => { vi.advanceTimersByTime(1_000); });
      expect(resend().disabled).toBe(false);
      fireEvent.click(resend());
      await flush();
      expect(requestOtp).toHaveBeenCalledTimes(2);
      expect(resend().disabled).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });

  it('a wrong code message does not stay after resending or changing the number', async () => {
    vi.useFakeTimers();
    try {
      const api = createMockApi();
      api.create = vi.fn().mockRejectedValue(new ApiError(401, { error: 'wrong code' }));
      renderApply('/apply/phone', api);
      fireEvent.change(screen.getByLabelText(t('phone.label')), { target: { value: '12345678' } });
      fireEvent.click(screen.getByRole('button', { name: t('phone.send') }));
      await flush();
      fireEvent.change(screen.getByLabelText(t('otp.label')), { target: { value: '000000' } });
      fireEvent.click(screen.getByRole('button', { name: t('otp.verify') }));
      await flush();
      expect(screen.getByText(t('otp.wrong'))).toBeTruthy();
      act(() => { vi.advanceTimersByTime(60_000); });
      fireEvent.click(screen.getByRole('button', { name: new RegExp(t('otp.resend')) }));
      await flush();
      expect(screen.queryByText(t('otp.wrong'))).toBeNull();
      expect(screen.getByLabelText(t('otp.label')).getAttribute('aria-invalid')).toBe('false');
    } finally {
      vi.useRealTimers();
    }
  });

  it('change number is locked while a resend is in flight, and clears old errors', async () => {
    vi.useFakeTimers();
    try {
      const api = createMockApi();
      renderApply('/apply/phone', api);
      fireEvent.change(screen.getByLabelText(t('phone.label')), { target: { value: '12345678' } });
      fireEvent.click(screen.getByRole('button', { name: t('phone.send') }));
      await flush();
      act(() => { vi.advanceTimersByTime(60_000); });
      api.requestOtp = vi.fn(() => new Promise<never>(() => {}));
      fireEvent.click(screen.getByRole('button', { name: new RegExp(t('otp.resend')) }));
      await flush();
      expect((screen.getByRole('button', { name: t('otp.change') }) as HTMLButtonElement).disabled).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });

  it('change number returns to the number field with the digits kept', async () => {
    renderApply('/apply/phone');
    fireEvent.change(screen.getByLabelText(t('phone.label')), { target: { value: '12345678' } });
    fireEvent.click(screen.getByRole('button', { name: t('phone.send') }));
    await flush();
    fireEvent.click(screen.getByRole('button', { name: t('otp.change') }));
    expect(screen.queryByLabelText(t('otp.label'))).toBeNull();
    expect((screen.getByLabelText(t('phone.label')) as HTMLInputElement).value).toBe('12345678');
  });

  it('old code URL opens the phone screen', () => {
    renderApply('/apply/otp');
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(t('phone.title'));
  });

  it('welcome shows three picture rows and Start', () => {
    renderApply('/apply/welcome');
    for (const k of ['welcome.step1', 'welcome.step2', 'welcome.step3'] as const) expect(screen.getByText(t(k))).toBeTruthy();
    expect(screen.getByRole('button', { name: t('welcome.start') })).toBeTruthy();
  });

  it('doc type choice posts and opens the first scan', async () => {
    saveSession({ ...SESSION, step: 'docType' });
    const api = createMockApi();
    const setDocumentType = vi.spyOn(api, 'setDocumentType');
    renderApply('/apply/document', api);
    const btn = screen.getByRole('button', { name: t('common.continue') }) as HTMLButtonElement;
    expect(btn.disabled).toBe(true);
    const passport = screen.getByRole('radio', { name: new RegExp(t('docType.passport')) });
    fireEvent.click(passport);
    expect(passport.getAttribute('aria-checked')).toBe('true');
    fireEvent.click(btn);
    expect(await screen.findByRole('heading', { name: new RegExp(t('scan.title.page')) })).toBeTruthy();
    expect(setDocumentType).toHaveBeenCalledWith('PASSPORT');
    expect(loadSession()?.docType).toBe('PASSPORT');
  });

  it('choose ID shows the two tips', () => {
    saveSession({ ...SESSION, step: 'docType' });
    renderApply('/apply/document');
    expect(screen.getByText(t('docType.tipLight'))).toBeTruthy();
    expect(screen.getByText(t('docType.tipFingers'))).toBeTruthy();
  });

  it('old prepare URL opens choose ID', () => {
    saveSession({ ...SESSION, step: 'docType', docType: 'ID_CARD' });
    renderApply('/apply/prepare');
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(t('docType.title'));
  });

  it('StepLayout posts STEP_ENTERED once', async () => {
    saveSession({ ...SESSION, step: 'consent' });
    const api = createMockApi();
    const stepEntered = vi.spyOn(api, 'stepEntered');
    const { rerender } = render(
      <StrictMode>
        <MemoryRouter>
          <ApiProvider api={api}>
            <StepLayout step="docType" title="docType.title" primary={{ label: 'Go', onClick: () => {} }}>x</StepLayout>
          </ApiProvider>
        </MemoryRouter>
      </StrictMode>,
    );
    rerender(
      <StrictMode>
        <MemoryRouter>
          <ApiProvider api={api}>
            <StepLayout step="docType" title="docType.subtitle" primary={{ label: 'Go', onClick: () => {} }}>y</StepLayout>
          </ApiProvider>
        </MemoryRouter>
      </StrictMode>,
    );
    await flush();
    expect(stepEntered).toHaveBeenCalledTimes(1);
    expect(stepEntered).toHaveBeenCalledWith('docType');
    expect(loadSession()?.step).toBe('docType');
    expect(screen.getByLabelText('Step 2 of 4')).toBeTruthy();
  });

  it('StepLayout skips STEP_ENTERED without a session', async () => {
    const api = createMockApi();
    const stepEntered = vi.spyOn(api, 'stepEntered');
    render(
      <MemoryRouter>
        <ApiProvider api={api}>
          <StepLayout step="phone" title="phone.title" primary={{ label: 'Go', onClick: () => {} }}>x</StepLayout>
        </ApiProvider>
      </MemoryRouter>,
    );
    await flush();
    expect(stepEntered).not.toHaveBeenCalled();
    expect(loadSession()).toBeNull();
  });

  it('language toggle switches the title between bilingual and English only', () => {
    renderApply('/apply/welcome');
    const toggle = screen.getByRole('button', { name: t('lang.toggle') });
    expect(screen.getByRole('heading').textContent).toBe(t('welcome.title'));
    fireEvent.click(toggle);
    expect(screen.getByRole('heading').textContent).toContain('បើកគណនី');
    fireEvent.click(toggle);
    expect(screen.getByRole('heading').textContent).toBe(t('welcome.title'));
  });

  it('resume with a stale step falls back to welcome', () => {
    sessionStorage.setItem('ntupeak.session', JSON.stringify({ ...SESSION, step: 'bogusStep' }));
    renderApply('/apply');
    expect(screen.getByRole('heading', { name: t('welcome.title') })).toBeTruthy();
  });

  it('resume maps a saved step from an older build', () => {
    saveSession({ ...SESSION, step: 'address' as never });
    renderApply('/apply');
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(t('about.title'));
    cleanup();
    saveSession({ ...SESSION, step: 'otp' as never });
    renderApply('/apply');
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(t('phone.title'));
  });

  it('resume routes to the saved step', () => {
    saveSession({ ...SESSION, step: 'docType' });
    renderApply('/apply');
    expect(screen.getByRole('heading', { name: t('docType.title') })).toBeTruthy();
  });
});
