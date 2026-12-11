import type { ReactElement } from 'react';
import { BiLabel } from '../../ui/Button.tsx';
import { useLocation, useNavigate } from 'react-router';
import type { MessageKey } from '../../i18n/t.ts';
import { t } from '../../i18n/t.ts';
import { Bi } from '../../ui/Bi.tsx';
import { IconBank, IconCheck, IconFace, IconId, IconPhone } from '../../ui/icons.tsx';
import type { WelcomeState } from '../ApiContext.tsx';
import { StepLayout } from '../StepLayout.tsx';
import { pathOf } from '../steps.ts';

const NEEDS: { icon: () => ReactElement; k: MessageKey }[] = [
  { icon: IconPhone, k: 'welcome.step1' },
  { icon: IconId, k: 'welcome.step2' },
  { icon: IconFace, k: 'welcome.step3' },
];

/** Figma screen 1: bank badge, "Open an account", the three things you need, Start. */
export function Welcome() {
  const navigate = useNavigate();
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
    </StepLayout>
  );
}
