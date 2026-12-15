import { useEffect, useRef, useSyncExternalStore } from 'react';
import { useLang } from '../i18n/lang.ts';
import { createVoiceCoach } from '../scan/voiceCoach.ts';
import { useSpeak } from './useSpeak.ts';

/** A line the voice guide can say: `id` decides "is this a new line?", the text is what is spoken. */
export interface VoiceLine { id: string; en: string; km?: string }

const KEY = 'ntupeak.voice';
const listeners = new Set<() => void>();
const getOn = () => { try { return sessionStorage.getItem(KEY) !== 'off'; } catch { return true; } };
const subscribe = (fn: () => void) => { listeners.add(fn); return () => { listeners.delete(fn); }; };

/** Voice guide on/off for the camera screens. On by default; the choice lasts for the session. */
export function useVoiceSetting(): [boolean, () => void] {
  const on = useSyncExternalStore(subscribe, getOn, getOn);
  const toggle = () => {
    try { sessionStorage.setItem(KEY, on ? 'off' : 'on'); } catch { /* storage blocked */ }
    if (on) window.speechSynthesis?.cancel();
    listeners.forEach((fn) => fn());
  };
  return [on, toggle];
}

/**
 * Speaks `line` when it appears (see createVoiceCoach for the repeat rule), while the guide is on.
 * Uses the phone's own voice: Khmer if the phone has one in Khmer mode, otherwise English.
 */
export function useVoiceCoach(line: VoiceLine | null, on: boolean): void {
  const [lang] = useLang();
  const { speak } = useSpeak();
  const coach = useRef(createVoiceCoach());
  const latest = useRef(line);
  latest.current = line;
  useEffect(() => {
    if (!on) { coach.current.reset(); return; }
    const l = latest.current;
    const say = coach.current.next(l?.id ?? null, performance.now());
    if (say && l) speak({ en: l.en, km: l.km }, lang);
    // speak/lang are read fresh each run; only a new line or switching on should trigger speech
  }, [line?.id, on]);
}
