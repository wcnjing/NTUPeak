import type { ReactElement } from 'react';
import type { TimeoutReason } from '@ntupeak/shared';
import { t } from '../i18n/t.ts';
import { Button } from '../ui/Button.tsx';
import { IconBulb, IconCamera, IconClock, IconFrame, IconHand, IconSun } from '../ui/icons.tsx';
import { Sheet } from '../ui/Sheet.tsx';

const REASON_ICON: Record<TimeoutReason, () => ReactElement> = {
  GLARE: IconSun, TOO_DARK: IconBulb, TOO_BRIGHT: IconSun, BLUR: IconHand, NOT_IN_FRAME: IconFrame, UNSTEADY: IconHand,
  TEXT_UNREADABLE: IconFrame,
};

/**
 * Bottom sheet shown when a scan session times out. `reason` null = legacy wording only
 * ("Scan timed out. Try again."); otherwise the reason's icon and one sentence on what to change.
 * Dismissing the sheet (backdrop / Escape) counts as Try again.
 */
export function TimeoutSheet({ reason, onRetry, manualAvailable, onManual }: {
  reason: TimeoutReason | null; onRetry: () => void; manualAvailable: boolean; onManual: () => void;
}) {
  const Icon = reason ? REASON_ICON[reason] : IconClock;
  const actions = manualAvailable
    ? <>
        <Button onClick={onManual} icon={<IconCamera />}>{t('scan.manual')}</Button>
        <Button variant="plain" onClick={onRetry}>{t('common.tryAgain')}</Button>
      </>
    : <Button onClick={onRetry}>{t('common.tryAgain')}</Button>;
  return (
    <Sheet
      open onClose={onRetry} tone="warn" icon={<Icon />}
      title={reason ? t(`timeout.title.${reason}`) : t('timeout.legacy')}
      actions={actions}
    >
      {reason && <p>{t(`timeout.${reason}`)}</p>}
    </Sheet>
  );
}
