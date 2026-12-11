import { useCallback, useRef, useState } from 'react';

/**
 * Runs one server action at a time: a second tap while one is in flight is ignored (the ref guards
 * before React re-renders the disabled button). Errors are kept for the page to show.
 */
export function useAction() {
  const busy = useRef(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<unknown>(null);

  const run = useCallback(async (fn: () => Promise<void>) => {
    if (busy.current) return;
    busy.current = true;
    setPending(true);
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError(e);
    } finally {
      busy.current = false;
      setPending(false);
    }
  }, []);

  /** Forgets the last error (e.g. when the customer starts over on the same screen). */
  const clearError = useCallback(() => setError(null), []);

  return { pending, error, run, clearError };
}
