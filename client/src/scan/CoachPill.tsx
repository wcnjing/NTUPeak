import type { ReactElement } from 'react';
import type { MessageKey } from '../i18n/t.ts';
import { Bi } from '../ui/Bi.tsx';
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
  let key: MessageKey = 'scan.looking';
  if (visual === 'done') { Icon = IconCheck; key = 'scan.gotIt'; }
  else if (visual === 'hold') { Icon = IconHand; key = 'scan.hold'; }
  else if (visual === 'reading') { Icon = IconFrame; key = 'scan.reading'; }
  else if (visual === 'adjust' && coachKey) { Icon = COACH_ICON[coachKey]; key = coachKey; }
  return (
    <div className="pill" role="status" aria-live="polite">
      {/* keyed so each new message fades in (0.2 s) instead of swapping instantly */}
      <span className="pill-in" key={key}>
        <span className="dot"><Icon /></span>
        <span className="tx"><Bi k={key} /></span>
      </span>
    </div>
  );
}
