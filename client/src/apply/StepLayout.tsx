import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router';
import { loadSession, saveSession } from '../api/session.ts';
import { t } from '../i18n/t.ts';
import { Button } from '../ui/Button.tsx';
import { IconBack, IconHelp } from '../ui/icons.tsx';
import { IconTile } from '../ui/IconTile.tsx';
import { Sheet } from '../ui/Sheet.tsx';
import { useApi } from './ApiContext.tsx';
import { progressOf, type StepId } from './steps.ts';

export interface PrimaryAction {
  label: string;
  onClick: () => void;
  disabled?: boolean;
  pending?: boolean;
  icon?: ReactNode;
}

/**
 * Frame for every journey step: nav bar (‹ Back, "n of 6", help), large title, content, primary button pinned bottom.
 * On mount it records the step: saves it into the session and posts STEP_ENTERED once (only when a session exists).
 */
export function StepLayout({ step, icon, title, subtitle, primary, secondary, back = true, children }: {
  step: StepId;
  icon: ReactNode;
  title: string;
  subtitle?: ReactNode;
  primary: PrimaryAction;
  secondary?: { label: string; onClick: () => void };
  back?: boolean;
  children?: ReactNode;
}) {
  const api = useApi();
  const navigate = useNavigate();
  const [helpOpen, setHelpOpen] = useState(false);
  const entered = useRef<StepId | null>(null);

  useEffect(() => {
    if (entered.current === step) return; // StrictMode re-runs effects; post once per step
    entered.current = step;
    const s = loadSession();
    if (!s) return;
    saveSession({ ...s, step });
    api.stepEntered(step).catch(() => { /* analytics only: never block the customer */ });
  }, [api, step]);

  const { n, of } = progressOf(step);
  return (
    <div className="screen">
      <nav className="nb">
        {back
          ? <button type="button" className="nb-btn back" onClick={() => navigate(-1)}><IconBack />{t('common.back')}</button>
          : <span className="nb-spacer" />}
        <span className="mid">{t('nav.progress', { n, of })}</span>
        <button type="button" className="nb-btn q" aria-label={t('nav.help')} onClick={() => setHelpOpen(true)}><IconHelp /></button>
      </nav>
      <main className="content">
        <div className="title-row">
          {icon && <IconTile>{icon}</IconTile>}
          <h1 className="lt">{title}</h1>
        </div>
        {subtitle && <p className="sub">{subtitle}</p>}
        {children}
      </main>
      <div className="bt">
        <Button onClick={primary.onClick} disabled={primary.disabled} pending={primary.pending} icon={primary.icon}>
          {primary.label}
        </Button>
        {secondary && <Button variant="plain" onClick={secondary.onClick}>{secondary.label}</Button>}
      </div>
      <Sheet open={helpOpen} onClose={() => setHelpOpen(false)} icon={<IconHelp />} title={t('help.title')}>
        <p>{t('help.body')}</p>
      </Sheet>
    </div>
  );
}
