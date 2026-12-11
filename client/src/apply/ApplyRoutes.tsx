import type { ReactElement } from 'react';
import { Navigate, Route, Routes } from 'react-router';
import { loadSession } from '../api/session.ts';
import { About } from './pages/About.tsx';
import { ConfirmStep } from './pages/ConfirmStep.tsx';
import { Consent } from './pages/Consent.tsx';
import { DocType } from './pages/DocType.tsx';
import { Phone } from './pages/Phone.tsx';
import { ScanStep } from './pages/ScanStep.tsx';
import { Selfie } from './pages/Selfie.tsx';
import { Status } from './pages/Status.tsx';
import { Welcome } from './pages/Welcome.tsx';
import { ScanResultsProvider } from './ScanResultsContext.tsx';
import { isStepId, LEGACY_STEP, pathOf, STEP_PATH, type StepId } from './steps.ts';

/** Steps reachable without an application (it is created when the code is verified). */
const OPEN_STEPS: ReadonlySet<StepId> = new Set(['welcome', 'phone']);

/** The page for each step. */
const PAGES: Record<StepId, () => ReactElement> = {
  welcome: Welcome, phone: Phone, consent: Consent, docType: DocType,
  scanFront: () => <ScanStep step="scanFront" side="front" />,
  scanBack: () => <ScanStep step="scanBack" side="back" />,
  scanPage: () => <ScanStep step="scanPage" side="page" />,
  confirm: ConfirmStep, selfie: Selfie, about: About, status: Status,
};

/** Sends a returning customer to their saved step (an older build's step maps to the screen it became); unknown steps (or no session) start at welcome. */
function Resume() {
  const saved: string | undefined = loadSession()?.step;
  const step = isStepId(saved) ? saved : (saved && Object.hasOwn(LEGACY_STEP, saved) ? LEGACY_STEP[saved]! : 'welcome');
  return <Navigate to={pathOf(step)} replace />;
}

/** Steps after the code check need a session; without one, start again. */
function RequireSession({ children }: { children: ReactElement }) {
  return loadSession() ? children : <Navigate to={pathOf('welcome')} replace />;
}

export function ApplyRoutes() {
  const steps = Object.keys(STEP_PATH) as StepId[];
  return (
    <ScanResultsProvider>
      <Routes>
        {steps.map((step) => {
          const Page = PAGES[step];
          const page = <Page />;
          return (
            <Route
              key={step}
              path={STEP_PATH[step].replace(/^\/apply\//, '')}
              element={OPEN_STEPS.has(step) ? page : <RequireSession>{page}</RequireSession>}
            />
          );
        })}
        {Object.entries(LEGACY_STEP).map(([old, step]) => (
          <Route key={old} path={old} element={<Navigate to={pathOf(step)} replace />} />
        ))}
        {/* Anyone with a reference code can look up their status, with or without a session. */}
        <Route path="status/:reference" element={<Status />} />
        <Route path="*" element={<Resume />} />
      </Routes>
    </ScanResultsProvider>
  );
}
