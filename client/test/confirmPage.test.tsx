import { StrictMode, type ReactElement } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';
import type { FieldMap, ReadField, ScanResponse, Side } from '@ntupeak/shared';
import { createMockApi, type MockApi } from '../src/api/mock.ts';
import { saveSession } from '../src/api/session.ts';
import { ApiProvider } from '../src/apply/ApiContext.tsx';
import { ApplyRoutes } from '../src/apply/ApplyRoutes.tsx';
import { loadScanResults, saveScanResults } from '../src/apply/scanResults.ts';
import { ScanResultsProvider, useScanResults, type ScanResultsStore } from '../src/apply/ScanResultsContext.tsx';
import { t } from '../src/i18n/t.ts';
import { ConfirmPage } from '../src/scan/ConfirmPage.tsx';

afterEach(() => { cleanup(); sessionStorage.clear(); vi.restoreAllMocks(); });

const mrz = (value: string | null, confidence = 0.95): ReadField =>
  ({ value, confidence, checkDigitValid: true, source: 'MRZ' });

const BACK_FIELDS: FieldMap = {
  fullName: mrz('CHAN SOKHA'),
  dateOfBirth: mrz('1999-03-14'),
  documentNumber: mrz('UT1000O01', 0.4),
  expiryDate: mrz('2034-01-01'),
  sex: mrz('F'),
  nationality: mrz('KHM'),
};

const OK: ScanResponse = {
  attemptNo: 1, attemptsLeft: 2, merged: BACK_FIELDS, lowConfidence: [], sideStatus: 'OK', rescanReason: null,
};

const flush = () => act(async () => { await Promise.resolve(); await Promise.resolve(); });

function renderPage(props: Partial<Parameters<typeof ConfirmPage>[0]> = {}, api: MockApi = createMockApi()) {
  const onRescan = vi.fn();
  const onConfirmed = vi.fn();
  const page = (p: Partial<Parameters<typeof ConfirmPage>[0]>): ReactElement => (
    <StrictMode>
      <MemoryRouter>
        <ApiProvider api={api}>
          <ConfirmPage
            side="back" response={OK} imageUrl="blob:back" onRescan={onRescan} onConfirmed={onConfirmed} {...p}
          />
        </ApiProvider>
      </MemoryRouter>
    </StrictMode>
  );
  const view = render(page(props));
  return { api, onRescan, onConfirmed, rerender: (p: Partial<Parameters<typeof ConfirmPage>[0]>) => view.rerender(page(p)), container: view.container };
}

