import { constants, rmSync } from 'node:fs';
import { access, cp, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  readStartupMessage,
  runProcessToExit,
  startHostProcess,
  type SpawnHook,
} from '@project/host-process';
import { runWithCleanup } from './run-with-cleanup';

/**
 * The `infinity-cube` binary `cargo build -p infinity-cube --locked` writes at
 * the repository root. The browser suites start it and never build it: CI
 * builds it before the jobs that run them, and a contributor builds it once
 * before `pnpm e2e`, `pnpm e2e:postgres` or `pnpm e2e:sqlite`.
 */
export const RUST_CLI = fileURLToPath(
  new URL('../../../target/debug/infinity-cube', import.meta.url),
);

/** The tracked fixture the default project's hosts run a copy of. */
export const TRACKED_FIXTURE = fileURLToPath(new URL('../fixture', import.meta.url));

/**
 * The prefix of every directory a host makes, so a run can check that none is
 * left behind.
 */
export const E2E_DIRECTORY_PREFIX = 'infinity-cube-e2e-';

/**
 * What a host runs: a fresh copy of an Aggregate directory, which `amend` may
 * then change before the run, or a directory `init` writes. `run <dir>` writes
 * every Edit back to the directory it runs, so a host never runs the source
 * itself.
 */
export type E2eAggregate =
  | {
      readonly kind: 'copy';
      readonly from: string;
      readonly amend?: (directory: string) => Promise<void>;
    }
  | { readonly kind: 'init' };

export interface E2eRustHostOptions {
  /** The CLI as a program and its leading arguments: {@link RUST_CLI} by default. */
  readonly cli?: readonly string[];
  /** Handed a way to kill the process as soon as it is spawned. */
  readonly onSpawn?: SpawnHook;
  /** How long `init` has to exit before it is killed: {@link INIT_DEADLINE_MS} by default. */
  readonly initDeadlineMs?: number;
}

/** One browser test's Rust host, listening on loopback. */
export interface E2eRustHost {
  readonly port: number;
  /**
   * Stop the process and remove the directory it ran, whether or not the
   * process stops cleanly. Fails when it exits non-zero or has to be killed.
   */
  readonly stop: () => Promise<void>;
}

/** How long the process has to announce itself, inside a test's 30s timeout. */
const ANNOUNCE_DEADLINE_MS = 20_000;

/** How long `init` has to exit before it is killed, leaving the run its announce deadline. */
const INIT_DEADLINE_MS = 5_000;

/** How long the process has to exit on SIGINT before it is killed. */
const STOP_DEADLINE_MS = 15_000;

/** A host not yet stopped: how to kill its process, and the directory it ran. */
interface Unstopped {
  kill: () => void;
  readonly scratch: string;
}

const unstopped = new Set<Unstopped>();

/**
 * Playwright ends a worker whose fixture timed out, or whose test crashed it,
 * without waiting for the fixture's teardown, so a host stopped only there
 * would outlive the worker, running over a directory nobody removes. Every
 * host not yet stopped is killed, and its directory removed, as the process
 * exits. Only synchronous work runs in an `exit` listener, which both are.
 * A worker killed by a signal fires no `exit`, as one Playwright SIGKILLs for
 * not exiting in time does, so its hosts and directories survive it; CI's
 * `e2e` job reports them (`scripts/check-e2e-leftovers.sh`).
 */
process.once('exit', () => {
  for (const host of unstopped) {
    host.kill();
    rmSync(host.scratch, { recursive: true, force: true });
  }
});

const assertBuilt = async (program: string): Promise<void> => {
  try {
    await access(program, constants.X_OK);
  } catch {
    throw new Error(
      `The browser suites run the Rust CLI at ${program}, which is not built. Build it first: cargo build -p infinity-cube --locked`,
    );
  }
};

/** A listening `run`: its port, and how to stop it. */
interface Listening {
  readonly port: number;
  readonly stop: () => Promise<void>;
}

/**
 * Spawn `run` and wait for the line it writes to standard output (Storage
 * ST-120), answering how to stop it: SIGINT, which writes any Edit not yet on
 * disk (Storage ST-63), killed after {@link STOP_DEADLINE_MS}. A run that
 * refuses, fails to spawn or does not announce in time fails the start, its
 * process gone first.
 */
const startRun = async (
  program: string,
  args: readonly string[],
  onSpawn: SpawnHook,
): Promise<Listening> => {
  const started = await startHostProcess(
    { name: 'infinity-cube run', program, args },
    {
      readStartupMessage,
      startupDeadlineMs: ANNOUNCE_DEADLINE_MS,
      // A refusal is killed at once: the start has already failed.
      refusedExitDeadlineMs: 0,
      onSpawn,
    },
  );
  if (started.kind === 'refused') {
    throw new Error(
      `infinity-cube run refused to start: ${started.message ?? '(no announcement)'} (exit ${String(started.exitCode)})\n${started.stderr}`,
    );
  }
  return {
    port: started.message.port,
    stop: () => started.process.stop(STOP_DEADLINE_MS),
  };
};

/**
 * Start one test's `infinity-cube run <dir> --no-open` over a fresh temporary
 * directory holding `aggregate`. The process picks its own port and announces
 * it (Storage ST-120), so no other process can take the port before it binds.
 * A start that fails leaves no process or directory behind.
 */
export const startE2eRustHost = async (
  aggregate: E2eAggregate,
  options: E2eRustHostOptions = {},
): Promise<E2eRustHost> => {
  const [program, ...leading] = options.cli ?? [RUST_CLI];
  if (program === undefined) throw new Error('The Rust CLI command is empty');
  await assertBuilt(program);
  const scratch = await mkdtemp(path.join(tmpdir(), E2E_DIRECTORY_PREFIX));
  const directory = path.join(scratch, 'aggregate');
  const tracked: Unstopped = { kill: () => undefined, scratch };
  unstopped.add(tracked);
  const removeScratch = async (): Promise<void> => {
    await rm(scratch, { recursive: true, force: true });
    unstopped.delete(tracked);
  };
  // Whichever process is running, `init` or `run`, is the one the exit hook kills.
  const onSpawn = (kill: () => void): void => {
    tracked.kill = kill;
    options.onSpawn?.(kill);
  };
  let listening: Listening;
  try {
    if (aggregate.kind === 'copy') {
      await cp(aggregate.from, directory, { recursive: true });
      await aggregate.amend?.(directory);
    } else {
      const args = [...leading, 'init', directory];
      await runProcessToExit(
        { name: 'infinity-cube init', program, args },
        { deadlineMs: options.initDeadlineMs ?? INIT_DEADLINE_MS, onSpawn },
      );
    }
    listening = await startRun(program, [...leading, 'run', directory, '--no-open'], onSpawn);
  } catch (error) {
    await removeScratch();
    throw error;
  }
  return {
    port: listening.port,
    stop: () => runWithCleanup(listening.stop, [removeScratch]),
  };
};
