import type { SpaceSnapshot, UUID } from '@project/core';
import type { AssetStore, LoadedAggregate, StoredSpaceRepository } from '@project/persistence';
import type { SpaceAggregateError } from '@project/graph';

export interface AggregateInput {
  metaSpaceId: UUID;
  spaces: readonly SpaceSnapshot[];
}

export type InitializeAggregateResult =
  | { kind: 'initialized'; aggregate: LoadedAggregate }
  | { kind: 'existing'; aggregate: LoadedAggregate }
  | { kind: 'already-initialized'; aggregate: LoadedAggregate }
  | { kind: 'aggregate-refused'; errors: readonly SpaceAggregateError[] };

export type ReplaceAggregateResult =
  | { kind: 'replaced'; aggregate: LoadedAggregate }
  | { kind: 'uninitialized' }
  /** `undefined` when Spaces are stored with no Meta identity at all. */
  | { kind: 'conflict'; currentMetaSpaceId: UUID | undefined }
  | { kind: 'aggregate-refused'; errors: readonly SpaceAggregateError[] };

/**
 * The whole repository seam: everything the Fetch application consumes, plus
 * the aggregate lifecycle a mount and the tests reach for.
 *
 * Extension, not a second declaration. `listSpaces`, `loadSpace`,
 * `loadAggregate` and `commit` are `StoredSpaceRepository`'s, so a change to any of them
 * cannot leave the two sides disagreeing — and the browser still cannot name
 * the aggregate lifecycle or export, because the seam the Fetch application
 * takes does not declare them.
 *
 * **Two lifecycle doors, and no mode parameter on either** (ADR 0078).
 * `initializeAggregate` establishes first state and leaves an initialized
 * repository exactly as it is; `replaceAggregate` destroys and rewrites, and
 * takes the Meta identity it expects to be replacing so a stale caller is told
 * rather than obeyed. Do not add a mode parameter or infer Meta from array
 * position: a destructive choice hidden in an argument is exactly what the two
 * named operations exist to prevent. Seeds, fixtures and tests go through
 * these same two.
 *
 * It is also the one asset store the host keeps beside Spaces (ADR 0142,
 * ADR 0106), which neither lifecycle door reads or writes: a stored asset is
 * outside the aggregate, so replacing the aggregate leaves every asset where
 * it was.
 */
export interface SpaceRepository extends StoredSpaceRepository, AssetStore {
  initializeAggregate(input: AggregateInput): Promise<InitializeAggregateResult>;
  /**
   * The stored Meta identity, read without validating the aggregate around it,
   * or `undefined` when none is stored. It is what authorizes a replacement of
   * stored state `loadAggregate` refuses to read (ADR 0094).
   */
  loadMetaSpaceId(): Promise<UUID | undefined>;
  /**
   * Truncate whatever is stored, valid or not, and write `input` in its place
   * (ADR 0094). `expectedMetaSpaceId` is the identity `loadMetaSpaceId` read;
   * a different one stored by now is a `conflict`, and an empty repository is
   * `uninitialized`, because first state is `initializeAggregate`'s.
   */
  replaceAggregate(
    input: AggregateInput,
    expectedMetaSpaceId: UUID | undefined,
  ): Promise<ReplaceAggregateResult>;
  /** Records the revision projected by a completed external export. */
  markExported(id: UUID, revision: bigint): Promise<void>;
}
