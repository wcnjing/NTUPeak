import type { FieldMap, FieldName, Side } from '@ntupeak/shared';
import { t, type MessageKey } from '../i18n/t.ts';

/** Display order of read fields (a side shows the ones it has). */
const ORDER: readonly FieldName[] = [
  'fullName', 'printedName', 'printedNameKhmer', 'dateOfBirth', 'printedDateOfBirth',
  'documentNumber', 'expiryDate', 'sex', 'nationality',
];
const DATES: ReadonlySet<FieldName> = new Set(['dateOfBirth', 'expiryDate', 'printedDateOfBirth']);
const SMALL: ReadonlySet<FieldName> = new Set(['sex', 'nationality']);

export interface DisplayRow { name: FieldName; label: string; value: string; low: boolean; small: boolean }

/** ISO `1999-03-14` → `14 Mar 1999`; anything else is shown as read. */
export function formatDate(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  const month = m ? t('date.months').split(' ')[Number(m[2]) - 1] : undefined;
  return m && month ? `${Number(m[3])} ${month} ${m[1]}` : iso;
}

function labelOf(name: FieldName, side: Side): string {
  if (name === 'documentNumber') return t(side === 'page' ? 'field.passportNumber' : 'field.idNumber');
  return t(`field.${name}` as MessageKey);
}

function valueOf(name: FieldName, value: string | null): string {
  if (value === null) return t('confirm.notRead');
  if (DATES.has(name)) return formatDate(value);
  if (name === 'sex' && (value === 'M' || value === 'F')) return t(`sex.${value}`);
  return value;
}

/** Rows to show for a side: every read field plus any low-confidence field the read is missing. */
export function displayRows(side: Side, fields: FieldMap, lowConfidence: readonly FieldName[]): DisplayRow[] {
  return ORDER.filter((name) => fields[name] !== undefined || lowConfidence.includes(name)).map((name) => ({
    name,
    label: labelOf(name, side),
    value: valueOf(name, fields[name]?.value ?? null),
    low: lowConfidence.includes(name),
    small: SMALL.has(name),
  }));
}
