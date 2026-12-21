import { useLang } from '../i18n/lang.ts';
import { t } from '../i18n/t.ts';
import { useState } from 'react';
import { createPortal } from 'react-dom';
import { HelpSheet } from './HelpSheet.tsx';
import { IconBack, IconCheck, IconSpeaker, IconSpeakerOff } from './icons.tsx';
import { useSpeak } from './useSpeak.ts';

/**
 * Figma top bar: back circle, 4 progress dots (done = green tick, current = blue), read-aloud and the
 * "ខ្មែរ · EN" toggle. `dark` is for the camera screens. With `voice`, the speaker button switches the
 * live voice guide on and off instead of reading the title once. The green "Need help?" (on every screen) opens "Talk to our staff".
 */
export function TopBar({ progress, onBack, readAloud, dark, voice }: {
  progress: 1 | 2 | 3 | 4;
  onBack?: () => void;
  readAloud?: { km?: string; en: string };
  dark?: boolean;
  voice?: { on: boolean; onToggle: () => void };
}) {
  const [lang, setLang] = useLang();
  const { available, speak } = useSpeak();
  const [helpOpen, setHelpOpen] = useState(false);
  const say = () => {
    if (readAloud) speak(readAloud, lang);
  };
  return (
    <header className={dark ? 'topbar dark' : 'topbar'}>
      {onBack
        ? <button type="button" className="circ" aria-label={t('common.back')} onClick={onBack}><IconBack /></button>
        : <span className="circ-spacer" />}
      <ol className="dots" aria-label={t('nav.progress', { n: progress, of: 4 })}>
        {[1, 2, 3, 4].map((i) => (
          <li key={i} aria-hidden="true" className={i < progress ? 'done' : i === progress ? 'cur' : undefined}>
            {i < progress ? <IconCheck /> : i}
          </li>
        ))}
      </ol>
      <div className="tb-right">
        <button
          type="button" className="lang" aria-label={t('lang.toggle')} aria-pressed={lang === 'km'}
          onClick={() => setLang(lang === 'km' ? 'en' : 'km')}
        >
          <span className={lang === 'km' ? 'on' : undefined} lang="km">ខ្មែរ</span>
          <span className={lang === 'en' ? 'on' : undefined}>EN</span>
        </button>
        {available && voice && (
          <button type="button" className="circ" aria-label={t('voice.toggle')} aria-pressed={voice.on} onClick={voice.onToggle}>
            {voice.on ? <IconSpeaker /> : <IconSpeakerOff />}
          </button>
        )}
        {available && !voice && readAloud && (
          <button type="button" className="circ" aria-label={t('nav.listen')} onClick={say}><IconSpeaker /></button>
        )}
        <button type="button" className="help-pill" onClick={() => setHelpOpen(true)}>{t('help.need')}</button>
      </div>
      {/* Portalled: the sticky header is its own stacking context, so the sheet must not live inside it. */}
      {helpOpen && createPortal(<HelpSheet onClose={() => setHelpOpen(false)} />, document.body)}
    </header>
  );
}
