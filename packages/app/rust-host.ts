import { constants, cpSync, mkdtempSync, rmSync } from 'node:fs';
import { access, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  freePort,
  readStartupMessage,
  runProcessToExit,
  startHostProcess,
  type HostProcessCommand,
  type SpawnHook,
} from '@project/host-process';
import { runWithCleanup } from './run-with-cleanup';

/**
 * The `infinity-cube` processes this repository's Vite hosts pass server
 * requests to: one per browser test (`e2e/rust-host.ts`, Storage ST-132) and
 * one per development script (`development-host.ts`, Storage ST-133).
 */

/** The binary {@link RUST_CLI_BUILD} writes at the repository root. It is started here and never built. */
export const RUST_CLI = fileURLToPath(new URL('../../target/debug/infinity-cube', import.meta.url));

/** The command that builds {@link RUST_CLI}. */
export const RUST_CLI_BUILD = 'cargo build -p infinity-cube --locked';

/** The tracked fixture: a host runs a copy of it, never the directory itself. */
export const TRACKED_FIXTURE = fileURLToPath(new URL('./fixture', import.meta.url));

/**
 * The directory a host runs: a fresh copy of an Aggregate directory, which
 * `amend` may then change before the run, or a directory `init` writes.
 * `run <dir>` writes every Edit back to the directory it runs, so a host never
 * runs the source itself.
 */
export type AggregateSource =
  | {
      readonly kind: 'copy';
      readonly from: string;
      readonly amend?: (directory: string) => Promise<void>;
    }
  | { readonly kind: 'init' };

export interface RustHostOptions {
  /** The CLI as a program and its leading arguments: {@link RUST_CLI} by default. */
  readonly cli?: readonly string[] | undefined;
  /** Handed a way to kill each process as soon as it is spawned. */
  readonly onSpawn?: SpawnHook | undefined;
  /** How the processes are spawned, beyond the program and its arguments. */
  readonly process?: Pick<HostProcessCommand, 'cwd' | 'env' | 'detached' | 'onStderr'> | undefined;
}

export interface DirectoryHostOptions extends RustHostOptions {
  /** The prefix of the temporary directory the host makes, so its maker can tell what it left. */
  readonly directoryPrefix: string;
  /** How long `init` has to exit before it is killed: {@link INIT_DEADLINE_MS} by default. */
  readonly initDeadlineMs?: number | undefined;
}

/** A database the Rust CLI serves: the file `SQLITE_PATH` names, or the one `DATABASE_URL` does. */
export type DatabaseStore = 'sqlite' | 'postgres';

export interface DatabaseHostOptions extends RustHostOptions {
  /** Whether to run `migrate` over the store before serving it. */
  readonly migrate: boolean;
}

/** A Rust host listening on loopback. */
export interface RustHost {
  readonly port: number;
  /** Resolves with the exit code once the process is gone, asked to stop or not. */
  readonly exited: Promise<number | null>;
  /**
   * Stop the process and remove any temporary directory it ran, whether or not
   * the process stops cleanly. Fails when it exits non-zero or has to be killed.
   */
  readonly stop: () => Promise<void>;
}

/** How long the process has to announce itself, inside a browser test's 30s timeout. */
const ANNOUNCE_DEADLINE_MS = 20_000;

/** How long `init` has to exit before it is killed, leaving the run its announce deadline. */
const INIT_DEADLINE_MS = 5_000;

/** How long `migrate` has to exit before it is killed. */
const MIGRATE_DEADLINE_MS = 60_000;

/** How long the process has to exit on SIGINT before it is killed. */
const STOP_DEADLINE_MS = 15_000;

/** A host not yet stopped: how to kill its process, and the directory it ran, if it made one. */
interface Unstopped {
  kill: () => void;
  readonly scratch: string | undefined;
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
    if (host.scratch !== undefined) rmSync(host.scratch, { recursive: true, force: true });
  }
});

/** Builds the command for one CLI verb, once the binary is known to be there. */
type CliCommand = (verb: string, args: readonly string[]) => HostProcessCommand;

const resolveCli = async (options: RustHostOptions): Promise<CliCommand> => {
  const [program, ...leading] = options.cli ?? [RUST_CLI];
  if (program === undefined) throw new Error('The Rust CLI command is empty');
  try {
    await access(program, constants.X_OK);
  } catch {
    throw new Error(`The Rust CLI at ${program} is not built. Build it first: ${RUST_CLI_BUILD}`);
  }
  return (verb, args) => ({
    ...options.process,
    name: `infinity-cube ${verb}`,
    program,
    args: [...leading, verb, ...args],
  });
};

