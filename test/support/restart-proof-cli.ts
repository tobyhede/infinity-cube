import { deepStrictEqual } from 'node:assert/strict';
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { join, relative } from 'node:path';
import type { SpaceSnapshot } from '@project/core';
import { RUST_CLI } from '../../packages/app/e2e/rust-host';
import { runCommand } from './infinity-cube-command';
import type { RestartProofStore } from './restart-proof-host';
import { inTemporaryDirectory } from './temporary-directory';

/**
 * The Rust CLI steps a restart proof seeds and checks its store through, so
 * the proof loads no TypeScript store, repository, Export or ORM code
 * (`test/unit/restart-proof-imports.test.ts`, "loads no TypeScript store,
 * repository, Export or ORM code").
 * The file names are written out here rather than imported from
 * `@project/aggregate`: importing it would fail
 * `test/unit/restart-proof-imports.test.ts`.
 */

/** How long one `import` or `export` is given to exit before it is killed. */
const CLI_DEADLINE_MS = 30_000;

/** How a restart proof runs the Rust CLI. */
export interface RustCliOptions {
  /** The program and its leading arguments: {@link RUST_CLI} by default. */
  readonly cli?: readonly string[];
  /**
   * Handed a way to kill the command as soon as it is spawned, so a proof
   * that times out mid-command can kill it rather than leave it holding the
   * store open.
   */
  readonly onSpawn?: (kill: () => void) => void;
}

/** What a Rust CLI command that exited zero printed. */
export interface RustCliOutput {
  readonly stdout: string;
  readonly stderr: string;
}

/** Whether spawning failed because the program is not there. */
const isMissingProgram = (cause: unknown): boolean =>
  cause instanceof Error && 'code' in cause && cause.code === 'ENOENT';

/**
 * Run one Rust CLI command to exit and answer what it printed. A command that
 * exits non-zero, is killed by a signal or is still running at its deadline
 * fails, naming the command and how it ended with everything it printed, so a
 * failed proof shows why. An empty `cli` is refused rather than read as the
 * default, and a program that is not there fails naming the build command.
 */
export const runRustCli = async (
  args: readonly string[],
  options: RustCliOptions = {},
): Promise<RustCliOutput> => {
  const [program, ...leading] = options.cli ?? [RUST_CLI];
  if (program === undefined) throw new Error('The Rust CLI command is empty');
  const command = ['infinity-cube', ...args].join(' ');
  const result = await runCommand(program, [...leading, ...args], {
    timeoutMs: CLI_DEADLINE_MS,
    timeoutLabel: command,
    onSpawn: (kill) => options.onSpawn?.(kill),
  }).catch((cause: unknown) => {
    throw isMissingProgram(cause)
      ? new Error(
          `The restart proof runs the Rust CLI at ${program}, which is not built. Build it first: cargo build -p infinity-cube --locked`,
          { cause },
        )
      : cause;
  });
  if (result.status !== 0) {
    throw new Error(
      `${command} exited ${String(result.status)}\nstdout:\n${result.stdout}\nstderr:\n${result.stderr}`,
    );
  }
  return { stdout: result.stdout, stderr: result.stderr };
};

/**
 * Write `space` into `root` as an Aggregate directory whose Meta Space it is:
 * `aggregate.json`, `<space-id>/space.json` and one `resources/<id>.json` per
 * Resource. Its Resources name only the empty asset, which needs no file.
 */
const writeAggregateDirectory = async (root: string, space: SpaceSnapshot): Promise<void> => {
  await writeFile(
    join(root, 'aggregate.json'),
    `${JSON.stringify({ version: 1, metaSpaceId: space.id }, null, 2)}\n`,
  );
  const resources = join(root, space.id, 'resources');
  await mkdir(resources, { recursive: true });
  await writeFile(
    join(root, space.id, 'space.json'),
    `${JSON.stringify({ id: space.id, ...space.document }, null, 2)}\n`,
  );
  for (const resource of space.resources) {
    await writeFile(
      join(resources, `${resource.id}.json`),
      `${JSON.stringify({ id: resource.id, ...resource.document }, null, 2)}\n`,
    );
  }
};

/**
 * Seed `store` with `space` as the whole aggregate: written as an Aggregate
 * directory and imported with `infinity-cube import <dir> --store <store>
 * --dangerous-replace`. Replacing also clears whatever an earlier or
 * interrupted run left in the store, so no separate clear step is needed.
 */
export const seedRestartProofStore = (
  store: RestartProofStore,
  space: SpaceSnapshot,
  options?: RustCliOptions,
): Promise<void> =>
  inTemporaryDirectory('infinity-cube-restart-proof-seed-', async (directory) => {
    await writeAggregateDirectory(directory, space);
    await runRustCli(['import', directory, '--store', store, '--dangerous-replace'], options);
  });

/** Every file under `directory`, by relative path, with its bytes in base64. */
const filesUnder = async (directory: string): Promise<Record<string, string>> => {
  const entries = await readdir(directory, { recursive: true, withFileTypes: true });
  const files: Record<string, string> = {};
  for (const entry of entries.filter((candidate) => candidate.isFile())) {
    const path = join(entry.parentPath, entry.name);
    files[relative(directory, path)] = await readFile(path, 'base64');
  }
  return files;
};

/** The paths whose bytes differ between two readings of one directory, or that only one holds. */
const changedPaths = (
  before: Readonly<Record<string, string>>,
  after: Readonly<Record<string, string>>,
): readonly string[] =>
  [...new Set([...Object.keys(before), ...Object.keys(after)])]
    .filter((path) => before[path] !== after[path])
    .sort();

/**
 * Check what `store` holds through `infinity-cube export <dir> --store <store>`:
 * the Export says it exported `expected` at `revision` and prints nothing on
 * standard error, where it names each Space whose exported revision it did not
 * record (`crates/cli/src/database.rs`,
 * `given_an_export::names_each_space_whose_export_was_not_recorded_and_still_succeeds`);
 * `aggregate.json` names `expected` as the Meta Space; and its `space.json`
 * holds its document. A second Export into the same directory must then change
 * no file. No Resource file is compared, and no other Space directory is
 * looked for.
 */
export const expectRestartProofCliExport = (
  store: RestartProofStore,
  expected: SpaceSnapshot,
  revision: number,
  options?: RustCliOptions,
): Promise<void> =>
  inTemporaryDirectory('infinity-cube-restart-proof-export-', async (directory) => {
    const exportArgs = ['export', directory, '--store', store];
    const said = await runRustCli(exportArgs, options);
    const recorded = `Exported space ${expected.id} at revision ${String(revision)}`;
    if (!said.stdout.split('\n').includes(recorded) || said.stderr !== '') {
      throw new Error(
        `Export did not say "${recorded}" with nothing on standard error\nstdout:\n${said.stdout}\nstderr:\n${said.stderr}`,
      );
    }
    const aggregateFile: unknown = JSON.parse(
      await readFile(join(directory, 'aggregate.json'), 'utf8'),
    );
    deepStrictEqual(aggregateFile, {
      version: 1,
      metaSpaceId: expected.id,
    });
    const spaceFile: unknown = JSON.parse(
      await readFile(join(directory, expected.id, 'space.json'), 'utf8'),
    );
    deepStrictEqual(spaceFile, {
      id: expected.id,
      ...expected.document,
    });
    const exported = await filesUnder(directory);
    await runRustCli(exportArgs, options);
    const changed = changedPaths(exported, await filesUnder(directory));
    if (changed.length > 0) {
      throw new Error(
        `A second Export into the same directory changed these files: ${changed.join(', ')}`,
      );
    }
  });
