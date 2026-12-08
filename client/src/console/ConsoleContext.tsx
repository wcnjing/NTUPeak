import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from 'react';
import type { Staff } from '@ntupeak/shared';
import { ConsoleApiError, createConsoleApi, type ConsoleApi } from './consoleApi.ts';
import { clearStaff, loadStaff, saveStaff } from './staffSession.ts';

interface ConsoleState { api: ConsoleApi; staff: Staff | null; signIn(s: Staff): void; signOut(): void }

const Ctx = createContext<ConsoleState | null>(null);

/** Holds the signed-in staff and the ConsoleApi. Default api: the real server, reading the staff id per request. Tests pass `api`. */
export function ConsoleProvider({ api, children }: { api?: ConsoleApi; children: ReactNode }) {
  const [staff, setStaff] = useState<Staff | null>(loadStaff);
  const idRef = useRef<string | null>(staff?.id ?? null);
  idRef.current = staff?.id ?? null;
  const [defaultApi] = useState(() => createConsoleApi(() => idRef.current));
  const signIn = useCallback((s: Staff) => { saveStaff(s); setStaff(s); }, []);
  const signOut = useCallback(() => { clearStaff(); setStaff(null); }, []);
  const base = api ?? defaultApi;
  // Any 401 means the stored staff id is stale (e.g. reseeded DB): sign out so the login picker shows.
  const guarded = useMemo<ConsoleApi>(() => {
    const out = {} as Record<string, unknown>;
    for (const [k, fn] of Object.entries(base)) {
      out[k] = async (...args: unknown[]) => {
        try {
          return await (fn as (...a: unknown[]) => Promise<unknown>)(...args);
        } catch (e) {
          if (e instanceof ConsoleApiError && e.status === 401) signOut();
          throw e;
        }
      };
    }
    return out as unknown as ConsoleApi;
  }, [base, signOut]);
  const value = useMemo(() => ({ api: guarded, staff, signIn, signOut }), [guarded, staff, signIn, signOut]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

function useCtx(): ConsoleState {
  const v = useContext(Ctx);
  if (!v) throw new Error('console hooks must be used inside <ConsoleProvider>');
  return v;
}

export const useConsoleApi = (): ConsoleApi => useCtx().api;
export const useStaff = (): Staff | null => useCtx().staff;
export const useStaffActions = (): { signIn(s: Staff): void; signOut(): void } => {
  const { signIn, signOut } = useCtx();
  return { signIn, signOut };
};
