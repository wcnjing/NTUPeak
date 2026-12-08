import { useEffect, useRef, useState, type ReactElement } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router';
import type { AppStatus } from '@ntupeak/shared';
import { loadSession } from '../../api/session.ts';
import { t, type MessageKey } from '../../i18n/t.ts';
import { Button } from '../../ui/Button.tsx';
import { IconCheck, IconClock, IconClose, IconRefresh } from '../../ui/icons.tsx';
import { InlineError } from '../../ui/InlineError.tsx';
import { useApi } from '../ApiContext.tsx';
import { resetJourney } from '../resetJourney.ts';
import { useScanResults } from '../ScanResultsContext.tsx';
import { pathOf } from '../steps.ts';
import { useAction } from '../useAction.ts';
import { useStepEntered } from '../useStepEntered.ts';

interface Outcome { status: AppStatus; customerMessageKey: string }

const COPY: Record<string, { icon: () => ReactElement; tone: 'green' | 'blue' | 'red' }> = {
  'status.approved': { icon: IconCheck, tone: 'green' },
  'status.inReview': { icon: IconClock, tone: 'blue' },
  'status.rejected.underAge': { icon: IconClose, tone: 'red' },
  'status.rejected.expired': { icon: IconClose, tone: 'red' },
  'status.rejected.other': { icon: IconClose, tone: 'red' },
};

/** Any key the client does not know is shown as the neutral in-review message, never as a raw key. */
const keyOf = (k: string): MessageKey => (k in COPY ? (k as MessageKey) : 'status.inReview');

/**
 * Final step and `/apply/status/:reference` (no session needed). Shows the server's customer message only
 * (the server decides what the customer may know) and the reference code in large type.
 */
export function Status() {
  const api = useApi();
  const navigate = useNavigate();
  const store = useScanResults();
  const { reference: param } = useParams();
  const reference = param ?? loadSession()?.reference ?? '';
  const fromSubmit = (useLocation().state as { result?: Outcome } | null)?.result ?? null;
  const [outcome, setOutcome] = useState<Outcome | null>(fromSubmit);
  const { pending, error, run } = useAction();
  const loaded = useRef(false);
  useStepEntered('status', param === undefined);

  /** Forgets this application in the tab (session, scan results, photos, typed details) and starts over. */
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
  const view = key ? COPY[key]! : null;
  const Icon = view?.icon ?? IconClock;

  return (
    <div className="screen">
      <main className="content status" data-tone={view?.tone ?? 'blue'}>
        <span className="status-ic"><Icon /></span>
        <h1 className="lt">{t('status.title')}</h1>
        <p className="status-msg" role="status">{key ? t(key) : t('status.checking')}</p>
        <p className="status-ref-label">{t('status.reference')}</p>
        <p className="status-ref">{reference}</p>
        <p className="sub">{t('status.saveCode')}</p>
        {error != null && <InlineError>{t('status.checkFailed')}</InlineError>}
      </main>
      <div className="bt">
        <Button onClick={check} pending={pending} icon={<IconRefresh />}>{t('status.check')}</Button>
        <Button variant="plain" onClick={startNew}>{t('status.startNew')}</Button>
      </div>
    </div>
  );
}
