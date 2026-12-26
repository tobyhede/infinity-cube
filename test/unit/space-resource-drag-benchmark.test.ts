import { mkdir, mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { loadSpaceAggregate } from '@project/graph';
import {
  BENCHMARK_SCALES,
  benchmarkScenario,
} from '../../scripts/space-resource-drag-benchmark/scenarios';
import { runCommand } from '../support/infinity-cube-command';

const repositoryRoot = fileURLToPath(new URL('../..', import.meta.url));

describe('Space Resource drag benchmark scenarios', () => {
  it.each(BENCHMARK_SCALES)('passes aggregate intake at scale %i', (scale) => {
    for (const density of ['sparse', 'dense'] as const) {
      for (const openParents of [1, 3] as const) {
        const scenario = benchmarkScenario(scale, density, openParents);
        const loaded = loadSpaceAggregate({
          snapshots: scenario.aggregate.spaces,
          metaSpaceId: scenario.aggregate.metaSpaceId,
        });
        expect(loaded, scenario.name).toMatchObject({ ok: true });
        expect(scenario.expected.visibleResources).toBe(1 + openParents * (scale + 3));
        expect(scenario.expected.mountedResources).toBe(
          scenario.expected.visibleResources + scale + 3,
        );
      }
    }
  });
});

describe('generating a Space Resource drag benchmark scenario', () => {
  let destination: string | undefined;

  afterEach(async () => {
    if (destination !== undefined) await rm(destination, { recursive: true, force: true });
    destination = undefined;
  });

  it('leaves only its own Spaces in a directory that held others, and keeps what is not a Space', async () => {
    destination = await mkdtemp(join(tmpdir(), 'infinity-cube-drag-benchmark-'));
    const other = '20000000-0000-4000-8000-000000000001';
    await mkdir(join(destination, other, 'resources'), { recursive: true });
    await writeFile(join(destination, other, 'space.json'), '{}');
    await mkdir(join(destination, 'notes'));
    await writeFile(join(destination, 'notes', 'mine.txt'), 'mine');

    const result = await runCommand(
      'node',
      [
        '--import',
        'tsx',
        '--disable-warning=DEP0205',
        join(repositoryRoot, 'scripts/space-resource-drag-benchmark/generate.ts'),
      ],
      {
        cwd: repositoryRoot,
        env: { BENCHMARK_DIRECTORY: destination },
        timeoutMs: 20_000,
        timeoutLabel: 'generate.ts',
      },
    );

    expect(result).toMatchObject({ status: 0, stderr: '' });
    const spaces = benchmarkScenario(10, 'sparse', 1).aggregate.spaces.map(({ id }) => id);
    expect((await readdir(destination)).toSorted()).toEqual(
      [...spaces, 'aggregate.json', 'notes'].toSorted(),
    );
    expect(await readdir(join(destination, 'notes'))).toEqual(['mine.txt']);
  }, 30_000);
});
