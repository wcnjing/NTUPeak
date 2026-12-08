import { useId, useState } from 'react';
import { useNavigate } from 'react-router';
import { t } from '../../i18n/t.ts';
import { GroupedList } from '../../ui/GroupedList.tsx';
import { IconCalendar, IconId, IconLock, IconShield } from '../../ui/icons.tsx';
import { IconTile } from '../../ui/IconTile.tsx';
import { InlineError } from '../../ui/InlineError.tsx';
import { Row } from '../../ui/Row.tsx';
import { Switch } from '../../ui/Switch.tsx';
import { useApi } from '../ApiContext.tsx';
import { StepLayout } from '../StepLayout.tsx';
import { pathOf } from '../steps.ts';
import { useAction } from '../useAction.ts';

export function Consent() {
  const api = useApi();
  const navigate = useNavigate();
  const [agreed, setAgreed] = useState(false);
  const { pending, error, run } = useAction();
  const agreeId = useId();

  const next = () => {
    if (!agreed) return;
    void run(async () => {
      await api.consent();
      navigate(pathOf('docType'));
    });
  };

  return (
    <StepLayout
      // The application now exists: going back would re-run the code check, so no Back here.
      step="consent" icon={<IconLock />} back={false}
      title={t('consent.title')} subtitle={t('consent.subtitle')}
      primary={{ label: t('common.continue'), onClick: next, disabled: !agreed, pending }}
    >
      <GroupedList>
        <Row icon={<IconTile><IconId /></IconTile>} title={t('consent.whatTitle')} detail={t('consent.what')} />
        <Row icon={<IconTile><IconShield /></IconTile>} title={t('consent.whyTitle')} detail={t('consent.why')} />
        <Row icon={<IconTile><IconCalendar /></IconTile>} title={t('consent.howLongTitle')} detail={t('consent.howLong')} />
      </GroupedList>
      <GroupedList plain>
        <Row
          title={<span id={agreeId}>{t('consent.agree')}</span>}
          accessory={<Switch checked={agreed} onChange={setAgreed} labelledBy={agreeId} />}
        />
      </GroupedList>
      {error != null && <InlineError>{t('error.generic')}</InlineError>}
    </StepLayout>
  );
}
