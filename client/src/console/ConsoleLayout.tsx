import { useEffect, useState } from 'react';
import { NavLink, Outlet } from 'react-router';
import { useConsoleApi, useStaff, useStaffActions } from './ConsoleContext.tsx';
import type { ChainStatus } from './consoleApi.ts';

const NAV: { to: string; label: string; admin?: boolean }[] = [
  { to: '/console/queue', label: 'Review queue' },
  { to: '/console/applications', label: 'All applications' },
  { to: '/console/diagnostics', label: 'Scan diagnostics' },
  { to: '/console/scanner', label: 'Scanner settings', admin: true },
  { to: '/console/rules', label: 'Rules', admin: true },
  { to: '/console/watchlist', label: 'Watchlist' },
  { to: '/console/privacy', label: 'Privacy & retention' },
];

function ChainBadge() {
  const api = useConsoleApi();
  const [chain, setChain] = useState<ChainStatus | 'error' | null>(null);
  useEffect(() => {
    let live = true;
    api.verifyChain().then((c) => { if (live) setChain(c); }, () => { if (live) setChain('error'); });
    return () => { live = false; };
  }, [api]);
  if (!chain) return <div className="chain">Checking audit chain…</div>;
  if (chain === 'error') return <div className="chain">Audit chain status unavailable</div>;
  if (chain.ok) return <div className="chain ok">{`Audit chain verified ✓ (${chain.count ?? 0} events)`}</div>;
  return <div className="chain broken">{`Audit chain broken at event #${chain.brokenAtId}`}</div>;
}

export function ConsoleLayout() {
  const staff = useStaff();
  const { signOut } = useStaffActions();
  if (!staff) return null;
  const isAdmin = staff.role === 'ADMIN';
  return (
    <div className="shell">
      <nav className="side">
        <div className="brand">Reviewer console</div>
        {NAV.filter((n) => !n.admin || isAdmin).map((n) => (
          <NavLink key={n.to} to={n.to} className={({ isActive }) => (isActive ? 'on' : undefined)}>{n.label}</NavLink>
        ))}
        <div className="who">
          <div>{`Signed in as ${staff.name} (${isAdmin ? 'Admin' : 'Reviewer'})`}</div>
          <ChainBadge />
          <button type="button" className="link" onClick={signOut}>Sign out</button>
        </div>
      </nav>
      <main className="main"><Outlet /></main>
    </div>
  );
}
