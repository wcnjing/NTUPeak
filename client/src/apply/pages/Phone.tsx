import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router';
import { ApiError } from '../../api/client.ts';
import { saveSession } from '../../api/session.ts';
import { t, tEn, tKm } from '../../i18n/t.ts';
import { GroupedList } from '../../ui/GroupedList.tsx';
import { IconCheck, IconPhone } from '../../ui/icons.tsx';
import { InlineError } from '../../ui/InlineError.tsx';
import { useApi } from '../ApiContext.tsx';
import { StepLayout } from '../StepLayout.tsx';
import { pathOf } from '../steps.ts';
import { useAction } from '../useAction.ts';

const VALID = /^\d{8,9}$/;
const CODE_LENGTH = 6;
/** Seconds before "Resend code" unlocks (OTP is where the bank loses about half of applicants). */
export const RESEND_SECONDS = 60;

const clock = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

/**
 * Phone number and the 6-digit code on one screen (Figma screen 2). Stage "number": type the number, Send code.
 * Stage "code": six boxes under the number, Change number, and Resend code after a 60 s countdown.
 * A correct code creates the application and saves the session.
 */
export function Phone() {
  const api = useApi();
  const navigate = useNavigate();
  const [value, setValue] = useState('');
  const [invalid, setInvalid] = useState(false);
  const [sent, setSent] = useState<{ phone: string; devCode: string } | null>(null);
  const [code, setCode] = useState('');
  const [codeInvalid, setCodeInvalid] = useState(false);
  const [until, setUntil] = useState(0);
  const [now, setNow] = useState(() => Date.now());
  const send = useAction();
  const verify = useAction();

  // Counts down against an end time, so a slow or paused tab never stretches the wait.
  useEffect(() => {
    if (until <= Date.now()) return;
    const id = setInterval(() => {
      const t2 = Date.now();
      setNow(t2);
      if (t2 >= until) clearInterval(id);
    }, 1000);
    return () => clearInterval(id);
  }, [until]);
  const wait = Math.max(0, Math.ceil((until - now) / 1000));

  const digits = value.replace(/\D/g, '');
  const requestCode = (phone: string) => void send.run(async () => {
    verify.clearError();
    setCodeInvalid(false);
    const { devCode } = await api.requestOtp(phone); // API layer adds +855
    setSent({ phone, devCode });
    setCode('');
    const start = Date.now();
    setNow(start);
    setUntil(start + RESEND_SECONDS * 1000);
  });
  const sendNumber = () => {
    if (!VALID.test(digits)) { setInvalid(true); return; }
    setInvalid(false);
    requestCode(digits);
  };
  const submitCode = () => {
    if (!sent) return;
    if (code.length !== CODE_LENGTH) { setCodeInvalid(true); return; }
    void verify.run(async () => {
      const r = await api.create(sent.phone, code);
      saveSession({ id: r.id, token: r.token, reference: r.reference, step: 'consent' });
      navigate(pathOf('consent'), { replace: true });
    });
  };

  /** Back to the number field: the old code, its errors and the countdown are dropped. */
  const changeNumber = () => {
    setSent(null);
    setCode('');
    setUntil(0);
    setCodeInvalid(false);
    verify.clearError();
    send.clearError();
  };

  const wrongCode = verify.error instanceof ApiError && verify.error.status < 500;
  const primary = sent
    ? { label: t('otp.verify'), onClick: submitCode, disabled: code.length === 0, pending: verify.pending }
    : { label: t('phone.send'), onClick: sendNumber, disabled: digits.length === 0, pending: send.pending };

  // Voice guide line for this step: what to type now, or why the code failed.
  const voiceKey = !sent ? 'voice.phone.number' : wrongCode ? 'voice.phone.wrong' : 'voice.phone.code';
  const voice = { id: voiceKey, en: tEn(voiceKey), km: tKm(voiceKey) };

  return (
    <StepLayout step="phone" voice={voice} badge={<IconPhone />} title="phone.title" subtitle={sent ? undefined : t('phone.subtitle')} primary={primary}>
      <GroupedList>
        <label className="fld">
          <span className="pre">{t('phone.prefix')}</span>
          <input
            autoFocus={!sent} aria-label={t('phone.label')} type="tel" inputMode="tel" autoComplete="tel-national" name="phone"
            value={value} aria-invalid={invalid} maxLength={14} readOnly={!!sent}
            onChange={(e) => { setValue(e.target.value); setInvalid(false); }}
            onKeyDown={(e) => { if (e.key === 'Enter' && !sent) sendNumber(); }}
          />
          {sent && (
            <button type="button" className="link" disabled={send.pending} onClick={changeNumber}>{t('otp.change')}</button>
          )}
        </label>
      </GroupedList>
      {invalid && <InlineError>{t('phone.invalid')}</InlineError>}
      {!invalid && !sent && send.error != null && <InlineError>{t('error.generic')}</InlineError>}
      {sent && (
        <>
          <h2 className="hdr">{t('otp.label')}</h2>
          <div className="otp">
            <input
              autoFocus aria-label={t('otp.label')} type="text" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]*" name="otp"
              maxLength={CODE_LENGTH} value={code} aria-invalid={codeInvalid || wrongCode}
              onChange={(e) => { setCode(e.target.value.replace(/\D/g, '').slice(0, CODE_LENGTH)); setCodeInvalid(false); }}
              onKeyDown={(e) => { if (e.key === 'Enter') submitCode(); }}
            />
            {Array.from({ length: CODE_LENGTH }, (_, i) => (
              <span
                key={i} aria-hidden="true"
                className={['box', code[i] ? 'full' : '', i === Math.min(code.length, CODE_LENGTH - 1) ? 'cur' : ''].join(' ').trim()}
              >{code[i] ?? ''}</span>
            ))}
          </div>
          {code.length === CODE_LENGTH && !wrongCode && <p className="ok-note"><IconCheck />{t('otp.filled')}</p>}
          {codeInvalid && <InlineError>{t('otp.invalid')}</InlineError>}
          {!codeInvalid && verify.error != null && <InlineError>{t(wrongCode ? 'otp.wrong' : 'error.generic')}</InlineError>}
          {send.error != null && <InlineError>{t('error.generic')}</InlineError>}
          <button type="button" className="btn btn-plain" disabled={wait > 0 || send.pending} onClick={() => requestCode(sent.phone)}>
            {wait > 0 ? `${t('otp.resend')} · ${clock(wait)}` : t('otp.resend')}
          </button>
          <p className="pill-note">{t('otp.demoBanner', { code: sent.devCode })}</p>
        </>
      )}
    </StepLayout>
  );
}
