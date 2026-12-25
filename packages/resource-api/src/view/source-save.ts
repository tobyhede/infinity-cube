/**
 * What a source-edited view's Save decides, outside React (ADR 0184): how the
 * edit settles once the Save lands.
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
