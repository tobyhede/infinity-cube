import type { Answer, Kept } from '@project/resource-api/domain';
import type { SpaceMapContent } from './domain';

export function mapToggle(
  commit: Kept<SpaceMapContent>['commit'],
  reason: string | undefined,
  report: (answer: Answer) => void,
) {
  if (commit === undefined && reason === undefined) return undefined;
  return {
    disabled: commit === undefined,
    description: reason,
    run: (next: SpaceMapContent) => {
      void commit?.(next).then(report);
    },
  };
}
