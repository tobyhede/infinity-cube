import { useEffect, useRef, useState } from 'react';
import type { UUID } from '@project/core';
import type { ObserverErrorReporter, SpaceSummary } from '@project/persistence';
import { referenceableReadStep, type ReferenceableReadState } from './referenceable-read-step';
import type { SpaceResourceAuthoring } from './space-resource-lifecycle';

export type ReferenceableSpacesSource = Pick<
  SpaceResourceAuthoring,
  'spaceSet' | 'referenceableSpaces'
>;

/**
 * The Spaces the Resources list offers, and when they are re-read.
 *
 * **A repository read rather than a derivation of this Space**, because the
 * Meta Space's Spaces are not this Space's Resources — ADR 0074 makes a Space
 * reachable through the Space Resources that reference it, and the list offers
 * the Spaces themselves so a reader can frame one that nothing here points at
 * yet. `referenceableSpaces` withholds the containing Space, which is the one
 * target that cannot work whatever else is stored.
 *
 * **Re-read on the lifecycle's epoch rather than on every working snapshot**:
 * the set only changes when a Space is created or destroyed, which happens
 * through the coordinated lifecycle, so one bump per such Edit costs one read
 * where keying on the snapshot would cost one per keystroke. The epoch is the
 * session's because the Edit that moves it is coordinated across Spaces, and
 * every open Space stays mounted with its own list.
 *
 * **The epoch invalidates rather than fetches.** Only the drawn Space
 * subscribes, a read first compares the epoch it last answered, and a Space
 * that was hidden across an Edit reads once, when it is shown — so one Edit is
 * one repository read however many Spaces are open.
 */
export function useReferenceableSpaces(
  active: boolean,
  source: ReferenceableSpacesSource,
  containingSpaceId: () => UUID,
  reportBreak: ObserverErrorReporter,
): readonly SpaceSummary[] {
  const [spaces, setSpaces] = useState<readonly SpaceSummary[]>([]);
  const current = useRef<ReferenceableReadState>({ epoch: null, token: 0 });
  useEffect(() => {
    // Not subscribed at all while hidden, rather than subscribed and returning
    // early: a subscriber that decides to do nothing has still woken every
    // hidden Space on every Edit.
    if (!active) return;
    const read = (): void => {
      const requested = referenceableReadStep(current.current, {
        kind: 'read',
        epoch: source.spaceSet.getState(),
      });
      if (requested.kind !== 'request') return;
      current.current = requested.state;
      const { token } = requested.state;
      void (async () => {
        try {
          const answeredSpaces = await source.referenceableSpaces(containingSpaceId());
          const answered = referenceableReadStep(current.current, {
            kind: 'answered',
            token,
            spaces: answeredSpaces,
          });
          if (answered.kind === 'install') setSpaces(answered.spaces);
        } catch (failure) {
          // Report even an overtaken read. Only the current read may clear the list.
          reportBreak(failure);
          const failed = referenceableReadStep(current.current, { kind: 'failed', token });
          if (failed.kind !== 'install') return;
          current.current = failed.state;
          setSpaces(failed.spaces);
        }
      })();
    };
    read();
    return source.spaceSet.subscribe(read);
  }, [active, source, containingSpaceId, reportBreak]);
  return spaces;
}