describe('ConfirmPage', () => {
  it('renders no text inputs', () => {
    for (const response of [
      OK,
      { ...OK, sideStatus: 'NEEDS_RESCAN', lowConfidence: ['documentNumber'], rescanReason: 'LOW_CONFIDENCE' },
      { ...OK, sideStatus: 'HANDED_OFF', lowConfidence: ['documentNumber'], rescanReason: 'LOW_CONFIDENCE' },
    ] satisfies ScanResponse[]) {
      const { container } = renderPage({ response });
      expect(screen.queryAllByRole('textbox')).toHaveLength(0);
      expect(container.querySelectorAll('input, textarea, select, [contenteditable]')).toHaveLength(0);
      cleanup();
    }
  });

  it('shows the photo and formatted values', () => {
    renderPage();
    expect((screen.getByRole('img') as HTMLImageElement).src).toBe('blob:back');
    expect(screen.getByText('CHAN SOKHA')).toBeTruthy();
    expect(screen.getByText('14 Mar 1999')).toBeTruthy();
    expect(screen.getByText('1 Jan 2034')).toBeTruthy();
    expect(screen.getByText('KHM').closest('.r')!.classList.contains('r-small')).toBe(true);
  });

  it('highlights low-confidence fields', () => {
    renderPage({ response: { ...OK, lowConfidence: ['documentNumber'] } });
    const notes = screen.getAllByText(t('confirm.pleaseCheck'));
    expect(notes).toHaveLength(1);
    const row = screen.getByText('UT1000O01').closest('.r')!;
    expect(row.classList.contains('low')).toBe(true);
    expect(row.textContent).toContain(t('confirm.pleaseCheck'));
    expect(row.querySelector('svg')).toBeTruthy();
    expect(screen.getByText('CHAN SOKHA').closest('.r')!.classList.contains('low')).toBe(false);
  });

  it('ok side offers confirm and scan again', () => {
    const { onRescan } = renderPage();
    expect(screen.getByRole('heading', { name: t('confirm.title') })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: t('confirm.rescan') }));
    expect(onRescan).toHaveBeenCalledTimes(1);
  });

  it('ok side shows Scan again and Yes, correct side by side, nothing else', () => {
    const { container } = renderPage();
    const buttons = [...container.querySelectorAll('.bt button')].map((b) => b.textContent);
    expect(buttons).toEqual([t('confirm.rescan'), t('confirm.yes')]);
    expect(container.querySelector('.bt.row')).toBeTruthy();
    expect(container.querySelector('input, textarea, select')).toBeNull();
  });

  it('needs-rescan hides confirm', () => {
    const { onRescan } = renderPage({
      response: { ...OK, sideStatus: 'NEEDS_RESCAN', lowConfidence: ['documentNumber'], rescanReason: 'LOW_CONFIDENCE' },
    });
    expect(screen.queryByRole('button', { name: t('confirm.yes') })).toBeNull();
    expect(screen.getByText(t('rescan.LOW_CONFIDENCE'))).toBeTruthy();
    expect(screen.getByText(t('scan.attempt', { n: 1 }))).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: t('confirm.rescan') }));
    expect(onRescan).toHaveBeenCalledTimes(1);
  });

  it('MRZ not found shows back-of-card message', () => {
    renderPage({
      response: {
        ...OK, merged: {}, sideStatus: 'NEEDS_RESCAN', rescanReason: 'MRZ_NOT_FOUND',
        lowConfidence: ['fullName', 'dateOfBirth', 'documentNumber', 'expiryDate'],
      },
    });
    expect(screen.getByText(
      "We couldn't find the 3 lines of letters. Make sure the back of the card is showing and the lines are inside the frame.",
    )).toBeTruthy();
    expect(screen.queryByRole('button', { name: t('confirm.yes') })).toBeNull();
  });

  it('check digit failure asks to avoid glare', () => {
    renderPage({ response: { ...OK, sideStatus: 'NEEDS_RESCAN', lowConfidence: ['documentNumber'], rescanReason: 'CHECK_DIGIT_FAILED' } });
    expect(screen.getByText('Some letters were unclear. Avoid glare and hold still.')).toBeTruthy();
  });

  it('handed off side shows continue', async () => {
    const api = createMockApi();
    const confirmSide = vi.spyOn(api, 'confirmSide');
    const { onConfirmed } = renderPage({
      response: { ...OK, attemptNo: 3, attemptsLeft: 0, sideStatus: 'HANDED_OFF', lowConfidence: ['documentNumber'], rescanReason: 'LOW_CONFIDENCE' },
    }, api);
    expect(screen.getByRole('heading', { name: "We'll check this for you" })).toBeTruthy();
    expect(screen.queryByRole('button', { name: t('confirm.yes') })).toBeNull();
    expect(screen.queryByRole('button', { name: t('confirm.rescan') })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: t('common.continue') }));
    await flush();
    expect(confirmSide).toHaveBeenCalledWith('back');
    expect(onConfirmed).toHaveBeenCalledTimes(1);
  });

  it('server result replaces preview values', async () => {
    const preview = Promise.resolve<FieldMap>({ fullName: mrz('PREVIEW NAME', 0.6), dateOfBirth: mrz('1999-03-14', 0.6) });
    const { rerender } = renderPage({ response: null, imageUrl: 'blob:back', preview });
    await flush();
    const previewRow = screen.getByText('PREVIEW NAME').closest('.r')!;
    expect(previewRow.classList.contains('preview')).toBe(true);
    expect(screen.getByRole('status').textContent).toContain(t('confirm.checking'));
    expect((screen.getByRole('button', { name: t('confirm.yes') }) as HTMLButtonElement).disabled).toBe(true);

    rerender({ response: OK, imageUrl: 'blob:back', preview });
    expect(screen.queryByText('PREVIEW NAME')).toBeNull();
    expect(screen.getByText('CHAN SOKHA').closest('.r')!.classList.contains('preview')).toBe(false);
    expect(screen.queryByRole('status')).toBeNull();
    expect((screen.getByRole('button', { name: t('confirm.yes') }) as HTMLButtonElement).disabled).toBe(false);
  });

  it('pending or failed preview shows a spinner, never blocks', async () => {
    const { container, rerender } = renderPage({ response: null, preview: new Promise<FieldMap>(() => {}) });
    await flush();
    expect(container.querySelector('.spinner')).toBeTruthy();
    rerender({ response: null, preview: Promise.reject(new Error('no wasm')) });
    await flush();
    expect(container.querySelector('.spinner')).toBeTruthy();
    expect(screen.getByRole('status').textContent).toContain(t('confirm.checking'));
    rerender({ response: OK, preview: null });
    expect(container.querySelector('.spinner')).toBeNull();
    expect(screen.getByText('CHAN SOKHA')).toBeTruthy();
  });

  it('confirm sends once on double tap', async () => {
    const api = createMockApi();
    let release!: () => void;
    const confirmSide = vi.spyOn(api, 'confirmSide').mockImplementation(() => new Promise<void>((r) => { release = r; }));
    const { onConfirmed } = renderPage({}, api);
    const btn = screen.getByRole('button', { name: t('confirm.yes') });
    fireEvent.click(btn);
    fireEvent.click(btn);
    await flush();
    expect(confirmSide).toHaveBeenCalledTimes(1);
    expect(confirmSide).toHaveBeenCalledWith('back');
    expect((screen.getByRole('button', { name: t('common.sending') }) as HTMLButtonElement).disabled).toBe(true);
    await act(async () => { release(); });
    expect(onConfirmed).toHaveBeenCalledTimes(1);
  });

  it('confirm failure shows an error and does not continue', async () => {
    const api = createMockApi();
    vi.spyOn(api, 'confirmSide').mockRejectedValue(new Error('500'));
    const { onConfirmed } = renderPage({}, api);
    fireEvent.click(screen.getByRole('button', { name: t('confirm.yes') }));
    await flush();
    expect(screen.getByRole('alert').textContent).toContain(t('error.generic'));
    expect(onConfirmed).not.toHaveBeenCalled();
  });
});

