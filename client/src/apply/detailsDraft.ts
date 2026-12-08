import type { Details } from '../api/types.ts';

/**
 * Details typed so far, held in memory only: Address stores its text here, Work adds the two choices and
 * saves everything with one idempotent PUT details call, Submit shows the summary and clears it.
 * Deliberately not in sessionStorage: a reload sends the customer back to Address instead of leaving
 * personal data in the browser.
 */
let draft: Partial<Details> = {};

export const getDraft = (): Partial<Details> => draft;
export const getDraftAddress = (): string | null => draft.address ?? null;
/** Sets the address (null clears the whole draft). */
export const setDraftAddress = (address: string | null): void => { draft = address === null ? {} : { ...draft, address }; };
export const setDraftChoices = (c: Pick<Details, 'occupation' | 'purpose'>): void => { draft = { ...draft, ...c }; };
export const clearDraft = (): void => { draft = {}; };
