import type { StepId } from '../apply/steps.ts';
import { t } from '../i18n/t.ts';

/** Stand-in for journey steps a later task builds. */
export function ApplyPlaceholder({ step }: { step: StepId }) {
  return <main className="screen"><h1 className="lt">{t('app.title')}</h1><p className="sub">{t('placeholder.apply', { step })}</p></main>;
}
