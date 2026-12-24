import { readFile, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { EMPTY_ASSET_REF, type SpaceSnapshot, uuidSchema } from '@project/core';
import {
  expectRestartProofCliExport,
  runRustCli,
  seedRestartProofStore,
} from '../support/restart-proof-cli';
import { inTemporaryDirectory } from '../support/temporary-directory';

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
// --store <store>` copies it into `<dir>`, printing `says` on standard output
// and `warns` on standard error. `shouldStamp` makes each export also write a
// file whose bytes differ from the last export's.
interface DirectoryStoreExport {
  readonly says?: string;
  readonly warns?: string;
  readonly shouldStamp?: boolean;
}

const directoryStore = (
  store: string,
  { says = '', warns = '', shouldStamp = false }: DirectoryStoreExport = {},
): readonly string[] =>
  shell(
    [
      'store="$1"; says="$2"; warns="$3"; verb="$4"; dir="$5"',
      'case "$verb" in',
      '  import) [ "$8" = --dangerous-replace ] || exit 9; rm -rf "$store"; cp -R "$dir" "$store" ;;',
      '  export) mkdir -p "$dir"; cp -R "$store"/. "$dir"/; ' +
        (shouldStamp ? 'echo "$$" > "$dir/stamp"; ' : '') +
        'printf "%s" "$says"; printf "%s" "$warns" >&2 ;;',
      '  *) exit 8 ;;',
      'esac',
    ].join('\n'),
    store,
    says,
    warns,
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

// What the Rust CLI's Export prints for the fixture's aggregate at revision 2
// (`crates/cli/tests/export_relative.rs`,
// `given_a_working_directory::names_the_exported_directory_as_it_was_typed`).
const exportedAtRevision2 = `Exported the aggregate rooted at ${spaceId} to out\nExported space ${spaceId} at revision 2\n`;

// A test body run in a fresh working directory, removed however it ends.
const inWorkdir =
  (body: (workdir: string) => Promise<void>): (() => Promise<void>) =>
  () =>
    inTemporaryDirectory('restart-proof-cli-', body);

describe('runRustCli', () => {
  it('answers what a command that exits zero printed', async () => {
    await expect(
      runRustCli(['export', 'out'], { cli: shell('echo "ran $1 $2"; echo "warned" >&2') }),
    ).resolves.toEqual({ stdout: 'ran export out\n', stderr: 'warned\n' });
  });

  it('fails a command that exits non-zero, with the command and everything it printed', async () => {
    const failing = runRustCli(['import', 'seed', '--store', 'sqlite'], {
      cli: shell('echo "printed on stdout"; echo "printed on stderr" >&2; exit 3'),
    });

    await expect(failing).rejects.toThrow(/import seed --store sqlite/);
    await expect(failing).rejects.toThrow(/exited 3/);
    await expect(failing).rejects.toThrow(/printed on stdout/);
    await expect(failing).rejects.toThrow(/printed on stderr/);
  });

  it('refuses an empty command rather than running the Rust CLI', async () => {
    await expect(runRustCli(['export', 'out'], { cli: [] })).rejects.toThrow(
      'The Rust CLI command is empty',
    );
  });

  it(
    'fails a CLI that is not built, naming the build command',
    inWorkdir(async (workdir) => {
      const missing = join(workdir, 'target', 'debug', 'infinity-cube');

      await expect(runRustCli(['export', 'out'], { cli: [missing] })).rejects.toThrow(
        `The restart proof runs the Rust CLI at ${missing}, which is not built. Build it first: cargo build -p infinity-cube --locked`,
      );
    }),
  );

  it('fails a command killed by a signal, naming the signal', async () => {
    const killed = runRustCli(['import', 'seed'], {
      cli: shell('echo "printed before the kill"; kill -KILL $$'),
    });

    await expect(killed).rejects.toThrow(/import seed was killed by SIGKILL/);
    await expect(killed).rejects.toThrow(/printed before the kill/);
  });

  it('hands onSpawn a way to kill the command as soon as it is spawned', async () => {
    const kills: (() => void)[] = [];
    const running = runRustCli(['export', 'out'], {
      cli: shell('sleep 30'),
      onSpawn: (kill) => kills.push(kill),
    });

    expect(kills).toHaveLength(1);
    for (const kill of kills) kill();
    await expect(running).rejects.toThrow(/export out was killed by SIGKILL/);
  });
});

describe('seedRestartProofStore', () => {
  it(
    'imports the fixture as an Aggregate directory, replacing what the store holds',
    inWorkdir(async (workdir) => {
      const store = join(workdir, 'store');

      await seedRestartProofStore('sqlite', fixture, { cli: directoryStore(store) });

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
    }),
  );

  it('fails with the output of an Import the store refuses', async () => {
    await expect(
      seedRestartProofStore('sqlite', fixture, {
        cli: shell('echo "refused: no such file" >&2; exit 1'),
      }),
    ).rejects.toThrow(
      /import .* --store sqlite --dangerous-replace exited 1[\s\S]*refused: no such file/,
    );
  });
});

describe('expectRestartProofCliExport', () => {
  it(
    'passes when the store exports the expected Space and a second export changes no file',
    inWorkdir(async (workdir) => {
      const store = join(workdir, 'store');
      await seedRestartProofStore('sqlite', fixture, { cli: directoryStore(store) });

      await expect(
        expectRestartProofCliExport('sqlite', fixture, 2, {
          cli: directoryStore(store, { says: exportedAtRevision2 }),
        }),
      ).resolves.toBeUndefined();
    }),
  );

  it(
    'fails when the store exports another Space document',
    inWorkdir(async (workdir) => {
      const store = join(workdir, 'store');
      await seedRestartProofStore('sqlite', fixture, { cli: directoryStore(store) });
      const moved = {
        ...fixture,
        document: { ...fixture.document, title: 'Moved' },
      } satisfies SpaceSnapshot;

      await expect(
        expectRestartProofCliExport('sqlite', moved, 2, {
          cli: directoryStore(store, { says: exportedAtRevision2 }),
        }),
      ).rejects.toThrow(/Moved/);
    }),
  );

  it(
    'fails when the Export does not say it exported the Space at the expected revision',
    inWorkdir(async (workdir) => {
      const store = join(workdir, 'store');
      await seedRestartProofStore('sqlite', fixture, { cli: directoryStore(store) });

      await expect(
        expectRestartProofCliExport('sqlite', fixture, 2, {
          cli: directoryStore(store, { says: `Exported space ${spaceId} at revision 1\n` }),
        }),
      ).rejects.toThrow(`Exported space ${spaceId} at revision 2`);
    }),
  );

  it(
    'fails when the Export says a revision went unrecorded',
    inWorkdir(async (workdir) => {
      const store = join(workdir, 'store');
      await seedRestartProofStore('sqlite', fixture, { cli: directoryStore(store) });

      await expect(
        expectRestartProofCliExport('sqlite', fixture, 2, {
          cli: directoryStore(store, {
            says: exportedAtRevision2,
            warns: `The aggregate was exported, but these projected revisions were not recorded\n  ${spaceId}: busy\n`,
          }),
        }),
      ).rejects.toThrow(/were not recorded/);
    }),
  );

  it(
    'fails when a second export into the same directory changes a file',
    inWorkdir(async (workdir) => {
      const store = join(workdir, 'store');
      await seedRestartProofStore('sqlite', fixture, { cli: directoryStore(store) });

      await expect(
        expectRestartProofCliExport('sqlite', fixture, 2, {
          cli: directoryStore(store, { says: exportedAtRevision2, shouldStamp: true }),
        }),
      ).rejects.toThrow(/stamp/);
    }),
  );
});
