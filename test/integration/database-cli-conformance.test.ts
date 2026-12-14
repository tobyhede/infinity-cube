import { cp, mkdtemp, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, afterEach, describe, expect, it } from 'vitest';
import { z } from 'zod';
import { isAssetHash, type AssetHash } from '@project/persistence';
import type { SpaceRepository } from '@project/aggregate';
import { SqlSpaceRepository } from '../../src/persistence/sql-space-repository';
import { postgresSqlStore } from '../../src/prisma/sql-store';
import { createSqliteDatabase } from '../../src/sqlite/db';
import { sqliteSqlStore } from '../../src/sqlite/sql-store';
import { clearInfinityCubeContent } from '../support/clear-infinity-cube-content';
import {
  runCommand,
  runInfinityCubeScript,
  type CommandResult,
} from '../support/infinity-cube-command';
import { postgresTestDatabase } from '../support/postgres-database';
import { migrateSqliteFile } from '../support/sqlite-harness';

/*
 * `infinity-cube import` and `infinity-cube export` held to `pnpm cube import`
 * and `pnpm cube export`: each case runs against both, each on a fresh store
 * of the database this job owns, with the same arguments, and compares the
 * exit status, what each says it did, the store's contents, the files
 * afterwards and which of them the line wrote. A refusal intake gives is
 * compared by kind and location (ADR 0156, ST-117): the Rust binary names
 * each, and the corpus case the directory comes from records what both
 * intakes answer, which `test/unit/intake-conformance.test.ts` holds the
 * TypeScript intake to. `pnpm cube import` words the same refusal its own
 * way, so each such case pins those words, which name what the refusal is
 * about and where. A `SQLITE_PATH` that names no migrated file is refused
 * before any store opens, so such a case runs on the SQLite arm alone, with
 * no store to read.
 *
 * One arm per database target, as `database-cli-targets.test.ts` declares
 * them: `vitest.integration.config.ts` runs the PostgreSQL arm against the
 * migrated `DATABASE_URL`, `vitest.sqlite.config.ts` the SQLite arm, each on
 * a file of its own. Both scripts build the Rust binary before any test runs.
 */

const REPOSITORY = fileURLToPath(new URL('../..', import.meta.url));
const FIXTURE = join(REPOSITORY, 'packages/app/fixture');
const CORPUS = join(REPOSITORY, 'conformance/intake/directory');
const OTHER = join(CORPUS, 'accepted-space/aggregate');
const REFUSED = 'ordinary-space-unreferenced';

type Target = 'postgres' | 'sqlite';
type Runtime = 'TypeScript' | 'Rust';

const configuredTarget = process.env['INFINITY_CUBE_DATABASE_TARGET'];
if (configuredTarget !== 'postgres' && configuredTarget !== 'sqlite') {
  throw new Error(
    `INFINITY_CUBE_DATABASE_TARGET names no database target: ${configuredTarget ?? '<unset>'}`,
  );
}
const target: Target = configuredTarget;

afterAll(async () => {
  await postgresTestDatabase.close();
});

const temporaryRoots: string[] = [];

afterEach(async () => {
  await Promise.all(
    temporaryRoots.splice(0).map((root) => rm(root, { recursive: true, force: true })),
  );
});

const temporaryRoot = async (): Promise<string> => {
  const root = await mkdtemp(join(tmpdir(), 'infinity-cube-cli-conformance-'));
  temporaryRoots.push(root);
  return root;
};

/** A fresh, empty, migrated store of this job's database, and how to reach it. */
interface Store {
  readonly env: Readonly<Record<string, string>>;
  read<T>(body: (repository: SpaceRepository) => Promise<T>): Promise<T>;
}

const freshStore = async (): Promise<Store> => {
  if (target === 'postgres') {
    await clearInfinityCubeContent();
    return {
      env: {},
      read: (body) => body(new SqlSpaceRepository(postgresSqlStore(postgresTestDatabase))),
    };
  }
  const path = join(await temporaryRoot(), 'infinity-cube.db');
  migrateSqliteFile(path);
  return {
    env: { SQLITE_PATH: path },
    read: async (body) => {
      const database = createSqliteDatabase(path);
      try {
        return await body(new SqlSpaceRepository(sqliteSqlStore(database)));
      } finally {
        await database.close();
      }
    },
  };
};

