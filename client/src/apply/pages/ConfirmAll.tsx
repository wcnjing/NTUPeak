import type { Side } from '@ntupeak/shared';
import { t } from '../../i18n/t.ts';
import { SideReview } from '../../scan/SideReview.tsx';
import { Footnote, SectionHeader } from '../../ui/GroupedList.tsx';
import { IconCheck, IconLock } from '../../ui/icons.tsx';
import { InlineError } from '../../ui/InlineError.tsx';
import { useApi } from '../ApiContext.tsx';
import type { ScanResults } from '../scanResults.ts';
import { StepLayout } from '../StepLayout.tsx';
import { useAction } from '../useAction.ts';

/**
 * Several scanned sides on one screen (ID card front + back), each with its own "Scan again" until confirmed.
 * "Yes, this is correct" confirms every unconfirmed side once (single-flight), then calls `onDone`.
 */
export function ConfirmAll({ sides, results, images, onRescan, onSideConfirmed, onDone }: {
  sides: readonly Side[];
  results: ScanResults;
  images: Partial<Record<Side, string>>;
  onRescan: (side: Side) => void;
  onSideConfirmed: (side: Side) => void;
  onDone: () => void;
}) {
  const api = useApi();
  const { pending, error, run } = useAction();
  const confirm = () => {
    void run(async () => {
      for (const side of sides) {
        if (results[side]?.confirmed) continue;
        await api.confirmSide(side);
        onSideConfirmed(side); // a later failure won't resend this side
      }
      onDone();
    });
  };

  return (
    <StepLayout step="confirm" icon={<IconCheck />} title={t('confirm.title')} primary={{ label: t('confirm.yes'), onClick: confirm, pending }}>
      {sides.map((side) => {
        const r = results[side];
        if (!r) return null;
        return (
          <section key={side} aria-label={t(`scan.title.${side}`)}>
            <SectionHeader>{t(`scan.title.${side}`)}</SectionHeader>
            <SideReview
              side={side} response={r.response} imageUrl={images[side] ?? null}
              onRescan={r.confirmed || pending ? undefined : () => onRescan(side)}
            />
          </section>
        );
      })}
      {error != null && <InlineError>{t('error.generic')}</InlineError>}
      <Footnote icon={<IconLock />}>{t('confirm.lockNote')}</Footnote>
    </StepLayout>
  );
}
