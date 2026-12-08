import { Navigate, Route, Routes } from 'react-router';
import './console.css';
import { ConsoleLayout } from './ConsoleLayout.tsx';
import { RequireStaff } from './RequireStaff.tsx';
import { Login } from './pages/Login.tsx';
import { Placeholder } from './pages/Placeholder.tsx';

/** Everything under /console/*. Pages that later tasks build are placeholders for now. */
export function ConsoleRoutes() {
  return (
    <div className="console">
      <Routes>
        <Route path="login" element={<Login />} />
        <Route element={<RequireStaff><ConsoleLayout /></RequireStaff>}>
          <Route index element={<Navigate to="/console/queue" replace />} />
          <Route path="queue" element={<Placeholder title="Review queue" />} />
          <Route path="applications" element={<Placeholder title="All applications" />} />
          <Route path="applications/:id" element={<Placeholder title="Application" />} />
          <Route path="diagnostics" element={<Placeholder title="Scan diagnostics" />} />
          <Route path="watchlist" element={<Placeholder title="Watchlist" />} />
          <Route path="privacy" element={<Placeholder title="Privacy & retention" />} />
          <Route path="scanner" element={<RequireStaff role="ADMIN"><Placeholder title="Scanner settings" /></RequireStaff>} />
          <Route path="rules" element={<RequireStaff role="ADMIN"><Placeholder title="Rules" /></RequireStaff>} />
          <Route path="*" element={<Placeholder title="Not found" />} />
        </Route>
      </Routes>
    </div>
  );
}
