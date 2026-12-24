import type { SpaceRepository } from '@project/aggregate';
import type { LoadedSpace, StoredSpaceRepository } from '@project/persistence';
import { expectTypeOf, it } from 'vitest';
import type { E2eMemorySpaceRepository } from '../support/e2e-memory-space-repository';

it('accepts the E2E repository without an adapter', () => {
  expectTypeOf<E2eMemorySpaceRepository>().toExtend<StoredSpaceRepository>();
});

// The aggregate seam adds to the Fetch application's rather than restating it.
// This fails the moment `SpaceRepository` stops being a superset of what the
// application consumes, and it fails at the declaration rather than at a call site.
it('declares the aggregate repository as a strict superset of the HTTP seam', () => {
  expectTypeOf<SpaceRepository>().toExtend<StoredSpaceRepository>();
  // Strict in both directions: the two aggregate lifecycle doors
  // (`initializeAggregate` and `replaceAggregate`, ADR 0078) and `markExported`
  // must stay unnameable from the seam the application takes. Without this,
  // lifting any of them onto `StoredSpaceRepository` leaves the two mutually
  // assignable again and the assertion above still passes.
  expectTypeOf<StoredSpaceRepository>().not.toExtend<SpaceRepository>();
  expectTypeOf<Awaited<ReturnType<SpaceRepository['loadSpace']>>>().toEqualTypeOf<
    LoadedSpace | undefined
  >();
  expectTypeOf<ReturnType<SpaceRepository['commit']>>().toEqualTypeOf<
    ReturnType<StoredSpaceRepository['commit']>
  >();
  expectTypeOf<ReturnType<SpaceRepository['loadAggregate']>>().toEqualTypeOf<
    ReturnType<StoredSpaceRepository['loadAggregate']>
  >();
});
