import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { EMPTY_ASSET_REF, type SpaceSnapshot, uuidSchema } from '@project/core';
import {
  expectRestartProofCliExport,
  runRustCli,
  seedRestartProofStore,
} from '../support/restart-proof-cli';

/**
 * The Rust CLI steps the SQLite restart proof (`test/e2e/sqlite-persistence.spec.ts`)
 * seeds and checks its store through, run here against a stand-in program so
 * no binary or database is needed.
 */

// A stand-in CLI: `sh -c <script> sh <leading...> <args...>`, so the
// arguments arrive as `$1`, `$2`, ….
const shell = (script: string, ...leading: readonly string[]): readonly string[] => [
  'sh',
  '-c',
  script,
  'sh',
  ...leading,
];

// A stand-in store kept as a directory: `import <dir> --store <store>
// --dangerous-replace` replaces it with a copy of `<dir>`, and `export <dir>
// --store <store>` copies it into `<dir>`. `stamp` makes each export also
// write a file whose bytes differ from the last export's.
const directoryStore = (store: string, stamp = false): readonly string[] =>
  shell(
    [
      'store="$1"; verb="$2"; dir="$3"',
      'case "$verb" in',
      '  import) [ "$6" = --dangerous-replace ] || exit 9; rm -rf "$store"; cp -R "$dir" "$store" ;;',
      '  export) mkdir -p "$dir"; cp -R "$store"/. "$dir"/; ' +
        (stamp ? 'echo "$$" > "$dir/stamp"' : 'true') +
        ' ;;',
      '  *) exit 8 ;;',
      'esac',
    ].join('\n'),
    store,
  );

const spaceId = uuidSchema.parse('00000000-0000-4000-8000-000000000001');
const resourceId = uuidSchema.parse('00000000-0000-4000-8000-000000000002');
const mapId = uuidSchema.parse('00000000-0000-4000-8000-000000000003');
const graphId = uuidSchema.parse('00000000-0000-4000-8000-000000000004');

const fixture = {
  id: spaceId,
  document: {
    version: 1,
    title: 'Restart',
    maps: [
      {
        id: mapId,
        title: 'Map 1',
        kind: 'positioned',
        positions: { [resourceId]: { x: 0, y: 220 } },
        graphs: [{ id: graphId, title: 'Graph 1', edges: [] }],
        activeGraph: graphId,
      },
    ],
    defaultMap: mapId,
  },
  resources: [
    {
      id: resourceId,
      document: { title: 'Restart resource', kind: 'markdown', content: { url: EMPTY_ASSET_REF } },
    },
  ],
} satisfies SpaceSnapshot;

let workdir: string | undefined;

const freshWorkdir = async (): Promise<string> => {
  workdir = await mkdtemp(join(tmpdir(), 'restart-proof-cli-'));
  return workdir;
};

afterEach(async () => {
  if (workdir !== undefined) await rm(workdir, { recursive: true, force: true });
  workdir = undefined;
});

describe('runRustCli', () => {
  it('answers what a command that exits zero printed', async () => {
    await expect(runRustCli(['export', 'out'], shell('echo "ran $1 $2"'))).resolves.toBe(
      'ran export out\n',
    );
  });

  it('fails a command that exits non-zero, with the command and everything it printed', async () => {
    const failing = runRustCli(
      ['import', 'seed', '--store', 'sqlite'],
      shell('echo "printed on stdout"; echo "printed on stderr" >&2; exit 3'),
    );

    await expect(failing).rejects.toThrow(/import seed --store sqlite/);
    await expect(failing).rejects.toThrow(/exited 3/);
    await expect(failing).rejects.toThrow(/printed on stdout/);
    await expect(failing).rejects.toThrow(/printed on stderr/);
  });
});

describe('seedRestartProofStore', () => {
  it('imports the fixture as an Aggregate directory, replacing what the store holds', async () => {
    const store = join(await freshWorkdir(), 'store');

    await seedRestartProofStore('sqlite', fixture, directoryStore(store));

    expect(JSON.parse(await readFile(join(store, 'aggregate.json'), 'utf8'))).toEqual({
      version: 1,
      metaSpaceId: spaceId,
    });
    expect(JSON.parse(await readFile(join(store, spaceId, 'space.json'), 'utf8'))).toEqual({
      id: spaceId,
      version: 1,
      title: 'Restart',
      maps: [
        {
          id: mapId,
          title: 'Map 1',
          kind: 'positioned',
          positions: { [resourceId]: { x: 0, y: 220 } },
          graphs: [{ id: graphId, title: 'Graph 1', edges: [] }],
          activeGraph: graphId,
        },
      ],
      defaultMap: mapId,
    });
    expect(
      JSON.parse(await readFile(join(store, spaceId, 'resources', `${resourceId}.json`), 'utf8')),
    ).toEqual({
      id: resourceId,
      title: 'Restart resource',
      kind: 'markdown',
      content: { url: EMPTY_ASSET_REF },
    });
    expect((await readdir(store, { recursive: true })).sort()).toEqual([
      spaceId,
      `${spaceId}/resources`,
      `${spaceId}/resources/${resourceId}.json`,
      `${spaceId}/space.json`,
      'aggregate.json',
    ]);
  });

  it('fails with the output of an Import the store refuses', async () => {
    await expect(
      seedRestartProofStore('sqlite', fixture, shell('echo "refused: no such file" >&2; exit 1')),
    ).rejects.toThrow(
      /import .* --store sqlite --dangerous-replace exited 1[\s\S]*refused: no such file/,
    );
  });
});

describe('expectRestartProofCliExport', () => {
  it('passes when the store exports the expected Space and a second export changes no file', async () => {
    const store = join(await freshWorkdir(), 'store');
    await seedRestartProofStore('sqlite', fixture, directoryStore(store));

    await expect(
      expectRestartProofCliExport('sqlite', fixture, directoryStore(store)),
    ).resolves.toBeUndefined();
  });

  it('fails when the store exports another Space document', async () => {
    const store = join(await freshWorkdir(), 'store');
    await seedRestartProofStore('sqlite', fixture, directoryStore(store));
    const moved = {
      ...fixture,
      document: { ...fixture.document, title: 'Moved' },
    } satisfies SpaceSnapshot;

    await expect(
      expectRestartProofCliExport('sqlite', moved, directoryStore(store)),
    ).rejects.toThrow();
  });

  it('fails when a second export into the same directory changes a file', async () => {
    const store = join(await freshWorkdir(), 'store');
    await seedRestartProofStore('sqlite', fixture, directoryStore(store));

    await expect(
      expectRestartProofCliExport('sqlite', fixture, directoryStore(store, true)),
    ).rejects.toThrow(/stamp/);
  });
});
