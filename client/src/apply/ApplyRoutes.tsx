import type { ReactElement } from 'react';
import { Navigate, Route, Routes } from 'react-router';
import { loadSession } from '../api/session.ts';
import { ApplyPlaceholder } from '../pages/ApplyPlaceholder.tsx';
import { ConfirmStep } from './pages/ConfirmStep.tsx';
import { Address } from './pages/Address.tsx';
import { Consent } from './pages/Consent.tsx';
import { DocType } from './pages/DocType.tsx';
import { Otp } from './pages/Otp.tsx';
import { Phone } from './pages/Phone.tsx';
import { Prepare } from './pages/Prepare.tsx';
import { ScanStep } from './pages/ScanStep.tsx';
import { Work } from './pages/Work.tsx';
import { Selfie } from './pages/Selfie.tsx';
import { Status } from './pages/Status.tsx';
import { Submit } from './pages/Submit.tsx';
import { Welcome } from './pages/Welcome.tsx';
import { ScanResultsProvider } from './ScanResultsContext.tsx';
import { isStepId, pathOf, STEP_PATH, type StepId } from './steps.ts';

/** Steps reachable without an application (it is created when the code is verified). */
const OPEN_STEPS: ReadonlySet<StepId> = new Set(['welcome', 'phone', 'otp']);

/** Built steps; the rest show a placeholder until their task lands. */
const PAGES: Partial<Record<StepId, () => ReactElement>> = {
  welcome: Welcome, phone: Phone, otp: Otp, consent: Consent, docType: DocType, prepare: Prepare,
  scanFront: () => <ScanStep step="scanFront" side="front" />,
  scanBack: () => <ScanStep step="scanBack" side="back" />,
  scanPage: () => <ScanStep step="scanPage" side="page" />,
  confirm: ConfirmStep, selfie: Selfie, address: Address, work: Work, submit: Submit, status: Status,
};

/** Sends a returning customer to their saved step; unknown/stale steps (or no session) start at welcome. */
function Resume() {
  const saved = loadSession()?.step;
  return <Navigate to={pathOf(isStepId(saved) ? saved : 'welcome')} replace />;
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
          const page = Page ? <Page /> : <ApplyPlaceholder step={step} />;
          return (
            <Route
              key={step}
              path={STEP_PATH[step].replace(/^\/apply\//, '')}
              element={OPEN_STEPS.has(step) ? page : <RequireSession>{page}</RequireSession>}
            />
          );
        })}
        {/* Anyone with a reference code can look up their status, with or without a session. */}
        <Route path="status/:reference" element={<Status />} />
        <Route path="*" element={<Resume />} />
      </Routes>
    </ScanResultsProvider>
  );
}
