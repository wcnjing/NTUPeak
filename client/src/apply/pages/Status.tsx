import { useEffect, useRef, useState, type ReactElement } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router';
import type { AppStatus } from '@ntupeak/shared';
import { loadSession } from '../../api/session.ts';
import { km } from '../../i18n/km.ts';
import { t, type MessageKey } from '../../i18n/t.ts';
import { Bi } from '../../ui/Bi.tsx';
import { BiLabel, Button } from '../../ui/Button.tsx';
import { IconCheck, IconClock, IconClose, IconHelp, IconMessage, IconRefresh } from '../../ui/icons.tsx';
import { InlineError } from '../../ui/InlineError.tsx';
import { Sheet } from '../../ui/Sheet.tsx';
import { TopBar } from '../../ui/TopBar.tsx';
import { useApi } from '../ApiContext.tsx';
import { resetJourney } from '../resetJourney.ts';
import { useScanResults } from '../ScanResultsContext.tsx';
import { pathOf } from '../steps.ts';
import { useAction } from '../useAction.ts';
import { useStepEntered } from '../useStepEntered.ts';

interface Outcome { status: AppStatus; customerMessageKey: string }
type Tone = 'green' | 'orange' | 'red';

const COPY: Record<string, { icon: () => ReactElement; tone: Tone; title: MessageKey }> = {
  'status.approved': { icon: IconCheck, tone: 'green', title: 'status.approved.title' },
  'status.inReview': { icon: IconClock, tone: 'orange', title: 'status.inReview.title' },
  'status.rejected.underAge': { icon: IconClose, tone: 'red', title: 'status.rejected.title' },
  'status.rejected.expired': { icon: IconClose, tone: 'red', title: 'status.rejected.title' },
  'status.rejected.other': { icon: IconClose, tone: 'red', title: 'status.rejected.title' },
};

/** Any key the client does not know is shown as the neutral in-review message, never as a raw key. */
const keyOf = (k: string): MessageKey => (k in COPY ? (k as MessageKey) : 'status.inReview');

/**
 * Final step and `/apply/status/:reference` (no session needed), in the Figma's three outcome layouts:
 * approved (account number, sent by SMS), in review (we'll SMS you within a day), not approved (reason,
 * try another ID, visit a branch). Shows the server's customer message only: the server decides what the
 * customer may know.
 */
export function Status() {
  const api = useApi();
  const navigate = useNavigate();
  const store = useScanResults();
  const { reference: param } = useParams();
  const reference = param ?? loadSession()?.reference ?? '';
  const fromSubmit = (useLocation().state as { result?: Outcome } | null)?.result ?? null;
  const [outcome, setOutcome] = useState<Outcome | null>(fromSubmit);
  const [branchOpen, setBranchOpen] = useState(false);
  const { pending, error, run } = useAction();
  const loaded = useRef(false);
  useStepEntered('status', param === undefined);

  /** Forgets this application in the tab (session, scan results, photos) and starts over. */
  const startNew = () => {
    resetJourney();
    store.releaseImages();
    navigate(pathOf('welcome'));
  };

  const check = () => {
    if (!reference) return;
    void run(async () => {
      const r = await api.status(reference);
      setOutcome({ status: r.status, customerMessageKey: r.customerMessageKey });
    });
  };

  useEffect(() => {
    if (loaded.current || outcome || !reference) return; // opened by link: look it up straight away
    loaded.current = true;
    check();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const key = outcome ? keyOf(outcome.customerMessageKey) : null;
  const view = key ? COPY[key]! : { icon: IconClock, tone: 'orange' as const, title: 'status.inReview.title' as const };
  const Icon = view.icon;

  let actions: ReactElement;
  if (view.tone === 'green') {
    actions = <Button variant="success" onClick={startNew}>{t('status.open')}</Button>;
  } else if (view.tone === 'red') {
    actions = (
      <>
        <Button onClick={startNew}><BiLabel k="status.tryAnother" /></Button>
        <Button variant="plain" onClick={() => setBranchOpen(true)}>{t('status.branch')}</Button>
      </>
    );
  } else {
    actions = (
      <>
        <Button onClick={check} pending={pending} icon={<IconRefresh />}>{t('status.check')}</Button>
        <Button variant="plain" onClick={startNew}>{t('status.startNew')}</Button>
      </>
    );
  }

  return (
    <div className="screen">
      <TopBar progress={4} readAloud={{ km: km[view.title], en: t(view.title) }} />
      <main className="content status" data-tone={view.tone}>
        <div className={`badge big ${view.tone}`} aria-hidden="true"><Icon /></div>
        <Bi k={view.title} as="h1" className="lt" />
        <p className="sub" role="status">{key ? t(key) : t('status.checking')}</p>
        {view.tone === 'green' && (
          <>
            <div className="ref-card">
              <span className="ref-label">{t('status.refCode')}</span>
              <span className="ref-code">{reference}</span>
            </div>
            <p className="ok-note"><IconMessage />{t('status.sms')}</p>
          </>
        )}
        {view.tone === 'orange' && (
          <>
            <div className="note-card orange"><IconMessage /><span>{t('status.smsSoon')}</span></div>
            <p className="ref-small">{t('status.reference')}: <strong>{reference}</strong></p>
          </>
        )}
        {view.tone === 'red' && <p className="ref-small">{t('status.reference')}: <strong>{reference}</strong></p>}
        {error != null && <InlineError>{t('status.checkFailed')}</InlineError>}
      </main>
      <div className="bt">{actions}</div>
      <Sheet open={branchOpen} onClose={() => setBranchOpen(false)} icon={<IconHelp />} title={t('status.branch')}>
        <p>{t('status.branchBody')}</p>
      </Sheet>
    </div>
  );
}
