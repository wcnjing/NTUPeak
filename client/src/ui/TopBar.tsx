import { useLang } from '../i18n/lang.ts';
import { t } from '../i18n/t.ts';
import { IconBack, IconCheck, IconSpeaker } from './icons.tsx';
import { useSpeak } from './useSpeak.ts';

/**
 * Figma top bar: back circle, 4 progress dots (done = green tick, current = blue), read-aloud and the
 * "ខ្មែរ · EN" toggle. `dark` is for the camera screens.
 */
export function TopBar({ progress, onBack, readAloud, dark }: {
  progress: 1 | 2 | 3 | 4;
  onBack?: () => void;
  readAloud?: { km?: string; en: string };
  dark?: boolean;
}) {
  const [lang, setLang] = useLang();
  const { available, speak } = useSpeak();
  const say = () => {
    if (!readAloud) return;
    if (lang === 'km' && readAloud.km) speak(readAloud.km, 'km');
    else speak(readAloud.en, 'en');
  };
  return (
    <header className={dark ? 'topbar dark' : 'topbar'}>
      {onBack
        ? <button type="button" className="circ" aria-label={t('common.back')} onClick={onBack}><IconBack /></button>
        : <span className="circ-spacer" />}
      <ol className="dots" aria-label={t('nav.progress', { n: progress, of: 4 })}>
        {[1, 2, 3, 4].map((i) => (
          <li key={i} className={i < progress ? 'done' : i === progress ? 'cur' : undefined}>
            {i < progress ? <IconCheck /> : i}
          </li>
        ))}
      </ol>
      <div className="tb-right">
        <button
          type="button" className="lang" aria-label={t('lang.label')} aria-pressed={lang === 'km'}
          onClick={() => setLang(lang === 'km' ? 'en' : 'km')}
        >
          <span className={lang === 'km' ? 'on' : undefined} lang="km">ខ្មែរ</span>
          <span className={lang === 'en' ? 'on' : undefined}>EN</span>
        </button>
        {available && readAloud && (
          <button type="button" className="circ" aria-label={t('nav.listen')} onClick={say}><IconSpeaker /></button>
        )}
      </div>
    </header>
  );
}
