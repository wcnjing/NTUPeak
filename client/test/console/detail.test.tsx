import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import type { ApplicationDetail, AuditEvent, ReadField, ScanSessionView } from '@ntupeak/shared';
import type { ConsoleApi } from '../../src/console/consoleApi.ts';
import { createMockConsoleApi, MOCK_DETAIL, MOCK_STAFF } from '../../src/console/mockConsoleApi.ts';
import { saveStaff } from '../../src/console/staffSession.ts';
import { ConsoleRoutes } from '../../src/console/ConsoleRoutes.tsx';
import { ConsoleProvider } from '../../src/console/ConsoleContext.tsx';

const orig = { create: URL.createObjectURL, revoke: URL.revokeObjectURL };
const revoke = vi.fn();
beforeEach(() => {
  saveStaff(MOCK_STAFF[0]!);
  URL.createObjectURL = vi.fn(() => 'blob:x');
  URL.revokeObjectURL = revoke;
});
afterEach(() => { cleanup(); sessionStorage.clear(); URL.createObjectURL = orig.create; URL.revokeObjectURL = orig.revoke; revoke.mockClear(); });

function renderDetail(api: ConsoleApi) {
  render(
    <MemoryRouter initialEntries={['/console/applications/app-1']}>
      <ConsoleProvider api={api}>
        <Routes><Route path="/console/*" element={<ConsoleRoutes />} /></Routes>
      </ConsoleProvider>
    </MemoryRouter>,
  );
}

const f = (value: string | null, confidence = 0.95, source: 'MRZ' | 'VIZ' = 'MRZ', checkDigitValid: boolean | null = null): ReadField =>
  ({ value, confidence, checkDigitValid, source });
const detail = (over: Partial<ApplicationDetail>): ApplicationDetail => ({ ...MOCK_DETAIL, ...over });
const session = (id: number, over: Partial<ScanSessionView>): ScanSessionView => ({
  id, side: 'front', action: 'TIMEOUT', captureMode: null, durationMs: 25000, detectedAfterMs: 1000, framesAnalysed: 50,
  checkFailCounts: { NOT_IN_FRAME: 0, TOO_DARK: 0, TOO_BRIGHT: 0, GLARE: 0, BLUR: 0 }, timeoutReason: 'GLARE', sessionNo: id,
  cameraResolution: null, forcedFault: null, configVersion: 1, deviceClass: 'Android · Chrome', createdAt: `2026-12-07T09:2${id}:00.000Z`, ...over,
});

