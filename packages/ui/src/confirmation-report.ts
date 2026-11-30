import type { EntityActionOutcome, EntityActionReport } from './EntityActionsMenu';

export interface ActionReport {
  readonly id: string;
  readonly word: string;
}

export function confirmationReport(
  pressed: number,
  latest: number,
  words: EntityActionReport | undefined,
  id: string,
  outcome: EntityActionOutcome,
): ActionReport | null {
  return pressed === latest && words !== undefined ? { id, word: words[outcome] } : null;
}
