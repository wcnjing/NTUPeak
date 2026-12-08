import { Navigate, Route, Routes } from 'react-router';
import './console.css';
import { ConsoleLayout } from './ConsoleLayout.tsx';
import { RequireStaff } from './RequireStaff.tsx';
import { Login } from './pages/Login.tsx';
import { Applications } from './pages/Applications.tsx';
import { Queue } from './pages/Queue.tsx';
import { Detail } from './pages/Detail.tsx';
import { Diagnostics } from './pages/Diagnostics.tsx';
import { Rules } from './pages/Rules.tsx';
import { Scanner } from './pages/Scanner.tsx';
import { Watchlist } from './pages/Watchlist.tsx';
import { Privacy } from './pages/Privacy.tsx';
import { Placeholder } from './pages/Placeholder.tsx';

/** Everything under /console/*. Pages that later tasks build are placeholders for now. */
export function ConsoleRoutes() {
  return (
    <div className="console">
      <Routes>
        <Route path="login" element={<Login />} />
        <Route element={<RequireStaff><ConsoleLayout /></RequireStaff>}>
          <Route index element={<Navigate to="/console/queue" replace />} />
          <Route path="queue" element={<Queue />} />
          <Route path="applications" element={<Applications />} />
          <Route path="applications/:id" element={<Detail />} />
          <Route path="diagnostics" element={<Diagnostics />} />
          <Route path="watchlist" element={<Watchlist />} />
          <Route path="privacy" element={<Privacy />} />
          <Route path="scanner" element={<RequireStaff role="ADMIN"><Scanner /></RequireStaff>} />
          <Route path="rules" element={<RequireStaff role="ADMIN"><Rules /></RequireStaff>} />
          <Route path="*" element={<Placeholder title="Not found" />} />
        </Route>
      </Routes>
    </div>
  );
}
