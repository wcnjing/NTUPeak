import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, renderHook } from '@testing-library/react';
import { ConsoleApiError } from '../../src/console/consoleApi.ts';
import { createMockConsoleApi } from '../../src/console/mockConsoleApi.ts';
import { useDelayedDecision } from '../../src/console/useDelayedDecision.ts';

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { cleanup(); vi.useRealTimers(); });

const A = { id: 'app-1', reference: 'ACC-1001' };
const B = { id: 'app-2', reference: 'ACC-1002' };
const approve = { outcome: 'APPROVE' as const, reasonCode: 'WATCHLIST_FALSE_POSITIVE' };

function setup(decide = vi.fn(async () => undefined)) {
  const onSaved = vi.fn(); const onError = vi.fn();
  const api = createMockConsoleApi({ decide });
  const hook = renderHook(() => useDelayedDecision(api, { onSaved, onError }));
  return { decide, onSaved, onError, hook };
}

describe('useDelayedDecision', () => {
  it('sends only after 5 seconds, counting down', async () => {
    const { decide, onSaved, hook } = setup();
    act(() => hook.result.current.submit(A, approve));
    expect(hook.result.current.pending?.item).toEqual(A);
    expect(hook.result.current.pending?.secondsLeft).toBe(5);
    await act(async () => { await vi.advanceTimersByTimeAsync(1000); });
    expect(hook.result.current.pending?.secondsLeft).toBe(4);
    await act(async () => { await vi.advanceTimersByTimeAsync(3900); });
    expect(decide).not.toHaveBeenCalled();
    await act(async () => { await vi.advanceTimersByTimeAsync(100); });
    expect(decide).toHaveBeenCalledWith('app-1', approve);
    expect(hook.result.current.pending).toBeNull();
    expect(onSaved).toHaveBeenCalledWith(A);
  });

  it('undo cancels the decision and returns the application', async () => {
    const { decide, hook } = setup();
    act(() => hook.result.current.submit(A, approve));
    let back: unknown;
    act(() => { back = hook.result.current.undo(); });
    expect(back).toEqual(A);
    expect(hook.result.current.pending).toBeNull();
    await act(async () => { await vi.advanceTimersByTimeAsync(10_000); });
    expect(decide).not.toHaveBeenCalled();
  });

  it('a second decision sends the first one at once', async () => {
    const { decide, hook } = setup();
    act(() => hook.result.current.submit(A, approve));
    await act(async () => { hook.result.current.submit(B, { outcome: 'REJECT', reasonCode: 'FRAUD_SUSPECTED' }); });
    expect(decide).toHaveBeenCalledTimes(1);
    expect(decide).toHaveBeenCalledWith('app-1', approve);
    expect(hook.result.current.pending?.item).toEqual(B);
  });

  it('leaving the page sends the waiting decision at once', async () => {
    const { decide, hook } = setup();
    act(() => hook.result.current.submit(A, approve));
    hook.unmount();
    expect(decide).toHaveBeenCalledWith('app-1', approve);
  });

  it('reports a conflict and other failures', async () => {
    const decide = vi.fn().mockRejectedValueOnce(new ConsoleApiError(409, { error: 'decided' })).mockRejectedValueOnce(new Error('offline'));
    const { onError, hook } = setup(decide);
    act(() => hook.result.current.submit(A, approve));
    await act(async () => { await vi.advanceTimersByTimeAsync(5000); });
    expect(onError).toHaveBeenLastCalledWith(A, 'conflict');
    act(() => hook.result.current.submit(B, approve));
    await act(async () => { await vi.advanceTimersByTimeAsync(5000); });
    expect(onError).toHaveBeenLastCalledWith(B, 'failed');
  });

  it('warns before the tab closes while a decision waits', () => {
    const { hook } = setup();
    const ev = () => { const e = new Event('beforeunload', { cancelable: true }); window.dispatchEvent(e); return e.defaultPrevented; };
    expect(ev()).toBe(false);
    act(() => hook.result.current.submit(A, approve));
    expect(ev()).toBe(true);
  });
});
