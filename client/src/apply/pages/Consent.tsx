import { useNavigate } from 'react-router';
import { t } from '../../i18n/t.ts';
import { Footnote, GroupedList } from '../../ui/GroupedList.tsx';
import { IconCalendar, IconId, IconLock, IconShield } from '../../ui/icons.tsx';
import { IconTile } from '../../ui/IconTile.tsx';
import { InlineError } from '../../ui/InlineError.tsx';
import { Row } from '../../ui/Row.tsx';
import { useApi } from '../ApiContext.tsx';
import { StepLayout } from '../StepLayout.tsx';
import { pathOf } from '../steps.ts';
import { useAction } from '../useAction.ts';

/** KYC notice (not in the Figma, kept for the law): what, why, how long, and one "I agree" pill. */
export function Consent() {
  const api = useApi();
  const navigate = useNavigate();
  const { pending, error, run } = useAction();

  const agree = () => {
    void run(async () => {
      await api.consent();
      navigate(pathOf('docType'));
    });
  };

  return (
    <StepLayout
      // The application now exists: going back would re-run the code check, so no Back here.
      step="consent" badge={<IconLock />} back={false} title="consent.title"
      primary={{ label: t('consent.agree'), onClick: agree, pending }}
    >
      <GroupedList>
        <Row icon={<IconTile><IconId /></IconTile>} title={t('consent.whatTitle')} detail={t('consent.what')} />
        <Row icon={<IconTile><IconShield /></IconTile>} title={t('consent.whyTitle')} detail={t('consent.why')} />
        <Row icon={<IconTile><IconCalendar /></IconTile>} title={t('consent.howLongTitle')} detail={t('consent.howLong')} />
      </GroupedList>
      <Footnote>{t('consent.agreeNote')}</Footnote>
      {error != null && <InlineError>{t('error.generic')}</InlineError>}
    </StepLayout>
  );
}
