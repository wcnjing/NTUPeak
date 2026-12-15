import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import { useNavigate } from 'react-router';
import { t } from '../../i18n/t.ts';
import { useSelfieTooDark } from '../../scan/useSelfieLight.ts';
import { useCamera } from '../../scan/useCamera.ts';
import { km } from '../../i18n/km.ts';
import { Bi } from '../../ui/Bi.tsx';
import { TopBar } from '../../ui/TopBar.tsx';
import { Button } from '../../ui/Button.tsx';
import { IconBulb, IconCamera, IconGlasses, IconHat, IconRefresh, IconSun } from '../../ui/icons.tsx';
import { InlineError } from '../../ui/InlineError.tsx';
import { useApi } from '../ApiContext.tsx';
import { pathOf } from '../steps.ts';
import { useAction } from '../useAction.ts';
import { useVoiceCoach, useVoiceSetting } from '../../ui/useVoiceCoach.ts';
import { useStepEntered } from '../useStepEntered.ts';

type Tip = 'unseen' | 'showing' | 'done';

/**
 * Selfie: front camera, oval guide, manual capture, preview with Retake / Use photo. The "Light" button turns
 * everything outside the oval solid white so the screen lights the face; it is never persisted.
 * Without camera access a file input (front camera on phones) takes the photo instead.
 */
export function Selfie() {
  const api = useApi();
  const navigate = useNavigate();
  useStepEntered('selfie');
  const camera = useCamera('user');
  const [flash, setFlash] = useState(false);
  const [tip, setTip] = useState<Tip>('unseen');
  const [shot, setShot] = useState<{ blob: Blob; url: string } | null>(null);
  const [captureFailed, setCaptureFailed] = useState(false);
  const capturing = useRef(false);
  const { pending, error, run } = useAction();
  const dark = useSelfieTooDark(camera, !shot);
  const [voiceOn, toggleVoice] = useVoiceSetting();
  // Voice guide: says "Move somewhere brighter" (and the light tip while the light is off) when it shows.
  useVoiceCoach(
    camera.state === 'ready' && dark && !shot
      ? { id: flash ? 'dark' : 'dark+tip', en: flash ? t('coach.tooDark') : `${t('coach.tooDark')}. ${t('selfie.tryLight')}` }
      : null,
    voiceOn,
  );

  useEffect(() => () => { if (shot) URL.revokeObjectURL(shot.url); }, [shot]);

  const toggleFlash = () => {
    const on = !flash;
    setFlash(on);
    setTip((cur) => (on && cur === 'unseen' ? 'showing' : !on && cur === 'showing' ? 'done' : cur));
  };

  const keep = (blob: Blob) => setShot({ blob, url: URL.createObjectURL(blob) });

  const take = async () => {
    if (capturing.current) return;
    capturing.current = true;
    setCaptureFailed(false);
    try { keep(await camera.capture()); } catch { setCaptureFailed(true); } finally { capturing.current = false; }
  };

  const onFile = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (file) keep(file);
  };

  const use = () => {
    if (!shot) return;
    void run(async () => {
      await api.selfie(shot.blob);
      navigate(pathOf('about'));
    });
  };

  const noCamera = camera.state === 'denied' || camera.state === 'unavailable';

  return (
    <div className="selfie" data-flash={shot ? 'off' : flash ? 'on' : 'off'} data-mode={shot ? 'preview' : undefined}>
      {shot && (
        <main className="selfie-stage">
          <h1 className="lt">{t('selfie.previewTitle')}</h1>
          <img className="selfie-img" src={shot.url} alt={t('selfie.previewAlt')} />
          {error != null && <InlineError>{t('selfie.sendFailed')}</InlineError>}
        </main>
      )}
      {/* The live view stays mounted (hidden) during the preview: useCamera attaches its stream to this one <video> only once. */}
      <div className="selfie-live" hidden={!!shot}>
      <TopBar dark={!flash} progress={3} onBack={() => navigate(-1)} readAloud={{ km: km['selfie.title'], en: t('selfie.title') }}
        voice={camera.state === 'denied' || camera.state === 'unavailable' ? undefined : { on: voiceOn, onToggle: toggleVoice }} />
      <Bi k="selfie.title" as="h1" className="selfie-title" />
      {noCamera ? (
        <main className="selfie-stage">
          <IconCamera />
          <p>{t('selfie.cameraDenied')}</p>
        </main>
      ) : (
        <main className="selfie-stage">
          <video ref={camera.videoRef} className="selfie-video" autoPlay muted playsInline />
          <div className="oval" aria-hidden="true" />
          {camera.state === 'ready'
            ? (dark && (
              <p className="selfie-coach" role="status">
                <IconBulb />{t('coach.tooDark')}{!flash && <> {t('selfie.tryLight')}</>}
              </p>
            ))
            : <p className="selfie-coach" role="status">{t('selfie.starting')}</p>}
          {captureFailed && <InlineError>{t('error.generic')}</InlineError>}
          <button type="button" className="flashbtn" aria-pressed={flash} onClick={toggleFlash}>
            <IconBulb />{flash ? t('selfie.lightOn') : t('selfie.light')}
          </button>
          {tip === 'showing' && <p className="flashtip">{t('selfie.brightnessTip')}</p>}
          <ul className="selfie-tips">
            <li><span><IconHat /></span>{t('selfie.tipHat')}</li>
            <li><span><IconGlasses /></span>{t('selfie.tipGlasses')}</li>
            <li><span><IconSun /></span>{t('selfie.tipLight')}</li>
          </ul>
        </main>
      )}
      </div>
      {shot ? (
        <div className="bt">
          <Button onClick={use} pending={pending} variant="success">{t('selfie.use')}</Button>
          <Button variant="plain" onClick={() => setShot(null)} disabled={pending}>{t('selfie.retake')}</Button>
        </div>
      ) : (
      <div className="bt">
        {noCamera ? (
          <label className="btn">
            <IconCamera />{t('selfie.upload')}
            <input type="file" accept="image/*" capture="user" className="sr-only" onChange={onFile} />
          </label>
        ) : (
          <button
            type="button" className="shutter" aria-label={t('selfie.take')}
            onClick={() => void take()} disabled={camera.state !== 'ready'}
          ><span /></button>
        )}
      </div>
      )}
    </div>
  );
}
