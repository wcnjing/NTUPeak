import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import type { Staff } from '@ntupeak/shared';
import { ConsoleApiError, type ConsoleApi } from '../../src/console/consoleApi.ts';
import { createMockConsoleApi, MOCK_STAFF } from '../../src/console/mockConsoleApi.ts';
import { saveStaff } from '../../src/console/staffSession.ts';
import { ConsoleRoutes } from '../../src/console/ConsoleRoutes.tsx';
import { ConsoleProvider } from '../../src/console/ConsoleContext.tsx';
import { relativeTime } from '../../src/console/relativeTime.ts';

afterEach(() => { cleanup(); sessionStorage.clear(); vi.useRealTimers(); vi.restoreAllMocks(); });
beforeEach(() => { saveStaff(MOCK_STAFF[0] as Staff); });

function renderConsole(path: string, api: ConsoleApi) {
  render(
    <MemoryRouter initialEntries={[path]}>
      <ConsoleProvider api={api}>
        <Routes><Route path="/console/*" element={<ConsoleRoutes />} /></Routes>
      </ConsoleProvider>
    </MemoryRouter>,
  );
}

describe('review queue', () => {
  it('queue rows show rule chips', async () => {
    renderConsole('/console/queue', createMockConsoleApi());
    expect(await screen.findByText('ACC-1001')).toBeTruthy();
    expect(screen.getByText('•••••4567')).toBeTruthy();
    const table = within(screen.getByRole('table'));
    expect(table.getByText('Possible watchlist match')).toBeTruthy();
    expect(table.getByText('Low reading confidence')).toBeTruthy();
    expect(table.getByText('Selfie only partly matches')).toBeTruthy();
  });

  it('filter by rule calls api with rule', async () => {
    const queue = vi.fn(async () => []);
    renderConsole('/console/queue', createMockConsoleApi({ queue }));
    await waitFor(() => expect(queue).toHaveBeenCalledWith(undefined));
    fireEvent.change(screen.getByLabelText('Filter by rule'), { target: { value: 'WATCHLIST_HIT' } });
    await waitFor(() => expect(queue).toHaveBeenLastCalledWith('WATCHLIST_HIT'));
  });

  it('empty queue shows empty state', async () => {
    renderConsole('/console/queue', createMockConsoleApi({ queue: async () => [] }));
    expect(await screen.findByText(/Nothing waiting for review/)).toBeTruthy();
    expect(screen.queryByRole('table')).toBeNull();
  });

  it('row click opens detail', async () => {
    renderConsole('/console/queue', createMockConsoleApi());
    fireEvent.click(await screen.findByText('ACC-1002'));
    expect(await screen.findByText('Application')).toBeTruthy();
    expect(screen.queryByText('ACC-1002')).toBeNull();
  });

  it('error shows retry that reloads', async () => {
    let fail = true;
    const queue = vi.fn(async () => {
      if (fail) throw new ConsoleApiError(500, { error: 'boom' });
      return [];
    });
    renderConsole('/console/queue', createMockConsoleApi({ queue }));
    expect(await screen.findByText(/Could not load/)).toBeTruthy();
    fail = false;
    fireEvent.click(screen.getByText('Retry'));
    expect(await screen.findByText(/Nothing waiting for review/)).toBeTruthy();
  });

  it('auto-refreshes every 15 s without stacking requests', async () => {
    vi.useFakeTimers();
    let release: (v: []) => void = () => {};
    const queue = vi.fn(() => new Promise<[]>((r) => { release = r; }));
    renderConsole('/console/queue', createMockConsoleApi({ queue }));
    await act(async () => { await vi.advanceTimersByTimeAsync(0); });
    expect(queue).toHaveBeenCalledTimes(1);
    await act(async () => { await vi.advanceTimersByTimeAsync(15000); });
    expect(queue).toHaveBeenCalledTimes(1); // still in flight
    await act(async () => { release([]); await vi.advanceTimersByTimeAsync(0); });
    await act(async () => { await vi.advanceTimersByTimeAsync(15000); });
    expect(queue).toHaveBeenCalledTimes(2);
    cleanup();
    await act(async () => { await vi.advanceTimersByTimeAsync(30000); });
    expect(queue).toHaveBeenCalledTimes(2);
  });
});

describe('all applications', () => {
  it('status filter calls api and rows show status badge', async () => {
    const applications = vi.fn(createMockConsoleApi().applications);
    renderConsole('/console/applications', createMockConsoleApi({ applications }));
    expect((await screen.findAllByText('In review')).length).toBeGreaterThan(0);
    fireEvent.change(screen.getByLabelText('Filter by status'), { target: { value: 'APPROVED' } });
    await waitFor(() => expect(applications).toHaveBeenLastCalledWith('APPROVED'));
    expect(await screen.findByText(/No applications/)).toBeTruthy();
  });
});

describe('relativeTime', () => {
  const now = new Date('2026-12-07T12:00:00Z');
  it('formats', () => {
    expect(relativeTime('2026-12-07T11:59:40Z', now)).toBe('just now');
    expect(relativeTime('2026-12-07T11:57:00Z', now)).toBe('3 min ago');
    expect(relativeTime('2026-12-07T09:00:00Z', now)).toBe('3 h ago');
    expect(relativeTime('2026-12-04T12:00:00Z', now)).toBe('3 d ago');
    expect(relativeTime(null, now)).toBe('—');
  });
});