// ---- the confirm step inside the journey ----

const FRONT_FIELDS: FieldMap = {
  printedName: { value: 'CHAN SOKHA', confidence: 0.9, checkDigitValid: null, source: 'VIZ' },
  printedDateOfBirth: { value: '1999-03-14', confidence: 0.9, checkDigitValid: null, source: 'VIZ' },
};
const FRONT_OK: ScanResponse = { ...OK, merged: FRONT_FIELDS };

function Where() { return <p data-testid="where">{useLocation().pathname}</p>; }

function renderJourney(path: string | { pathname: string; state: unknown }, api: MockApi = createMockApi()) {
  saveSession({ id: 'app-1', token: 'tok', reference: 'ACC-1', step: 'confirm', docType: 'ID_CARD' });
  render(
    <MemoryRouter initialEntries={[path]}>
      <ApiProvider api={api}>
        <Routes><Route path="/apply/*" element={<><ApplyRoutes /><Where /></>} /></Routes>
      </ApiProvider>
    </MemoryRouter>,
  );
  return api;
}

const seed = (sides: Partial<Record<Side, { response: ScanResponse; confirmed?: boolean }>>) =>
  saveScanResults('app-1', Object.fromEntries(
    Object.entries(sides).map(([s, r]) => [s, { response: r.response, confirmed: r.confirmed ?? false }]),
  ));

