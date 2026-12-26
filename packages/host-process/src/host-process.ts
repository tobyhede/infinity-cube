import { spawn, type ChildProcess } from 'node:child_process';
import { createInterface } from 'node:readline';
import type { StartupMessage, StartupMessageReader } from './startup-message';

/** A process to start: a program and its arguments. */
export interface HostProcessCommand {
  /** A name for the process in every failure this package reports. */
  readonly name: string;
  readonly program: string;
  readonly args: readonly string[];
  readonly cwd?: string | undefined;
  /** Variables set over this process's own environment, which the child otherwise inherits. */
  readonly env?: Readonly<Record<string, string>> | undefined;
  /**
   * `pipe` for a host stopped by closing its standard input, as the desktop
   * sidecar is (`test/integration/desktop-sidecar.test.ts`); `ignore` by
   * default.
   */
  readonly stdin?: 'pipe' | 'ignore';
  /**
   * Start the process as the leader of a process group of its own, so a
   * terminal's Ctrl-C reaches it only through its owner: the Rust CLI exits at
   * once on a second signal (Storage ST-63).
   */
  readonly detached?: boolean | undefined;
  /**
   * Handed standard error as it is written. Failures then leave it out, since
   * the caller has it already; `HostProcess.stderr` still keeps it.
   */
  readonly onStderr?: ((text: string) => void) | undefined;
}

/**
 * What a failure of `command` adds of its standard error: all of it, on lines
 * of its own, or nothing when `onStderr` was handed it as it was written.
 */
export const stderrForFailure = (command: HostProcessCommand, stderr: string): string =>
  command.onStderr === undefined ? `\n${stderr}` : '';

/** Handed a way to kill the process as soon as it is spawned, before it has announced or exited. */
export type SpawnHook = (kill: () => void) => void;

/** A host process that announced it is listening. */
export interface HostProcess {
  /**
   * Resolves with the exit code once the process has exited and its standard
   * error has ended, or `STDERR_DRAIN_MS` after the exit while a process it
   * started holds standard error open; `null` when a signal ended it.
   */
  readonly exited: Promise<number | null>;
  /** Everything the process wrote to standard error, so far. */
  readonly stderr: () => string;
  /** SIGKILL, unless the process has already exited. */
  readonly kill: () => void;
  /** SIGKILL, unless the process has already exited, answering once it has. */
  readonly killAndWait: () => Promise<void>;
  readonly signal: (signal: NodeJS.Signals) => void;
  /** Close the process's standard input; throws for one started with it ignored. */
  readonly closeStdin: () => void;
  /**
   * SIGINT, then SIGKILL once `graceMs` pass without an exit. Answers once the
   * process is gone, and fails when it had to be killed or exited non-zero.
   */
  readonly stop: (graceMs: number) => Promise<void>;
}

export type HostProcessStart<M extends StartupMessage> =
  | {
      readonly kind: 'listening';
      readonly message: Extract<M, { readonly kind: 'listening' }>;
      readonly process: HostProcess;
    }
  | {
      readonly kind: 'refused';
      /** The refusal the process announced, if it announced one before its output ended. */
      readonly message: string | undefined;
      readonly exitCode: number | null;
      readonly stderr: string;
    };

export interface HostProcessStartOptions<M extends StartupMessage> {
  readonly readStartupMessage: StartupMessageReader<M>;
  /** How long the process has to announce itself before it is killed and the start fails. */
  readonly startupDeadlineMs: number;
  /** How long a process that refused has to exit by itself before it is killed. */
  readonly refusedExitDeadlineMs: number;
  readonly onSpawn?: SpawnHook | undefined;
}

/**
 * How long a process's standard error may stay open after it exits before
 * `exited` answers without the rest: a process it started that shares the
 * stream can hold it open past the exit, or past a SIGKILL.
 */
const STDERR_DRAIN_MS = 1_000;

/** Answers once `work` settles, or once `ms` pass, whichever is first. */
const settledWithin = async (work: Promise<void>, ms: number): Promise<void> => {
  let timer: NodeJS.Timeout | undefined;
  const elapsed = new Promise<void>((resolve) => {
    timer = setTimeout(resolve, ms);
  });
  try {
    await Promise.race([work, elapsed]);
  } finally {
    clearTimeout(timer);
  }
};

/** A spawned child, watched from the moment it is spawned. */
interface Watched {
  readonly child: ChildProcess;
  readonly kill: () => void;
  readonly exited: Promise<number | null>;
  /** Rejects when the child cannot be spawned, which emits 'error' and may never emit 'exit'. */
  readonly failed: Promise<never>;
  readonly stderr: () => string;
  /** Kill the child and answer once it is gone, or at once if it never spawned. */
  readonly killAndWait: () => Promise<void>;
}

const watch = (
  command: HostProcessCommand,
  stdout: 'pipe' | 'ignore',
  onSpawn: SpawnHook | undefined,
): Watched => {
  const child = spawn(command.program, command.args, {
    cwd: command.cwd,
    env: command.env === undefined ? process.env : { ...process.env, ...command.env },
    stdio: [command.stdin ?? 'ignore', stdout, 'pipe'],
    detached: command.detached ?? false,
  });
  const kill = (): void => {
    if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL');
  };
  onSpawn?.(kill);
  const failed = new Promise<never>((_, reject) => {
    child.once('error', (error) => {
      reject(new Error(`${command.name} could not be started: ${error.message}`, { cause: error }));
    });
  });
  failed.catch(() => undefined);
  let stderr = '';
  const stderrEnded = new Promise<void>((resolve) => {
    if (child.stderr === null) {
      resolve();
      return;
    }
    child.stderr
      .setEncoding('utf8')
      .on('data', (chunk: string) => {
        stderr += chunk;
        command.onStderr?.(chunk);
      })
      .once('close', resolve);
  });
  // 'exit' can come before the last of standard error has been read, so the
  // exit answers once the stream has ended, within a bound.
  const exited = new Promise<number | null>((resolve) => child.once('exit', resolve)).then(
    async (code) => {
      await settledWithin(stderrEnded, STDERR_DRAIN_MS);
      return code;
    },
  );
  const killAndWait = async (): Promise<void> => {
    kill();
    // A process that never spawned has no pid, and may never emit 'exit'.
    if (child.pid !== undefined) await exited;
  };
  return { child, kill, exited, failed, stderr: () => stderr, killAndWait };
};

