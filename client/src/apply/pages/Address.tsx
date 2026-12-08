import { useId, useState } from 'react';
import { useNavigate } from 'react-router';
import { t } from '../../i18n/t.ts';
import { IconHome } from '../../ui/icons.tsx';
import { InlineError } from '../../ui/InlineError.tsx';
import { getDraftAddress, setDraftAddress } from '../detailsDraft.ts';
import { StepLayout } from '../StepLayout.tsx';
import { pathOf } from '../steps.ts';

const MAX = 200;

/** One textarea (1-200 chars). The address is kept in memory and saved together with the work details on the next page. */
export function Address() {
  const navigate = useNavigate();
  const [value, setValue] = useState(() => getDraftAddress() ?? '');
  const id = useId();
  const trimmed = value.trim();
  const tooLong = trimmed.length > MAX;

  const next = () => {
    if (!trimmed || tooLong) return;
    setDraftAddress(trimmed);
    navigate(pathOf('work'));
  };

  return (
    <StepLayout
      step="address" icon={<IconHome />} title={t('address.title')} subtitle={t('address.subtitle')}
      primary={{ label: t('common.continue'), onClick: next, disabled: !trimmed || tooLong }}
    >
      <div className="field">
        <label htmlFor={id}>{t('address.label')}</label>
        <textarea
          id={id} rows={4} value={value} autoComplete="street-address" placeholder={t('address.hint')}
          onChange={(e) => setValue(e.target.value)}
        />
      </div>
      {tooLong && <InlineError>{t('address.tooLong')}</InlineError>}
    </StepLayout>
  );
}
