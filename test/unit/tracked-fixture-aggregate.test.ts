import { cp, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { assetHashOfPath, titleName, uuidSchema, type Resource, type UUID } from '@project/core';
import { isOfKind } from '@project/plugins/testing';
import { loadSpaceAggregate } from '@project/graph';
import { isAssetHash } from '@project/persistence';
import { afterEach, describe, expect, it } from 'vitest';
import { importFixture } from '../support/import-fixture';
import { exportAggregate } from '../../src/export/export-aggregate';
import { MemorySpaceRepository } from '@project/aggregate';

const META_ID = uuidSchema.parse('00000000-0000-4000-8000-000000000040');

const spaceResourceTargets = (resources: readonly Resource[]): readonly UUID[] =>
  resources.flatMap((resource) =>
    isOfKind(resource, 'space') ? [uuidSchema.parse(resource.content.spaceId)] : [],
  );

/**
 * Longest Space-Resource path from Meta, and every ordinary Space that path reaches.
 *
 * Depth is the number of Spaces on the longest chain, Meta included — Meta → A → B
 * is depth three. A Space is reachable when some chain of Space Resources starting
 * at Meta names it.
 */
const traverseFromMeta = (metaId: UUID, targetsBySpace: ReadonlyMap<UUID, readonly UUID[]>) => {
  const reached = new Set<UUID>([metaId]);
  let depth = 1;
  const visit = (spaceId: UUID, chainLength: number): void => {
    if (chainLength > depth) depth = chainLength;
    for (const target of targetsBySpace.get(spaceId) ?? []) {
      if (reached.has(target)) continue;
      reached.add(target);
      visit(target, chainLength + 1);
    }
  };
  visit(metaId, 1);
  return { depth, reached };
};

describe('tracked fixture aggregate', () => {
  it('imports as a complete Meta-rooted aggregate through the production importer', async () => {
    const repository = new MemorySpaceRepository();
    const meta = await importFixture(repository);

    expect(meta.snapshot.id).toBe(META_ID);
    expect(meta.snapshot.document.title).toBe('Map fixture');

    const listed = await repository.listSpaces();
    expect(listed.length).toBeGreaterThan(1);

    const loaded = await repository.loadAggregate();
    expect(loaded.kind).toBe('loaded');
    if (loaded.kind !== 'loaded') throw new Error('expected loaded aggregate');
    expect(loaded.aggregate.metaSpaceId).toBe(META_ID);
    expect(loaded.aggregate.spaces).toHaveLength(listed.length);
  });

  it('reaches every ordinary Space from Meta, at depth three, with one converging reference', async () => {
    const repository = new MemorySpaceRepository();
    await importFixture(repository);
    const loaded = await repository.loadAggregate();
    if (loaded.kind !== 'loaded') throw new Error('expected loaded aggregate');

    const intake = loadSpaceAggregate({
      metaSpaceId: loaded.aggregate.metaSpaceId,
      snapshots: loaded.aggregate.spaces.map(({ snapshot }) => snapshot),
    });
    expect(intake.ok).toBe(true);
    if (!intake.ok) throw new Error(intake.errors.map(({ kind }) => kind).join(', '));

    const byId = new Map(intake.aggregate.spaces.map((space) => [space.id, space]));
    const targetsBySpace = new Map(
      intake.aggregate.spaces.map((space) => [space.id, spaceResourceTargets(space.resources)]),
    );
    const inbound = new Map<UUID, number>();
    for (const targets of targetsBySpace.values()) {
      for (const target of targets) {
        inbound.set(target, (inbound.get(target) ?? 0) + 1);
      }
    }

    const { depth, reached } = traverseFromMeta(META_ID, targetsBySpace);
    const ordinary = intake.aggregate.spaces.filter((space) => space.id !== META_ID);

    expect(ordinary.length).toBe(3);
    expect(depth).toBe(3);
    expect(ordinary.every((space) => reached.has(space.id))).toBe(true);
    expect([...inbound.values()].some((count) => count >= 2)).toBe(true);

    const titles = new Set(ordinary.map((space) => space.title));
    expect(titles.has('Presentation')).toBe(true);
    expect(titles.has('Deep dive')).toBe(true);
    expect(titles.has('Authoring notes')).toBe(true);

    const deepDive = [...byId.values()].find((space) => space.title === 'Deep dive');
    if (deepDive === undefined) throw new Error('expected Deep dive Space');
    expect(inbound.get(deepDive.id)).toBeGreaterThanOrEqual(2);

    for (const space of ordinary) {
      for (const resource of space.resources) {
        if (!isOfKind(resource, 'markdown')) continue;
        expect(titleName(resource.title).length).toBeGreaterThan(1);
        // Its text is an asset the fixture carries, and says something (ADR 0142).
        const hash = assetHashOfPath(resource.content.url);
        if (hash === undefined || !isAssetHash(hash)) throw new Error('expected an asset URL');
        const text = await repository.loadAsset(hash);
        expect(new TextDecoder().decode(text?.bytes).trim().length).toBeGreaterThan(0);
      }
    }
  });
});

const STORED_IMAGE_PREFIX = '/assets/';
const trackedFixture = fileURLToPath(new URL('../../packages/app/fixture', import.meta.url));
const temporaryDirectories: string[] = [];

afterEach(async () => {
  await Promise.all(
    temporaryDirectories.splice(0).map((path) => rm(path, { recursive: true, force: true })),
  );
});

/** A copy of a tracked directory, so a test can add to it without touching the tracked files. */
const copyOf = async (tracked: string): Promise<string> => {
  const root = await mkdtemp(join(tmpdir(), 'infinity-cube-fixture-'));
  temporaryDirectories.push(root);
  const copy = join(root, 'copy');
  await cp(tracked, copy, { recursive: true });
  return copy;
};
const copyOfTrackedFixture = (): Promise<string> => copyOf(trackedFixture);

describe('tracked fixture assets', () => {
  it('seeds a placed Image Resource whose stored image loads from the repository', async () => {
    const repository = new MemorySpaceRepository();
    await importFixture(repository);
    const loaded = await repository.loadAggregate();
    if (loaded.kind !== 'loaded') throw new Error('expected loaded aggregate');

    const opened = loaded.aggregate.spaces.flatMap(({ snapshot }) =>
      snapshot.resources.flatMap(({ id, document }) =>
        isOfKind(document, 'image') &&
        document.content.url.startsWith(STORED_IMAGE_PREFIX) &&
        (snapshot.document.maps ?? []).some((m) => m.positions[id] !== undefined)
          ? [document.content.url]
          : [],
      ),
    );
    expect(opened.length).toBeGreaterThan(0);

    for (const url of opened) {
      const id = url.slice(STORED_IMAGE_PREFIX.length);
      if (!isAssetHash(id)) throw new Error(`${url} does not name a stored asset`);
      const image = await repository.loadAsset(id);
      expect(image?.mediaType).toBe('image/png');
    }
  });

  it('refuses to seed a fixture naming a stored image no tracked file produces', async () => {
    const copy = await copyOfTrackedFixture();
    const unknown = `${STORED_IMAGE_PREFIX}${'A'.repeat(43)}`;
    const id = '00000000-0000-4000-8000-0000000000f0';
    await writeFile(
      join(copy, '00000000-0000-4000-8000-000000000080', 'resources', `${id}.json`),
      JSON.stringify({ id, title: 'Unknown picture', kind: 'image', content: { url: unknown } }),
    );

    const repository = new MemorySpaceRepository();
    await expect(importFixture(repository, { directory: copy })).rejects.toThrow(unknown);
    await expect(repository.listSpaces()).resolves.toEqual([]);
  });

  it('ignores the dotfiles and subdirectories a checkout can leave among the tracked assets', async () => {
    const copy = await copyOfTrackedFixture();
    await writeFile(join(copy, 'assets', '.DS_Store'), 'Bud1 not an asset');
    await mkdir(join(copy, 'assets', 'nested'));

    const repository = new MemorySpaceRepository();
    await importFixture(repository, { directory: copy });
    await expect(repository.listSpaces()).resolves.not.toEqual([]);
  });

  it('refuses to seed when a tracked asset file is not named for its bytes', async () => {
    const copy = await copyOfTrackedFixture();
    const misnamed = `${'A'.repeat(43)}.txt`;
    await writeFile(join(copy, 'assets', misnamed), 'not these bytes');

    const repository = new MemorySpaceRepository();
    await expect(importFixture(repository, { directory: copy })).rejects.toThrow(misnamed);
    await expect(repository.listSpaces()).resolves.toEqual([]);
  });
});

/** Every file under `root`, keyed by its path relative to `root`, as bytes. */
const filesUnder = async (root: string): Promise<Record<string, Buffer>> => {
  const entries = await readdir(root, { recursive: true, withFileTypes: true });
  const files: Record<string, Buffer> = {};
  for (const entry of entries) {
    if (!entry.isFile()) continue;
    const path = join(entry.parentPath, entry.name);
    files[relative(root, path)] = await readFile(path);
  }
  return files;
};

describe('tracked fixture export', () => {
  it('exports the tracked fixture byte for byte, and its own export again', async () => {
    const root = await mkdtemp(join(tmpdir(), 'infinity-cube-fixture-export-'));
    temporaryDirectories.push(root);
    const exportOf = async (directory: string, destination: string) => {
      const repository = new MemorySpaceRepository();
      await importFixture(repository, { directory });
      await exportAggregate(repository, destination);
      return filesUnder(destination);
    };

    const first = await exportOf(trackedFixture, join(root, 'first'));
    const second = await exportOf(join(root, 'first'), join(root, 'second'));
    // Both Resource files and Markdown text assets are among what round-trips.
    expect(Object.keys(first).filter((path) => path.endsWith('.json')).length).toBeGreaterThan(0);
    expect(Object.keys(first).filter((path) => path.endsWith('.md')).length).toBeGreaterThan(0);
    expect(second).toEqual(first);
    // The tracked fixture is itself in Export's canonical form.
    expect(first).toEqual(await filesUnder(trackedFixture));
  });
});
