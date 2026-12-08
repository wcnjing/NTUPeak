import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import { DEFAULT_THRESHOLDS } from './thresholds';

export type CameraState = 'starting' | 'ready' | 'denied' | 'unavailable';

export interface Camera {
  videoRef: RefObject<HTMLVideoElement | null>;
  state: CameraState;
  /** `${videoWidth}x${videoHeight}` once playing. */
  resolution: string | null;
  /** Current frame scaled down to the analysis width (null when no frame is available). */
  grabFrame(): ImageData | null;
  /** Full-resolution JPEG of the current frame. */
  capture(): Promise<Blob>;
}

function stopAll(stream: MediaStream): void {
  for (const track of stream.getTracks()) track.stop();
}

/**
 * Thin wrapper over getUserMedia: attach `videoRef` to a <video>, wait for `state === 'ready'`.
 * Kept free of scan logic so ScanPage tests can mock it whole. Tracks stop on unmount.
 */
export function useCamera(facing: 'environment' | 'user'): Camera {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [state, setState] = useState<CameraState>('starting');
  const [resolution, setResolution] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    let stream: MediaStream | null = null;
    setState('starting');
    setResolution(null);
    if (!navigator.mediaDevices?.getUserMedia) { setState('unavailable'); return; }

    navigator.mediaDevices
      .getUserMedia({ audio: false, video: { facingMode: { ideal: facing }, width: { ideal: 1920 }, height: { ideal: 1080 } } })
      .then(async (s) => {
        if (cancelled) { stopAll(s); return; }
        stream = s;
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
      if (stream) stopAll(stream);
      if (videoRef.current) videoRef.current.srcObject = null;
    };
  }, [facing]);

  const draw = useCallback((maxWidth: number): CanvasRenderingContext2D | null => {
    const video = videoRef.current;
    if (!video || video.videoWidth === 0 || video.readyState < 2) return null;
    const scale = Math.min(1, maxWidth / video.videoWidth);
    const canvas = (canvasRef.current ??= document.createElement('canvas'));
    canvas.width = Math.round(video.videoWidth * scale);
    canvas.height = Math.round(video.videoHeight * scale);
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return null;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    return ctx;
  }, []);

  const grabFrame = useCallback((): ImageData | null => {
    const ctx = draw(DEFAULT_THRESHOLDS.analysisWidth);
    return ctx ? ctx.getImageData(0, 0, ctx.canvas.width, ctx.canvas.height) : null;
  }, [draw]);

  const capture = useCallback(async (): Promise<Blob> => {
    const ctx = draw(Number.POSITIVE_INFINITY);
    if (!ctx) throw new Error('camera not ready');
    return new Promise<Blob>((resolve, reject) => {
      ctx.canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('capture failed'))), 'image/jpeg', 0.92);
    });
  }, [draw]);

  return { videoRef, state, resolution, grabFrame, capture };
}
