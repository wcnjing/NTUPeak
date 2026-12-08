import { useEffect, useState } from 'react';
import { useConsoleApi } from '../ConsoleContext.tsx';

export type StaffImageState = { status: 'loading' } | { status: 'ready'; src: string } | { status: 'error' };

/** Fetches a staff-only image via ConsoleApi.image (sends X-Staff-Id) and exposes it as an object URL, revoked on unmount or when `url` changes. */
export function useStaffImage(url: string | null): StaffImageState {
  const api = useConsoleApi();
  const [state, setState] = useState<StaffImageState>({ status: url ? 'loading' : 'error' });
  useEffect(() => {
    if (!url) { setState({ status: 'error' }); return; }
    let cancelled = false;
    let objectUrl: string | null = null;
    setState({ status: 'loading' });
    api.image(url).then(
      (blob) => {
        if (cancelled) return;
        objectUrl = URL.createObjectURL(blob);
        setState({ status: 'ready', src: objectUrl });
      },
      () => { if (!cancelled) setState({ status: 'error' }); },
    );
    return () => { cancelled = true; if (objectUrl) URL.revokeObjectURL(objectUrl); };
  }, [api, url]);
  return state;
}

/** Staff image with loading and "Image unavailable" states; click to zoom in a simple overlay. */
export function StaffImage({ url, alt, className }: { url: string | null; alt: string; className?: string }) {
  const state = useStaffImage(url);
  const [zoom, setZoom] = useState(false);
  if (state.status === 'loading') return <div className={`img-box ${className ?? ''}`}>Loading image…</div>;
  if (state.status === 'error') return <div className={`img-box missing ${className ?? ''}`}>Image unavailable</div>;
  return (
    <>
      <img className={`staff-img ${className ?? ''}`} src={state.src} alt={alt} title="Click to zoom" onClick={() => setZoom(true)} />
      {zoom && (
        <div className="zoom" role="dialog" aria-label={alt} onClick={() => setZoom(false)}>
          <img src={state.src} alt={`${alt} (enlarged)`} />
        </div>
      )}
    </>
  );
}
