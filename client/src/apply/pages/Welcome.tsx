import { useState } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { t } from '../../i18n/t.ts';
import { Footnote, GroupedList } from '../../ui/GroupedList.tsx';
import { IconClock, IconFace, IconId, IconPhone } from '../../ui/icons.tsx';
import { IconTile } from '../../ui/IconTile.tsx';
import { Row } from '../../ui/Row.tsx';
import { Segmented } from '../../ui/Segmented.tsx';
import type { WelcomeState } from '../ApiContext.tsx';
import { StepLayout } from '../StepLayout.tsx';
import { pathOf } from '../steps.ts';

type Lang = 'en' | 'km';

export function Welcome() {
  const navigate = useNavigate();
  // Khmer is a stretch goal: the choice is remembered on this screen but copy stays English until it lands.
  const [lang, setLang] = useState<Lang>('en');
  // Set when a stale application session sent the customer back here (ApiProvider).
  const notice = (useLocation().state as WelcomeState | null)?.notice ?? null;
  return (
    <StepLayout
      step="welcome" icon={null} back={false}
      title={t('welcome.title')} subtitle={t('welcome.subtitle')}
      primary={{ label: t('welcome.start'), onClick: () => navigate(pathOf('phone')) }}
    >
      {notice && <p className="sub" role="status">{t(notice)}</p>}
      <Segmented<Lang>
        label={t('lang.label')} value={lang} onChange={setLang}
        options={[{ value: 'en', label: t('lang.en') }, { value: 'km', label: t('lang.km') }]}
      />
      <GroupedList>
        <Row icon={<IconTile><IconPhone /></IconTile>} caption={t('welcome.stepN', { n: 1 })} title={t('welcome.step1')} />
        <Row icon={<IconTile><IconId /></IconTile>} caption={t('welcome.stepN', { n: 2 })} title={t('welcome.step2')} />
        <Row icon={<IconTile><IconFace /></IconTile>} caption={t('welcome.stepN', { n: 3 })} title={t('welcome.step3')} />
      </GroupedList>
      <Footnote icon={<IconClock />}>{t('welcome.time')}</Footnote>
    </StepLayout>
  );
}
