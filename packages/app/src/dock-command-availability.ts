import type { UUID } from '@project/core';
import type { AuthoringAvailability } from './authoring-availability';
import type { DockResourcesList, DockSpace } from './components/command-dock-chrome';

interface DockCommandFacts {
  readonly availability: Pick<
    AuthoringAvailability,
    'chromeTitleEdit' | 'deleteResource' | 'leaveMap' | 'present'
  >;
  readonly spaceId: UUID;
  readonly metaSpaceId: UUID | null;
  readonly exiting: UUID | null;
  readonly presenting: boolean;
  readonly hasEdges: boolean;
}

interface DockCommandSwitches {
  readonly rename: DockSpace['onRename'];
  readonly deleteResource: DockResourcesList['onDelete'];
  readonly exitDisabled: boolean;
  readonly presentDisabled: boolean;
}

export function dockCommandAvailability(
  facts: DockCommandFacts,
  rename: DockSpace['onRename'],
  deleteResource: DockResourcesList['onDelete'],
): DockCommandSwitches {
  const { availability, spaceId, metaSpaceId, exiting, presenting, hasEdges } = facts;
  return {
    rename: availability.chromeTitleEdit ? rename : null,
    deleteResource: availability.deleteResource ? deleteResource : undefined,
    exitDisabled:
      metaSpaceId === null || spaceId === metaSpaceId || exiting !== null || !availability.leaveMap,
    presentDisabled: !presenting && (!availability.present || !hasEdges),
  };
}
