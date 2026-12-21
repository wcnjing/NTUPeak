import type { ReactElement } from 'react';
import { BiLabel } from '../../ui/Button.tsx';
import { useLocation, useNavigate } from 'react-router';
import type { MessageKey } from '../../i18n/t.ts';
import { t } from '../../i18n/t.ts';
import { Bi } from '../../ui/Bi.tsx';
import { useLang } from '../../i18n/lang.ts';
import { IconBank, IconCheck, IconFace, IconId, IconPhone, IconSpeaker, IconSpeakerOff } from '../../ui/icons.tsx';
import { useVoiceSetting } from '../../ui/useVoiceCoach.ts';
import type { WelcomeState } from '../ApiContext.tsx';
import { StepLayout } from '../StepLayout.tsx';
import { pathOf } from '../steps.ts';

const NEEDS: { icon: () => ReactElement; k: MessageKey }[] = [
  { icon: IconPhone, k: 'welcome.step1' },
  { icon: IconId, k: 'welcome.step2' },
  { icon: IconFace, k: 'welcome.step3' },
];

/**
 * Figma screen 1: bank badge, "Open an account", the three things you need, then the two choices that shape
 * the rest of the journey (language, and the voice guide, on by default), and Start. The choices sit here
 * rather than on a screen of their own, so the journey gets no extra step.
 */
export function Welcome() {
  const navigate = useNavigate();
  const [lang, setLang] = useLang();
  const [voiceOn, toggleVoice] = useVoiceSetting();
  // Set when a stale application session sent the customer back here (ApiProvider).
  const notice = (useLocation().state as WelcomeState | null)?.notice ?? null;
  return (
    <StepLayout
      step="welcome" badge={<IconBank />} back={false} title="welcome.title"
      primary={{ label: <BiLabel k="welcome.start" />, onClick: () => navigate(pathOf('phone')) }}
    >
      {notice && <p className="sub" role="status">{t(notice)}</p>}
      <ul className="needs">
        {NEEDS.map(({ icon: Icon, k }) => (
          <li key={k}><span className="itile"><Icon /></span><Bi k={k} /><span className="tick"><IconCheck /></span></li>
        ))}
      </ul>
      <div className="prefs">
        <div className="seg" role="radiogroup" aria-label={t('lang.choose')}>
          <button type="button" role="radio" aria-checked={lang === 'km'} lang="km" onClick={() => setLang('km')}>ខ្មែរ</button>
          <button type="button" role="radio" aria-checked={lang === 'en'} onClick={() => setLang('en')}>English</button>
        </div>
        <button type="button" role="switch" aria-checked={voiceOn} aria-label={t('voice.toggle')} className="vsw" onClick={toggleVoice}>
          <span className="itile">{voiceOn ? <IconSpeaker /> : <IconSpeakerOff />}</span>
          <Bi k="voice.toggle" />
          <span className="knob" aria-hidden="true"><i /></span>
        </button>
      </div>
    </StepLayout>
  );
}