/** One verb line, run by `runtime` with `--store` naming this job's database. */
const run = (
  runtime: Runtime,
  args: readonly string[],
  env: Readonly<Record<string, string>>,
): Promise<CommandResult> => {
  const full = [...args, '--store', target];
  return runtime === 'TypeScript'
    ? runInfinityCubeScript(full, env)
    : runCommand('cargo', ['run', '-p', 'infinity-cube', '--locked', '-q', '--', ...full], {
        cwd: REPOSITORY,
        env,
        timeoutMs: 600_000,
        timeoutLabel: 'infinity-cube binary',
      });
};

/** Every file under `directory`, by its path relative to it. */
const filesOf = async (directory: string): Promise<readonly string[]> =>
  (await readdir(directory, { recursive: true, withFileTypes: true }))
    .filter((entry) => entry.isFile())
    .map((entry) => relative(directory, join(entry.parentPath, entry.name)).split(sep).join('/'))
    .sort();

/** Every file under `directory` by its path relative to it, with its bytes. */
const treeOf = async (directory: string): Promise<Readonly<Record<string, string>>> =>
  Object.fromEntries(
    await Promise.all(
      (await filesOf(directory)).map(
        async (file) => [file, (await readFile(join(directory, file))).toString('base64')] as const,
      ),
    ),
  );

/** Every file under `directory` by its path relative to it, with when it was last written. */
const writeTimesOf = async (directory: string): Promise<Readonly<Record<string, bigint>>> =>
  Object.fromEntries(
    await Promise.all(
      (await filesOf(directory)).map(
        async (file) =>
          [file, (await stat(join(directory, file), { bigint: true })).mtimeNs] as const,
      ),
    ),
  );

/** The asset hashes the fixture carries, which a store may hold after a case. */
const fixtureAssets: readonly AssetHash[] = (await readdir(join(FIXTURE, 'assets')))
  .map((name) => name.slice(0, name.indexOf('.')))
  .filter(isAssetHash);

/** What the store holds: its aggregate, and the bytes of each fixture asset. */
const contentsOf = (store: Store) =>
  store.read(async (repository) => ({
    aggregate: await repository.loadAggregate(),
    assets: await Promise.all(
      fixtureAssets.map(async (hash) => {
        const asset = await repository.loadAsset(hash);
        return asset === undefined
          ? null
          : { mediaType: asset.mediaType, bytes: Buffer.from(asset.bytes).toString('base64') };
      }),
    ),
  }));

/** What one runtime answered a case, and what it left behind. */
interface Answered {
  readonly status: number | null;
  readonly stdout: string;
  readonly stderr: string;
  /** What the store holds, or `undefined` for a case that has none. */
  readonly contents: Awaited<ReturnType<typeof contentsOf>> | undefined;
  /** Every file under the case's root afterwards, with its bytes. */
  readonly tree: Readonly<Record<string, string>>;
  /** The files under the case's root the line created or wrote again. */
  readonly written: readonly string[];
}

interface Case {
  readonly name: string;
  /** Lines the same runtime runs first, on the same store; `{root}` is the case's own directory. */
  readonly arrange?: readonly (readonly string[])[];
  /** The directory a case starts with at `{root}/directory`, copied from here, if any. */
  readonly start?: string;
  readonly args: readonly string[];
  /**
   * `SQLITE_PATH` for every line, in place of a fresh migrated file's, with
   * `{root}` as in `args`. Such a case has no store, and runs on the SQLite
   * arm alone.
   */
  readonly sqlitePath?: string;
  readonly status: 0 | 1;
  /** Whether the two runtimes say the same, word for word. */
  readonly sameWords: boolean;
  /** For an intake refusal: the corpus case whose `expect` the Rust binary's refusals must match. */
  readonly corpus?: string;
  /**
   * Where the two word a refusal differently: what `pnpm cube` says, naming
   * the same refusal in its own words, by what it is about and where.
   */
  readonly typescriptStderr?: string;
  /** Where the two word a refusal differently and no corpus case names it: what the Rust binary says. */
  readonly rustStderr?: string;
  /** The files the line must create or write again, where a case pins them. */
  readonly written?: readonly string[];
}

const DIRECTORY = '{root}/directory';
const NO_FILE = '{root}/infinity-cube.db';
const NO_FILE_REFUSAL = `SQLite database file does not exist: ${NO_FILE}. Run infinity-cube migrate --store sqlite first.\n`;

