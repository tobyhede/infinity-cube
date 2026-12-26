import { fileURLToPath } from 'node:url';
import type { MemorySpaceRepository } from '@project/aggregate';
import { assetHashOfPath, newUuid, type SpaceSnapshot } from '@project/core';
import { EMPTY_ASSET, type LoadedSpace } from '@project/persistence';
import { readAggregate } from './directory-source';

const fixtureDirectory = fileURLToPath(new URL('../../packages/app/fixture', import.meta.url));

/** Every asset URL the Spaces name that the fixture's `assets/` does not carry (ADR 0142). */
const uncarriedAssetUrls = (
  spaces: readonly SpaceSnapshot[],
  carried: ReadonlySet<string>,
): readonly string[] =>
  [...JSON.stringify(spaces).matchAll(/"(\/assets\/[^"]+)"/gu)].flatMap(([, url = '']) => {
    const hash = assetHashOfPath(url);
    // The asset of zero bytes always exists, so it needs no file.
    return hash === undefined || hash === EMPTY_ASSET.hash || carried.has(hash) ? [] : [url];
  });

/**
 * Seed `repository` with the tracked fixture as a complete Meta-rooted
 * aggregate, its `assets/` included (ADR 0118), through the reader and the
 * lifecycle door Mounting uses. Answers the Meta Space.
 *
 * Stricter than a mount in one way: a fixture naming an `/assets/<hash>` its
 * own `assets/` does not carry is refused before anything is stored, so the
 * fixture and its files cannot drift apart (ADR 0054). A mount accepts such a
 * reference as absent bytes.
 *
 * `directory` defaults to the tracked fixture; a test names a copy to seed an
 * altered fixture without touching tracked files.
 */
export const importFixture = async (
  repository: MemorySpaceRepository,
  { directory = fixtureDirectory }: { readonly directory?: string } = {},
): Promise<LoadedSpace> => {
  const { metaSpaceId, spaces, assets } = await readAggregate(directory, newUuid);
  const uncarried = uncarriedAssetUrls(spaces, new Set(assets.map(({ hash }) => hash)));
  if (uncarried.length > 0) {
    throw new Error(
      `Fixture ${directory} names assets its assets/ does not carry: ${uncarried.join(', ')}`,
    );
  }
  for (const asset of assets) await repository.storeAsset(asset);
  const seeded = await repository.initializeAggregate({ metaSpaceId, spaces });
  if (seeded.kind !== 'initialized') {
    const because =
      seeded.kind === 'aggregate-refused'
        ? seeded.errors.map(({ kind }) => kind).join(', ')
        : 'the repository was already initialized';
    throw new Error(`Directory ${directory} did not seed: ${seeded.kind} (${because})`);
  }
  const meta = seeded.aggregate.spaces.find(({ snapshot: { id } }) => id === metaSpaceId);
  if (meta === undefined) throw new Error(`Directory ${directory} seeded no Meta Space`);
  return meta;
};
