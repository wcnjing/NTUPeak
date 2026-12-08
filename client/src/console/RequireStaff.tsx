import type { ReactNode } from 'react';
import { useStaff } from './ConsoleContext.tsx';
import { Login } from './pages/Login.tsx';

/** Route guard: Login when nobody is signed in; "Admins only" when `role` is ADMIN and the user is a reviewer. */
export function RequireStaff({ role, children }: { role?: 'ADMIN'; children: ReactNode }) {
  const staff = useStaff();
  if (!staff) return <Login />;
  if (role && staff.role !== role) {
    return (
      <div className="page">
        <h2>Admins only</h2>
        <p className="sub">This page is only available to administrators.</p>
      </div>
    );
  }
  return <>{children}</>;
}
