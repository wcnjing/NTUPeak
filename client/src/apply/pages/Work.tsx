import { useState, type ReactElement } from 'react';
import { Navigate, useNavigate } from 'react-router';
import { OCCUPATIONS, PURPOSES } from '@ntupeak/shared';
import { t, type MessageKey } from '../../i18n/t.ts';
import { SectionHeader } from '../../ui/GroupedList.tsx';
import {
  IconBook, IconBriefcase, IconCoins, IconDots, IconLeaf, IconPerson, IconShop, IconSwap, IconWallet,
} from '../../ui/icons.tsx';
import { InlineError } from '../../ui/InlineError.tsx';
import { useApi } from '../ApiContext.tsx';
import { getDraftAddress, setDraftChoices } from '../detailsDraft.ts';
import { StepLayout } from '../StepLayout.tsx';
import { pathOf } from '../steps.ts';
import { useAction } from '../useAction.ts';

type Occupation = (typeof OCCUPATIONS)[number];
type Purpose = (typeof PURPOSES)[number];

const OCCUPATION_ICON: Record<Occupation, () => ReactElement> = {
  STUDENT: IconBook, EMPLOYEE: IconBriefcase, SELF_EMPLOYED: IconPerson, BUSINESS_OWNER: IconShop,
  FARMER: IconLeaf, UNEMPLOYED: IconPerson, OTHER: IconDots,
};
const PURPOSE_ICON: Record<Purpose, () => ReactElement> = {
  SAVINGS: IconCoins, SALARY: IconWallet, PAYMENTS: IconWallet, BUSINESS: IconShop, REMITTANCE: IconSwap,
};

function ChoiceGrid<T extends string>({ label, options, icons, prefix, value, onChange }: {
  label: string; options: readonly T[]; icons: Record<T, () => ReactElement>;
  prefix: 'occupation' | 'purpose'; value: T | null; onChange: (v: T) => void;
}) {
  return (
    <>
      <SectionHeader>{label}</SectionHeader>
      <div className="choice-grid" role="radiogroup" aria-label={label}>
        {options.map((o) => {
          const Icon: () => ReactElement = icons[o];
          return (
            <button
              key={o} type="button" role="radio" aria-checked={value === o} className="choice"
              onClick={() => onChange(o)}
            >
              <Icon /><span>{t(`${prefix}.${o}` as MessageKey)}</span>
            </button>
          );
        })}
      </div>
    </>
  );
}

/**
 * Occupation + purpose (two choices, no text fields). Saves address, occupation and purpose with one
 * saveDetails call (the server's PUT is idempotent, so a retry after a failure is safe).
 */
export function Work() {
  const api = useApi();
  const navigate = useNavigate();
  const [occupation, setOccupation] = useState<Occupation | null>(null);
  const [purpose, setPurpose] = useState<Purpose | null>(null);
  const { pending, error, run } = useAction();
  const address = getDraftAddress();
  if (!address) return <Navigate to={pathOf('address')} replace />; // e.g. after a reload: the address is not stored

  const next = () => {
    if (!occupation || !purpose) return;
    void run(async () => {
      await api.saveDetails({ address, occupation, purpose });
      setDraftChoices({ occupation, purpose });
      navigate(pathOf('submit'));
    });
  };

  return (
    <StepLayout
      step="work" icon={<IconBriefcase />} title={t('work.title')}
      primary={{ label: t('common.continue'), onClick: next, disabled: !occupation || !purpose, pending }}
    >
      <ChoiceGrid label={t('work.occupation')} options={OCCUPATIONS} icons={OCCUPATION_ICON} prefix="occupation" value={occupation} onChange={setOccupation} />
      <ChoiceGrid label={t('work.purpose')} options={PURPOSES} icons={PURPOSE_ICON} prefix="purpose" value={purpose} onChange={setPurpose} />
      {error != null && <InlineError>{t('error.generic')}</InlineError>}
    </StepLayout>
  );
}