/** Name the build in a process's failure: a binary older than the checkout is one way to get there. */
const namingTheBuild = async <T>(work: Promise<T>): Promise<T> => {
  try {
    return await work;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(
      `${message.trimEnd()}\nIf the Rust CLI is older than this checkout, build it again: ${RUST_CLI_BUILD}`,
      { cause: error },
    );
  }
};

/**
 * Spawn `run` or `serve` and wait for the line it writes to standard output
 * (Storage ST-120). Stopping it is SIGINT, which writes any Edit not yet on
 * disk (Storage ST-63), then SIGKILL after {@link STOP_DEADLINE_MS}. A host
 * that refuses, fails to spawn or does not announce in time fails the start,
 * its process gone first.
 */
const startListening = async (
  command: HostProcessCommand,
  onSpawn: SpawnHook,
): Promise<RustHost> => {
  const started = await startHostProcess(command, {
    readStartupMessage,
    startupDeadlineMs: ANNOUNCE_DEADLINE_MS,
    // A refusal is killed at once: the start has already failed.
    refusedExitDeadlineMs: 0,
    onSpawn,
  });
  if (started.kind === 'refused') {
    // Standard error already shown as it was written is not said twice.
    const stderr = command.onStderr === undefined ? `\n${started.stderr}` : '';
    throw new Error(
      `${command.name} refused to start: ${started.message ?? '(no announcement)'} (exit ${String(started.exitCode)})${stderr}`,
    );
  }
  return {
    port: started.message.port,
    exited: started.process.exited,
    stop: () => started.process.stop(STOP_DEADLINE_MS),
  };
};

/**
 * Run `start` with its host tracked for the exit hook, over a temporary
 * directory when `scratch` names one. A start that fails leaves no process or
 * directory behind, and neither does a stop.
 */
const tracking = async (
  scratch: string | undefined,
  options: RustHostOptions,
  start: (onSpawn: SpawnHook) => Promise<RustHost>,
): Promise<RustHost> => {
  const tracked: Unstopped = { kill: () => undefined, scratch };
  unstopped.add(tracked);
  const forget = async (): Promise<void> => {
    if (scratch !== undefined) await rm(scratch, { recursive: true, force: true });
    unstopped.delete(tracked);
  };
  try {
    // Whichever process is running, `init`, `migrate` or the host, is the one the exit hook kills.
    const host = await start((kill) => {
      tracked.kill = kill;
      options.onSpawn?.(kill);
    });
    return { ...host, stop: () => runWithCleanup(host.stop, [forget]) };
  } catch (error) {
    await forget();
    throw error;
  }
};

/**
 * Start `infinity-cube run <dir> --port <port> --no-open` over a fresh
 * temporary directory holding `aggregate`.
 */
export const startDirectoryHost = async (
  aggregate: AggregateSource,
  options: DirectoryHostOptions,
): Promise<RustHost> => {
  const command = await resolveCli(options);
  // Made and tracked with nothing awaited between, so an exit cannot miss it.
  const scratch = mkdtempSync(path.join(tmpdir(), options.directoryPrefix));
  return tracking(scratch, options, async (onSpawn) => {
    const directory = path.join(scratch, 'aggregate');
    if (aggregate.kind === 'copy') {
      cpSync(aggregate.from, directory, { recursive: true });
      await aggregate.amend?.(directory);
    } else {
      await namingTheBuild(
        runProcessToExit(command('init', [directory]), {
          deadlineMs: options.initDeadlineMs ?? INIT_DEADLINE_MS,
          onSpawn,
        }),
      );
    }
    const port = await freePort();
    return namingTheBuild(
      startListening(command('run', [directory, '--port', String(port), '--no-open']), onSpawn),
    );
  });
};

/** Start `infinity-cube serve --store <store> --port <port>`, migrating the store first if asked. */
export const startDatabaseHost = async (
  store: DatabaseStore,
  options: DatabaseHostOptions,
): Promise<RustHost> => {
  const command = await resolveCli(options);
  return tracking(undefined, options, async (onSpawn) => {
    if (options.migrate) {
      await namingTheBuild(
        runProcessToExit(command('migrate', ['--store', store]), {
          deadlineMs: MIGRATE_DEADLINE_MS,
          onSpawn,
        }),
      );
    }
    const port = await freePort();
    return namingTheBuild(
      startListening(command('serve', ['--store', store, '--port', String(port)]), onSpawn),
    );
  });
};