/**
 * What `work` settles with, or a rejection with `timedOut`'s error once
 * `deadlineMs` pass first. Nothing cancels `work`, which may still settle.
 */
export const withDeadline = async <T>(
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

/** The first startup message `child` writes, or `undefined` once its output ends without one. */
const firstStartupMessage = <M extends StartupMessage>(
  child: ChildProcess,
  read: StartupMessageReader<M>,
): Promise<M | undefined> =>
  new Promise((resolve) => {
    const { stdout } = child;
    if (stdout === null) {
      resolve(undefined);
      return;
    }
    const lines = createInterface({ input: stdout });
    lines.on('line', (line) => {
      const message = read(line);
      if (message === undefined) return;
      lines.removeAllListeners('line');
      resolve(message);
    });
    // Standard output ends after the last line has been read, which 'exit'
    // does not wait for: a process that announces and exits at once would
    // otherwise be read as one that never announced.
    lines.once('close', () => resolve(undefined));
    // Standard output keeps flowing after the message, so a process that
    // writes more never blocks on a full pipe.
    stdout.resume();
  });

/** What a refusal says; nothing for a process whose output ended without a message. */
const refusalOf = (message: StartupMessage | undefined): string | undefined =>
  message?.kind === 'refused' ? message.message : undefined;

const isListening = <M extends StartupMessage>(
  message: M | undefined,
): message is Extract<M, { readonly kind: 'listening' }> => message?.kind === 'listening';

/**
 * Spawn a host and wait for its startup message. A host that cannot be
 * spawned, or does not announce within `startupDeadlineMs`, fails the start,
 * its process gone first. A host that refuses, or whose output ends without a
 * message, answers `refused` once it has exited, killed if it has not done so
 * within `refusedExitDeadlineMs`.
 */
export const startHostProcess = async <M extends StartupMessage>(
  command: HostProcessCommand,
  options: HostProcessStartOptions<M>,
): Promise<HostProcessStart<M>> => {
  const watched = watch(command, 'pipe', options.onSpawn);
  const { child, kill, exited, failed, stderr } = watched;
  let message: M | undefined;
  try {
    message = await withDeadline(
      Promise.race([firstStartupMessage(child, options.readStartupMessage), failed]),
      options.startupDeadlineMs,
      () =>
        new Error(
          `${command.name} did not announce within ${String(options.startupDeadlineMs)}ms${stderrForFailure(command, stderr())}`,
        ),
    );
  } catch (error) {
    await watched.killAndWait();
    throw error;
  }
  if (!isListening(message)) {
    const timer = setTimeout(kill, options.refusedExitDeadlineMs);
    try {
      const exitCode = await Promise.race([exited, failed]);
      return { kind: 'refused', message: refusalOf(message), exitCode, stderr: stderr() };
    } finally {
      clearTimeout(timer);
    }
  }

  const stop = async (graceMs: number): Promise<void> => {
    child.kill('SIGINT');
    let code: number | null;
    try {
      code = await withDeadline(
        exited,
        graceMs,
        () =>
          new Error(
            `${command.name} did not exit within ${String(graceMs)}ms of SIGINT, and was killed${stderrForFailure(command, stderr())}`,
          ),
      );
    } catch (error) {
      await watched.killAndWait();
      throw error;
    }
    if (code !== 0) {
      throw new Error(
        `${command.name} exited ${String(code)} on SIGINT${stderrForFailure(command, stderr())}`,
      );
    }
  };
  return {
    kind: 'listening',
    message,
    process: {
      exited,
      stderr,
      kill,
      killAndWait: watched.killAndWait,
      signal: (name) => child.kill(name),
      closeStdin: () => {
        if (child.stdin === null) {
          throw new Error(`${command.name} was started with no standard input to close`);
        }
        child.stdin.end();
      },
      stop,
    },
  };
};

export interface RunToExitOptions {
  /** How long the process has to exit before it is killed and the run fails. */
  readonly deadlineMs: number;
  readonly onSpawn?: SpawnHook | undefined;
}

/**
 * Run a process that writes no startup message, such as a host's `init`, to
 * its exit. One that cannot be spawned, exits non-zero or does not exit within
 * the deadline fails, its process gone first.
 */
export const runProcessToExit = async (
  command: HostProcessCommand,
  options: RunToExitOptions,
): Promise<void> => {
  const watched = watch(command, 'ignore', options.onSpawn);
  let code: number | null;
  try {
    code = await withDeadline(
      Promise.race([watched.exited, watched.failed]),
      options.deadlineMs,
      () =>
        new Error(
          `${command.name} did not exit within ${String(options.deadlineMs)}ms${stderrForFailure(command, watched.stderr())}`,
        ),
    );
  } catch (error) {
    await watched.killAndWait();
    throw error;
  }
  if (code !== 0)
    throw new Error(
      `${command.name} exited ${String(code)}${stderrForFailure(command, watched.stderr())}`,
    );
};
