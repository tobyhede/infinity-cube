/**
 * What a source-edited view's Save decides, outside React (ADR 0184): how the
 * edit settles once the Save lands, and whether it commits Open (ADR 0191).
 */

/** The part of an edit a Save settles. */
export interface SavingEdit {
  readonly draft: string;
  readonly base: string;
  readonly saving: boolean;
}

/**
 * The edit once a Save of the draft `saved`, stored as `next`, settles: ended
 * where it landed and nothing was typed meanwhile; otherwise kept with Save
 * offered again, based on the saved text where the Save landed.
 */
export const settledEdit = <E extends SavingEdit>(
  now: E | null,
  refused: string | null,
  saved: string,
  next: string,
): E | null =>
  now === null || (refused === null && now.draft === saved)
    ? null
    : { ...now, base: refused === null ? next : now.base, saving: false };

/**
 * Whether a Save whose text was committed then commits Open (ADR 0191): where
 * the Save opens, its text was not refused, and the edit ends with it, the
 * draft `now` still the one `saved`. A draft typed while the Save ran keeps
 * the edit, so the Resource stays as it was until that edit ends.
 */
export const opensAfterSave = (
  opens: boolean,
  refused: string | null,
  now: string | undefined,
  saved: string,
): boolean => opens && refused === null && now === saved;

/** Commit Open where `opens`, answering its refusal; otherwise answer none. */
export const openWhere = (
  opens: boolean,
  commitOpen: () => Promise<string | null>,
): Promise<string | null> => (opens ? commitOpen() : Promise.resolve(null));
