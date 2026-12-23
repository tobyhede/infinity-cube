import { spawn, type ChildProcess } from 'node:child_process';
import { constants, rmSync } from 'node:fs';
import { access, cp, mkdtemp, rm } from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';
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
  readonly onSpawn?: (kill: () => void) => void;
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

/**
 * The one line the CLI writes to standard output (Storage ST-120): that it
 * listens, or why it will not. `conformance/http/host-process.ts` reads the
 * same line, and the same goes for `freePort` below; this package cannot
 * import that module, because the lint rule against relative imports leaving
 * a package forbids it, so each keeps its own copy until #797 gives them one
 * package to share.
 */
const announcementSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('listening'), port: z.number().int().min(1).max(65_535) }),
  z.object({ kind: z.literal('refused'), message: z.string() }),
]);
type Announcement = z.infer<typeof announcementSchema>;

const announcementOf = (line: string): Announcement | undefined => {
  try {
    const parsed = announcementSchema.safeParse(JSON.parse(line));
    return parsed.success ? parsed.data : undefined;
  } catch {
    return undefined;
  }
};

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

/**
 * A loopback port free when this answers. It is closed again before the CLI
 * binds it, so another process can take it in between; the CLI then refuses
 * the taken port and the start fails, naming it, rather than passing wrongly.
 */
const freePort = (): Promise<number> =>
  new Promise((resolve, reject) => {
    const server = createServer();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      server.close(() => {
        if (address instanceof Object) resolve(address.port);
        else reject(new Error('The loopback listener reported no port'));
      });
    });
  });

/** A spawned child's exit code once it has exited; `null` when a signal ended it. */
const exitOf = (child: ChildProcess): Promise<number | null> =>
  child.exitCode !== null || child.signalCode !== null
    ? Promise.resolve(child.exitCode)
    : new Promise((resolve) => child.once('exit', resolve));

const collectStderr = (child: ChildProcess): (() => string) => {
  let stderr = '';
  child.stderr?.setEncoding('utf8').on('data', (chunk: string) => {
    stderr += chunk;
  });
  return () => stderr;
};

/** Rejects when `child` cannot be spawned, which emits 'error' and may never emit 'exit'. */
const spawnFailure = (child: ChildProcess, name: string): Promise<never> => {
  const failed = new Promise<never>((_, reject) => {
    child.once('error', (error) => {
      reject(new Error(`${name} could not be started: ${error.message}`));
    });
  });
  failed.catch(() => undefined);
  return failed;
};

const withDeadline = async <T>(
  work: Promise<T>,
  deadlineMs: number,
  timedOut: () => Error,
): Promise<T> => {
  let timer: NodeJS.Timeout | undefined;
  const deadline = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(timedOut()), deadlineMs);
  });
  try {
    return await Promise.race([work, deadline]);
  } finally {
    clearTimeout(timer);
  }
};

/** A child process's kill: SIGKILL, unless it has already exited. */
const killerOf =
  (child: ChildProcess): (() => void) =>
  (): void => {
    if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL');
  };

/**
 * Run `init` to its exit, handing its kill to `onSpawn` first. One that fails
 * to spawn, exits non-zero or does not exit within `deadlineMs` fails, its
 * process gone first.
 */
const runInit = async (
  program: string,
  args: readonly string[],
  deadlineMs: number,
  onSpawn: (kill: () => void) => void,
): Promise<void> => {
  const command = [program, ...args].join(' ');
  const child = spawn(program, args, { stdio: ['ignore', 'ignore', 'pipe'] });
  const kill = killerOf(child);
  onSpawn(kill);
  const stderr = collectStderr(child);
  const exited = exitOf(child);
  let code: number | null;
  try {
    code = await withDeadline(
      Promise.race([exited, spawnFailure(child, 'infinity-cube init')]),
      deadlineMs,
      () => new Error(`${command} did not exit within ${String(deadlineMs)}ms\n${stderr()}`),
    );
  } catch (error) {
    kill();
    // A process that never spawned has no pid, and may never emit 'exit'.
    if (child.pid !== undefined) await exited;
    throw error;
  }
  if (code !== 0) throw new Error(`${command} exited ${String(code)}\n${stderr()}`);
};

