import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import type { ApplicationDetail, QueueItem } from '@ntupeak/shared';
import { ConsoleApiError, type ConsoleApi } from '../../src/console/consoleApi.ts';
import { createMockConsoleApi, MOCK_DETAIL, MOCK_QUEUE, MOCK_STAFF } from '../../src/console/mockConsoleApi.ts';
import { saveStaff } from '../../src/console/staffSession.ts';
import { ConsoleRoutes } from '../../src/console/ConsoleRoutes.tsx';
import { ConsoleProvider } from '../../src/console/ConsoleContext.tsx';

const orig = { create: URL.createObjectURL, revoke: URL.revokeObjectURL };
beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  saveStaff(MOCK_STAFF[0]!);
  URL.createObjectURL = vi.fn(() => 'blob:x');
  URL.revokeObjectURL = vi.fn();
});
afterEach(() => {
  cleanup(); sessionStorage.clear(); vi.useRealTimers();
  URL.createObjectURL = orig.create; URL.revokeObjectURL = orig.revoke;
});

const DETAIL_2: ApplicationDetail = {
  ...MOCK_DETAIL, id: 'app-2', reference: 'ACC-1002', documentType: 'PASSPORT', faceScore: 0.7,
  decision: { outcome: 'REVIEW', configVersion: 1, firedRules: [
    { ruleId: 'LOW_OCR_CONFIDENCE', outcome: 'REVIEW', reason: 'low', inputs: { 'fullName.confidence': 0.6, threshold: 0.8 } },
    { ruleId: 'LOW_FACE_MATCH', outcome: 'REVIEW', reason: 'face', inputs: { faceScore: 0.7 } },
  ] },
};

function makeApi(overrides: Partial<ConsoleApi> = {}, queue: QueueItem[] = MOCK_QUEUE) {
  const decide = vi.fn(async () => undefined);
  const api = createMockConsoleApi({
    queue: async () => queue,
    detail: async (id) => (id === 'app-2' ? DETAIL_2 : MOCK_DETAIL),
    decide,
    ...overrides,
  });
  return { api, decide: (overrides.decide as typeof decide | undefined) ?? decide };
}

function renderQueue(api: ConsoleApi, path = '/console/queue') {
  render(
    <MemoryRouter initialEntries={[path]}>
      <ConsoleProvider api={api}>
        <Routes><Route path="/console/*" element={<ConsoleRoutes />} /></Routes>
      </ConsoleProvider>
    </MemoryRouter>,
  );
}

const heading = () => screen.getByRole('heading', { level: 2 });
const opened = async (ref: string) => waitFor(() => expect(heading().textContent).toContain(ref));
const reason = (which: 'Approve' | 'Reject') => screen.getByLabelText(`${which} reason`) as HTMLSelectElement;
const press = (key: string, target: Element | Window = window) => act(() => { fireEvent.keyDown(target, { key }); });