describe('confirm step', () => {
  it('stacks front and back, each with scan again, and confirms both once', async () => {
    seed({ front: { response: FRONT_OK }, back: { response: OK } });
    const api = createMockApi();
    const confirmSide = vi.spyOn(api, 'confirmSide');
    renderJourney('/apply/confirm', api);
    expect(screen.getAllByRole('button', { name: t('confirm.rescan') })).toHaveLength(2);
    expect(screen.getAllByText('CHAN SOKHA')).toHaveLength(2);
    expect(screen.queryAllByRole('textbox')).toHaveLength(0);
    const yes = screen.getByRole('button', { name: t('confirm.yes') });
    fireEvent.click(yes);
    fireEvent.click(yes);
    await flush();
    await flush();
    expect(confirmSide.mock.calls).toEqual([['front'], ['back']]);
    expect(screen.getByTestId('where').textContent).toBe('/apply/selfie');
  });

  it('scan again goes back to that side', async () => {
    seed({ front: { response: FRONT_OK }, back: { response: OK } });
    renderJourney('/apply/confirm');
    fireEvent.click(screen.getAllByRole('button', { name: t('confirm.rescan') })[1]);
    await flush();
    expect(screen.getByTestId('where').textContent).toBe('/apply/scan/back');
  });

  it('a side that needs a rescan is shown on its own', () => {
    seed({ front: { response: { ...FRONT_OK, sideStatus: 'NEEDS_RESCAN', lowConfidence: ['printedName'], rescanReason: 'LOW_CONFIDENCE' } } });
    renderJourney({ pathname: '/apply/confirm', state: { side: 'front' } });
    expect(screen.getByText(t('rescan.LOW_CONFIDENCE'))).toBeTruthy();
    expect(screen.queryByRole('button', { name: t('confirm.yes') })).toBeNull();
  });

  it('continuing a handed-off front moves on to the back scan', async () => {
    seed({ front: { response: { ...FRONT_OK, sideStatus: 'HANDED_OFF', lowConfidence: ['printedName'], rescanReason: 'LOW_CONFIDENCE' } } });
    const api = createMockApi();
    const confirmSide = vi.spyOn(api, 'confirmSide');
    renderJourney({ pathname: '/apply/confirm', state: { side: 'front' } }, api);
    fireEvent.click(screen.getByRole('button', { name: t('common.continue') }));
    await flush();
    expect(confirmSide).toHaveBeenCalledWith('front');
    expect(screen.getByTestId('where').textContent).toBe('/apply/scan/back');
  });

  it('missing scan results send the customer back to the scan step', async () => {
    renderJourney('/apply/confirm');
    await flush();
    expect(screen.getByTestId('where').textContent).toBe('/apply/scan/front');
  });

  it('results from another application are ignored', async () => {
    saveScanResults('other-app', { front: { response: FRONT_OK, confirmed: false } });
    renderJourney('/apply/confirm');
    await flush();
    expect(screen.getByTestId('where').textContent).toBe('/apply/scan/front');
  });
});

describe('scan results store', () => {
  it('revokes a replaced photo and all photos when released or unmounted', () => {
    saveSession({ id: 'app-1', token: 'tok', reference: 'ACC-1', step: 'scanBack', docType: 'ID_CARD' });
    let n = 0;
    const create = vi.fn(() => `blob:${++n}`);
    const revoke = vi.fn();
    const original = { create: URL.createObjectURL, revoke: URL.revokeObjectURL };
    URL.createObjectURL = create;
    URL.revokeObjectURL = revoke;
    let store!: ScanResultsStore;
    function Grab() { store = useScanResults(); return null; }
    const view = render(<ScanResultsProvider><Grab /></ScanResultsProvider>);
    const img = new Blob(['x']);
    act(() => { store.record('back', OK, img); });
    act(() => { store.record('back', OK, img); });
    expect(revoke).toHaveBeenCalledWith('blob:1');
    expect(store.images).toEqual({ back: 'blob:2' });
    act(() => { store.record('front', FRONT_OK, img); });
    act(() => { store.releaseImages(); });
    expect(revoke.mock.calls.map((c) => c[0]).sort()).toEqual(['blob:1', 'blob:2', 'blob:3']);
    expect(store.images).toEqual({});
    act(() => { store.record('back', OK, img); });
    view.unmount();
    expect(revoke).toHaveBeenLastCalledWith('blob:4');
    expect(loadScanResults('app-1').back?.response).toEqual(OK); // the response survives (for a reload)
    URL.createObjectURL = original.create;
    URL.revokeObjectURL = original.revoke;
  });
});
