import { useCallback, useState } from 'react';
import { ALL_RULE_IDS, type RuleId } from '@ntupeak/shared';
import { useConsoleApi } from '../ConsoleContext.tsx';
import { RULE_LABELS } from '../labels.ts';
import { ApplicationTable, ListState, useList } from './ApplicationTable.tsx';

const REFRESH_MS = 15_000;

export function Queue() {
  const api = useConsoleApi();
  const [rule, setRule] = useState<RuleId | ''>('');
  const load = useCallback(() => api.queue(rule || undefined), [api, rule]);
  const { items, failed, retry } = useList(load, REFRESH_MS);
  return (
    <div className="page">
      <h2>Review queue</h2>
      <p className="sub">Applications waiting for a human decision. Refreshes every 15 seconds.</p>
      <p className="filter">
        <label>Filter by rule{' '}
          <select value={rule} onChange={(e) => setRule(e.target.value as RuleId | '')}>
            <option value="">All rules</option>
            {ALL_RULE_IDS.map((r) => <option key={r} value={r}>{RULE_LABELS[r].title}</option>)}
          </select>
        </label>
      </p>
      <ListState items={items} failed={failed} retry={retry}>
        {(rows) => <ApplicationTable items={rows} empty="Nothing waiting for review. New submissions will appear here." />}
      </ListState>
    </div>
  );
}
