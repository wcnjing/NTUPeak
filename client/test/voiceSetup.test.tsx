import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, renderHook, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { createMockApi } from '../src/api/mock.ts';
import { ApiProvider } from '../src/apply/ApiContext.tsx';
import { ApplyRoutes } from '../src/apply/ApplyRoutes.tsx';
import { getLang } from '../src/i18n/lang.ts';
import { t } from '../src/i18n/t.ts';
import { TimeoutSheet } from '../src/scan/TimeoutSheet.tsx';
import { useVoiceOffer } from '../src/ui/useVoiceCoach.ts';

let spoken: string[];
beforeEach(() => {
  spoken = [];
  sessionStorage.setItem('ntupeak.lang', 'en');
  vi.stubGlobal('SpeechSynthesisUtterance', class { lang = ''; voice: unknown = null; constructor(public text: string) {} });
  vi.stubGlobal('speechSynthesis', { getVoices: () => [], cancel: vi.fn(), speak: (u: { text: string }) => spoken.push(u.text) });
});
afterEach(() => { cleanup(); sessionStorage.clear(); vi.unstubAllGlobals(); });

const renderAt = (path: string) => render(
  <MemoryRouter initialEntries={[path]}>
    <ApiProvider api={createMockApi()}><Routes><Route path="/apply/*" element={<ApplyRoutes />} /></Routes></ApiProvider>
  </MemoryRouter>,
);

describe('welcome: language and voice choice', () => {
  it('voice guide switch is on by default and can be turned off', () => {
    renderAt('/apply/welcome');
    const sw = screen.getByRole('switch', { name: t('voice.toggle') });
    expect(sw.getAttribute('aria-checked')).toBe('true');
    fireEvent.click(sw);
    expect(sw.getAttribute('aria-checked')).toBe('false');
    expect(sessionStorage.getItem('ntupeak.voice')).toBe('off');
  });

  it('language buttons set the language', () => {
    renderAt('/apply/welcome');
    fireEvent.click(screen.getByRole('radio', { name: 'ខ្មែរ' }));
    expect(getLang()).toBe('km');
    fireEvent.click(screen.getByRole('radio', { name: 'English' }));
    expect(getLang()).toBe('en');
  });

  it('welcome itself stays quiet', () => {
    renderAt('/apply/welcome');
    expect(spoken).toEqual([]);
  });
});

describe('phone step speaks when the guide is on', () => {
  it('says the number instruction, then the code instruction after sending', async () => {
    renderAt('/apply/phone');
    await act(async () => {});
    expect(spoken).toEqual([t('voice.phone.number')]);
    fireEvent.change(screen.getByLabelText(t('phone.label')), { target: { value: '12345678' } });
    fireEvent.click(screen.getByRole('button', { name: t('phone.send') }));
    await act(async () => {});
    expect(spoken).toEqual([t('voice.phone.number'), t('voice.phone.code')]);
  });

  it('stays quiet when the guide is off', async () => {
    sessionStorage.setItem('ntupeak.voice', 'off');
    renderAt('/apply/phone');
    await act(async () => {});
    expect(spoken).toEqual([]);
  });

  it('has the voice on/off button in the top bar', () => {
    renderAt('/apply/phone');
    expect(screen.getByRole('button', { name: t('voice.toggle') })).toBeTruthy();
  });
});

describe('help offer when stuck with the guide off', () => {
  it('offers voice once per session, only while active', () => {
    const { rerender } = renderHook(({ a }) => useVoiceOffer(a), { initialProps: { a: false } });
    expect(spoken).toEqual([]);
    rerender({ a: true });
    expect(spoken).toEqual([t('voice.offer')]);
    rerender({ a: false });
    rerender({ a: true });
    expect(spoken).toEqual([t('voice.offer')]);
  });

  it('time-out sheet shows a turn-on button when given one', () => {
    const onVoiceOn = vi.fn();
    render(<TimeoutSheet reason="GLARE" onRetry={vi.fn()} manualAvailable={false} onManual={vi.fn()} onVoiceOn={onVoiceOn} />);
    fireEvent.click(screen.getByRole('button', { name: t('voice.turnOn') }));
    expect(onVoiceOn).toHaveBeenCalled();
  });
});