describe('review workspace', () => {
  it('opens the first application with the flag explained and suggested reasons picked', async () => {
    const { api } = makeApi();
    renderQueue(api);
    await opened('ACC-1001');
    expect(within(screen.getByRole('region', { name: 'Why flagged' })).getByText('Possible watchlist match')).toBeTruthy();
    await waitFor(() => expect(reason('Approve').value).toBe('WATCHLIST_FALSE_POSITIVE'));
    expect(reason('Reject').value).toBe('WATCHLIST_CONFIRMED');
  });

  it('one press approves, opens the next one, and saves after 5 seconds', async () => {
    const { api, decide } = makeApi();
    renderQueue(api);
    await opened('ACC-1001');
    fireEvent.click(screen.getByRole('button', { name: /^Approve/ }));
    await opened('ACC-1002');
    expect(screen.getByRole('status').textContent).toContain('Approved ACC-1001');
    expect(decide).not.toHaveBeenCalled();
    await act(async () => { await vi.advanceTimersByTimeAsync(5000); });
    expect(decide).toHaveBeenCalledWith('app-1', { outcome: 'APPROVE', reasonCode: 'WATCHLIST_FALSE_POSITIVE' });
    await waitFor(() => expect(reason('Approve').value).toBe('FACE_VERIFIED_MANUALLY'));
  });

  it('Undo brings the application back and nothing is saved', async () => {
    const { api, decide } = makeApi();
    renderQueue(api);
    await opened('ACC-1001');
    fireEvent.click(screen.getByRole('button', { name: /^Reject/ }));
    await opened('ACC-1002');
    fireEvent.click(screen.getByRole('button', { name: /Undo/ }));
    await opened('ACC-1001');
    await act(async () => { await vi.advanceTimersByTimeAsync(10_000); });
    expect(decide).not.toHaveBeenCalled();
  });

  it('keys decide, but not while typing a note', async () => {
    const { api, decide } = makeApi();
    renderQueue(api);
    await opened('ACC-1001');
    const note = screen.getByLabelText('Note');
    press('a', note);
    expect(heading().textContent).toContain('ACC-1001');
    fireEvent.change(note, { target: { value: 'checked passport' } });
    press('r');
    await opened('ACC-1002');
    press('u');
    await opened('ACC-1001');
    press('r');
    await opened('ACC-1002');
    await act(async () => { await vi.advanceTimersByTimeAsync(5000); });
    expect(decide).toHaveBeenCalledWith('app-1', { outcome: 'REJECT', reasonCode: 'WATCHLIST_CONFIRMED' });
  });

  it('Other needs a note before it decides', async () => {
    const { api, decide } = makeApi();
    renderQueue(api);
    await opened('ACC-1001');
    fireEvent.change(reason('Approve'), { target: { value: 'OTHER' } });
    fireEvent.click(screen.getByRole('button', { name: /^Approve/ }));
    expect(screen.getByRole('alert').textContent).toMatch(/Add a note/);
    expect(heading().textContent).toContain('ACC-1001');
    fireEvent.change(screen.getByLabelText('Note'), { target: { value: 'called the customer' } });
    fireEvent.click(screen.getByRole('button', { name: /^Approve/ }));
    await opened('ACC-1002');
    await act(async () => { await vi.advanceTimersByTimeAsync(5000); });
    expect(decide).toHaveBeenCalledWith('app-1', { outcome: 'APPROVE', reasonCode: 'OTHER', note: 'called the customer' });
  });

  it('J and K and clicking the list move between applications', async () => {
    const { api } = makeApi();
    renderQueue(api);
    await opened('ACC-1001');
    press('j');
    await opened('ACC-1002');
    press('k');
    await opened('ACC-1001');
    fireEvent.click(screen.getByRole('button', { name: /ACC-1002/ }));
    await opened('ACC-1002');
  });

  it('shows the queue as clear after the last decision', async () => {
    const { api } = makeApi({}, [MOCK_QUEUE[0]!]);
    renderQueue(api);
    await opened('ACC-1001');
    fireEvent.click(screen.getByRole('button', { name: /^Approve/ }));
    expect(await screen.findByText(/Queue clear/)).toBeTruthy();
  });

  it('U still undoes after the last application is decided', async () => {
    const { api, decide } = makeApi({}, [MOCK_QUEUE[0]!]);
    renderQueue(api);
    await opened('ACC-1001');
    press('a');
    expect(await screen.findByText(/Queue clear/)).toBeTruthy();
    press('u');
    await opened('ACC-1001');
    await act(async () => { await vi.advanceTimersByTimeAsync(10_000); });
    expect(decide).not.toHaveBeenCalled();
  });

  it('says so when another reviewer already decided it', async () => {
    const decide = vi.fn(async () => { throw new ConsoleApiError(409, { error: 'decided' }); });
    const { api } = makeApi({ decide });
    renderQueue(api);
    await opened('ACC-1001');
    fireEvent.click(screen.getByRole('button', { name: /^Approve/ }));
    await act(async () => { await vi.advanceTimersByTimeAsync(5000); });
    expect((await screen.findByRole('alert')).textContent).toContain('ACC-1001 was already decided by another reviewer');
  });

  it('puts the application back when saving fails', async () => {
    const decide = vi.fn(async () => { throw new Error('offline'); });
    const { api } = makeApi({ decide });
    renderQueue(api);
    await opened('ACC-1001');
    fireEvent.click(screen.getByRole('button', { name: /^Approve/ }));
    await opened('ACC-1002');
    expect(screen.queryByRole('button', { name: /ACC-1001/ })).toBeNull();
    await act(async () => { await vi.advanceTimersByTimeAsync(5000); });
    expect((await screen.findByRole('alert')).textContent).toContain('Could not save the decision for ACC-1001');
    expect(screen.getByRole('button', { name: /ACC-1001/ })).toBeTruthy();
  });

  it('shows the empty state when nothing is waiting', async () => {
    const { api } = makeApi({}, []);
    renderQueue(api);
    expect(await screen.findByText(/Nothing waiting for review/)).toBeTruthy();
  });
});
