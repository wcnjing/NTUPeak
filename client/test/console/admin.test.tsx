import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { SCANNER_PRESETS } from '@ntupeak/shared';
import { ConsoleApiError, type ConsoleApi } from '../../src/console/consoleApi.ts';
import { createMockConsoleApi, MOCK_STAFF } from '../../src/console/mockConsoleApi.ts';
import { saveStaff } from '../../src/console/staffSession.ts';
import { ConsoleRoutes } from '../../src/console/ConsoleRoutes.tsx';
import { ConsoleProvider } from '../../src/console/ConsoleContext.tsx';

const REVIEWER = MOCK_STAFF[0]!;
const ADMIN = MOCK_STAFF[2]!;
beforeEach(() => saveStaff(ADMIN));
afterEach(() => { cleanup(); sessionStorage.clear(); });

function renderAt(path: string, api: ConsoleApi = createMockConsoleApi()) {
  render(
    <MemoryRouter initialEntries={[path]}>
      <ConsoleProvider api={api}>
        <Routes><Route path="/console/*" element={<ConsoleRoutes />} /></Routes>
      </ConsoleProvider>
    </MemoryRouter>,
  );
  return api;
}

describe('rules settings', () => {
  it('reviewer sees admins only on rules route', async () => {
    saveStaff(REVIEWER);
    const api = createMockConsoleApi({ rules: vi.fn(async () => { throw new Error('should not load'); }) });
    renderAt('/console/rules', api);
    expect(await screen.findByText('Admins only')).toBeTruthy();
    expect(screen.queryByLabelText('Minimum age')).toBeNull();
    expect(api.rules).not.toHaveBeenCalled();
  });

  it('invalid threshold blocks save', async () => {
    const api = renderAt('/console/rules', createMockConsoleApi({ saveRules: vi.fn(async (c) => ({ ...c, version: 2 })) }));
    const input = await screen.findByLabelText('OCR confidence threshold');
    const save = screen.getByRole('button', { name: 'Save changes' });
    fireEvent.change(input, { target: { value: '1.5' } });
    expect(screen.getByText('Enter a number from 0 to 1')).toBeTruthy();
    expect((save as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(input, { target: { value: '' } });
    expect(screen.getByText('Enter a number from 0 to 1')).toBeTruthy();
    expect((save as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(screen.getByLabelText('Minimum age'), { target: { value: '30' } });
    expect(screen.getByText('Enter a whole number from 16 to 25')).toBeTruthy();
    expect(api.saveRules).not.toHaveBeenCalled();
  });

  it('face reject above review blocks save', async () => {
    renderAt('/console/rules');
    fireEvent.change(await screen.findByLabelText('Face: reject below'), { target: { value: '0.9' } });
    expect(screen.getByText(/must not be higher than/)).toBeTruthy();
    expect((screen.getByRole('button', { name: 'Save changes' }) as HTMLButtonElement).disabled).toBe(true);
  });

  it('save shows diff then posts', async () => {
    const saveRules = vi.fn(async (c) => ({ ...c, version: 2 }));
    renderAt('/console/rules', createMockConsoleApi({ saveRules }));
    expect(await screen.findByText('Current version: 1')).toBeTruthy();
    const save = screen.getByRole('button', { name: 'Save changes' }) as HTMLButtonElement;
    expect(save.disabled).toBe(true);
    fireEvent.change(screen.getByLabelText('OCR confidence threshold'), { target: { value: '0.7' } });
    fireEvent.click(screen.getByRole('checkbox', { name: /Document expired/ }));
    fireEvent.click(save);
    const dlg = await screen.findByRole('dialog');
    expect(within(dlg).getByText(/0\.8\s*→\s*0\.7/)).toBeTruthy();
    expect(within(dlg).getByText(/Document expired/)).toBeTruthy();
    expect(within(dlg).queryByText(/Minimum age/)).toBeNull();
    expect(saveRules).not.toHaveBeenCalled();
    fireEvent.click(within(dlg).getByRole('button', { name: 'Confirm and save' }));
    await waitFor(() => expect(saveRules).toHaveBeenCalledTimes(1));
    const sent = saveRules.mock.calls[0]![0] as Record<string, unknown>;
    expect(sent.ocrConfidenceThreshold).toBe(0.7);
    expect((sent.enabled as Record<string, boolean>).DOC_EXPIRED).toBe(false);
    expect('version' in sent).toBe(false);
    expect(await screen.findByText('Saved — version 2')).toBeTruthy();
  });

  it('server 400 shows message and keeps form', async () => {
    const saveRules = vi.fn(async () => { throw new ConsoleApiError(400, { error: 'invalid request: nope' }); });
    renderAt('/console/rules', createMockConsoleApi({ saveRules }));
    fireEvent.change(await screen.findByLabelText('Minimum age'), { target: { value: '20' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Confirm and save' }));
    expect(await screen.findByText('invalid request: nope')).toBeTruthy();
    expect((screen.getByLabelText('Minimum age') as HTMLInputElement).value).toBe('20');
  });
});

describe('scanner settings', () => {
  it('reviewer sees admins only on scanner route', async () => {
    saveStaff(REVIEWER);
    renderAt('/console/scanner');
    expect(await screen.findByText('Admins only')).toBeTruthy();
    expect(screen.queryByLabelText('Timeout (seconds)')).toBeNull();
  });

  it('legacy preset fills form without saving', async () => {
    const saveScannerConfig = vi.fn(async (c) => ({ ...c, version: 3 }));
    renderAt('/console/scanner', createMockConsoleApi({ saveScannerConfig }));
    expect(await screen.findByText('Current version: 2')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Legacy-style (illustrative)' }));
    expect((screen.getByLabelText('Timeout (seconds)') as HTMLInputElement).value).toBe('15');
    expect((screen.getByLabelText('When the camera opens') as HTMLInputElement).checked).toBe(true);
    expect((screen.getByLabelText('Manual capture after timeouts') as HTMLSelectElement).value).toBe('never');
    expect((screen.getByRole('checkbox', { name: /Show timeout reason/ }) as HTMLInputElement).checked).toBe(false);
    expect(saveScannerConfig).not.toHaveBeenCalled();
    expect(screen.getAllByText(/indicative — check Regula SDK 9\.x docs/).length).toBeGreaterThan(0);
  });

  it('scanner timeout out of range blocks save', async () => {
    const saveScannerConfig = vi.fn(async (c) => ({ ...c, version: 3 }));
    renderAt('/console/scanner', createMockConsoleApi({ saveScannerConfig }));
    const t = await screen.findByLabelText('Timeout (seconds)');
    for (const v of ['4', '121', '', '10.5']) {
      fireEvent.change(t, { target: { value: v } });
      expect(screen.getByText('Enter a whole number from 5 to 120')).toBeTruthy();
      expect((screen.getByRole('button', { name: 'Save changes' }) as HTMLButtonElement).disabled).toBe(true);
    }
    expect(saveScannerConfig).not.toHaveBeenCalled();
  });

  it('never option saves null', async () => {
    const saveScannerConfig = vi.fn(async (c) => ({ ...c, version: 3 }));
    renderAt('/console/scanner', createMockConsoleApi({ saveScannerConfig }));
    fireEvent.change(await screen.findByLabelText('Manual capture after timeouts'), { target: { value: 'never' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    const dlg = await screen.findByRole('dialog');
    expect(within(dlg).getByText(/2\s*→\s*Never/)).toBeTruthy();
    fireEvent.click(within(dlg).getByRole('button', { name: 'Confirm and save' }));
    await waitFor(() => expect(saveScannerConfig).toHaveBeenCalledWith({ ...SCANNER_PRESETS.RECOMMENDED, manualCaptureAfterTimeouts: null }));
    expect(await screen.findByText('Saved — version 3')).toBeTruthy();
  });
});

describe('watchlist and privacy', () => {
  it('watchlist shows mock table', async () => {
    saveStaff(REVIEWER);
    renderAt('/console/watchlist');
    expect(await screen.findByText('SOK DARO')).toBeTruthy();
    expect(screen.getByText('Mock list for testing')).toBeTruthy();
  });

  it('purge shows counts', async () => {
    const purge = vi.fn(async () => ({ purgedApplications: 3, purgedImages: 7 }));
    renderAt('/console/privacy', createMockConsoleApi({ purge }));
    expect(await screen.findByText(/30 days/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Run purge now' }));
    expect(purge).not.toHaveBeenCalled();
    fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Purge now' }));
    expect(await screen.findByText(/3 applications/)).toBeTruthy();
    expect(screen.getByText(/7 images/)).toBeTruthy();
  });

  it('reviewer sees privacy measures but no purge button', async () => {
    saveStaff(REVIEWER);
    renderAt('/console/privacy');
    expect(await screen.findByText(/30 days/)).toBeTruthy();
    expect(screen.getByText(/Role-based access/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Run purge now' })).toBeNull();
  });
});
