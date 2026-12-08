import { useEffect, useState } from 'react';
import { Navigate, useLocation } from 'react-router';
import type { Staff } from '@ntupeak/shared';
import { useConsoleApi, useStaff, useStaffActions } from '../ConsoleContext.tsx';

/** Mock login: pick a seeded staff member. There is no password in this prototype. */
export function Login() {
  const api = useConsoleApi();
  const staff = useStaff();
  const { signIn } = useStaffActions();
  const { pathname } = useLocation();
  const [list, setList] = useState<Staff[] | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let live = true;
    api.staff().then((s) => { if (live) setList(s); }, () => { if (live) setFailed(true); });
    return () => { live = false; };
  }, [api]);

  if (staff && pathname.endsWith('/login')) return <Navigate to="/console/queue" replace />;

  return (
    <div className="login">
      <h1>Reviewer console</h1>
      <p className="sub">Prototype sign-in: choose who you are. No password.</p>
      {failed && <p className="error">Could not load staff. Is the server running?</p>}
      {!list && !failed && <p className="sub">Loading…</p>}
      <ul className="staff-list">
        {list?.map((s) => (
          <li key={s.id}>
            <button type="button" onClick={() => signIn(s)}>
              {s.name} <span className="role">({s.role === 'ADMIN' ? 'Admin' : 'Reviewer'})</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
