import { createContext, useContext, useState, type ReactNode } from 'react';
import { createFetchApi } from '../api/client.ts';
import { loadSession } from '../api/session.ts';
import type { ApplyApi } from '../api/types.ts';

const ApiContext = createContext<ApplyApi | null>(null);

/** Supplies the ApplyApi to the journey. Default: the real server, picking up a resumed session's id/token. Tests pass `api`. */
export function ApiProvider({ api, children }: { api?: ApplyApi; children: ReactNode }) {
  const [value] = useState<ApplyApi>(() => api ?? createFetchApi(loadSession() ?? { id: '', token: '' }));
  return <ApiContext.Provider value={value}>{children}</ApiContext.Provider>;
}

export function useApi(): ApplyApi {
  const api = useContext(ApiContext);
  if (!api) throw new Error('useApi must be used inside <ApiProvider>');
  return api;
}
