import { useCallback, useEffect, useRef, useState, type ChangeEvent } from 'react';
import { useNavigate } from 'react-router';
import type { QualityMetrics, ScanResponse, Side } from '@ntupeak/shared';
import { useApi } from '../apply/ApiContext.tsx';
import { t, tEn, tKm } from '../i18n/t.ts';
import { TopBar } from '../ui/TopBar.tsx';
import { BiLabel, Button } from '../ui/Button.tsx';
import { IconCamera } from '../ui/icons.tsx';
import { IconTile } from '../ui/IconTile.tsx';
import { InlineError } from '../ui/InlineError.tsx';
import { setVoice, useVoiceCoach, useVoiceOffer, useVoiceSetting, type VoiceLine } from '../ui/useVoiceCoach.ts';
import { CoachPill, pillKey } from './CoachPill.tsx';
import { GUIDE_RATIO, guideInFrame, type GuideLayout } from './guide.ts';
import { warmTextReader } from './previewOcr.ts';
import { HelpSheet } from '../ui/HelpSheet.tsx';
import { TimeoutSheet } from './TimeoutSheet.tsx';
import { useCamera } from './useCamera.ts';
import { useScanSession } from './useScanSession.ts';

/** Sent with an uploaded file: the browser did not measure it (the server reads the image itself). */
const UNMEASURED: QualityMetrics = { luminance: 0, glareRatio: 0, blurVariance: 0, cardInFrame: false };

type Upload = 'idle' | 'sending' | 'failed';

/** Failed tries on this side (time-outs plus scans the server sent back) before "Choose a photo" and "Need help?" are offered. */
export const UPLOAD_AFTER_FAILS = 2;

const noop = () => {};

/**
 * Full-screen camera scan of one side: live coaching on the guide frame, auto-capture, timeout sheet
 * with the reason, "Take photo yourself" after N timeouts, "Choose a photo" after UPLOAD_AFTER_FAILS failed
 * tries, and a photo-upload fallback when the camera is denied or missing. Session lifecycle lives in useScanSession; this file does layout and upload.
 */
