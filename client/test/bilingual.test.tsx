import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, renderHook } from '@testing-library/react';
import { km } from '../src/i18n/km.ts';
import { getLang, setLang } from '../src/i18n/lang.ts';
import { en } from '../src/i18n/en.ts';
import { t, tEn } from '../src/i18n/t.ts';
import { Bi } from '../src/ui/Bi.tsx';
import { pickEnglishVoice, useSpeak } from '../src/ui/useSpeak.ts';

afterEach(() => { cleanup(); sessionStorage.clear(); vi.unstubAllGlobals(); });

describe('bilingual copy', () => {
  it('defaults to Khmer with nothing saved', () => {
    sessionStorage.clear();
    expect(getLang()).toBe('km');
  });

  it('Bi shows Khmer only when lang is km, marked lang="km"', () => {
    act(() => setLang('km'));
    const { container } = render(<Bi k="welcome.title" />);
    expect(container.textContent).toBe(km['welcome.title']);
    expect(container.firstElementChild?.getAttribute('lang')).toBe('km');
  });

  it('Bi shows English only after setLang("en")', () => {
    act(() => setLang('en'));
    const { container } = render(<Bi k="welcome.title" />);
    expect(container.textContent).toBe(en['welcome.title']);
    expect(container.firstElementChild?.getAttribute('lang')).toBeNull();
  });

  it('t() follows the language and fills placeholders in Khmer; tEn() stays English', () => {
    act(() => setLang('km'));
    expect(t('scan.attempt', { n: 2 })).toBe(km['scan.attempt']!.replace('{n}', '2'));
    expect(tEn('scan.attempt', { n: 2 })).toBe('Attempt 2 of 3');
    act(() => setLang('en'));
    expect(t('scan.attempt', { n: 2 })).toBe('Attempt 2 of 3');
  });

  it('every customer string has Khmer (except the +855 prefix), with the same placeholders', () => {
    const keys = Object.keys(en) as (keyof typeof en)[];
    const missing = keys.filter((k) => k !== 'phone.prefix' && !km[k]);
    expect(missing).toEqual([]);
    const slots = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join();
    for (const k of keys) if (km[k]) expect(slots(km[k]!), k).toBe(slots(en[k]));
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

  it('uses a plain English voice, not the first US voice on the list', () => {
    const spoken: { voice: unknown }[] = [];
    const mac = [
      { name: 'Daniel', lang: 'en-GB', default: true },
      { name: 'Albert', lang: 'en-US', default: false },
      { name: 'Bad News', lang: 'en-US', default: false },
      { name: 'Samantha', lang: 'en-US', default: false },
    ];
    vi.stubGlobal('SpeechSynthesisUtterance', class { lang = ''; voice: unknown = null; constructor(public text: string) {} });
    vi.stubGlobal('speechSynthesis', { getVoices: () => mac, cancel: () => {}, speak: (u: { voice: unknown }) => spoken.push(u) });
    const { result } = renderHook(() => useSpeak());
    result.current.speak({ en: 'hello' }, 'en');
    expect((spoken[0]!.voice as { name: string }).name).toBe('Samantha');
  });
});

describe('pickEnglishVoice', () => {
  const v = (name: string, lang = 'en-US', isDefault = false) => ({ name, lang, default: isDefault }) as SpeechSynthesisVoice;

  it('prefers the standard voices by name', () => {
    expect(pickEnglishVoice([v('Albert'), v('Google US English')])?.name).toBe('Google US English');
    expect(pickEnglishVoice([v('Zarvox'), v('Microsoft Zira - English (United States)')])?.name).toContain('Zira');
  });

  it('never picks a macOS novelty voice', () => {
    const novelty = ['Albert', 'Bad News', 'Bahh', 'Bells', 'Boing', 'Bubbles', 'Cellos', 'Good News', 'Jester', 'Organ', 'Superstar', 'Trinoids', 'Whisper', 'Wobble', 'Zarvox'];
    expect(pickEnglishVoice(novelty.map((n) => v(n)))).toBeUndefined();
    expect(pickEnglishVoice([...novelty.map((n) => v(n)), v('Fred')])?.name).toBe('Fred');
  });

  it('falls back to the device default English voice, then any English one', () => {
    expect(pickEnglishVoice([v('Albert'), v('Some Voice', 'en-US', true)])?.name).toBe('Some Voice');
    expect(pickEnglishVoice([v('Thai', 'th-TH', true), v('Other', 'en-AU')])?.name).toBe('Other');
    expect(pickEnglishVoice([])).toBeUndefined();
  });
});
