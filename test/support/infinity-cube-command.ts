import { spawn } from 'node:child_process';

/** What a command that exited printed, and the status it exited with. */
export interface CommandResult {
  status: number;
  stdout: string;
  stderr: string;
}

export interface RunCommandOptions {
  readonly cwd?: string;
  readonly env?: Readonly<Record<string, string>>;
  readonly timeoutMs?: number;
  /** Names the command in the error a timeout or a signal rejects with. */
  readonly timeoutLabel?: string;
  /**
   * Handed a way to kill the command's process group as soon as it is
   * spawned, so a caller abandoned before the command exits can still kill it.
   */
  readonly onSpawn?: (kill: () => void) => void;
}

/** `headline` followed by everything a command printed, for an error that shows why it failed. */
export const withOutput = (
  headline: string,
  { stdout, stderr }: Pick<CommandResult, 'stdout' | 'stderr'>,
): string => `${headline}\nstdout:\n${stdout}\nstderr:\n${stderr}`;

const CLI_PROCESS_TIMEOUT_MS = 10_000;
const DEFAULT_TIMEOUT_LABEL = 'command';

/**
 * Run one command, capturing stdout/stderr and enforcing a timeout. It
 * answers the status of a command that exits, whatever the status. A command
 * killed by a signal, or still running at the timeout, rejects instead, with
 * an error naming `timeoutLabel`, how the command ended and everything it
 * printed.
 *
 * Exported so a test can inject a short-lived, deterministic reproduction
 * (`test/unit/infinity-cube-command.test.ts`) without spawning a real `cube` CLI.
 * `runInfinityCubeScript` below and `runRustCli` in `restart-proof-cli.ts`
 * call it.
 *
 * `detached: true` makes the spawned process the leader of its own POSIX
 * process group rather than joining ours, so a grandchild it starts without
 * changing its own group — a shell backgrounding a job, for instance —
 * inherits that group. On timeout we signal the whole group
 * (`process.kill(-pid, 'SIGKILL')`), not just the direct child: killing only
 * the direct child can leave such a grandchild alive holding the
 * stdout/stderr pipes open, and `close` never fires while any process still
 * holds a write end open. The group is signalled until the promise settles,
 * so a grandchild that outlives the direct child is killed too. We also settle
 * on the direct child's own `exit` once we know we have timed out, or at the
 * timeout when it has already exited, rather than only on `close`, so a
 * still-open stream elsewhere cannot keep the promise pending after we have
 * already given up on the command.
 */
export const runCommand = (
  command: string,
  args: readonly string[],
  options: RunCommandOptions = {},
): Promise<CommandResult> =>
  new Promise((resolve, reject) => {
    const timeoutMs = options.timeoutMs ?? CLI_PROCESS_TIMEOUT_MS;
    const timeoutLabel = options.timeoutLabel ?? DEFAULT_TIMEOUT_LABEL;
    const child = spawn(command, [...args], {
      cwd: options.cwd ?? process.cwd(),
      env: { ...process.env, ...options.env },
      stdio: ['ignore', 'pipe', 'pipe'],
      detached: true,
    });
    let settled = false;
    const settle = (complete: () => void): void => {
      if (settled) return;
      settled = true;
      clearTimeout(timeout);
      child.stdout.removeListener('data', captureStdout);
      child.stderr.removeListener('data', captureStderr);
      child.removeListener('error', handleError);
      child.removeListener('close', handleClose);
      child.removeListener('exit', handleTimedOutExit);
      complete();
    };
    let stdout = '';
    let stderr = '';
    let timedOut = false;
    const endedEarly = (how: string): Error =>
      new Error(withOutput(`${timeoutLabel} ${how}`, { stdout, stderr }));
    const timedOutError = (): Error => endedEarly(`timed out after ${timeoutMs}ms`);
    const captureStdout = (chunk: string): void => {
      stdout += chunk;
    };
    const captureStderr = (chunk: string): void => {
      stderr += chunk;
    };
    const handleError = (error: Error): void => {
      settle(() => reject(timedOut ? timedOutError() : error));
    };
    const handleClose = (status: number | null, signal: NodeJS.Signals | null): void => {
      settle(() => {
        if (timedOut) reject(timedOutError());
        else if (status === null) reject(endedEarly(`was killed by ${String(signal)}`));
        else resolve({ status, stdout, stderr });
      });
    };
    const handleTimedOutExit = (): void => {
      if (!timedOut) return;
      settle(() => reject(timedOutError()));
    };
    child.stdout.setEncoding('utf8');
    child.stderr.setEncoding('utf8');
    child.stdout.on('data', captureStdout);
    child.stderr.on('data', captureStderr);
    child.once('error', handleError);
    child.once('close', handleClose);
    child.once('exit', handleTimedOutExit);
    const killGroup = (): void => {
      const pid = child.pid;
      if (pid === undefined || settled) return;
      try {
        process.kill(-pid, 'SIGKILL');
      } catch {
        // The group is already gone, or never formed; fall back to the
        // direct child so a still-running process is not left untouched.
        child.kill('SIGKILL');
      }
    };
    const timeout = setTimeout(() => {
      timedOut = true;
      killGroup();
      if (child.exitCode !== null || child.signalCode !== null) {
        settle(() => reject(timedOutError()));
      }
    }, timeoutMs);
    options.onSpawn?.(killGroup);
  });

/**
 * Run the `cube` package script as its own process, as an operator would.
 *
 * `--store` in `args` chooses the database, PostgreSQL by default. `env` is
 * added to this process's environment, which is how a SQLite case names the
 * file it owns.
 */
export const runInfinityCubeScript = (
  args: readonly string[],
  env: Readonly<Record<string, string>> = {},
): Promise<CommandResult> =>
  runCommand('pnpm', ['--silent', 'cube', '--', ...args], {
    env,
    timeoutLabel: 'infinity-cube CLI command',
  });
