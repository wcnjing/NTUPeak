import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { createMockApi, type MockApi } from '../src/api/mock.ts';
import { loadSession, saveSession, type Session } from '../src/api/session.ts';
import { ApiError } from '../src/api/types.ts';
import type { ApplyApi } from '../src/api/types.ts';
import { ApiProvider, useApi } from '../src/apply/ApiContext.tsx';
import { ApplyRoutes } from '../src/apply/ApplyRoutes.tsx';
import { getDraft, setDraftAddress } from '../src/apply/detailsDraft.ts';
import { saveScanResults } from '../src/apply/scanResults.ts';
import { t } from '../src/i18n/t.ts';

const SESSION: Session = { id: 'app-1', token: 'tok', reference: 'ACC-1', step: 'status', docType: 'ID_CARD' };
const SCANS = { front: { response: { attemptNo: 1, attemptsLeft: 2, merged: {}, lowConfidence: [], sideStatus: 'OK' as const, rescanReason: null }, confirmed: true } };

const flush = () => act(async () => { await Promise.resolve(); await Promise.resolve(); await Promise.resolve(); });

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

beforeEach(() => {
  saveSession(SESSION);
  saveScanResults('app-1', SCANS);
  setDraftAddress('12 Street 51');
});
afterEach(() => { cleanup(); sessionStorage.clear(); vi.restoreAllMocks(); setDraftAddress(null); });

describe('start a new application', () => {
  it('status page button clears session, scan results and draft, then shows welcome', async () => {
    renderApply('/apply/status');
    await flush();
    fireEvent.click(screen.getByRole('button', { name: t('status.startNew') }));
    await flush();
    expect(loadSession()).toBeNull();
    expect(sessionStorage.getItem('ntupeak.scans')).toBeNull();
    expect(getDraft()).toEqual({});
    expect(screen.getByText(t('welcome.title'))).toBeTruthy();
    expect(screen.queryByText(t('session.expired'))).toBeNull();
  });

  it('reference lookup without a session still offers start new', async () => {
    sessionStorage.clear();
    renderApply('/apply/status/ACC-9');
    await flush();
    fireEvent.click(screen.getByRole('button', { name: t('status.startNew') }));
    await flush();
    expect(screen.getByText(t('welcome.title'))).toBeTruthy();
  });
});

describe('stale application session', () => {
  it.each([404, 401])('%i from an application call clears the session and returns to welcome with a notice', async (code) => {
    saveSession({ ...SESSION, step: 'consent' });
    const api = createMockApi();
    api.consent = vi.fn().mockRejectedValue(new ApiError(code, { error: 'application not found' }));
    renderApply('/apply/consent', api);
    await flush();
    fireEvent.click(screen.getByRole('switch'));
    fireEvent.click(screen.getByRole('button', { name: t('common.continue') }));
    await flush();
    expect(loadSession()).toBeNull();
    expect(sessionStorage.getItem('ntupeak.scans')).toBeNull();
    expect(getDraft()).toEqual({});
    expect(screen.getByText(t('welcome.title'))).toBeTruthy();
    expect(screen.getByText(t('session.expired'))).toBeTruthy();
  });

  it('resuming a deleted application (step entered 404) lands on welcome with the notice', async () => {
    saveSession({ ...SESSION, step: 'address' });
    const api = createMockApi();
    api.stepEntered = vi.fn().mockRejectedValue(new ApiError(404, { error: 'application not found' }));
    renderApply('/apply', api);
    await flush();
    expect(loadSession()).toBeNull();
    expect(screen.getByText(t('session.expired'))).toBeTruthy();
  });

  it('a 404 from a status lookup by reference does not end the session', async () => {
    const api = createMockApi();
    api.status = vi.fn().mockRejectedValue(new ApiError(404, { error: 'not found' }));
    renderApply('/apply/status/ACC-404', api);
    await flush();
    expect(loadSession()?.id).toBe('app-1');
    expect(screen.getByText(t('status.checkFailed'))).toBeTruthy();
  });

  it('a 401/404 from the code request or check does not count as an expired session', async () => {
    sessionStorage.clear();
    const api = createMockApi();
    api.create = vi.fn().mockRejectedValue(new ApiError(401, { error: 'wrong code' }));
    api.requestOtp = vi.fn().mockRejectedValue(new ApiError(404, { error: 'x' }));
    let wrapped: ApplyApi | null = null;
    function Grab() { wrapped = useApi(); return null; }
    render(
      <MemoryRouter initialEntries={['/apply/phone']}>
        <ApiProvider api={api}>
          <Grab />
          <Routes><Route path="/apply/*" element={<ApplyRoutes />} /></Routes>
        </ApiProvider>
      </MemoryRouter>,
    );
    await flush();
    await act(async () => {
      await expect(wrapped!.create('012345678', '000000')).rejects.toMatchObject({ status: 401 });
      await expect(wrapped!.requestOtp('012345678')).rejects.toMatchObject({ status: 404 });
    });
    await flush();
    expect(screen.queryByText(t('session.expired'))).toBeNull();
    expect(screen.queryByText(t('welcome.title'))).toBeNull();
  });

  it('other errors (500) leave the session alone', async () => {
    saveSession({ ...SESSION, step: 'consent' });
    const api = createMockApi();
    api.consent = vi.fn().mockRejectedValue(new ApiError(500, { error: 'boom' }));
    renderApply('/apply/consent', api);
    await flush();
    fireEvent.click(screen.getByRole('switch'));
    fireEvent.click(screen.getByRole('button', { name: t('common.continue') }));
    await flush();
    expect(loadSession()?.id).toBe('app-1');
    expect(screen.getByText(t('error.generic'))).toBeTruthy();
  });
});
