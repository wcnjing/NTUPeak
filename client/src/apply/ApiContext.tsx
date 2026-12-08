import { createContext, useContext, useRef, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router';
import { createFetchApi } from '../api/client.ts';
import { loadSession } from '../api/session.ts';
import { ApiError, type ApplyApi } from '../api/types.ts';
import { resetJourney } from './resetJourney.ts';
import { pathOf } from './steps.ts';

const ApiContext = createContext<ApplyApi | null>(null);

/** Location state Welcome reads to show the "session expired" notice. */
export interface WelcomeState { notice?: 'session.expired' }

/**
 * Calls scoped to the saved application (id + token). A 401 or 404 from one of these means the session
 * is stale (wrong token, or the application was deleted, e.g. by a demo reset). Not included: the code
 * request/check (no application yet) and status lookups by reference (anyone may look one up).
 */
const APP_SCOPED = [
  'consent', 'setDocumentType', 'scan', 'confirmSide', 'selfie', 'saveDetails', 'stepEntered', 'submit',
  'scannerSettings', 'reportScanSession',
] as const satisfies readonly (keyof ApplyApi)[];

/** Wraps `api` so a stale-session error from an application-scoped call runs `onExpired` (and still rejects). */
export function withSessionExpiry(api: ApplyApi, onExpired: () => void): ApplyApi {
  const wrapped: ApplyApi = { ...api };
  for (const name of Object.keys(api) as (keyof ApplyApi)[]) {
    // Look the method up at call time so later replacements on `api` (tests) still apply.
    (wrapped as unknown as Record<string, unknown>)[name] = (...args: unknown[]) =>
      (api[name] as (...a: unknown[]) => Promise<unknown>)(...args);
  }
  for (const name of APP_SCOPED) {
    (wrapped as unknown as Record<string, unknown>)[name] = async (...args: unknown[]) => {
      try {
        return await (api[name] as (...a: unknown[]) => Promise<unknown>)(...args);
      } catch (e) {
        if (e instanceof ApiError && (e.status === 401 || e.status === 404)) onExpired();
        throw e;
      }
    };
  }
  return wrapped;
}

/**
 * Supplies the ApplyApi to the journey. Default: the real server, picking up a resumed session's id/token. Tests pass `api`.
 * A stale session (401/404 from an application call) clears the saved journey and goes back to welcome with a notice.
 */
export function ApiProvider({ api, children }: { api?: ApplyApi; children: ReactNode }) {
  const navigate = useNavigate();
  const nav = useRef(navigate);
  nav.current = navigate;
  const [value] = useState<ApplyApi>(() => withSessionExpiry(
    api ?? createFetchApi(loadSession() ?? { id: '', token: '' }),
    () => {
      resetJourney();
      const state: WelcomeState = { notice: 'session.expired' };
      nav.current(pathOf('welcome'), { replace: true, state });
    },
  ));
  return <ApiContext.Provider value={value}>{children}</ApiContext.Provider>;
}

export function useApi(): ApplyApi {
  const api = useContext(ApiContext);
  if (!api) throw new Error('useApi must be used inside <ApiProvider>');
  return api;
}
