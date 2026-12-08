import { useState } from 'react';
import { useNavigate } from 'react-router';
import { t } from '../../i18n/t.ts';
import { GroupedList } from '../../ui/GroupedList.tsx';
import { IconPhone } from '../../ui/icons.tsx';
import { InlineError } from '../../ui/InlineError.tsx';
import { useApi } from '../ApiContext.tsx';
import { StepLayout } from '../StepLayout.tsx';
import { pathOf } from '../steps.ts';
import { useAction } from '../useAction.ts';

/** State handed to the OTP page (not stored: no application exists yet). */
export interface OtpState { phone: string; devCode: string; }

const VALID = /^\d{8,9}$/;

export function Phone() {
  const api = useApi();
  const navigate = useNavigate();
  const [value, setValue] = useState('');
  const [invalid, setInvalid] = useState(false);
  const { pending, error, run } = useAction();

  const digits = value.replace(/\D/g, '');
  const send = () => {
    if (!VALID.test(digits)) { setInvalid(true); return; }
    setInvalid(false);
    void run(async () => {
      const { devCode } = await api.requestOtp(digits); // API layer adds +855
      navigate(pathOf('otp'), { state: { phone: digits, devCode } satisfies OtpState });
    });
  };

  return (
    <StepLayout
      step="phone" icon={<IconPhone />} title={t('phone.title')} subtitle={t('phone.subtitle')}
      primary={{ label: t('phone.send'), onClick: send, disabled: digits.length === 0, pending }}
    >
      <GroupedList>
        <label className="fld">
          <span className="pre">{t('phone.prefix')}</span>
          <input
            autoFocus aria-label={t('phone.label')} type="tel" inputMode="tel" autoComplete="tel-national" name="phone"
            value={value} aria-invalid={invalid} maxLength={14}
            onChange={(e) => { setValue(e.target.value); setInvalid(false); }}
            onKeyDown={(e) => { if (e.key === 'Enter') send(); }}
          />
        </label>
      </GroupedList>
      {invalid && <InlineError>{t('phone.invalid')}</InlineError>}
      {!invalid && error != null && <InlineError>{t('error.generic')}</InlineError>}
    </StepLayout>
  );
}
