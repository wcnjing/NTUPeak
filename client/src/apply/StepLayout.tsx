import type { ReactNode } from 'react';
import { useNavigate } from 'react-router';
import { km } from '../i18n/km.ts';
import { t, type MessageKey } from '../i18n/t.ts';
import { Bi } from '../ui/Bi.tsx';
import { Button } from '../ui/Button.tsx';
import { TopBar } from '../ui/TopBar.tsx';
import { useVoiceCoach, useVoiceSetting, type VoiceLine } from '../ui/useVoiceCoach.ts';
import { progressOf, type StepId } from './steps.ts';
import { useStepEntered } from './useStepEntered.ts';

export interface PrimaryAction {
  label: ReactNode;
  onClick: () => void;
  disabled?: boolean;
  pending?: boolean;
  icon?: ReactNode;
  variant?: 'filled' | 'success';
}

/**
 * Frame for every light journey step (Figma look): top bar (back, 4 progress dots, read aloud, language),
 * optional round picture badge, bilingual title, content, primary pill pinned bottom.
 * On mount it records the step: saves it into the session and posts STEP_ENTERED once (only when a session exists).
 * `voice` marks a hard step: the top bar's speaker switches the voice guide on/off, and the line is spoken
 * automatically while the guide is on. Without it, the speaker just reads the title when tapped.
 */
export function StepLayout({ step, badge, title, subtitle, primary, secondary, row, back = true, voice, children }: {
  step: StepId;
  badge?: ReactNode;
  title: MessageKey;
  subtitle?: ReactNode;
  primary: PrimaryAction;
  secondary?: { label: ReactNode; onClick: () => void };
  /** Secondary (outline) and primary side by side, as on the Figma check screen. */
  row?: boolean;
  back?: boolean;
  voice?: VoiceLine | null;
  children?: ReactNode;
}) {
  const navigate = useNavigate();
  useStepEntered(step);
  const [voiceOn, toggleVoice] = useVoiceSetting();
  const guided = voice !== undefined;
  useVoiceCoach(voice ?? null, guided && voiceOn);
  return (
    <div className="screen">
      <TopBar
        progress={progressOf(step).n} onBack={back ? () => navigate(-1) : undefined}
        readAloud={{ km: km[title], en: t(title) }} voice={guided ? { on: voiceOn, onToggle: toggleVoice } : undefined}
      />
      <main className="content">
        {badge && <div className="badge" aria-hidden="true">{badge}</div>}
        <Bi k={title} as="h1" className="lt" />
        {subtitle && <p className="sub">{subtitle}</p>}
        {children}
      </main>
      <div className={row ? 'bt row' : 'bt'}>
        {row && secondary && <Button variant="outline" onClick={secondary.onClick}>{secondary.label}</Button>}
        <Button
          onClick={primary.onClick} disabled={primary.disabled} pending={primary.pending} icon={primary.icon}
          variant={primary.variant}
        >
          {primary.label}
        </Button>
        {!row && secondary && <Button variant="plain" onClick={secondary.onClick}>{secondary.label}</Button>}
      </div>
    </div>
  );
}