const CASES: readonly Case[] = [
  {
    name: 'imports the fixture into an empty store',
    args: ['import', FIXTURE],
    status: 0,
    sameWords: true,
  },
  {
    name: 'answers an identical re-import as unchanged',
    arrange: [['import', FIXTURE]],
    args: ['import', FIXTURE],
    status: 0,
    sameWords: true,
  },
  {
    name: 'refuses another aggregate over an initialized store, keeping it',
    arrange: [['import', FIXTURE]],
    args: ['import', OTHER],
    status: 1,
    sameWords: true,
  },
  {
    name: 'replaces an initialized store with --dangerous-replace',
    arrange: [['import', FIXTURE]],
    args: ['import', OTHER, '--dangerous-replace'],
    status: 0,
    sameWords: true,
  },
  {
    name: 'initializes an empty store with --dangerous-replace',
    args: ['import', OTHER, '--dangerous-replace'],
    status: 0,
    sameWords: true,
  },
  {
    name: 'refuses a directory intake refuses, by kind and location, writing nothing',
    args: ['import', join(CORPUS, REFUSED, 'aggregate')],
    status: 1,
    sameWords: false,
    corpus: REFUSED,
    typescriptStderr:
      'Aggregate validation failed:\n' +
      'Space 30000000-0000-4000-8000-000000000003 is not the Meta Space and no Space Resource points at it\n',
  },
  {
    name: 'refuses a directory holding no aggregate file, writing nothing',
    start: join(CORPUS, 'aggregate-file-missing/aggregate'),
    args: ['import', DIRECTORY],
    status: 1,
    sameWords: false,
    corpus: 'aggregate-file-missing',
    typescriptStderr:
      'File discovery failed:\n' +
      '{root}/directory/aggregate.json: a canonical aggregate directory must contain aggregate.json\n',
  },
  {
    name: 'refuses to export an uninitialized store, writing nothing',
    args: ['export', DIRECTORY],
    status: 1,
    sameWords: true,
  },
  {
    name: 'exports the canonical directory and records each Export',
    arrange: [['import', OTHER]],
    args: ['export', DIRECTORY],
    status: 0,
    sameWords: true,
  },
  {
    name: 'exports in place over another aggregate, writing only the files Import reads',
    arrange: [['import', OTHER]],
    start: FIXTURE,
    args: ['export', DIRECTORY],
    status: 0,
    sameWords: true,
  },
  {
    name: 'round-trips the fixture through import and export',
    arrange: [['import', FIXTURE]],
    args: ['export', DIRECTORY],
    status: 0,
    sameWords: true,
  },
  {
    name: 'round-trips authored and implicit placement borders without rewriting the files',
    start: join(CORPUS, 'accepted-placement-borders/aggregate'),
    arrange: [['import', DIRECTORY]],
    args: ['export', DIRECTORY],
    status: 0,
    sameWords: true,
    written: [],
  },
  {
    name: 'exports again over an unchanged directory, writing no file',
    arrange: [
      ['import', FIXTURE],
      ['export', DIRECTORY],
    ],
    args: ['export', DIRECTORY],
    status: 0,
    sameWords: true,
    written: [],
  },
  {
    name: 'refuses to import with an empty SQLITE_PATH',
    args: ['import', FIXTURE],
    sqlitePath: '',
    status: 1,
    sameWords: true,
  },
  {
    name: 'refuses to export with a blank SQLITE_PATH, writing nothing',
    args: ['export', DIRECTORY],
    sqlitePath: '   ',
    status: 1,
    sameWords: true,
  },
  {
    name: 'refuses to import into a SQLITE_PATH naming no file, creating nothing there',
    args: ['import', FIXTURE],
    sqlitePath: NO_FILE,
    status: 1,
    sameWords: false,
    typescriptStderr: `Database open failed: ${NO_FILE_REFUSAL}`,
    rustStderr: NO_FILE_REFUSAL,
  },
  {
    name: 'refuses to export from a SQLITE_PATH naming no file, creating nothing there',
    args: ['export', DIRECTORY],
    sqlitePath: NO_FILE,
    status: 1,
    sameWords: false,
    typescriptStderr: `Database open failed: ${NO_FILE_REFUSAL}`,
    rustStderr: NO_FILE_REFUSAL,
  },
];

