import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import type { ApplicationDetail } from '@ntupeak/shared';
import { APPROVE_REASONS, REJECT_REASONS } from '@ntupeak/shared';
import { ConsoleApiError, type ConsoleApi } from '../../src/console/consoleApi.ts';
import { createMockConsoleApi, MOCK_DETAIL, MOCK_STAFF } from '../../src/console/mockConsoleApi.ts';
import { saveStaff } from '../../src/console/staffSession.ts';
import { ConsoleRoutes } from '../../src/console/ConsoleRoutes.tsx';
import { ConsoleProvider } from '../../src/console/ConsoleContext.tsx';

const orig = { create: URL.createObjectURL, revoke: URL.revokeObjectURL };
beforeEach(() => {
  saveStaff(MOCK_STAFF[0]!);
  URL.createObjectURL = vi.fn(() => 'blob:x');
  URL.revokeObjectURL = vi.fn();
});
afterEach(() => { cleanup(); sessionStorage.clear(); URL.createObjectURL = orig.create; URL.revokeObjectURL = orig.revoke; });

function renderDetail(api: ConsoleApi) {
  render(
    <MemoryRouter initialEntries={['/console/applications/app-1']}>
      <ConsoleProvider api={api}>
        <Routes><Route path="/console/*" element={<ConsoleRoutes />} /></Routes>
      </ConsoleProvider>
    </MemoryRouter>,
  );
}

const decided = (outcome: 'APPROVE' | 'REJECT', reasonCode: string): ApplicationDetail => ({
  ...MOCK_DETAIL, status: outcome === 'APPROVE' ? 'APPROVED' : 'REJECTED',
  reviewerDecision: { staffId: 'rev2', staffName: 'Other Reviewer', outcome, reasonCode, note: null, decidedAt: '2026-12-07T11:00:00.000Z' },
});
const options = (sel: HTMLElement) => within(sel).getAllByRole('option').map((o) => (o as HTMLOptionElement).value).filter(Boolean);
const confirmBtn = () => screen.getByRole('button', { name: 'Confirm decision' }) as HTMLButtonElement;
const reasonSel = () => screen.getByLabelText('Reason') as HTMLSelectElement;

