import { useEffect, useState } from 'react';
import type { FieldMap } from '@ntupeak/shared';

/** Values from the instant on-device preview, once it resolves with something to show; null while pending or on failure. */
export function usePreview(preview: Promise<FieldMap> | null | undefined): FieldMap | null {
  const [state, setState] = useState<{ from: Promise<FieldMap>; fields: FieldMap } | null>(null);
  useEffect(() => {
    if (!preview) return;
    let alive = true;
    preview.then(
      (fields) => { if (alive && Object.keys(fields).length > 0) setState({ from: preview, fields }); },
      () => { /* preview is best-effort: the spinner stays until the server answers */ },
    );
    return () => { alive = false; };
  }, [preview]);
  return state && state.from === preview ? state.fields : null;
}
