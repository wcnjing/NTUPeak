import { useEffect, useRef, useSyncExternalStore } from 'react';
import { km } from '../i18n/km.ts';
import { useLang } from '../i18n/lang.ts';
import { t } from '../i18n/t.ts';
import { createVoiceCoach } from '../scan/voiceCoach.ts';
import { useSpeak } from './useSpeak.ts';

/** A line the voice guide can say: `id` decides "is this a new line?", the text is what is spoken. */
export interface VoiceLine { id: string; en: string; km?: string }

const KEY = 'ntupeak.voice';
const listeners = new Set<() => void>();
const getOn = () => { try { return sessionStorage.getItem(KEY) !== 'off'; } catch { return true; } };
const subscribe = (fn: () => void) => { listeners.add(fn); return () => { listeners.delete(fn); }; };

/** Switch the voice guide on or off for the rest of the session. */
export function setVoice(on: boolean): void {
  try { sessionStorage.setItem(KEY, on ? 'on' : 'off'); } catch { /* storage blocked */ }
  if (!on) window.speechSynthesis?.cancel();
  listeners.forEach((fn) => fn());
}

/**
 * Voice guide on/off. Chosen on the welcome screen (on by default) and switchable from the top bar of the
 * hard steps (phone, scan, selfie); the choice lasts for the session.
 */
export function useVoiceSetting(): [boolean, () => void] {
  const on = useSyncExternalStore(subscribe, getOn, getOn);
  return [on, () => setVoice(!on)];
}

const OFFERED = 'ntupeak.voiceOffered';

/**
 * With the guide off, says "Need help? Turn on the voice guide." once per session when `active` turns true
 * (the customer is stuck, e.g. a scan timed out). It never speaks again after that.
 */
export function useVoiceOffer(active: boolean): void {
  const [lang] = useLang();
  const { speak } = useSpeak();
  useEffect(() => {
    if (!active) return;
    try { if (sessionStorage.getItem(OFFERED)) return; sessionStorage.setItem(OFFERED, '1'); } catch { return; }
    speak({ en: t('voice.offer'), km: km['voice.offer'] }, lang);
    // only the moment it becomes active matters
  }, [active]);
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
