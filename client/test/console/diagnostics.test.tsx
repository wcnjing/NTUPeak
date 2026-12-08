import { StrictMode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';
import type { DiagnosticsSummary, Staff } from '@ntupeak/shared';
import { ConsoleApiError, type ConsoleApi } from '../../src/console/consoleApi.ts';
import { createMockConsoleApi, MOCK_DIAGNOSTICS, MOCK_SCANNER_CONFIGS, MOCK_STAFF } from '../../src/console/mockConsoleApi.ts';
import { saveStaff } from '../../src/console/staffSession.ts';
import { ConsoleRoutes } from '../../src/console/ConsoleRoutes.tsx';
import { ConsoleProvider } from '../../src/console/ConsoleContext.tsx';
import { BarList } from '../../src/console/components/BarList.tsx';

afterEach(() => { cleanup(); sessionStorage.clear(); vi.restoreAllMocks(); });
beforeEach(() => { saveStaff(MOCK_STAFF[0] as Staff); });

function LocationProbe() { const l = useLocation(); return <output data-testid="loc">{l.pathname + l.search}</output>; }

function renderConsole(api: ConsoleApi, path = '/console/diagnostics') {
  render(
    <MemoryRouter initialEntries={[path]}>
      <ConsoleProvider api={api}>
        <Routes><Route path="/console/*" element={<ConsoleRoutes />} /></Routes>
        <LocationProbe />
      </ConsoleProvider>
    </MemoryRouter>,
  );
}

const EMPTY: DiagnosticsSummary = {
  sessions: 0, successes: 0, timeouts: 0, cancels: 0, timeoutRate: null as unknown as number, medianSecondsToCapture: null as unknown as number,
  timeoutsByReason: { NOT_IN_FRAME: 0, TOO_DARK: 0, TOO_BRIGHT: 0, GLARE: 0, BLUR: 0, UNSTEADY: 0, TEXT_UNREADABLE: 0 },
  bySide: [], byDevice: [], byConfigVersion: [], captureModes: { AUTO: 0, MANUAL: 0, UPLOAD: 0 }, ocrHandOffs: 0, forcedSessions: 0,
};

const tile = (label: string) => screen.getByText(label).closest('.tile') as HTMLElement;

describe('scan diagnostics', () => {
  it('shows headline tiles from summary', async () => {
    renderConsole(createMockConsoleApi());
    await screen.findByText('Scan sessions');
    expect(within(tile('Scan sessions')).getByText('186')).toBeTruthy();
    expect(within(tile('Success rate')).getByText('69%')).toBeTruthy(); // 118/170
    expect(within(tile('Timeout rate')).getByText('31%')).toBeTruthy(); // 52/170
    expect(within(tile('Median seconds to capture')).getByText('9.4')).toBeTruthy();
    expect(within(tile('OCR hand-offs')).getByText('6')).toBeTruthy();
    expect(screen.getByText(/9 demo \(forced\) sessions hidden/)).toBeTruthy();
    expect(screen.getByText(/No images, names or ID numbers are used/)).toBeTruthy();
  });

  it('timeout rate shows dash when no sessions', async () => {
    renderConsole(createMockConsoleApi({ diagnostics: async () => EMPTY }));
    await screen.findByText('Timeout rate');
    expect(within(tile('Timeout rate')).getByText('—')).toBeTruthy();
    expect(within(tile('Success rate')).getByText('—')).toBeTruthy();
    expect(within(tile('Median seconds to capture')).getByText('—')).toBeTruthy();
  });

  it('no sessions shows empty state', async () => {
    renderConsole(createMockConsoleApi({ diagnostics: async () => EMPTY }));
    expect(await screen.findByText(/No scan sessions yet/)).toBeTruthy();
    expect(screen.queryByText('Why scans time out')).toBeNull();
  });

  it('before/after rows per config version', async () => {
    renderConsole(createMockConsoleApi());
    expect(await screen.findByText('v1 (Legacy-style)')).toBeTruthy();
    expect(screen.getByText('v2 (Recommended)')).toBeTruthy();
    const v1 = screen.getByText('v1 (Legacy-style)').closest('tr') as HTMLElement;
    expect(v1.textContent).toMatch(/64%.*42 of 66 finished scans/);
    const v2 = screen.getByText('v2 (Recommended)').closest('tr') as HTMLElement;
    expect(v2.textContent).toMatch(/10%.*10 of 104 finished scans/);
  });

  it('falls back to v{n} when configs fail, and names custom configs', async () => {
    renderConsole(createMockConsoleApi({ scannerConfigs: async () => { throw new ConsoleApiError(500, { error: 'x' }); } }));
    expect(await screen.findByText('v1')).toBeTruthy();
    expect(screen.getByText('v2')).toBeTruthy();
    cleanup();
    renderConsole(createMockConsoleApi({ scannerConfigs: async () => [
      { version: 1, timeoutSeconds: 30, timerStart: 'CAMERA_OPEN', manualCaptureAfterTimeouts: null, showTimeoutReason: false },
      { version: 2, timeoutSeconds: 25, timerStart: 'FIRST_DETECT', manualCaptureAfterTimeouts: 2, showTimeoutReason: true },
    ] }));
    expect(await screen.findByText('v1 (Custom)')).toBeTruthy();
    expect(screen.getByText('v2 (Recommended)')).toBeTruthy();
  });

  it('names versions when configs resolve after a real delay', async () => {
    const slow = async () => { await new Promise((r) => setTimeout(r, 100)); return MOCK_SCANNER_CONFIGS; };
    renderConsole(createMockConsoleApi({ scannerConfigs: slow }));
    expect(await screen.findByText('v1 (Legacy-style)', {}, { timeout: 2000 })).toBeTruthy();
    expect(screen.getByText('v2 (Recommended)')).toBeTruthy();
  });

  it('names versions under StrictMode with delayed configs', async () => {
    const slow = async () => { await new Promise((r) => setTimeout(r, 100)); return MOCK_SCANNER_CONFIGS; };
    render(
      <StrictMode>
        <MemoryRouter initialEntries={['/console/diagnostics']}>
          <ConsoleProvider api={createMockConsoleApi({ scannerConfigs: slow })}>
            <Routes><Route path="/console/*" element={<ConsoleRoutes />} /></Routes>
          </ConsoleProvider>
        </MemoryRouter>
      </StrictMode>,
    );
    expect(await screen.findByText('v1 (Legacy-style)', {}, { timeout: 2000 })).toBeTruthy();
  });

  it('single version shows compare hint', async () => {
    const one = { ...MOCK_DIAGNOSTICS, byConfigVersion: [MOCK_DIAGNOSTICS.byConfigVersion[0]!] };
    renderConsole(createMockConsoleApi({ diagnostics: async () => one }));
    expect(await screen.findByText(/Change the scanner settings and run more scans to compare/)).toBeTruthy();
  });

  it('reasons sorted largest first with labels', async () => {
    renderConsole(createMockConsoleApi());
    const heading = await screen.findByText('Why scans time out');
    const table = within(heading.closest('section') as HTMLElement).getByRole('table');
    const labels = within(table).getAllByRole('rowheader').map((c) => c.textContent);
    expect(labels).toEqual(['Glare', 'Card not found', 'Never steady', "Text couldn't be read", 'Too dark', 'Blurry', 'Too bright']);
    expect(within(table).getByText(/Coaching to tilt the card; glare check in capture/)).toBeTruthy();
  });

  it('side and device rates, top 8 devices', async () => {
    const many = { ...MOCK_DIAGNOSTICS, byDevice: Array.from({ length: 10 }, (_, i) => ({ deviceClass: `Dev ${i}`, sessions: 100 - i, timeouts: 10, successes: 90 - i, timeoutRate: 10 / (100 - i) })) };
    renderConsole(createMockConsoleApi({ diagnostics: async () => many }));
    await screen.findByText('Dev 0');
    expect(screen.getByText('Dev 7')).toBeTruthy();
    expect(screen.queryByText('Dev 8')).toBeNull();
    expect(screen.getByText('Back (MRZ side)')).toBeTruthy();
    // Same definition as the tiles: timeouts / (successes + timeouts), cancels left out.
    expect((screen.getByText('Back (MRZ side)').closest('tr') as HTMLElement).textContent).toMatch(/37%.*34 of 92 finished scans/);
    expect(screen.getByText(/cancelled scans are not counted/)).toBeTruthy();
  });

  it('capture modes are listed', async () => {
    renderConsole(createMockConsoleApi());
    expect(await screen.findByText('Auto 118')).toBeTruthy();
    expect(screen.getByText('Manual 11')).toBeTruthy();
    expect(screen.getByText('Upload 3')).toBeTruthy();
  });

  it('include demo toggle refetches with includeForced', async () => {
    const diagnostics = vi.fn(async () => MOCK_DIAGNOSTICS);
    renderConsole(createMockConsoleApi({ diagnostics }));
    await waitFor(() => expect(diagnostics).toHaveBeenCalledWith({ includeForced: false }));
    fireEvent.click(screen.getByLabelText('Include demo (forced) sessions'));
    await waitFor(() => expect(diagnostics).toHaveBeenLastCalledWith({ includeForced: true }));
    expect(await screen.findByText(/9 demo \(forced\) sessions included/)).toBeTruthy();
    expect(screen.getByTestId('loc').textContent).toBe('/console/diagnostics?includeForced=1');
    fireEvent.click(screen.getByLabelText('Include demo (forced) sessions'));
    await waitFor(() => expect(diagnostics).toHaveBeenLastCalledWith({ includeForced: false }));
    expect(screen.getByTestId('loc').textContent).toBe('/console/diagnostics');
  });

  it('?includeForced=1 opens with demo sessions included', async () => {
    const diagnostics = vi.fn(async () => MOCK_DIAGNOSTICS);
    renderConsole(createMockConsoleApi({ diagnostics }), '/console/diagnostics?includeForced=1');
    expect(await screen.findByText(/9 demo \(forced\) sessions included/)).toBeTruthy();
    expect(diagnostics).toHaveBeenCalledWith({ includeForced: true });
    expect(diagnostics).not.toHaveBeenCalledWith({ includeForced: false });
    expect((screen.getByLabelText('Include demo (forced) sessions') as HTMLInputElement).checked).toBe(true);
  });

  it('error shows retry', async () => {
    let fail = true;
    const diagnostics = vi.fn(async () => { if (fail) throw new ConsoleApiError(500, { error: 'boom' }); return MOCK_DIAGNOSTICS; });
    renderConsole(createMockConsoleApi({ diagnostics }));
    expect(await screen.findByText(/Could not load/)).toBeTruthy();
    fail = false;
    fireEvent.click(screen.getByText('Retry'));
    expect(await screen.findByText('Scan sessions')).toBeTruthy();
  });
});

describe('BarList', () => {
  it('sorts largest first and survives all-zero rows', () => {
    const { container } = render(<BarList caption="t" rows={[{ label: 'a', value: 0 }, { label: 'b', value: 0 }]} />);
    expect(container.innerHTML).not.toMatch(/NaN|Infinity/);
    cleanup();
    render(<BarList caption="t" rows={[{ label: 'small', value: 1 }, { label: 'big', value: 4 }]} />);
    expect(screen.getAllByRole('rowheader').map((c) => c.textContent)).toEqual(['big', 'small']);
  });
});
