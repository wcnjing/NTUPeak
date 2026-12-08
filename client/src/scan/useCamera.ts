import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import type { Rect } from './quality';
import { DEFAULT_THRESHOLDS } from './thresholds';

export type CameraState = 'starting' | 'ready' | 'denied' | 'unavailable';

export interface Camera {
  videoRef: RefObject<HTMLVideoElement | null>;
  state: CameraState;
  /** `${videoWidth}x${videoHeight}` once playing. */
  resolution: string | null;
  /** Current frame scaled down to the analysis width (null when no frame is available). */
  grabFrame(): ImageData | null;
  /** Full-resolution JPEG, optionally cropped to the document guide. */
  capture(guideFor?: (width: number, height: number) => Rect): Promise<Blob>;
}

function stopAll(stream: MediaStream): void {
  for (const track of stream.getTracks()) track.stop();
}

/**
 * Thin wrapper over getUserMedia: attach `videoRef` to a <video>, wait for `state === 'ready'`.
 * Kept free of scan logic so ScanPage tests can mock it whole. Tracks stop on unmount.
 *
 * Dead-track recovery: phones (iOS Safari especially) often end or mute the camera track while the
 * page is in the background, leaving a frozen/black video. When the track ends, or when the page
 * becomes visible again with an ended or muted track, the stream is reopened: `state` goes back to
 * 'starting' synchronously (in the same event, so no scan session starts on the dead track) and
 * then to 'ready' once the new stream plays.
 */
export function useCamera(facing: 'environment' | 'user'): Camera {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [state, setState] = useState<CameraState>('starting');
  const [resolution, setResolution] = useState<string | null>(null);
  const [generation, setGeneration] = useState(0);

  useEffect(() => {
    let cancelled = false;
    let stream: MediaStream | null = null;
    const reopen = () => {
      if (cancelled) return;
      cancelled = true; // this stream is finished; the next effect run opens a new one
      setState('starting');
      setResolution(null);
      setGeneration((g) => g + 1);
    };
    const onVisibility = () => {
      if (document.visibilityState !== 'visible' || !stream) return;
      if (stream.getVideoTracks().some((tr) => tr.readyState === 'ended' || tr.muted)) reopen();
    };
    setState('starting');
    setResolution(null);
    if (!navigator.mediaDevices?.getUserMedia) { setState('unavailable'); return; }
    document.addEventListener('visibilitychange', onVisibility);

    navigator.mediaDevices
      .getUserMedia({ audio: false, video: { facingMode: { ideal: facing }, width: { ideal: 1920 }, height: { ideal: 1080 } } })
      .then(async (s) => {
        if (cancelled) { stopAll(s); return; }
        stream = s;
        for (const track of s.getVideoTracks()) track.addEventListener('ended', reopen);
        const video = videoRef.current;
        if (!video) { setState('unavailable'); return; }
        video.muted = true;
        video.playsInline = true;
        video.srcObject = s;
        await video.play();
        if (video.videoWidth === 0) {
          await new Promise<void>((resolve) => video.addEventListener('loadedmetadata', () => resolve(), { once: true }));
        }
        if (cancelled) return;
        setResolution(`${video.videoWidth}x${video.videoHeight}`);
        setState('ready');
      })
      .catch((e: unknown) => {
        if (cancelled) return;
        const name = (e as { name?: string } | null)?.name;
        setState(name === 'NotAllowedError' || name === 'SecurityError' ? 'denied' : 'unavailable');
      });

    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', onVisibility);
      if (stream) {
        for (const track of stream.getVideoTracks()) track.removeEventListener('ended', reopen);
        stopAll(stream);
      }
      if (videoRef.current) videoRef.current.srcObject = null;
    };
  }, [facing, generation]);

  const draw = useCallback((maxWidth: number, guideFor?: (width: number, height: number) => Rect): CanvasRenderingContext2D | null => {
    const video = videoRef.current;
    if (!video || video.videoWidth === 0 || video.readyState < 2) return null;
    const { videoWidth: width, videoHeight: height } = video;
    const guide = guideFor?.(width, height) ?? { x: 0, y: 0, w: width, h: height };
    // Keep a margin around the guide for slightly tilted cards.
    const x = Math.max(0, Math.floor(guide.x - guide.w * 0.1));
    const y = Math.max(0, Math.floor(guide.y - guide.h * 0.1));
    const right = Math.min(width, Math.ceil(guide.x + guide.w * 1.1));
    const bottom = Math.min(height, Math.ceil(guide.y + guide.h * 1.1));
    const scale = Math.min(1, maxWidth / (right - x));
    const canvas = (canvasRef.current ??= document.createElement('canvas'));
    canvas.width = Math.round((right - x) * scale);
    canvas.height = Math.round((bottom - y) * scale);
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return null;
    ctx.drawImage(video, x, y, right - x, bottom - y, 0, 0, canvas.width, canvas.height);
    return ctx;
  }, []);

  const grabFrame = useCallback((): ImageData | null => {
    const ctx = draw(DEFAULT_THRESHOLDS.analysisWidth);
    return ctx ? ctx.getImageData(0, 0, ctx.canvas.width, ctx.canvas.height) : null;
  }, [draw]);

  const capture = useCallback(async (guideFor?: (width: number, height: number) => Rect): Promise<Blob> => {
    const ctx = draw(Number.POSITIVE_INFINITY, guideFor);
    if (!ctx) throw new Error('camera not ready');
    return new Promise<Blob>((resolve, reject) => {
      ctx.canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('capture failed'))), 'image/jpeg', 0.92);
    });
  }, [draw]);

  return { videoRef, state, resolution, grabFrame, capture };
}
