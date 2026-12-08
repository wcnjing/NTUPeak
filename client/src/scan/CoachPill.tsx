import type { ReactElement } from 'react';
import { t } from '../i18n/t.ts';
import { IconBulb, IconCheck, IconFrame, IconHand, IconSun } from '../ui/icons.tsx';
import type { CoachingKey } from './coaching';
import type { ScanVisual } from './coachingDisplay';

export type { ScanVisual } from './coachingDisplay';

const COACH_ICON: Record<CoachingKey, () => ReactElement> = {
  'coach.notInFrame': IconFrame,
  'coach.tooDark': IconBulb,
  'coach.tooBright': IconSun,
  'coach.glare': IconSun,
  'coach.blur': IconHand,
  'coach.text': IconFrame,
};

/** Frosted label above the guide frame: icon + short phrase, so colour never carries meaning alone. */
export function CoachPill({ visual, coachKey }: { visual: ScanVisual; coachKey: CoachingKey | null }) {
  let Icon: () => ReactElement = IconFrame;
  let text = t('scan.looking');
  if (visual === 'done') { Icon = IconCheck; text = t('scan.gotIt'); }
  else if (visual === 'hold') { Icon = IconHand; text = t('scan.hold'); }
  else if (visual === 'reading') { Icon = IconFrame; text = t('scan.reading'); }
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
