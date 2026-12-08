import type { FieldMap, FieldName, Side } from '@ntupeak/shared';
import { t } from '../i18n/t.ts';
import { GroupedList } from '../ui/GroupedList.tsx';
import { IconWarn } from '../ui/icons.tsx';
import { displayRows } from './fieldDisplay.ts';

/** Read-only label/value rows. Low-confidence rows get a warning; `preview` rows are greyed until the server answers. */
export function FieldRows({ side, fields, lowConfidence, preview }: {
  side: Side; fields: FieldMap; lowConfidence: readonly FieldName[]; preview?: boolean;
}) {
  const rows = displayRows(side, fields, lowConfidence);
  if (rows.length === 0) return null;
  return (
    <GroupedList plain>
      {rows.map((r) => (
        <div key={r.name} className={['r', 'kv', r.low && 'low', r.small && 'r-small', preview && 'preview'].filter(Boolean).join(' ')}>
          <span className="k">{r.label}</span>
          <span className="val">
            <span className="v1">{r.value}</span>
            {r.low && <small className="chk-note"><IconWarn /><span>{t('confirm.pleaseCheck')}</span></small>}
          </span>
        </div>
      ))}
    </GroupedList>
  );
}
