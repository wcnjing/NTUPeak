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

/** The phrase the pill shows for this frame state (also what the voice guide says). */
export function pillKey(visual: ScanVisual, coachKey: CoachingKey | null): MessageKey {
  if (visual === 'done') return 'scan.gotIt';
  if (visual === 'hold') return 'scan.hold';
  if (visual === 'reading') return 'scan.reading';
  if (visual === 'adjust' && coachKey) return coachKey;
  return 'scan.looking';
}

const PILL_ICON: Partial<Record<MessageKey, () => ReactElement>> = { 'scan.gotIt': IconCheck, 'scan.hold': IconHand };

/** Frosted label above the guide frame: icon + short phrase, so colour never carries meaning alone. */
export function CoachPill({ visual, coachKey }: { visual: ScanVisual; coachKey: CoachingKey | null }) {
  const key = pillKey(visual, coachKey);
  const Icon = PILL_ICON[key] ?? (key in COACH_ICON ? COACH_ICON[key as CoachingKey] : IconFrame);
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
