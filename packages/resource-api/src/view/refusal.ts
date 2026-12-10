import type { Answer } from '../domain';

/** The refusal a plugin shows where its Claim is refused because another change is running. */
export const BUSY_REFUSAL = 'Another change is still being made. Try again when it ends.';

/** The words of a settled commit's refusal, or `null` where it completed or changed nothing. */
export const refusalOf = (answer: Answer): string | null =>
  answer === 'completed' || answer === 'unchanged' ? null : answer.refused;
