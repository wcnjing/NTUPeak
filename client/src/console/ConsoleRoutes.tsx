import { Navigate, Route, Routes } from 'react-router';
import './console.css';
import { ConsoleLayout } from './ConsoleLayout.tsx';
import { RequireStaff } from './RequireStaff.tsx';
import { Login } from './pages/Login.tsx';
import { Applications } from './pages/Applications.tsx';
import { Queue } from './pages/Queue.tsx';
import { Detail } from './pages/Detail.tsx';
import { Diagnostics } from './pages/Diagnostics.tsx';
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
