import { spawn, type ChildProcess } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { freePort } from '@project/host-process';
import { afterEach, describe, expect, it } from 'vitest';
import { z } from 'zod';
import { layOutAsAggregate } from '../../packages/app/development-host';
import { TRACKED_FIXTURE } from '../../packages/app/rust-host';
import { DEVELOPMENT_SCRIPTS } from '../../scripts/dev/scripts';
import { isAlive, STAND_IN_RUST_CLI, standInAnswerSchema } from '../support/stand-in-rust-cli';

/**
 * A `pnpm dev*` script as the process a terminal runs (Storage ST-133), its
 * Rust CLI a stand-in: what a stop signal, or the Rust host ending, leaves.
 */

const module = fileURLToPath(new URL('../../scripts/dev/run-script.ts', import.meta.url));

const cleanups: (() => Promise<void> | void)[] = [];
afterEach(async () => {
  for (const cleanup of cleanups.splice(0).reverse()) await cleanup();
});

interface Script {
  readonly child: ChildProcess;
  readonly port: number;
  readonly output: () => string;
  readonly exited: Promise<number | null>;
}

interface ScriptOptions {
  /** Variables for the stand-in. */
  readonly env?: Record<string, string>;
  /** `open` for a standard input the test can end, read as a terminal's is; ended from the start by default. */
  readonly stdin?: 'open';
  /** Code the script's process runs before the script. */
  readonly before?: string;
}

const startScript = async ({ env, stdin, before = '' }: ScriptOptions = {}): Promise<Script> => {
  const scratch = await mkdtemp(join(tmpdir(), 'development-scripts-test-'));
  // Vite's optimizer may still write its cache for a moment once the script has ended.
  cleanups.push(() =>
    rm(scratch, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 }),
  );
  const port = await freePort();
  const options = {
    port,
    cli: STAND_IN_RUST_CLI,
    env,
    vite: { cacheDir: join(scratch, 'vite') },
  };
  const child = spawn(
    process.execPath,
    [
      '--import',
      'tsx',
      '--input-type=module',
      '-e',
      `${stdin === 'open' ? 'process.stdin.resume();' : ''}
       ${before}
       const { runScript } = await import(${JSON.stringify(module)});
       await runScript({ kind: 'init' }, ${JSON.stringify(options)});`,
    ],
    {
      stdio: [stdin === 'open' ? 'pipe' : 'ignore', 'pipe', 'pipe'],
      // Vite colours the port inside the address it prints whenever `CI` is set,
      // and listens for standard input ending only when it is not `true`.
      env: { ...process.env, NO_COLOR: '1', CI: '' },
    },
  );
  cleanups.push(() => {
    child.kill('SIGKILL');
  });
  let output = '';
  for (const stream of [child.stdout, child.stderr]) {
    stream?.setEncoding('utf8').on('data', (chunk: string) => (output += chunk));
  }
  const exited = new Promise<number | null>((resolve) => child.once('close', resolve));
  return { child, port, output: () => output, exited };
};

/** A file the stand-in writes `stopped` to when it stops by itself on SIGINT, and not when it is killed. */
const stopLog = async () => {
  const directory = await mkdtemp(join(tmpdir(), 'development-scripts-stop-'));
  cleanups.push(() => rm(directory, { recursive: true, force: true }));
  const file = join(directory, 'stopped');
  return {
    env: { STAND_IN_STOPPED: file },
    stopped: () => readFile(file, 'utf8').catch(() => 'killed'),
  };
};

/**
 * Read standard input as a terminal's, so Vite takes its shortcuts from it, and
 * signal the script part-way through the restart `r` asks for. Vite stops
 * reading its shortcuts, which pauses standard input, as the server being
 * replaced closes: both servers exist, and the script still holds the old one.
 * Emitted, since a signal sent from outside could arrive after that moment.
 */
const SIGTERM_DURING_RESTART = `
  process.stdin.isTTY = true;
  process.stdin.once('pause', () => {
    console.log('signalled during the restart');
    process.emit('SIGTERM', 'SIGTERM', 15);
  });`;

/** The running stand-in, once the script serves it. */
const servedBy = async ({ port, output }: Script) => {
  await expect.poll(output, { timeout: 20_000 }).toContain(`http://localhost:${String(port)}/`);
  const response = await fetch(`http://localhost:${String(port)}/api/spaces`);
  const answer = standInAnswerSchema.parse(await response.json());
  cleanups.push(() => {
    if (isAlive(answer.pid)) process.kill(answer.pid, 'SIGKILL');
  });
  return answer;
};