describe('decision panel', () => {
  it('confirm disabled until reason chosen', async () => {
    renderDetail(createMockConsoleApi());
    await screen.findByTestId('decision-slot');
    expect(confirmBtn().disabled).toBe(true);
    fireEvent.change(reasonSel(), { target: { value: 'DOCUMENT_VERIFIED_MANUALLY' } });
    expect(confirmBtn().disabled).toBe(false);
  });

  it('OTHER requires note', async () => {
    renderDetail(createMockConsoleApi());
    await screen.findByTestId('decision-slot');
    fireEvent.change(reasonSel(), { target: { value: 'OTHER' } });
    expect(confirmBtn().disabled).toBe(true);
    const note = screen.getByLabelText(/^Note/) as HTMLTextAreaElement;
    expect(note.maxLength).toBe(500);
    fireEvent.change(note, { target: { value: '   ' } });
    expect(confirmBtn().disabled).toBe(true);
    fireEvent.change(note, { target: { value: 'checked in branch' } });
    expect(confirmBtn().disabled).toBe(false);
  });

  it('reject reasons differ from approve reasons and switching clears the reason', async () => {
    renderDetail(createMockConsoleApi());
    await screen.findByTestId('decision-slot');
    expect(options(reasonSel())).toEqual([...APPROVE_REASONS]);
    fireEvent.change(reasonSel(), { target: { value: 'FACE_VERIFIED_MANUALLY' } });
    fireEvent.click(screen.getByRole('radio', { name: 'Reject' }));
    expect(options(reasonSel())).toEqual([...REJECT_REASONS]);
    expect(reasonSel().value).toBe('');
    expect(confirmBtn().disabled).toBe(true);
  });

  it('confirm dialog restates the decision, is accessible, and Escape cancels', async () => {
    const decide = vi.fn(async () => undefined);
    renderDetail(createMockConsoleApi({ decide }));
    await screen.findByTestId('decision-slot');
    fireEvent.click(screen.getByRole('radio', { name: 'Reject' }));
    fireEvent.change(reasonSel(), { target: { value: 'FRAUD_SUSPECTED' } });
    fireEvent.click(confirmBtn());
    const dlg = screen.getByRole('dialog');
    expect(dlg.getAttribute('aria-modal')).toBe('true');
    expect(within(dlg).getByText(/Reject/)).toBeTruthy();
    expect(within(dlg).getByText(/Fraud suspected/)).toBeTruthy();
    expect(document.activeElement).toBe(within(dlg).getByRole('button', { name: 'Submit decision' }));
    fireEvent.keyDown(dlg, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(decide).not.toHaveBeenCalled();
  });

  it('successful decision reloads detail and timeline and shows who decided', async () => {
    let done = false;
    const decide = vi.fn(async () => { done = true; });
    const detail = vi.fn(async () => (done ? decided('APPROVE', 'DOCUMENT_VERIFIED_MANUALLY') : MOCK_DETAIL));
    const audit = vi.fn(async () => []);
    renderDetail(createMockConsoleApi({ decide, detail, audit }));
    await screen.findByTestId('decision-slot');
    fireEvent.change(reasonSel(), { target: { value: 'DOCUMENT_VERIFIED_MANUALLY' } });
    fireEvent.click(confirmBtn());
    fireEvent.click(screen.getByRole('button', { name: 'Submit decision' }));
    expect(await screen.findByText(/Decided by Other Reviewer — Approved, Document verified manually/)).toBeTruthy();
    expect(decide).toHaveBeenCalledWith('app-1', { outcome: 'APPROVE', reasonCode: 'DOCUMENT_VERIFIED_MANUALLY' });
    expect(detail).toHaveBeenCalledTimes(2);
    expect(audit).toHaveBeenCalledTimes(2);
    expect(screen.queryByTestId('decision-slot')).toBeNull();
  });

  it('submit is single-flight', async () => {
    let release: () => void = () => undefined;
    const decide = vi.fn(() => new Promise<void>((r) => { release = r; }));
    renderDetail(createMockConsoleApi({ decide }));
    await screen.findByTestId('decision-slot');
    fireEvent.change(reasonSel(), { target: { value: 'OTHER' } });
    fireEvent.change(screen.getByLabelText(/^Note/), { target: { value: 'because' } });
    fireEvent.click(confirmBtn());
    const submit = screen.getByRole('button', { name: 'Submit decision' }) as HTMLButtonElement;
    fireEvent.click(submit);
    expect(submit.disabled).toBe(true);
    fireEvent.click(submit);
    expect(decide).toHaveBeenCalledTimes(1);
    expect(decide).toHaveBeenCalledWith('app-1', { outcome: 'APPROVE', reasonCode: 'OTHER', note: 'because' });
    release();
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('stale decision shows already decided', async () => {
    let stale = false;
    const decide = vi.fn(async () => { stale = true; throw new ConsoleApiError(409, { error: 'ALREADY_DECIDED' }); });
    const detail = vi.fn(async () => (stale ? decided('REJECT', 'FRAUD_SUSPECTED') : MOCK_DETAIL));
    renderDetail(createMockConsoleApi({ decide, detail }));
    await screen.findByTestId('decision-slot');
    fireEvent.change(reasonSel(), { target: { value: 'DOCUMENT_VERIFIED_MANUALLY' } });
    fireEvent.click(confirmBtn());
    fireEvent.click(screen.getByRole('button', { name: 'Submit decision' }));
    expect(await screen.findByText('Already decided by another reviewer')).toBeTruthy();
    expect(await screen.findByText(/Decided by Other Reviewer — Rejected, Fraud suspected/)).toBeTruthy();
    expect(screen.queryByTestId('decision-slot')).toBeNull();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('other errors show a message and keep the panel', async () => {
    const decide = vi.fn(async () => { throw new ConsoleApiError(500, { error: 'boom' }); });
    renderDetail(createMockConsoleApi({ decide }));
    await screen.findByTestId('decision-slot');
    fireEvent.change(reasonSel(), { target: { value: 'DOCUMENT_VERIFIED_MANUALLY' } });
    fireEvent.click(confirmBtn());
    fireEvent.click(screen.getByRole('button', { name: 'Submit decision' }));
    expect(await screen.findByText(/Could not save the decision/)).toBeTruthy();
    expect(screen.getByTestId('decision-slot')).toBeTruthy();
  });

  it('shows the decided summary for an already decided application', async () => {
    renderDetail(createMockConsoleApi({ detail: async () => decided('APPROVE', 'WATCHLIST_FALSE_POSITIVE') }));
    expect(await screen.findByText(/Decided by Other Reviewer — Approved, Watchlist match was a false positive/)).toBeTruthy();
  });

  it('shows a retry message when a reload fails after data is loaded', async () => {
    let n = 0;
    const detail = vi.fn(async () => { if (++n === 2) throw new Error('net'); return MOCK_DETAIL; });
    renderDetail(createMockConsoleApi({ detail }));
    await screen.findByTestId('decision-slot');
    fireEvent.change(reasonSel(), { target: { value: 'DOCUMENT_VERIFIED_MANUALLY' } });
    fireEvent.click(confirmBtn());
    fireEvent.click(screen.getByRole('button', { name: 'Submit decision' }));
    expect(await screen.findByText(/Could not refresh/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    await waitFor(() => expect(screen.queryByText(/Could not refresh/)).toBeNull());
  });
});
