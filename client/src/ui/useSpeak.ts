import type { Lang } from '../i18n/lang.ts';

/** Plain, standard voices, best first: Mac/iPhone, Chrome, Windows, Android. */
const PREFERRED = ['Samantha', 'Google US English', 'Microsoft Aria', 'Microsoft Zira', 'Microsoft Jenny', 'English United States', 'Daniel', 'Karen'];
/** macOS joke voices; the browser picks one of these (Albert) when you only ask for "en-US". */
const NOVELTY = /^(Albert|Bad News|Bahh|Bells|Boing|Bubbles|Cellos|Good News|Jester|Organ|Superstar|Trinoids|Whisper|Wobble|Zarvox)\b/;

/** A plain English voice: a known standard one, else the device default if English, else any non-novelty English voice. */
export function pickEnglishVoice(voices: readonly SpeechSynthesisVoice[]): SpeechSynthesisVoice | undefined {
  const english = voices.filter((v) => v.lang.toLowerCase().startsWith('en') && !NOVELTY.test(v.name));
  for (const name of PREFERRED) {
    const hit = english.find((v) => v.name.startsWith(name));
    if (hit) return hit;
  }
  return english.find((v) => v.default) ?? english[0];
}

/**
 * Read-aloud through the browser's speech engine. In Khmer mode it reads the Khmer line with a Khmer voice
 * when the phone has one; otherwise (most phones, or before Chrome has loaded its voice list) it reads the
 * English line with an English voice, so the button never goes silent.
 */
export function useSpeak(): { available: boolean; speak: (text: { km?: string; en: string }, lang: Lang) => void } {
  const synth = typeof window !== 'undefined' ? window.speechSynthesis : undefined;
  const available = !!synth && typeof SpeechSynthesisUtterance !== 'undefined';
  const speak = (text: { km?: string; en: string }, lang: Lang) => {
    if (!available || !synth) return;
    const voices = synth.getVoices();
    const khmer = lang === 'km' && text.km ? voices.find((v) => v.lang.toLowerCase().startsWith('km')) : undefined;
    const voice = khmer ?? pickEnglishVoice(voices);
    const u = new SpeechSynthesisUtterance(khmer ? text.km! : text.en);
    u.lang = voice?.lang ?? 'en-US';
    if (voice) u.voice = voice;
    synth.cancel();
    synth.speak(u);
  };
  return { available, speak };
}
