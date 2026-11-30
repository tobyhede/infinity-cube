import type { UUID } from '@project/core';
import type { CommandBroke, CommandDiscarded } from './command-outcomes';
import type { SpaceExitReport } from './components/command-dock-chrome';
import type { ExitSpaceResult } from './open-spaces';

export function dockExitOutcome(
  last: SpaceExitReport | null,
  outcome: ExitSpaceResult | CommandBroke | CommandDiscarded,
  spaceId: UUID,
  title: string,
): SpaceExitReport | null {
  return outcome.kind === 'warning' || outcome.kind === 'refused'
    ? { spaceId, title, outcome }
    : last;
}
