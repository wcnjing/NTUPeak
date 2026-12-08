import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { ALL_EVENT_TYPES, ALL_RULE_IDS, ALL_TIMEOUT_REASONS, APPROVE_REASONS, REJECT_REASONS } from '@ntupeak/shared';
import type { Staff } from '@ntupeak/shared';
import { ConsoleApiError, createConsoleApi, type ConsoleApi } from '../../src/console/consoleApi.ts';
import { createMockConsoleApi, MOCK_STAFF } from '../../src/console/mockConsoleApi.ts';
import { loadStaff, saveStaff } from '../../src/console/staffSession.ts';
import {
  CAPTURE_MODE_LABELS, EVENT_LABELS, REASON_LABELS, RULE_LABELS, TIMEOUT_REASON_LABELS,
} from '../../src/console/labels.ts';
import { ConsoleRoutes } from '../../src/console/ConsoleRoutes.tsx';
import { ConsoleProvider } from '../../src/console/ConsoleContext.tsx';

afterEach(() => { cleanup(); sessionStorage.clear(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

const ADMIN = MOCK_STAFF.find((s) => s.role === 'ADMIN') as Staff;
const REVIEWER = MOCK_STAFF.find((s) => s.role === 'REVIEWER') as Staff;

function renderConsole(path: string, api: ConsoleApi = createMockConsoleApi()) {
  render(
    <MemoryRouter initialEntries={[path]}>
      <ConsoleProvider api={api}>
        <Routes><Route path="/console/*" element={<ConsoleRoutes />} /></Routes>
      </ConsoleProvider>
    </MemoryRouter>,
  );
  return api;
}

describe('login', () => {
  it('login lists seeded staff and stores choice', async () => {
    renderConsole('/console/login');
    expect(await screen.findByText(/Dara Reviewer/)).toBeTruthy();
    expect(screen.getByText(/Admin User/)).toBeTruthy();
    fireEvent.click(screen.getByText(/Admin User/));
    await waitFor(() => expect(loadStaff()?.id).toBe(ADMIN.id));
    expect(await screen.findByText(/Signed in as Admin User/)).toBeTruthy();
  });

  it('unknown console page says not found', async () => {
    saveStaff(REVIEWER);
    renderConsole('/console/no-such-page');
    expect(await screen.findByRole('heading', { name: 'Not found' })).toBeTruthy();
    expect(screen.queryByText(/coming soon/i)).toBeNull();
  });

  it('no staff redirects to login', async () => {
    renderConsole('/console/queue');
    expect(await screen.findByText(/Dara Reviewer/)).toBeTruthy();
    expect(screen.queryByText('Review queue')).toBeNull();
  });
});

describe('api layer', () => {
  it('requests carry X-Staff-Id', async () => {
    const fetchMock = vi.fn(async () => new Response('[]', { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    const api = createConsoleApi(() => 'rev1');
    await api.queue('WATCHLIST_HIT');
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('/api/console/queue?rule=WATCHLIST_HIT');
    expect(new Headers(init.headers).get('X-Staff-Id')).toBe('rev1');
  });

  it('staff() is unauthenticated and errors become ConsoleApiError', async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ error: 'nope' }), { status: 409 }));
    vi.stubGlobal('fetch', fetchMock);
    const api = createConsoleApi(() => 'rev1');
    await api.staff().catch(() => undefined);
    expect(new Headers((fetchMock.mock.calls[0] as unknown as [string, RequestInit])[1].headers).has('X-Staff-Id')).toBe(false);
    const err = await api.decide('a1', { outcome: 'APPROVE', reasonCode: 'OTHER', note: 'x' }).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ConsoleApiError);
    expect((err as ConsoleApiError).status).toBe(409);
    expect((err as ConsoleApiError).body.error).toBe('nope');
  });

  it('decide accepts 204 and image returns a blob', async () => {
    vi.stubGlobal('fetch', vi.fn(async (url: string) => (url.includes('/images/')
      ? new Response('xyz', { status: 200, headers: { 'Content-Type': 'image/jpeg' } })
      : new Response(null, { status: 204 }))));
    const api = createConsoleApi(() => 'rev1');
    await expect(api.decide('a1', { outcome: 'REJECT', reasonCode: 'FRAUD_SUSPECTED' })).resolves.toBeUndefined();
    const blob = await api.image('/api/console/images/i1');
    expect(blob.size).toBe(3);
  });
});

