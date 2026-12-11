import type { Lang } from '../i18n/lang.ts';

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
    const khmer = lang === 'km' && text.km ? synth.getVoices().find((v) => v.lang.toLowerCase().startsWith('km')) : undefined;
    const u = new SpeechSynthesisUtterance(khmer ? text.km! : text.en);
    u.lang = khmer ? khmer.lang : 'en-US';
    if (khmer) u.voice = khmer;
    synth.cancel();
    synth.speak(u);
  };
  return { available, speak };
}
