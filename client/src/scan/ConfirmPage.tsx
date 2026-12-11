import type { FieldMap, ScanResponse, Side } from '@ntupeak/shared';
import type { ReactNode } from 'react';
import { BiLabel } from '../ui/Button.tsx';
import { useApi } from '../apply/ApiContext.tsx';
import { StepLayout, type PrimaryAction } from '../apply/StepLayout.tsx';
import { useAction } from '../apply/useAction.ts';
import { t, type MessageKey } from '../i18n/t.ts';
import { Footnote } from '../ui/GroupedList.tsx';
import { IconCamera, IconLock, IconShield, IconWarn } from '../ui/icons.tsx';
import { InlineError } from '../ui/InlineError.tsx';
import { SideReview } from './SideReview.tsx';

/**
 * Confirm-or-rescan for one side. Read values can't be edited: OK → "Yes, this is correct" / "Scan again";
 * NEEDS_RESCAN → the reason and "Scan again" only; HANDED_OFF → "We'll check this for you" + Continue.
 * Confirming (and Continue) calls `confirmSide` once, even on a double tap, then `onConfirmed`.
 * `response` is null while the upload is in flight; `preview` (on-device OCR) fills the rows greyed meanwhile.
 */
export function ConfirmPage({ side, response, imageUrl, onRescan, onConfirmed, preview }: {
  side: Side;
  response: ScanResponse | null;
  imageUrl: string | null;
  onRescan: () => void;
  onConfirmed: () => void;
  preview?: Promise<FieldMap> | null;
}) {
  const api = useApi();
  const { pending, error, run } = useAction();
  const confirm = () => { void run(async () => { await api.confirmSide(side); onConfirmed(); }); };

  const status = response?.sideStatus;
  let title: MessageKey = 'confirm.title';
  let icon: ReactNode = null;
  let primary: PrimaryAction = { label: t('confirm.yes'), onClick: confirm, pending, disabled: !response, variant: 'success' };
  let secondary: { label: ReactNode; onClick: () => void } | undefined = response ? { label: <BiLabel k="confirm.rescan" />, onClick: onRescan } : undefined;
  if (status === 'NEEDS_RESCAN') {
    title = 'rescan.title';
    icon = <IconWarn />;
    primary = { label: <BiLabel k="confirm.rescan" />, onClick: onRescan, icon: <IconCamera /> };
    secondary = undefined;
  } else if (status === 'HANDED_OFF') {
    title = 'handoff.title';
    icon = <IconShield />;
    primary = { label: <BiLabel k="common.continue" />, onClick: confirm, pending };
    secondary = undefined;
  }

  return (
    <StepLayout
      step="confirm" badge={icon} title={title} primary={primary} secondary={secondary} row={!!secondary}
      subtitle={status === 'NEEDS_RESCAN' ? t('scan.attempt', { n: response!.attemptNo }) : undefined}
    >
      <SideReview side={side} response={response} imageUrl={imageUrl} preview={preview} />
      {error != null && <InlineError>{t('error.generic')}</InlineError>}
      {status !== 'HANDED_OFF' && <Footnote icon={<IconLock />}>{t('confirm.lockNote')}</Footnote>}
    </StepLayout>
  );
}
