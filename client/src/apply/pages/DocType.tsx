import { useState, type ReactElement } from 'react';
import { BiLabel } from '../../ui/Button.tsx';
import { useNavigate } from 'react-router';
import type { DocumentType } from '@ntupeak/shared';
import { loadSession, saveSession } from '../../api/session.ts';
import { t } from '../../i18n/t.ts';
import { Bi } from '../../ui/Bi.tsx';
import { IconCheck, IconHand, IconId, IconPassport, IconSun } from '../../ui/icons.tsx';
import { InlineError } from '../../ui/InlineError.tsx';
import { useApi } from '../ApiContext.tsx';
import { StepLayout } from '../StepLayout.tsx';
import { firstScanStep, pathOf } from '../steps.ts';
import { useAction } from '../useAction.ts';

const OPTIONS: { value: DocumentType; icon: () => ReactElement; k: 'docType.idCard' | 'docType.passport' }[] = [
  { value: 'ID_CARD', icon: IconId, k: 'docType.idCard' },
  { value: 'PASSPORT', icon: IconPassport, k: 'docType.passport' },
];

/** Figma screen 3: two picture tiles and two tips (the old "Before you scan" screen folded in), then the camera. */
export function DocType() {
  const api = useApi();
  const navigate = useNavigate();
  const [choice, setChoice] = useState<DocumentType | null>(() => loadSession()?.docType ?? null);
  const { pending, error, run } = useAction();

  const next = () => {
    if (!choice) return;
    void run(async () => {
      await api.setDocumentType(choice);
      const s = loadSession();
      if (s) saveSession({ ...s, docType: choice });
      navigate(pathOf(firstScanStep(choice)!));
    });
  };

  return (
    <StepLayout
      step="docType" title="docType.title" subtitle={t('docType.subtitle')}
      primary={{ label: <BiLabel k="common.continue" />, onClick: next, disabled: !choice, pending }}
    >
      <div className="doc-tiles" role="radiogroup" aria-label={t('docType.title')}>
        {OPTIONS.map(({ value, icon: Icon, k }) => (
          <button
            key={value} type="button" role="radio" aria-checked={choice === value} className="doc-tile"
            onClick={() => setChoice(value)}
          >
            <span className="doc-pic"><Icon /></span>
            <Bi k={k} />
            {choice === value && <span className="doc-chk" aria-hidden="true"><IconCheck /></span>}
          </button>
        ))}
      </div>
      <ul className="tips">
        <li><span className="tip-ic sun"><IconSun /></span>{t('docType.tipLight')}</li>
        <li><span className="tip-ic hand"><IconHand /></span>{t('docType.tipFingers')}</li>
      </ul>
      {error != null && <InlineError>{t('error.generic')}</InlineError>}
    </StepLayout>
  );
}
