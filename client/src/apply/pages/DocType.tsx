import { useState } from 'react';
import { useNavigate } from 'react-router';
import type { DocumentType } from '@ntupeak/shared';
import { loadSession, saveSession } from '../../api/session.ts';
import { t } from '../../i18n/t.ts';
import { GroupedList } from '../../ui/GroupedList.tsx';
import { IconCheck, IconId, IconPassport } from '../../ui/icons.tsx';
import { IconTile } from '../../ui/IconTile.tsx';
import { InlineError } from '../../ui/InlineError.tsx';
import { ChoiceRow } from '../../ui/Row.tsx';
import { useApi } from '../ApiContext.tsx';
import { StepLayout } from '../StepLayout.tsx';
import { pathOf } from '../steps.ts';
import { useAction } from '../useAction.ts';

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
      navigate(pathOf('prepare'));
    });
  };

  return (
    <StepLayout
      step="docType" icon={<IconId />} title={t('docType.title')} subtitle={t('docType.subtitle')}
      primary={{ label: t('common.continue'), onClick: next, disabled: !choice, pending }}
    >
      <GroupedList role="radiogroup" label={t('docType.title')}>
        <ChoiceRow
          selected={choice === 'ID_CARD'} onSelect={() => setChoice('ID_CARD')} check={<IconCheck />}
          icon={<IconTile><IconId /></IconTile>} title={t('docType.idCard')} detail={t('docType.idCardHint')}
        />
        <ChoiceRow
          selected={choice === 'PASSPORT'} onSelect={() => setChoice('PASSPORT')} check={<IconCheck />}
          icon={<IconTile><IconPassport /></IconTile>} title={t('docType.passport')} detail={t('docType.passportHint')}
        />
      </GroupedList>
      {error != null && <InlineError>{t('error.generic')}</InlineError>}
    </StepLayout>
  );
}
