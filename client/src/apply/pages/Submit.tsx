import { Link, useNavigate } from 'react-router';
import { loadSession } from '../../api/session.ts';
import { ApiError } from '../../api/types.ts';
import { t } from '../../i18n/t.ts';
import { Footnote, GroupedList } from '../../ui/GroupedList.tsx';
import { IconCheck, IconFace, IconHome, IconId, IconLock, IconShield, IconWarn } from '../../ui/icons.tsx';
import { IconTile } from '../../ui/IconTile.tsx';
import { InlineError } from '../../ui/InlineError.tsx';
import { Row } from '../../ui/Row.tsx';
import { useApi } from '../ApiContext.tsx';
import { clearDraft, getDraft } from '../detailsDraft.ts';
import { missingLink } from '../missing.ts';
import { clearScanResults } from '../scanResults.ts';
import { useScanResults } from '../ScanResultsContext.tsx';
import { StepLayout } from '../StepLayout.tsx';
import { pathOf } from '../steps.ts';
import { useAction } from '../useAction.ts';

/** The server's 409 text for a non-draft application (server/src/applications/service.ts requireDraft). */
const ALREADY_SUBMITTED = 'application is no longer editable';

/**
 * Read-only summary of what will be sent, and the Submit button (single-flight). On success the stored scan
 * results, photos and typed details are dropped (the reference stays in the session for the status page).
 * A 409 lists each unfinished step as a link.
 */
export function Submit() {
  const api = useApi();
  const navigate = useNavigate();
  const store = useScanResults();
  const { pending, error, run } = useAction();
  const docType = loadSession()?.docType;
  const draft = getDraft();
  const names = error instanceof ApiError && error.status === 409 ? (error.body.missing ?? []) : [];
  const links = names.flatMap((name) => { const l = missingLink(name); return l ? [{ name, ...l }] : []; });
  // Only a list we can link to counts as "steps missing"; anything else is the generic error with retry.
  const missing = links.length > 0;

  /** Submitted (now or earlier): extracted values, photos and typed details must not linger in the browser. */
  const dropLocalData = () => {
    clearScanResults();
    store.releaseImages();
    clearDraft();
  };

  const send = () => {
    void run(async () => {
      let result;
      try {
        result = await api.submit();
      } catch (e) {
        // Already submitted (e.g. back button after a successful send): the application is no longer a draft.
        if (e instanceof ApiError && e.status === 409 && !e.body.missing && e.body.error === ALREADY_SUBMITTED) {
          dropLocalData();
          navigate(pathOf('status'), { replace: true });
          return;
        }
        throw e;
      }
      dropLocalData();
      navigate(pathOf('status'), { state: { result } });
    });
  };

  return (
    <StepLayout
      step="submit" icon={<IconShield />} title={t('submit.title')} subtitle={t('submit.subtitle')}
      primary={{ label: t('submit.send'), onClick: send, pending }}
    >
      <GroupedList>
        {docType && (
          <Row
            icon={<IconTile><IconId /></IconTile>} title={t('submit.document')}
            detail={t(docType === 'ID_CARD' ? 'submit.documentIdCard' : 'submit.documentPassport')}
          />
        )}
        <Row icon={<IconTile><IconFace /></IconTile>} title={t('submit.selfie')} detail={t('submit.selfieDone')} />
        {draft.address && <Row icon={<IconTile><IconHome /></IconTile>} title={t('submit.address')} detail={draft.address} />}
        {draft.occupation && <Row icon={<IconTile><IconCheck /></IconTile>} title={t('submit.occupation')} detail={t(`occupation.${draft.occupation}`)} />}
        {draft.purpose && <Row icon={<IconTile><IconCheck /></IconTile>} title={t('submit.purpose')} detail={t(`purpose.${draft.purpose}`)} />}
      </GroupedList>
      <Footnote icon={<IconLock />}>{t('submit.consent')}</Footnote>
      {error != null && !missing && <InlineError>{t('error.generic')}</InlineError>}
      {missing && (
        <>
          <InlineError>{t('submit.missingTitle')}</InlineError>
          <GroupedList plain>
            {links.map((l) => (
              <Link key={l.name} to={pathOf(l.step)} className="r r-link">
                <IconWarn /><span className="txt"><span className="ttl">{t(l.label)}</span></span>
              </Link>
            ))}
          </GroupedList>
        </>
      )}
    </StepLayout>
  );
}
