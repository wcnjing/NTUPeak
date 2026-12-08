import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import { useNavigate } from 'react-router';
import { t } from '../../i18n/t.ts';
import { useSelfieTooDark } from '../../scan/useSelfieLight.ts';
import { useCamera } from '../../scan/useCamera.ts';
import { Button } from '../../ui/Button.tsx';
import { IconBulb, IconCamera, IconRefresh } from '../../ui/icons.tsx';
import { InlineError } from '../../ui/InlineError.tsx';
import { useApi } from '../ApiContext.tsx';
import { pathOf } from '../steps.ts';
import { useAction } from '../useAction.ts';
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
      navigate(pathOf('address'));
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
      <nav className="selfie-nav">
        <button type="button" className="nb-btn" onClick={() => navigate(-1)}>{t('scan.cancel')}</button>
        <h1 className="mid">{t('selfie.title')}<small>{t('selfie.subtitle')}</small></h1>
        <span className="nb-spacer" />
      </nav>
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
        </main>
      )}
      </div>
      {shot ? (
        <div className="bt">
          <Button onClick={use} pending={pending}>{t('selfie.use')}</Button>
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
          <Button onClick={() => void take()} disabled={camera.state !== 'ready'} icon={<IconCamera />}>{t('selfie.take')}</Button>
        )}
      </div>
      )}
    </div>
  );
}
