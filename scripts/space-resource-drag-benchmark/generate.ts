import { mkdir, rm, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { benchmarkOptions, benchmarkScenario } from './scenarios';

/*
 * Write one scenario as an Aggregate directory. The benchmark runs it with the
 * Rust host, whose Import reads and judges it.
 */

const { scale, density, openParents } = benchmarkOptions();
const destination = resolve(
  process.env['BENCHMARK_DIRECTORY'] ??
    `.scratch/space-thing-drag-performance/generated/${scale}-${density}-${openParents}`,
);
const scenario = benchmarkScenario(scale, density, openParents);

const writeLines = (path: string, text: string): Promise<void> => writeFile(path, `${text}\n`);

await mkdir(destination, { recursive: true });
await writeLines(
  join(destination, 'aggregate.json'),
  JSON.stringify({ version: 1, metaSpaceId: scenario.aggregate.metaSpaceId }, null, 2),
);
for (const { id, document, resources } of scenario.aggregate.spaces) {
  const space = join(destination, id);
  // Written afresh, so no Resource an earlier generation wrote is left behind.
  await rm(space, { recursive: true, force: true });
  await mkdir(join(space, 'resources'), { recursive: true });
  await writeLines(join(space, 'space.json'), JSON.stringify({ id, ...document }, null, 2));
  for (const resource of resources) {
    await writeLines(
      join(space, 'resources', `${resource.id}.json`),
      JSON.stringify({ id: resource.id, ...resource.document }, null, 2),
    );
  }
}
console.log(JSON.stringify({ destination, scenario: scenario.name, expected: scenario.expected }));