/** The cases this arm can stage. */
const STAGED = CASES.filter((testCase) => testCase.sqlitePath === undefined || target === 'sqlite');

/** Run `testCase` with `runtime` on a fresh store, or on the `SQLITE_PATH` it names, from a fresh root. */
const answer = async (runtime: Runtime, testCase: Case): Promise<Answered> => {
  const root = await temporaryRoot();
  const store = testCase.sqlitePath === undefined ? await freshStore() : undefined;
  const env = store?.env ?? { SQLITE_PATH: (testCase.sqlitePath ?? '').replace('{root}', root) };
  const directory = join(root, 'directory');
  if (testCase.start !== undefined) {
    await cp(testCase.start, directory, { recursive: true });
    // An author's file Export must leave alone.
    await writeFile(join(directory, 'NOTES.md'), 'Mine.\n');
  }
  const substituted = (args: readonly string[]) =>
    args.map((argument) => argument.replace('{root}', root));
  for (const args of testCase.arrange ?? []) {
    const arranged = await run(runtime, substituted(args), env);
    expect(arranged.status, `${runtime} arranges ${args.join(' ')}: ${arranged.stderr}`).toBe(0);
  }
  const before = await writeTimesOf(root);
  const result = await run(runtime, substituted(testCase.args), env);
  const after = await writeTimesOf(root);
  return {
    status: result.status,
    // Both name the case's own directory, which differs between the runs.
    stdout: result.stdout.replaceAll(root, '{root}'),
    stderr: result.stderr.replaceAll(root, '{root}'),
    contents: store === undefined ? undefined : await contentsOf(store),
    tree: await treeOf(root),
    written: Object.keys(after).filter((file) => after[file] !== before[file]),
  };
};

/** Each refusal a Rust refusal names, as `(kind at file, id …, field …)` writes it. */
const locatedRefusals = (stderr: string): readonly string[] =>
  [...stderr.matchAll(/\(([a-z-]+ at [^)]*)\)$/gmu)].map((match) => match[1] ?? '').sort();

/** The part of a refused corpus case's `case.json` this reads. */
const refusedCaseSchema = z.object({
  expect: z.object({
    refusals: z.array(
      z.object({
        kind: z.string(),
        file: z.string(),
        id: z.string().optional(),
        field: z.string().optional(),
        edge: z.object({ from: z.string(), to: z.string() }).optional(),
      }),
    ),
  }),
});

/** The refusals a corpus case expects, written as a Rust refusal locates each. */
const expectedRefusals = async (name: string): Promise<readonly string[]> => {
  const testCase = refusedCaseSchema.parse(
    JSON.parse(await readFile(join(CORPUS, name, 'case.json'), 'utf8')),
  );
  return testCase.expect.refusals
    .map(({ kind, file, id, field, edge }) =>
      [
        `${kind} at ${file}`,
        id === undefined ? '' : `, id ${id}`,
        field === undefined ? '' : `, field ${field}`,
        edge === undefined ? '' : `, edge ${edge.from} -> ${edge.to}`,
      ].join(''),
    )
    .sort();
};

describe(`infinity-cube import and export against pnpm cube (${target})`, () => {
  it.each(STAGED)('$name', { timeout: 600_000 }, async (testCase) => {
    const typescript = await answer('TypeScript', testCase);
    const rust = await answer('Rust', testCase);

    expect(typescript.status, typescript.stderr).toBe(testCase.status);
    expect(rust.status, rust.stderr).toBe(testCase.status);
    expect(rust.contents).toEqual(typescript.contents);
    expect(rust.tree).toEqual(typescript.tree);
    expect(rust.written).toEqual(typescript.written);
    if (testCase.written !== undefined) expect(typescript.written).toEqual(testCase.written);
    if (testCase.sameWords) {
      expect({ stdout: rust.stdout, stderr: rust.stderr }).toEqual({
        stdout: typescript.stdout,
        stderr: typescript.stderr,
      });
    } else {
      expect(rust.stdout).toBe('');
      expect(typescript.stdout).toBe('');
      expect(typescript.stderr).toBe(testCase.typescriptStderr);
      if (testCase.rustStderr !== undefined) expect(rust.stderr).toBe(testCase.rustStderr);
    }
    if (testCase.corpus !== undefined) {
      expect(locatedRefusals(rust.stderr)).toEqual(await expectedRefusals(testCase.corpus));
    }
  });
});