export function ScanPage({ side, onResult, lastResponse = null }: {
  side: Side;
  /** Server result for the uploaded image (and the image itself, for the confirm screen). */
  onResult: (r: ScanResponse, image: Blob) => void;
  /** Last ScanResponse for this side, if any (e.g. coming back to scan again): drives the attempts label. */
  lastResponse?: ScanResponse | null;
}) {
  const api = useApi();
  const navigate = useNavigate();
  const camera = useCamera('environment');
  const ratio = GUIDE_RATIO[side];
  const frameRef = useRef<HTMLDivElement | null>(null);
  const [response, setResponse] = useState<ScanResponse | null>(lastResponse);
  const [upload, setUpload] = useState<Upload>('idle');
  const [helpOpen, setHelpOpen] = useState(false);
  /** Presenter shortcut: counts as UPLOAD_AFTER_FAILS failed tries, so the upload route can be shown without failing twice. */
  const [demoSkipped, setDemoSkipped] = useState(false);
  const pending = useRef<{ image: Blob; quality: QualityMetrics } | null>(null);
  const inFlight = useRef(false); // from capture/upload start until the request settles

  // Load the OCR engine while the user lines up the card, so the first text check doesn't wait for it.
  useEffect(() => { if (camera.state === 'ready') warmTextReader(side); }, [camera.state, side]);

  const guideFor = useCallback((w: number, h: number) => {
    const v = camera.videoRef.current?.getBoundingClientRect();
    const f = frameRef.current?.getBoundingClientRect();
    const layout: GuideLayout | null = v && f
      ? { view: { w: v.width, h: v.height }, box: { x: f.left - v.left, y: f.top - v.top, w: f.width, h: f.height } }
      : null;
    return guideInFrame(w, h, ratio, layout);
  }, [camera.videoRef, ratio]);

  /** Uploads the pending image. Caller must hold `inFlight`; it is released when the request settles. */
  const send = useCallback(async () => {
    const p = pending.current;
    if (!p) { inFlight.current = false; return; }
    setUpload('sending');
    try {
      const r = await api.scan(side, p.image, p.quality);
      pending.current = null;
      setResponse(r); // the attempts label only ever changes from a server response
      setUpload('idle');
      onResult(r, p.image);
    } catch {
      setUpload('failed'); // same image is kept for "Send again"; no attempt was used
    } finally {
      inFlight.current = false;
    }
  }, [api, side, onResult]);

  /** Claims the single capture/upload slot (a double tap must not report or upload twice). */
  const claim = (): boolean => {
    if (inFlight.current) return false;
    inFlight.current = true;
    return true;
  };

  /** Sends `image` (an auto-capture's still that was already read) or a fresh capture (manual photo). */
  const captureAndSend = useCallback(async (quality: QualityMetrics | null, image?: Blob) => {
    navigator.vibrate?.(50);
    setUpload('sending');
    try {
      pending.current = { image: image ?? await camera.capture(), quality: quality ?? UNMEASURED };
    } catch {
      inFlight.current = false;
      setUpload('failed'); // nothing captured: "Send again" goes back to scanning
      return;
    }
    await send();
  }, [camera, send]);

  const scan = useScanSession({
    side, camera, guideFor,
    onCaptured: (q, image) => { if (claim()) void captureAndSend(q, image); },
  });

  const takeManual = () => { if (claim()) void captureAndSend(scan.finishSuccess('MANUAL')); };

  const onFile = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !claim()) return;
    scan.finishSuccess('UPLOAD');
    pending.current = { image: file, quality: UNMEASURED };
    void send();
  };

  const onSendAgain = () => {
    if (!claim()) return;
    if (pending.current) { void send(); return; }
    inFlight.current = false;
    setUpload('idle');
    scan.retry();
  };

  const noCamera = camera.state === 'denied' || camera.state === 'unavailable';

  // Voice guide: says the pill's phrase as it changes, and the reason when a scan times out.
  const [voiceOn, toggleVoice] = useVoiceSetting();
  let voiceLine: VoiceLine | null = null;
  if (scan.timedOut) {
    const r = scan.timedOut.reason;
    voiceLine = r
      ? { id: `timeout.${r}`, en: `${tEn(`timeout.title.${r}`)}. ${tEn(`timeout.${r}`)}`, km: tKm(`timeout.${r}`) }
      : { id: 'timeout.legacy', en: tEn('timeout.legacy'), km: tKm('timeout.legacy') };
  } else if (camera.state === 'ready' && upload === 'idle') {
    const k = pillKey(scan.view.visual, scan.view.coachKey);
    voiceLine = { id: k, en: tEn(k), km: tKm(k) };
  }
  useVoiceCoach(voiceLine, voiceOn);
  useVoiceOffer(!voiceOn && !!scan.timedOut);

  const attemptN = response ? response.attemptNo + 1 : 1;
  const failedTries = Math.max(scan.timeouts + (response?.attemptNo ?? 0), demoSkipped ? UPLOAD_AFTER_FAILS : 0);
  const uploadAvailable = noCamera || failedTries >= UPLOAD_AFTER_FAILS;
  const helpAvailable = failedTries >= UPLOAD_AFTER_FAILS;
  const filePicker = (className: string) => (
    <label className={className}>
      <IconCamera />{t(noCamera ? 'scan.upload' : 'scan.choosePhoto')}
      <input type="file" accept="image/*" capture={noCamera ? 'environment' : undefined}
        className="sr-only" onChange={onFile} />
    </label>
  );
  const traceW = Math.round(ratio * 100); // viewBox matches the frame's aspect, so the trace isn't distorted

  let bottom = null;
  if (upload === 'failed') {
    bottom = <><InlineError>{t('scan.sendFailed')}</InlineError><Button onClick={onSendAgain}>{t('scan.sendAgain')}</Button></>;
  } else if (upload === 'sending') {
    bottom = <Button pending onClick={noop}>{t('common.sending')}</Button>;
  } else if (!scan.timedOut && scan.view.visual !== 'done') {
    bottom = (
      <>
        {scan.manualAvailable && !noCamera && (
          <Button variant="outline" onClick={takeManual} icon={<IconCamera />}><BiLabel k="scan.manual" /></Button>
        )}
        {uploadAvailable && filePicker(scan.manualAvailable && !noCamera ? 'btn btn-plain' : 'btn')}
        {!uploadAvailable && (
          <button type="button" className="demo-skip" onClick={() => setDemoSkipped(true)}>Demo: skip to upload</button>
        )}
      </>
    );
  }

  return (
    <div className="cam" data-state={scan.view.visual}>
      <TopBar dark progress={2} onBack={() => navigate(-1)} readAloud={{ en: t(`scan.title.${side}`) }}
        voice={noCamera ? undefined : { on: voiceOn, onToggle: toggleVoice }} />
      <h1 className="cam-title">{t(`scan.title.${side}`)}<small>{t('scan.attempt', { n: attemptN })}</small></h1>
      {noCamera ? (
        <main className="cam-fallback">
          <IconTile color="orange"><IconCamera /></IconTile>
          <h2>{t('scan.cameraDeniedTitle')}</h2>
          <p>{t('scan.cameraDenied')}</p>
        </main>
      ) : (
        <>
          <video ref={camera.videoRef} className="cam-video" autoPlay muted playsInline />
          <main className="cam-stage">
            <div className="frame" ref={frameRef} style={{ aspectRatio: String(ratio) }}>
              <span className="c tl" /><span className="c tr" /><span className="c bl" /><span className="c br" />
              <svg className="trace" viewBox={`0 0 ${traceW} 100`} preserveAspectRatio="none" aria-hidden="true">
                <rect x="1" y="1" width={traceW - 2} height="98" rx="7" pathLength="100" />
              </svg>
              {camera.state === 'ready' && <CoachPill visual={scan.view.visual} coachKey={scan.view.coachKey} />}
            </div>
            <p className="sub2">{camera.state === 'ready' ? t('scan.auto') : t('scan.starting')}</p>
          </main>
          <div className="shot" aria-hidden="true" />
          {scan.view.endFraction !== null && (
            <div className="endbar" aria-hidden="true"><i style={{ width: `${scan.view.endFraction * 100}%` }} /></div>
          )}
        </>
      )}
      {bottom && <div className="cam-bottom">{bottom}</div>}
      {helpOpen && <HelpSheet onClose={() => setHelpOpen(false)} />}
      {scan.timedOut && !helpOpen && (
        <TimeoutSheet
          reason={scan.timedOut.reason} onRetry={scan.retry}
          manualAvailable={scan.manualAvailable} onManual={takeManual}
          onVoiceOn={voiceOn ? undefined : () => setVoice(true)}
          filePicker={uploadAvailable ? filePicker('btn btn-outline') : undefined}
          onHelp={helpAvailable ? () => setHelpOpen(true) : undefined}
        />
      )}
    </div>
  );
}
