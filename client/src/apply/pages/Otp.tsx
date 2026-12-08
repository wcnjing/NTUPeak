import { useState } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router';
import { ApiError } from '../../api/types.ts';
import { saveSession } from '../../api/session.ts';
import { t } from '../../i18n/t.ts';
import { IconMessage } from '../../ui/icons.tsx';
import { InlineError } from '../../ui/InlineError.tsx';
import { useApi } from '../ApiContext.tsx';
import { StepLayout } from '../StepLayout.tsx';
import { pathOf } from '../steps.ts';
import { useAction } from '../useAction.ts';
import type { OtpState } from './Phone.tsx';

const CODE_LENGTH = 6;

function isOtpState(s: unknown): s is OtpState {
  const o = s as Partial<OtpState> | null;
  return !!o && typeof o.phone === 'string' && typeof o.devCode === 'string';
}

export function Otp() {
  const location = useLocation();
  const state: unknown = location.state;
  // Reloaded or opened directly: the phone number is gone, so ask for it again.
  if (!isOtpState(state)) return <Navigate to={pathOf('phone')} replace />;
  return <OtpForm initial={state} />;
}

function OtpForm({ initial }: { initial: OtpState }) {
  const api = useApi();
  const navigate = useNavigate();
  const [devCode, setDevCode] = useState(initial.devCode);
  const [code, setCode] = useState('');
  const [invalid, setInvalid] = useState(false);
  const verify = useAction();
  const resend = useAction();
  const { phone } = initial;

  const submit = () => {
    if (code.length !== CODE_LENGTH) { setInvalid(true); return; }
    void verify.run(async () => {
      const r = await api.create(phone, code);
      saveSession({ id: r.id, token: r.token, reference: r.reference, step: 'consent' });
      navigate(pathOf('consent'), { replace: true });
    });
  };
  const sendNew = () => void resend.run(async () => {
    const r = await api.requestOtp(phone);
    setDevCode(r.devCode);
    setCode('');
  });

  const wrongCode = verify.error instanceof ApiError && verify.error.status < 500;
  return (
    <StepLayout
      step="otp" icon={<IconMessage />} title={t('otp.title')}
      subtitle={<>{t('otp.sentTo', { phone })}{' '}
        <button type="button" className="link" onClick={() => navigate(pathOf('phone'), { replace: true })}>{t('otp.change')}</button></>}
      primary={{ label: t('otp.verify'), onClick: submit, disabled: code.length === 0, pending: verify.pending }}
      secondary={{ label: t('otp.resend'), onClick: sendNew }}
    >
      <div className="otp">
        <input
          autoFocus aria-label={t('otp.label')} type="text" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]*" name="otp"
          maxLength={CODE_LENGTH} value={code} aria-invalid={invalid || wrongCode}
          onChange={(e) => { setCode(e.target.value.replace(/\D/g, '').slice(0, CODE_LENGTH)); setInvalid(false); }}
          onKeyDown={(e) => { if (e.key === 'Enter') submit(); }}
        />
        {Array.from({ length: CODE_LENGTH }, (_, i) => (
          <span key={i} aria-hidden="true" className={i === Math.min(code.length, CODE_LENGTH - 1) ? 'box cur' : 'box'}>{code[i] ?? ''}</span>
        ))}
      </div>
      {invalid && <InlineError>{t('otp.invalid')}</InlineError>}
      {!invalid && verify.error != null && <InlineError>{t(wrongCode ? 'otp.wrong' : 'error.generic')}</InlineError>}
      {resend.error != null && <InlineError>{t('error.generic')}</InlineError>}
      <p className="pill-note">{t('otp.demoBanner', { code: devCode })}</p>
    </StepLayout>
  );
}
