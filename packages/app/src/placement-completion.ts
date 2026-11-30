import type { ResourceId } from '@project/core';
import { authoringRefusalMessage } from './authoring-refusal';
import type { PendingContinuation } from './continuation';
import type { AuthoringResult } from './space-authoring';

interface PlacementCompletion {
  readonly message: string | null;
  readonly selected: ResourceId | null;
  readonly continuation: PendingContinuation | null;
}

export function placementCompletion(
  outcome: AuthoringResult,
  resourceId: ResourceId,
  focus: boolean,
): PlacementCompletion {
  if (outcome.kind !== 'completed') {
    return { message: authoringRefusalMessage(outcome), selected: null, continuation: null };
  }
  return {
    message: null,
    selected: resourceId,
    continuation: focus
      ? { target: { kind: 'resource', resourceId }, select: false, then: 'focus' }
      : null,
  };
}
