import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, renderHook } from '@testing-library/react';
import { km } from '../src/i18n/km.ts';
import { getLang, setLang } from '../src/i18n/lang.ts';
import { t } from '../src/i18n/t.ts';
import { Bi } from '../src/ui/Bi.tsx';
import { useSpeak } from '../src/ui/useSpeak.ts';

afterEach(() => { cleanup(); sessionStorage.clear(); vi.unstubAllGlobals(); });

describe('bilingual copy', () => {
  it('defaults to Khmer above English with nothing saved', () => {
    sessionStorage.clear();
    expect(getLang()).toBe('km');
  });

  it('Bi shows Khmer above English when lang is km', () => {
    act(() => setLang('km'));
    const { container } = render(<Bi k="welcome.title" />);
    const text = container.textContent ?? '';
    expect(text).toContain(km['welcome.title']!);
    expect(text).toContain(t('welcome.title'));
    expect(text.indexOf(km['welcome.title']!)).toBeLessThan(text.indexOf(t('welcome.title')));
  });

  it('Bi shows English only after setLang("en")', () => {
    act(() => setLang('en'));
    const { container } = render(<Bi k="welcome.title" />);
    expect(container.textContent).toBe(t('welcome.title'));
  });

  it('Bi with no Khmer entry shows English once and no empty .km', () => {
    act(() => setLang('km'));
    expect(km['error.generic']).toBeUndefined();
    const { container } = render(<Bi k="error.generic" />);
    expect(container.textContent).toBe(t('error.generic'));
    expect(container.querySelector('.km')).toBeNull();
  });
});

describe('read aloud', () => {
  it('reports unavailable without speechSynthesis', () => {
    vi.stubGlobal('speechSynthesis', undefined);
    const { result } = renderHook(() => useSpeak());
    expect(result.current.available).toBe(false);
  });

  it('picks a Khmer voice when present, otherwise English', () => {
    const spoken: { lang: string }[] = [];
    let voices: { lang: string }[] = [{ lang: 'km-KH' }];
    vi.stubGlobal('SpeechSynthesisUtterance', class { lang = ''; voice: unknown = null; constructor(public text: string) {} });
    vi.stubGlobal('speechSynthesis', { getVoices: () => voices, cancel: () => {}, speak: (u: { lang: string }) => spoken.push(u) });
    const { result } = renderHook(() => useSpeak());
    expect(result.current.available).toBe(true);
    result.current.speak({ km: 'សួស្តី', en: 'hello' }, 'km');
    expect(spoken[0]!.lang).toBe('km-KH');
    voices = [];
    result.current.speak({ km: 'សួស្តី', en: 'hello' }, 'km');
    expect(spoken[1]!.lang).toBe('en-US');
    expect((spoken[1] as unknown as { text: string }).text).toBe('hello');
  });
});