describe('application detail', () => {
  it('shows fired rules with explanations', async () => {
    renderDetail(createMockConsoleApi({
      detail: async () => detail({
        decision: {
          outcome: 'REVIEW', configVersion: 1, firedRules: [
            { ruleId: 'WATCHLIST_HIT', outcome: 'REVIEW', reason: 'x', inputs: { similarity: 0.93 } },
            { ruleId: 'LOW_OCR_CONFIDENCE', outcome: 'REVIEW', reason: 'x', inputs: { fields: 'fullName', threshold: 0.8, 'fullName.confidence': 0.62 } },
          ],
        },
        faceScore: 0.82,
      }),
    }));
    expect(await screen.findByText('Possible watchlist match')).toBeTruthy();
    expect(screen.getByText(/Fuzzy matches can be false positives/)).toBeTruthy();
    expect(screen.getByText(/similarity 0\.93/)).toBeTruthy();
    expect(screen.getByText('Low reading confidence')).toBeTruthy();
    expect(screen.getByText(/fullName confidence 0\.62 < 0\.80/)).toBeTruthy();
    expect(screen.getByText(/0\.82/)).toBeTruthy(); // face score
    expect(screen.getByTestId('decision-slot')).toBeTruthy();
  });

  it('shows printed and MRZ names side by side for name mismatch', async () => {
    renderDetail(createMockConsoleApi({
      detail: async () => detail({
        merged: { ...MOCK_DETAIL.merged, fullName: f('SOK DARA'), printedName: f('SOK DARO', 0.9, 'VIZ') },
        decision: { outcome: 'REVIEW', configVersion: 1, firedRules: [{ ruleId: 'NAME_MISMATCH', outcome: 'REVIEW', reason: 'x', inputs: { similarity: 0.875, threshold: 0.9 } }] },
      }),
    }));
    const box = await screen.findByTestId('name-compare');
    expect(within(box).getByText('SOK DARO')).toBeTruthy();
    expect(within(box).getByText('SOK DARA')).toBeTruthy();
    expect(within(box).getByText('Printed name')).toBeTruthy();
    expect(within(box).getByText('MRZ name')).toBeTruthy();
  });

  it('does not show the name comparison without NAME_MISMATCH', async () => {
    renderDetail(createMockConsoleApi());
    await screen.findByText('Why flagged');
    expect(screen.queryByTestId('name-compare')).toBeNull();
  });

  it('renders null fields and handed-off attempts', async () => {
    const image = vi.fn(async (url: string) => { if (url === '/img/2') throw new Error('gone'); return new Blob(['x']); });
    renderDetail(createMockConsoleApi({
      image,
      detail: async () => detail({
        ocrUnreadable: true, handedOffSides: ['back'], details: null, faceScore: null,
        merged: { fullName: f(null, 0), dateOfBirth: f('1999-03-14', 0.9, 'MRZ', false) },
        attempts: [
          { id: 'a1', side: 'back', attemptNo: 1, imageUrl: '/img/1', createdAt: '2026-12-07T09:21:00.000Z', quality: { luminance: 120, glareRatio: 0.12, blurVariance: 80, cardInFrame: true }, fields: { fullName: f(null, 0) } },
          { id: 'a2', side: 'back', attemptNo: 2, imageUrl: '/img/2', createdAt: '2026-12-07T09:22:00.000Z', quality: { luminance: 90, glareRatio: 0.3, blurVariance: 20, cardInFrame: false }, fields: {} },
        ],
      }),
    }));
    expect(await screen.findByText('Handed off')).toBeTruthy();
    expect(screen.getByText('Attempt 1')).toBeTruthy();
    expect(screen.getByText('Attempt 2')).toBeTruthy();
    expect(await screen.findByText('Image unavailable')).toBeTruthy();
    expect(await screen.findByAltText('Back attempt 1')).toBeTruthy();
    expect(screen.getAllByText('—').length).toBeGreaterThan(3);
    expect(screen.getByLabelText('Check digit invalid')).toBeTruthy();
    expect(image).toHaveBeenCalledWith('/img/1');
  });

  it('zooms an image on click and revokes object urls on unmount', async () => {
    renderDetail(createMockConsoleApi({
      detail: async () => detail({ selfieImageUrl: '/img/self', faceScore: 0.9 }),
    }));
    const img = await screen.findByAltText('Selfie');
    fireEvent.click(img);
    expect(screen.getByRole('dialog')).toBeTruthy();
    fireEvent.click(screen.getByRole('dialog'));
    expect(screen.queryByRole('dialog')).toBeNull();
    cleanup();
    expect(revoke).toHaveBeenCalledWith('blob:x');
  });

  it('timeline lists events in order with actor', async () => {
    const ev = (id: number, ts: string, actor: string, type: AuditEvent['type'], payload: Record<string, unknown> = {}): AuditEvent =>
      ({ id, ts, actor, applicationId: 'app-1', type, payload, prevHash: 'p', hash: `abcdef012345${id}` });
    renderDetail(createMockConsoleApi({
      audit: async () => [
        ev(3, '2026-12-07T09:30:00.000Z', 'system', 'SUBMITTED'),
        ev(1, '2026-12-07T09:20:00.000Z', 'customer', 'APPLICATION_CREATED'),
        ev(2, '2026-12-07T09:25:00.000Z', 'rev1', 'APPLICATION_VIEWED', { side: 'front', n: 2 }),
      ],
    }));
    await screen.findByText('Application submitted');
    const items = screen.getAllByTestId('audit-event');
    expect(items.map((i) => within(i).getByTestId('audit-label').textContent)).toEqual(['Application started', 'Opened by staff', 'Application submitted']);
    expect(within(items[1]!).getByText('rev1')).toBeTruthy();
    expect(within(items[1]!).getByText(/side: front, n: 2/)).toBeTruthy();
    expect(within(items[1]!).getByText('abcdef01')).toBeTruthy();
  });

  it('scan sessions summarised per side with timeout reasons', async () => {
    renderDetail(createMockConsoleApi({
      detail: async () => detail({
        scanSessions: [
          session(1, { timeoutReason: 'GLARE' }),
          session(2, { timeoutReason: 'GLARE' }),
          session(3, { action: 'SUCCESS', captureMode: 'MANUAL', timeoutReason: null, durationMs: 11000, forcedFault: 'GLARE' }),
          session(4, { side: 'back', action: 'SUCCESS', captureMode: 'AUTO', timeoutReason: null, durationMs: 8000 }),
        ],
      }),
    }));
    expect(await screen.findByText('Front: 2 timeouts (glare, glare) → manual photo after 61 s')).toBeTruthy();
    expect(screen.getByText('Back: captured automatically after 8 s')).toBeTruthy();
    const front = screen.getByTestId('sessions-front');
    expect(within(front).getAllByRole('listitem')).toHaveLength(3);
    expect(within(front).getAllByText('Timeout')).toHaveLength(2);
    expect(within(front).getByText('Success')).toBeTruthy();
    expect(within(front).getByText('demo')).toBeTruthy();
    expect(within(front).getByText('Manual')).toBeTruthy();
  });

  it('shows retry when the detail fails to load', async () => {
    let fail = true;
    const detailFn = vi.fn(async () => { if (fail) throw new Error('x'); return MOCK_DETAIL; });
    renderDetail(createMockConsoleApi({ detail: detailFn }));
    const retry = await screen.findByText('Retry');
    fail = false;
    fireEvent.click(retry);
    await waitFor(() => expect(screen.getByText('Why flagged')).toBeTruthy());
  });
});
