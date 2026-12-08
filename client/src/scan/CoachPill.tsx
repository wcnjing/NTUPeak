import type { ReactElement } from 'react';
import { t } from '../i18n/t.ts';
import { IconBulb, IconCheck, IconFrame, IconHand, IconSun } from '../ui/icons.tsx';
import type { CoachingKey } from './coaching';

/** What the frame shows: white corners (looking), orange (adjust), green (hold / done). */
export type ScanVisual = 'looking' | 'adjust' | 'hold' | 'done';

const COACH_ICON: Record<CoachingKey, () => ReactElement> = {
  'coach.notInFrame': IconFrame,
  'coach.tooDark': IconBulb,
  'coach.tooBright': IconSun,
  'coach.glare': IconSun,
  'coach.blur': IconHand,
};

/** Frosted label above the guide frame: icon + short phrase, so colour never carries meaning alone. */
export function CoachPill({ visual, coachKey }: { visual: ScanVisual; coachKey: CoachingKey | null }) {
  let Icon: () => ReactElement = IconFrame;
  let text = t('scan.looking');
  if (visual === 'done') { Icon = IconCheck; text = t('scan.gotIt'); }
  else if (visual === 'hold') { Icon = IconHand; text = t('scan.hold'); }
  else if (visual === 'adjust' && coachKey) { Icon = COACH_ICON[coachKey]; text = t(coachKey); }
  return (
    <div className="pill" role="status" aria-live="polite">
      {/* keyed so each new message fades in (0.2 s) instead of swapping instantly */}
      <span className="pill-in" key={text}>
        <span className="dot"><Icon /></span>
        <span className="tx">{text}</span>
      </span>
    </div>
  );
}
