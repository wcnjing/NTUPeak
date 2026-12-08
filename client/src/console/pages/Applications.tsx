import { useCallback, useState } from 'react';
import type { AppStatus } from '@ntupeak/shared';
import { useConsoleApi } from '../ConsoleContext.tsx';
import { ApplicationTable, ListState, STATUS_LABELS, useList } from './ApplicationTable.tsx';

export function Applications() {
  const api = useConsoleApi();
  const [status, setStatus] = useState<AppStatus | ''>('');
  const load = useCallback(() => api.applications(status || undefined), [api, status]);
  const { items, failed, retry } = useList(load);
  return (
    <div className="page">
      <h2>All applications</h2>
      <p className="sub">Every application, with its outcome.</p>
      <p className="filter">
        <label>Filter by status{' '}
          <select value={status} onChange={(e) => setStatus(e.target.value as AppStatus | '')}>
            <option value="">All statuses</option>
            {(Object.keys(STATUS_LABELS) as AppStatus[]).map((s) => <option key={s} value={s}>{STATUS_LABELS[s]}</option>)}
          </select>
        </label>
      </p>
      <ListState items={items} failed={failed} retry={retry}>
        {(rows) => <ApplicationTable items={rows} showStatus empty="No applications match this filter." />}
      </ListState>
    </div>
  );
}