describe('a development script', () => {
  it.each(['SIGINT', 'SIGTERM', 'SIGHUP'] as const)(
    'stops on %s, repeated or not, leaving no Rust process and no directory',
    async (signal) => {
      const { env, stopped } = await stopLog();
      const script = await startScript({ env });
      const { pid, subject } = await servedBy(script);

      // pnpm forwards the signal a terminal has already sent the script itself.
      script.child.kill(signal);
      script.child.kill(signal);

      expect(await script.exited, script.output()).toBe(0);
      expect(await stopped()).toBe('stopped');
      expect(isAlive(pid)).toBe(false);
      expect(existsSync(subject)).toBe(false);
    },
    30_000,
  );

  it('goes on when its standard input ends, and still stops on a signal', async () => {
    const { env, stopped } = await stopLog();
    const script = await startScript({ env, stdin: 'open' });
    const { pid, subject } = await servedBy(script);
    if (script.child.stdin === null) throw new Error('Expected a standard input to end');

    script.child.stdin.end();

    // Longer than Vite takes to close and exit the process when it answers the end itself.
    const ended = await Promise.race([script.exited, delay(2_000, 'still running')]);
    expect(ended, script.output()).toBe('still running');
    expect((await servedBy(script)).pid).toBe(pid);

    script.child.kill('SIGTERM');
    expect(await script.exited, script.output()).toBe(0);
    expect(await stopped()).toBe('stopped');
    expect(isAlive(pid)).toBe(false);
    expect(existsSync(subject)).toBe(false);
  }, 30_000);

  it('stops on a signal while Vite restarts, rather than leaving Vite to exit first', async () => {
    const { env, stopped } = await stopLog();
    const script = await startScript({ env, stdin: 'open', before: SIGTERM_DURING_RESTART });
    const { pid, subject } = await servedBy(script);
    await expect.poll(script.output, { timeout: 5_000 }).toContain('press h + enter');

    script.child.stdin?.write('r\n');

    expect(await script.exited, script.output()).toBe(0);
    expect(script.output()).toContain('signalled during the restart');
    expect(await stopped()).toBe('stopped');
    expect(isAlive(pid)).toBe(false);
    expect(existsSync(subject)).toBe(false);
  }, 30_000);

  it('shows what the Rust host says', async () => {
    const script = await startScript();
    await servedBy(script);

    expect(script.output()).toContain('the stand-in is serving');
    // Stopped, not left to the clean-up's SIGKILL, which its directory would survive.
    script.child.kill('SIGINT');
    await script.exited;
  }, 30_000);

  it.each(['init', 'run'])(
    'says once what the Rust CLI says when its %s fails',
    async (verb) => {
      const script = await startScript({ env: { STAND_IN_REFUSE: verb } });

      expect(await script.exited).toBe(1);
      expect(script.output()).toContain(`infinity-cube ${verb}`);
      expect(script.output().split('refused, says the stand-in')).toHaveLength(2);
    },
    30_000,
  );

  it('stops, saying why, when the Rust host ends unasked', async () => {
    const script = await startScript();
    const { subject } = await servedBy(script);

    await fetch(`http://localhost:${String(script.port)}/api/exit`).catch(() => undefined);

    expect(await script.exited).toBe(1);
    expect(script.output()).toContain('The Rust host stopped by itself (exit 7)');
    expect(existsSync(subject)).toBe(false);
  }, 30_000);
});

describe('the development scripts by name', () => {
  it('gives each its own port and store', () => {
    expect(DEVELOPMENT_SCRIPTS).toEqual({
      postgres: { port: 5173, store: { kind: 'database', store: 'postgres', migrate: false } },
      new: { port: 5174, store: { kind: 'init' } },
      fixture: { port: 5175, store: { kind: 'copy', from: TRACKED_FIXTURE } },
      roadmap: {
        port: 5176,
        store: {
          kind: 'copy',
          from: fileURLToPath(new URL('../../.scratch/v1-release/roadmap-space', import.meta.url)),
          amend: layOutAsAggregate,
        },
      },
      sqlite: { port: 5177, store: { kind: 'database', store: 'sqlite', migrate: true } },
    });
  });

  it('is what each `pnpm dev*` command starts', async () => {
    const { scripts } = z
      .object({ scripts: z.record(z.string()) })
      .parse(JSON.parse(await readFile(new URL('../../package.json', import.meta.url), 'utf8')));
    const started = Object.entries(scripts)
      .filter(([command]) => /^dev(?::|$)/u.test(command))
      .map(([command, line]) => [command, / scripts\/dev\.ts (\S+)$/u.exec(line)?.[1]]);

    expect(Object.fromEntries(started)).toEqual({
      dev: 'postgres',
      'dev:new': 'new',
      'dev:fixture': 'fixture',
      'dev:roadmap': 'roadmap',
      'dev:sqlite': 'sqlite',
    });
  });
});
