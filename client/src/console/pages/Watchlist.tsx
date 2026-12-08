import { useEffect, useState } from 'react';
import type { WatchlistEntry } from '@ntupeak/shared';
import { useConsoleApi } from '../ConsoleContext.tsx';

export function Watchlist() {
  const api = useConsoleApi();
  const [rows, setRows] = useState<WatchlistEntry[] | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let live = true;
    api.watchlist().then((r) => { if (live) setRows(r); }, () => { if (live) setFailed(true); });
    return () => { live = false; };
  }, [api]);

  return (
    <div className="page">
      <h2>Watchlist</h2>
      <p className="sub">Mock list for testing</p>
      {failed && <p className="error" role="alert">Could not load the watchlist.</p>}
      {!failed && !rows && <p className="sub">Loading…</p>}
      {rows && rows.length === 0 && <div className="empty">The watchlist is empty.</div>}
      {rows && rows.length > 0 && (
        <table>
          <thead><tr><th>Name</th><th>Date of birth</th><th>Reason</th></tr></thead>
          <tbody>
            {rows.map((r) => <tr key={r.id}><td>{r.fullName}</td><td>{r.dateOfBirth ?? '—'}</td><td>{r.reason}</td></tr>)}
          </tbody>
        </table>
      )}
    </div>
  );
}