/** The announcement `child` writes first, or `undefined` once its output ends without one. */
const firstAnnouncement = (child: ChildProcess): Promise<Announcement | undefined> =>
  new Promise((resolve) => {
    const { stdout } = child;
    if (stdout === null) {
      resolve(undefined);
      return;
    }
    const lines = createInterface({ input: stdout });
    lines.on('line', (line) => {
      const announcement = announcementOf(line);
      if (announcement === undefined) return;
      lines.removeAllListeners('line');
      resolve(announcement);
    });
    // Standard output ends after the last line has been read, which 'exit'
    // does not wait for.
    lines.once('close', () => resolve(undefined));
    // Standard output keeps flowing after the announcement, so the process
    // never blocks on a full pipe.
    stdout.resume();
  });

/** A listening `run`: its port, and how to stop it. */
interface Listening {
  readonly port: number;
  readonly stop: () => Promise<void>;
}

/**
 * Spawn `run`, wait for its announcement, and answer how to stop it: SIGINT,
 * which writes any Edit not yet on disk (Storage ST-63), killed after
 * {@link STOP_DEADLINE_MS}. A run that refuses, fails to spawn or does not
 * announce in time fails the start, its process gone first.
 */
const startRun = async (
  program: string,
  args: readonly string[],
  onSpawn: (kill: () => void) => void,
): Promise<Listening> => {
  const child = spawn(program, args, { stdio: ['ignore', 'pipe', 'pipe'] });
  const kill = killerOf(child);
  onSpawn(kill);
  const stderr = collectStderr(child);
  const exited = exitOf(child);
  const failed = spawnFailure(child, 'infinity-cube run');

  let announcement: Announcement | undefined;
  try {
    announcement = await withDeadline(
      Promise.race([firstAnnouncement(child), failed]),
      ANNOUNCE_DEADLINE_MS,
      () =>
        new Error(
          `infinity-cube run did not announce within ${String(ANNOUNCE_DEADLINE_MS)}ms\n${stderr()}`,
        ),
    );
  } catch (error) {
    kill();
    // A process that never spawned has no pid, and may never emit 'exit'.
    if (child.pid !== undefined) await exited;
    throw error;
  }
  if (announcement?.kind !== 'listening') {
    kill();
    const code = await exited;
    throw new Error(
      `infinity-cube run refused to start: ${announcement?.message ?? '(no announcement)'} (exit ${String(code)})\n${stderr()}`,
    );
  }

  const stop = async (): Promise<void> => {
    child.kill('SIGINT');
    let code: number | null;
    try {
      code = await withDeadline(
        exited,
        STOP_DEADLINE_MS,
        () =>
          new Error(
            `infinity-cube run did not exit within ${String(STOP_DEADLINE_MS)}ms of SIGINT, and was killed\n${stderr()}`,
          ),
      );
    } catch (error) {
      kill();
      await exited;
      throw error;
    }
    if (code !== 0) {
      throw new Error(`infinity-cube run exited ${String(code)} on SIGINT\n${stderr()}`);
    }
  };
  return { port: announcement.port, stop };
};

/**
 * Start one test's `infinity-cube run <dir> --port <port> --no-open` over a
 * fresh temporary directory holding `aggregate`. A start that fails leaves no
 * process or directory behind.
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
      await runInit(
        program,
        [...leading, 'init', directory],
        options.initDeadlineMs ?? INIT_DEADLINE_MS,
        onSpawn,
      );
    }
    const port = await freePort();
    listening = await startRun(
      program,
      [...leading, 'run', directory, '--port', String(port), '--no-open'],
      onSpawn,
    );
  } catch (error) {
    await removeScratch();
    throw error;
  }
  return {
    port: listening.port,
    stop: () => runWithCleanup(listening.stop, [removeScratch]),
  };
};
