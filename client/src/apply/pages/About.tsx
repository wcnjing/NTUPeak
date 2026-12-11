import { useState, type ReactElement } from 'react';
import { Link, useNavigate } from 'react-router';
import { OCCUPATIONS, PURPOSES } from '@ntupeak/shared';
import { ApiError } from '../../api/types.ts';
import { t, type MessageKey } from '../../i18n/t.ts';
import { Bi } from '../../ui/Bi.tsx';
import { GroupedList } from '../../ui/GroupedList.tsx';
import {
  IconBook, IconBriefcase, IconCoins, IconDots, IconLeaf, IconPerson, IconPin, IconSend, IconShop, IconSwap, IconWallet, IconWarn,
} from '../../ui/icons.tsx';
import { InlineError } from '../../ui/InlineError.tsx';
import { useApi } from '../ApiContext.tsx';
import { missingLink } from '../missing.ts';
import { PROVINCES } from '../provinces.ts';
import { clearScanResults } from '../scanResults.ts';
import { useScanResults } from '../ScanResultsContext.tsx';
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

/** The server's 409 text for a non-draft application (server/src/applications/service.ts requireDraft). */
const ALREADY_SUBMITTED = 'application is no longer editable';

function TileGroup<T extends string>({ label, options, icons, prefix, value, onChange }: {
  label: MessageKey; options: readonly T[]; icons: Record<T, () => ReactElement>;
  prefix: 'occupation' | 'purpose'; value: T | null; onChange: (v: T) => void;
}) {
  return (
    <>
      <h2 className="hdr"><Bi k={label} /></h2>
      <div className="choice-grid" role="radiogroup" aria-label={t(label)}>
        {options.map((o) => {
          const Icon: () => ReactElement = icons[o];
          return (
            <button key={o} type="button" role="radio" aria-checked={value === o} className="choice" onClick={() => onChange(o)}>
              <Icon /><span>{t(`${prefix}.${o}` as MessageKey)}</span>
            </button>
          );
        })}
      </div>
    </>
  );
}

/**
 * Figma screen 8 "About you": province, work and account use (taps only), then Send. Saves the details and
 * submits in one single-flight action (the details PUT is idempotent, so a retry is safe). A 409 lists each
 * unfinished step as a link; "already submitted" goes straight to the status page.
 */
export function About() {
  const api = useApi();
  const navigate = useNavigate();
  const store = useScanResults();
  const [province, setProvince] = useState('');
  const [occupation, setOccupation] = useState<Occupation | null>(null);
  const [purpose, setPurpose] = useState<Purpose | null>(null);
  const { pending, error, run } = useAction();
  const names = error instanceof ApiError && error.status === 409 ? (error.body.missing ?? []) : [];
  const links = names.flatMap((name) => { const l = missingLink(name); return l ? [{ name, ...l }] : []; });
  const missing = links.length > 0;

  /** Submitted (now or earlier): extracted values and photos must not linger in the browser. */
  const dropLocalData = () => {
    clearScanResults();
    store.releaseImages();
  };

  const ready = !!province && !!occupation && !!purpose;
  const send = () => {
    if (!ready) return;
    void run(async () => {
      let result;
      try {
        await api.saveDetails({ address: province, occupation, purpose });
        result = await api.submit();
      } catch (e) {
        // Already submitted (e.g. back button after a successful send): the application is no longer a draft.
        if (e instanceof ApiError && e.status === 409 && !e.body.missing && e.body.error === ALREADY_SUBMITTED) {
          dropLocalData();
          navigate(pathOf('status'), { replace: true });
          return;
        }
        throw e;
      }
      dropLocalData();
      navigate(pathOf('status'), { state: { result } });
    });
  };

  return (
    <StepLayout
      step="about" title="about.title"
      primary={{ label: t('about.send'), onClick: send, disabled: !ready, pending, icon: <IconSend /> }}
    >
      <GroupedList>
        <label className="fld province">
          <span className="itile"><IconPin /></span>
          <span className="txt">
            <span className="cap2"><Bi k="about.province" /></span>
            <select aria-label={t('about.province')} value={province} onChange={(e) => setProvince(e.target.value)}>
              <option value="" disabled>{t('about.choose')}</option>
              {PROVINCES.map((p) => <option key={p} value={p}>{p}</option>)}
            </select>
          </span>
        </label>
      </GroupedList>
      <TileGroup label="about.job" options={OCCUPATIONS} icons={OCCUPATION_ICON} prefix="occupation" value={occupation} onChange={setOccupation} />
      <TileGroup label="about.purpose" options={PURPOSES} icons={PURPOSE_ICON} prefix="purpose" value={purpose} onChange={setPurpose} />
      {error != null && !missing && <InlineError>{t('error.generic')}</InlineError>}
      {missing && (
        <>
          <InlineError>{t('submit.missingTitle')}</InlineError>
          <GroupedList plain>
            {links.map((l) => (
              <Link key={l.name} to={pathOf(l.step)} className="r r-link">
                <IconWarn /><span className="txt"><span className="ttl">{t(l.label)}</span></span>
              </Link>
            ))}
          </GroupedList>
        </>
      )}
    </StepLayout>
  );
}
