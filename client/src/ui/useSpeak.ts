import type { Lang } from '../i18n/lang.ts';

/** Read-aloud through the browser's speech engine. Khmer voice when the phone has one, otherwise English. */
export function useSpeak(): { available: boolean; speak: (text: string, lang: Lang) => void } {
  const synth = typeof window !== 'undefined' ? window.speechSynthesis : undefined;
  const available = !!synth && typeof SpeechSynthesisUtterance !== 'undefined';
  const speak = (text: string, lang: Lang) => {
    if (!available || !synth) return;
    const khmer = lang === 'km' ? synth.getVoices().find((v) => v.lang.toLowerCase().startsWith('km')) : undefined;
    const u = new SpeechSynthesisUtterance(text);
    u.lang = khmer ? khmer.lang : 'en-US';
    if (khmer) u.voice = khmer;
    synth.cancel();
    synth.speak(u);
  };
  return { available, speak };
}
