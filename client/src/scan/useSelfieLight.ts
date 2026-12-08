import { useEffect, useRef, useState } from 'react';
import { measureQuality } from './quality.ts';
import { DEFAULT_THRESHOLDS } from './thresholds.ts';
import type { Camera } from './useCamera.ts';

const TICK_MS = 200;
const DARK_TICKS = 3; // consecutive dark frames before coaching shows, so a passing shadow does not flicker it

/** Watches the front camera and reports whether the picture is too dark (luminance only; no card to find). */
export function useSelfieTooDark(camera: Camera, active: boolean): boolean {
  const [dark, setDark] = useState(false);
  const camRef = useRef(camera);
  camRef.current = camera;
  const ready = camera.state === 'ready';

  useEffect(() => {
    if (!ready || !active) { setDark(false); return; }
    let run = 0;
    const id = setInterval(() => {
      const img = camRef.current.grabFrame();
      if (!img) return;
      const { luminance } = measureQuality(img, { x: 0, y: 0, w: img.width, h: img.height });
      run = luminance < DEFAULT_THRESHOLDS.luminanceMin ? run + 1 : 0;
      setDark(run >= DARK_TICKS);
    }, TICK_MS);
    return () => clearInterval(id);
  }, [ready, active]);

  return dark;
}
