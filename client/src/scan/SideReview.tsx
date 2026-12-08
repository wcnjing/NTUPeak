import type { FieldMap, ScanResponse, Side } from '@ntupeak/shared';
import { t } from '../i18n/t.ts';
import { Button } from '../ui/Button.tsx';
import { GroupedList } from '../ui/GroupedList.tsx';
import { IconCamera, IconShield, IconWarn } from '../ui/icons.tsx';
import { IconTile } from '../ui/IconTile.tsx';
import { Row } from '../ui/Row.tsx';
import { FieldRows } from './FieldRows.tsx';
import { usePreview } from './usePreview.ts';

/**
 * One side's photo, server message and read values. While `response` is null (upload in flight) it shows the
 * on-device preview greyed with "Checking…", or a spinner if there is no preview (yet). `onRescan` adds an inline
 * "Scan again" button (used when several sides are listed together).
 */
export function SideReview({ side, response, imageUrl, preview, onRescan }: {
  side: Side;
  response: ScanResponse | null;
  imageUrl: string | null;
  preview?: Promise<FieldMap> | null;
  onRescan?: () => void;
}) {
  const previewFields = usePreview(response ? null : preview);
  const status = response?.sideStatus;
  return (
    <>
      {imageUrl && (
        <GroupedList><div className="photos"><img className="shot-img" src={imageUrl} alt={t(`confirm.photo.${side}`)} /></div></GroupedList>
      )}
      {status === 'NEEDS_RESCAN' && (
        <GroupedList>
          <Row icon={<IconTile color="orange"><IconWarn /></IconTile>} title={t(`rescan.${response!.rescanReason ?? 'LOW_CONFIDENCE'}`)} />
        </GroupedList>
      )}
      {status === 'HANDED_OFF' && (
        <GroupedList>
          <Row icon={<IconTile color="green"><IconShield /></IconTile>} title={t('handoff.body')} />
        </GroupedList>
      )}
      {!response && (
        <p className="checking" role="status">
          {!previewFields && <span className="spinner" aria-hidden="true" />}
          <span>{t('confirm.checking')}</span>
        </p>
      )}
      {response
        ? <FieldRows side={side} fields={response.merged} lowConfidence={response.lowConfidence} />
        : previewFields && <FieldRows side={side} fields={previewFields} lowConfidence={[]} preview />}
      {onRescan && <Button variant="plain" icon={<IconCamera />} onClick={onRescan}>{t('confirm.rescan')}</Button>}
    </>
  );
}
