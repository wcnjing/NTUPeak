import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { createMockApi } from '../src/api/mock.ts';
import { saveSession } from '../src/api/session.ts';
import { ApiProvider } from '../src/apply/ApiContext.tsx';
import { ApplyRoutes } from '../src/apply/ApplyRoutes.tsx';
import { t } from '../src/i18n/t.ts';
import { useCamera } from '../src/scan/useCamera.ts';
import { useSelfieTooDark } from '../src/scan/useSelfieLight.ts';

vi.mock('../src/scan/useCamera.ts', () => ({ useCamera: vi.fn() }));
vi.mock('../src/scan/useSelfieLight.ts', () => ({ useSelfieTooDark: vi.fn(() => false) }));

let spoken: string[];
beforeEach(() => {
  spoken = [];
  sessionStorage.setItem('ntupeak.lang', 'en');
  saveSession({ id: 'a', token: 't', reference: 'R', step: 'selfie', docType: 'ID_CARD' });
  vi.mocked(useCamera).mockReturnValue({
    videoRef: { current: null }, state: 'ready', resolution: '1280x720', grabFrame: vi.fn(() => null), capture: vi.fn(),
  });
  vi.stubGlobal('SpeechSynthesisUtterance', class { lang = ''; voice: unknown = null; constructor(public text: string) {} });
  vi.stubGlobal('speechSynthesis', { getVoices: () => [], cancel: vi.fn(), speak: (u: { text: string }) => spoken.push(u.text) });
});
afterEach(() => { cleanup(); sessionStorage.clear(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

const renderSelfie = () => render(
  <MemoryRouter initialEntries={['/apply/selfie']}>
    <ApiProvider api={createMockApi()}><Routes><Route path="/apply/*" element={<ApplyRoutes />} /></Routes></ApiProvider>
  </MemoryRouter>,
);

describe('selfie voice guide', () => {
  it('says the too-dark hint with the light tip, once', async () => {
    vi.mocked(useSelfieTooDark).mockReturnValue(true);
    const view = renderSelfie();
    await act(async () => {});
    view.rerender(
      <MemoryRouter initialEntries={['/apply/selfie']}>
        <ApiProvider api={createMockApi()}><Routes><Route path="/apply/*" element={<ApplyRoutes />} /></Routes></ApiProvider>
      </MemoryRouter>,
    );
    expect(spoken).toEqual([`${t('coach.tooDark')}. ${t('selfie.tryLight')}`]);
  });

  it('stays quiet when muted', async () => {
    vi.mocked(useSelfieTooDark).mockReturnValue(false);
    renderSelfie();
    fireEvent.click(screen.getByRole('button', { name: t('voice.toggle') }));
    vi.mocked(useSelfieTooDark).mockReturnValue(true);
    fireEvent.click(screen.getByRole('button', { name: new RegExp(t('selfie.light')) }));
    await act(async () => {});
    expect(spoken).toEqual([]);
  });
});
