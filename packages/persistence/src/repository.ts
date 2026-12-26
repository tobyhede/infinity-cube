import type { UUID } from '@project/core';
import type { SpaceError } from '@project/graph';
import type {
  AggregateLoadResult,
  CommitOutcome,
  LoadedSpace,
  SpaceCommit,
  SpaceSummary,
} from './backend';

/**
 * Stored state no aggregate can be read from: Spaces that no Meta identity
 * names, a stored aggregate that fails complete intake, or a stored document
 * that fails to parse at all.
 *
 * Its own type because two unrelated failures arrive at a reader the same way —
 * this one, and a database that is simply unreachable — and a bare `Error`
 * makes them one state. They are not one state: broken stored state is a defect
 * this deployment carries and no retry cures, while an unreachable database is
 * temporary and a later attempt is exactly the answer. The unreachable half has
 * its own name too, {@link PersistenceUnavailableError}, so neither is merely
 * the absence of the other, and a failure that is neither stays neither
 * ({@link classifyStoredFailure}).
 *
 * It lives here, beside `loadAggregate`, rather than on the wider
 * `SpaceRepository`. `loadAggregate` is `StoredSpaceRepository`'s, so the failure it
 * raises is the shared seam's too — and there `@project/http` can name the
 * identity of the error its own repository handed it.
 *
 * `MemorySpaceRepository` raises it as the Rust host's stores raise theirs.
 * `MemorySpaceBackend` is not on this seam: it doubles the browser-side
 * `SpaceBackend`, whose HTTP implementation never raises this.
 */
export class AggregateInvariantError extends Error {}

/**
 * The database did not answer, or answered "not now": it refused or dropped
 * the connection, had been closed underneath the repository, was starting
 * up, shutting down or out of connections, or aborted the work for
 * contention — a lock it would not wait for, a deadlock or serialization
 * failure it resolved against this transaction, or a concurrent replacement
 * that moved the Meta identity while the repository was locking it. Temporary by nature, so a reader answers
 * "try again later" and start-up keeps trying.
 *
 * A repository raises it, carrying the store's own failure on `.cause` where
 * there is one, rather than every reader asking a predicate over a store's
 * error shapes: `@project/http` is browser-safe and cannot name a driver.
 */
export class PersistenceUnavailableError extends Error {}

/**
 * Whether the cause chain holds an instance of `type`.
 *
 * The chain rather than the error itself, because a store may wrap what
 * failed, a rollback that failed in its turn for one, and carry the original
 * only on `.cause`. A bare `instanceof` reads whatever the wrapper happens to
 * be.
 *
 * The walk is bounded by a seen set. A chain is data a store built, and a
 * cycle in one would otherwise hang whichever reader classifies the error.
 */
const causeChainHolds = (
  cause: unknown,
  type: typeof AggregateInvariantError | typeof PersistenceUnavailableError,
): boolean => {
  const seen = new Set<unknown>();
  let current = cause;
  while (current instanceof Error && !seen.has(current)) {
    if (current instanceof type) return true;
    seen.add(current);
    current = current.cause;
  }
  return false;
};

/**
 * Whether a failure out of the stored seam is broken stored state, anywhere on
 * its cause chain. {@link classifyStoredFailure} is what a reader choosing an
 * answer asks; this is the one question on its own, for a repository deciding
 * whether a failure is already named.
 */
export const isAggregateInvariant = (cause: unknown): boolean =>
  causeChainHolds(cause, AggregateInvariantError);

/** Whether a failure out of the stored seam is an unreachable database, anywhere on its cause chain. */
export const isPersistenceUnavailable = (cause: unknown): boolean =>
  causeChainHolds(cause, PersistenceUnavailableError);

/**
 * What a failure out of the stored seam is, as a reader has to act on it:
 * broken stored state, an unreachable database, or neither.
 *
 * `unclassified` is a real answer rather than a gap. It is a code defect, or a
 * driver failure nobody anticipated, and it is deliberately not folded into
 * either named arm: calling it unavailable tells a client to retry what no
 * retry cures, and calling it broken stored state blames the data for a fault
 * in the code. Each reader decides what it answers for it.
 *
 * Broken stored state wins when a chain carries both, because it is the claim
 * about the data: a rollback that failed on a dropped connection after the
 * callback found broken state still found it.
 */
export type StoredFailure = 'broken-stored-state' | 'unavailable' | 'unclassified';

export const classifyStoredFailure = (cause: unknown): StoredFailure => {
  if (isAggregateInvariant(cause)) return 'broken-stored-state';
  if (isPersistenceUnavailable(cause)) return 'unavailable';
  return 'unclassified';
};

/**
 * The problem a host answers for a stored failure. Broken stored state is a
 * defect this deployment carries and no retry cures, so 500 `internal-error`.
 * An unreachable database is temporary, so 503 `persistence-unavailable`. A
 * failure that is neither is 500 `internal-error` too, under its own detail:
 * 503 would tell the client to wait out something nothing says will pass. The
 * detail is fixed prose, so whatever a driver put in its message is not served.
 * The Rust host answers with the same words.
 */
export const storedFailureProblem = (failure: StoredFailure) => {
  switch (failure) {
    case 'broken-stored-state':
      return { code: 'internal-error', detail: 'Stored repository state is not usable.' } as const;
    case 'unavailable':
      return { code: 'persistence-unavailable', detail: 'Try the request again later.' } as const;
    case 'unclassified':
      return { code: 'internal-error', detail: 'The request failed unexpectedly.' } as const;
  }
};

/**
 * The store-side result: what the store decided, plus its refusal of a request
 * it will not judge. No transport failures — nothing here has a client.
 */
export type RepositoryCommitResult =
  CommitOutcome<SpaceError> | { kind: 'rejected'; code: 'invalid-commit'; message: string };

/** The narrow stored seam consumed by the Fetch application. */
export interface StoredSpaceRepository {
  listSpaces(): Promise<readonly SpaceSummary[]>;
  loadSpace(id: UUID): Promise<LoadedSpace | undefined>;
  loadAggregate(): Promise<AggregateLoadResult>;
  commit(request: SpaceCommit): Promise<RepositoryCommitResult>;
}
