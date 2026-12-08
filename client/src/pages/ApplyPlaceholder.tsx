import { loadSession } from '../api/session.ts';
import { t } from '../i18n/t.ts';

/** Temporary /apply/* page; Task B2 replaces it with the step router. Shows the resumed step. */
export function ApplyPlaceholder() {
  const s = loadSession();
  return <main><h1>{t('app.title')}</h1><p>{t('placeholder.apply', { step: s?.step ?? 'welcome' })}</p></main>;
}
