import { useCallback, useEffect, useRef, useState } from 'react';
import { ConsoleApiError, type ConsoleApi, type ConsoleDecision } from './consoleApi.ts';

export interface DecisionItem { id: string; reference: string }
export interface PendingDecision { item: DecisionItem; decision: ConsoleDecision; secondsLeft: number }
export type DecisionError = 'conflict' | 'failed';

const DELAY_MS = 5000;

interface Waiting { item: DecisionItem; decision: ConsoleDecision; timer: ReturnType<typeof setTimeout>; tick: ReturnType<typeof setInterval> }

/**
 * Holds one decision for `delayMs` so the reviewer can undo it, then sends it.
 * A newer decision, or leaving the page, sends the waiting one at once; closing the tab asks the browser to warn first.
 */
export function useDelayedDecision(api: ConsoleApi, opts: {
  delayMs?: number;
  onSaved?: (item: DecisionItem) => void;
  onError?: (item: DecisionItem, kind: DecisionError) => void;
} = {}) {
  const delayMs = opts.delayMs ?? DELAY_MS;
  const [pending, setPending] = useState<PendingDecision | null>(null);
  const waiting = useRef<Waiting | null>(null);
  const cbs = useRef(opts);
  cbs.current = opts;
  const apiRef = useRef(api);
  apiRef.current = api;

  const clear = () => {
    const w = waiting.current;
    if (w) { clearTimeout(w.timer); clearInterval(w.tick); }
    waiting.current = null;
    return w;
  };

  const send = useCallback(() => {
    const w = clear();
    if (!w) return;
    setPending(null);
    apiRef.current.decide(w.item.id, w.decision).then(
      () => cbs.current.onSaved?.(w.item),
      (e) => cbs.current.onError?.(w.item, e instanceof ConsoleApiError && e.status === 409 ? 'conflict' : 'failed'),
    );
  }, []);

  const submit = useCallback((item: DecisionItem, decision: ConsoleDecision) => {
    send();
    const started = Date.now();
    const total = Math.ceil(delayMs / 1000);
    const timer = setTimeout(send, delayMs);
    const tick = setInterval(() => {
      const left = Math.max(1, total - Math.floor((Date.now() - started) / 1000));
      setPending((p) => (p && p.item.id === item.id ? { ...p, secondsLeft: left } : p));
    }, 1000);
    waiting.current = { item, decision, timer, tick };
    setPending({ item, decision, secondsLeft: total });
  }, [delayMs, send]);

  const undo = useCallback((): DecisionItem | null => {
    const w = clear();
    setPending(null);
    return w?.item ?? null;
  }, []);

  useEffect(() => () => send(), [send]);

  useEffect(() => {
    if (!pending) return;
    const warn = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ''; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [pending]);

  return { pending, submit, undo };
}