describe('staff session', () => {
  it('round-trips and rejects malformed data', () => {
    saveStaff(REVIEWER);
    expect(loadStaff()).toEqual(REVIEWER);
    sessionStorage.setItem('ntupeak.staff', '{"id":1}');
    expect(loadStaff()).toBeNull();
  });
});

describe('layout', () => {
  it('layout shows chain verified badge', async () => {
    saveStaff(ADMIN);
    renderConsole('/console/queue');
    expect(await screen.findByText('Audit chain verified ✓ (412 events)')).toBeTruthy();
  });

  it('layout shows chain broken badge', async () => {
    saveStaff(ADMIN);
    renderConsole('/console/queue', createMockConsoleApi({ verifyChain: async () => ({ ok: false, brokenAtId: 17 }) }));
    expect(await screen.findByText('Audit chain broken at event #17')).toBeTruthy();
  });

  it('a 401 clears the stale session and shows the login picker', async () => {
    saveStaff(REVIEWER);
    renderConsole('/console/queue', createMockConsoleApi({
      verifyChain: async () => { throw new ConsoleApiError(401, { error: 'staff sign-in required' }); },
    }));
    expect(await screen.findByText(/Sophea Reviewer/)).toBeTruthy();
    expect(loadStaff()).toBeNull();
  });

  it('reviewer nav hides scanner settings', async () => {
    saveStaff(REVIEWER);
    renderConsole('/console/queue');
    expect(await screen.findByText('Scan diagnostics')).toBeTruthy();
    expect(screen.queryByText('Scanner settings')).toBeNull();
    expect(screen.queryByText('Rules')).toBeNull();
  });

  it('admin nav shows scanner settings and logout clears session', async () => {
    saveStaff(ADMIN);
    renderConsole('/console/queue');
    expect(await screen.findByText('Scanner settings')).toBeTruthy();
    fireEvent.click(screen.getByText('Sign out'));
    expect(loadStaff()).toBeNull();
    expect(await screen.findByText(/Sophea Reviewer/)).toBeTruthy();
  });

  it('reviewer sees admins only on an admin route', async () => {
    saveStaff(REVIEWER);
    renderConsole('/console/scanner');
    expect(await screen.findByText('Admins only')).toBeTruthy();
  });
});

describe('labels', () => {
  it('every RuleId and AuditEventType has a label', () => {
    for (const id of ALL_RULE_IDS) {
      expect(RULE_LABELS[id].title).toBeTruthy();
      expect(RULE_LABELS[id].explain).toBeTruthy();
    }
    for (const t of ALL_EVENT_TYPES) expect(EVENT_LABELS[t]).toBeTruthy();
    for (const r of [...APPROVE_REASONS, ...REJECT_REASONS]) expect(REASON_LABELS[r]).toBeTruthy();
    for (const m of ['AUTO', 'MANUAL', 'UPLOAD'] as const) expect(CAPTURE_MODE_LABELS[m]).toBeTruthy();
  });

  it('every TimeoutReason has a label', () => {
    for (const r of ALL_TIMEOUT_REASONS) expect(TIMEOUT_REASON_LABELS[r]).toBeTruthy();
    expect(TIMEOUT_REASON_LABELS.GLARE).toBe('Glare');
    expect(TIMEOUT_REASON_LABELS.UNSTEADY).toBe('Never steady');
  });
});
