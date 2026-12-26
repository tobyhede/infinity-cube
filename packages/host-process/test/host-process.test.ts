import { execFileSync } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, afterEach, describe, expect, it } from 'vitest';
import { z } from 'zod';
import {
  freePort,
  listeningMessageSchema,
  readStartupMessage,
  refusedMessageSchema,
  runProcessToExit,
  startHostProcess,
  startupMessageReader,
  type HostProcessCommand,
} from '../src';

/**
 * A host process driven through the package's own seam: stand-in hosts under
 * Node that keep, or break, the protocol the Rust CLI keeps.
 */

const scratch: string[] = [];
afterAll(async () => {
  await Promise.all(scratch.map((directory) => rm(directory, { recursive: true, force: true })));
});

const kills: (() => void)[] = [];
afterEach(() => {
  for (const kill of kills.splice(0)) kill();
});

const isAlive = (pid: number): boolean => {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
};

/**
 * A file a stand-in writes its pid to; the pid once it is there; and, for a
 * stand-in that has exited, whether it is gone. One killed before its first
 * statement wrote no pid, and is gone too.
 */
const pidFile = async (): Promise<{
  file: string;
  pid: () => Promise<number>;
  gone: () => Promise<boolean>;
}> => {
  const directory = await mkdtemp(join(tmpdir(), 'host-process-test-'));
  scratch.push(directory);
  const file = join(directory, 'pid');
  const pid = async () => Number(await readFile(file, 'utf8'));
  const gone = async () => {
    try {
      return !isAlive(await pid());
    } catch (error) {
      if (error instanceof Error && 'code' in error && error.code === 'ENOENT') return true;
      throw error;
    }
  };
  return { file, pid, gone };
};

/** A command running `script` under Node, which first writes its pid to `pid`. */
const nodeCommand = (script: string, pid: string): HostProcessCommand => ({
  name: 'stand-in host',
  program: process.execPath,
  args: [
    '-e',
    `require('node:fs').writeFileSync(${JSON.stringify(pid)}, String(process.pid));${script}`,
  ],
});

/** A stand-in that listens on a port of its own and announces it, exiting `code` on SIGINT. */
const listens = (code: number) =>
  `const server = require('node:net').createServer().listen(0, '127.0.0.1', () => { console.log('starting'); console.log(JSON.stringify({ kind: 'listening', port: server.address().port })); }); process.on('SIGINT', () => process.exit(${String(code)}));`;

/**
 * A stand-in script that starts a process sharing its standard error, which
 * writes `late` there `afterMs` after the stand-in has exited, and then exits.
 */
const writesStderrAfterExit = (afterMs: number) =>
  `require('node:child_process').spawn(process.execPath, ['-e', ${JSON.stringify(`setTimeout(() => process.stderr.write('late\\n'), ${String(afterMs)})`)}], { stdio: ['ignore', 'ignore', 'inherit'] }).unref();`;

const options = { startupDeadlineMs: 5_000, refusedExitDeadlineMs: 5_000 };

describe('reading the startup message', () => {
  it('reads a listening port and a refusal', () => {
    expect(readStartupMessage('{"kind":"listening","port":4100}')).toEqual({
      kind: 'listening',
      port: 4100,
    });
    expect(readStartupMessage('{"kind":"refused","message":"no aggregate"}')).toEqual({
      kind: 'refused',
      message: 'no aggregate',
    });
  });

  it.each([
    'listening on 4100',
    '{"kind":"listening","port":0}',
    '{"kind":"listening","port":65536}',
    '{"kind":"listening","port":"4100"}',
    '{"kind":"refused"}',
    '{"kind":"started","port":4100}',
    'null',
  ])('reads %j as no startup message', (line) => {
    expect(readStartupMessage(line)).toBeUndefined();
  });

  it('reads a key the protocol does not name as absent', () => {
    expect(readStartupMessage('{"kind":"listening","port":4100,"secret":"s"}')).toEqual({
      kind: 'listening',
      port: 4100,
    });
  });

  it('reads the keys an extension of the message adds', () => {
    const read = startupMessageReader(
      z.discriminatedUnion('kind', [
        listeningMessageSchema.extend({ secret: z.string().min(1).optional() }),
        refusedMessageSchema,
      ]),
    );
    expect(read('{"kind":"listening","port":4100,"secret":"s"}')).toEqual({
      kind: 'listening',
      port: 4100,
      secret: 's',
    });
    expect(read('{"kind":"listening","port":4100,"secret":""}')).toBeUndefined();
  });
});

describe('choosing a free port', () => {
  it('answers a loopback port another listener can take', async () => {
    const port = await freePort();
    const server = createServer();
    await new Promise<void>((resolve, reject) => {
      server.once('error', reject);
      server.listen(port, '127.0.0.1', resolve);
    });
    server.close();
    expect(port).toBeGreaterThan(0);
  });
});

describe('starting and stopping a host process', () => {
  it('answers the port a host announces, after the lines before it, and stops it with SIGINT', async () => {
    const pid = await pidFile();
    let killed: (() => void) | undefined;
    const started = await startHostProcess(nodeCommand(listens(0), pid.file), {
      ...options,
      readStartupMessage,
      onSpawn: (kill) => {
        killed = kill;
        kills.push(kill);
      },
    });
    expect(killed).toBeDefined();
    if (started.kind !== 'listening') throw new Error(`refused: ${String(started.message)}`);
    expect(started.message.port).toBeGreaterThan(0);

    await started.process.stop(5_000);

    expect(isAlive(await pid.pid())).toBe(false);
    expect(await started.process.exited).toBe(0);
  });

  it('fails a stop that ends in a non-zero exit, naming the code', async () => {
    const pid = await pidFile();
    const started = await startHostProcess(nodeCommand(listens(1), pid.file), {
      ...options,
      readStartupMessage,
      onSpawn: (kill) => kills.push(kill),
    });
    if (started.kind !== 'listening') throw new Error('refused');

    await expect(started.process.stop(5_000)).rejects.toThrow(/stand-in host exited 1 on SIGINT/);
  });

  it('kills a host that outlasts the grace period after SIGINT, and fails the stop', async () => {
    const pid = await pidFile();
    const started = await startHostProcess(
      nodeCommand(
        `process.on('SIGINT', () => undefined); console.log(JSON.stringify({ kind: 'listening', port: 4100 })); setInterval(() => undefined, 1000);`,
        pid.file,
      ),
      { ...options, readStartupMessage, onSpawn: (kill) => kills.push(kill) },
    );
    if (started.kind !== 'listening') throw new Error('refused');

    await expect(started.process.stop(500)).rejects.toThrow(
      /stand-in host did not exit within 500ms of SIGINT, and was killed/,
    );
    expect(isAlive(await pid.pid())).toBe(false);
  });

  it('answers a refusal with its message and the exit code', async () => {
    const pid = await pidFile();
    const started = await startHostProcess(
      nodeCommand(
        `console.log(JSON.stringify({ kind: 'refused', message: 'no aggregate' })); process.exitCode = 3;`,
        pid.file,
      ),
      { ...options, readStartupMessage },
    );
    expect(started).toMatchObject({ kind: 'refused', message: 'no aggregate', exitCode: 3 });
  });

  it('answers a host whose output ends without a startup message as refused', async () => {
    const pid = await pidFile();
    const started = await startHostProcess(
      nodeCommand(`console.error('broken'); process.exitCode = 2;`, pid.file),
      { ...options, readStartupMessage },
    );
    expect(started).toEqual({
      kind: 'refused',
      message: undefined,
      exitCode: 2,
      stderr: 'broken\n',
    });
  });

  it('answers a refusal with the standard error written before the stream ends, after the exit', async () => {
    const pid = await pidFile();
    const started = await startHostProcess(
      nodeCommand(`${writesStderrAfterExit(200)} process.exitCode = 2;`, pid.file),
      { ...options, readStartupMessage },
    );
    expect(started).toEqual({ kind: 'refused', message: undefined, exitCode: 2, stderr: 'late\n' });
  });

  it('answers a refusal without waiting for a standard error held open long after the exit', async () => {
    const pid = await pidFile();
    const begun = Date.now();
    const started = await startHostProcess(
      nodeCommand(`${writesStderrAfterExit(8_000)} process.exitCode = 2;`, pid.file),
      { ...options, readStartupMessage },
    );
    expect(started).toEqual({ kind: 'refused', message: undefined, exitCode: 2, stderr: '' });
    expect(Date.now() - begun).toBeLessThan(5_000);
  });

  it('kills a host that refuses and stays up once the refusal deadline passes', async () => {
    const pid = await pidFile();
    const started = await startHostProcess(
      nodeCommand(
        `console.log(JSON.stringify({ kind: 'refused', message: 'no' })); setInterval(() => undefined, 1000);`,
        pid.file,
      ),
      { ...options, refusedExitDeadlineMs: 200, readStartupMessage },
    );
    expect(started).toMatchObject({ kind: 'refused', message: 'no', exitCode: null });
    expect(isAlive(await pid.pid())).toBe(false);
  });

  it('fails a host that never announces once the deadline passes, and kills it', async () => {
    const pid = await pidFile();
    await expect(
      startHostProcess(nodeCommand('setInterval(() => undefined, 1000);', pid.file), {
        ...options,
        startupDeadlineMs: 500,
        readStartupMessage,
      }),
    ).rejects.toThrow(/stand-in host did not announce within 500ms/);
    expect(await pid.gone()).toBe(true);
  });

  it('fails a host whose program cannot be started, promptly', async () => {
    const started = Date.now();
    await expect(
      startHostProcess(
        { name: 'missing', program: '/nonexistent/host-binary', args: [] },
        { ...options, startupDeadlineMs: 20_000, readStartupMessage },
      ),
    ).rejects.toThrow(/missing could not be started: .*ENOENT/);
    expect(Date.now() - started).toBeLessThan(10_000);
  });

  it('keeps the spawn error as the cause of a start that failed', async () => {
    await expect(
      startHostProcess(
        { name: 'missing', program: '/nonexistent/host-binary', args: [] },
        { ...options, readStartupMessage },
      ),
    ).rejects.toMatchObject({ cause: { code: 'ENOENT' } });
  });

  it('sets the variables a command names over its own environment', async () => {
    const pid = await pidFile();
    const started = await startHostProcess(
      {
        ...nodeCommand(
          `console.log(JSON.stringify({ kind: 'refused', message: process.env.STAND_IN_WORD + ' ' + typeof process.env.PATH }));`,
          pid.file,
        ),
        env: { STAND_IN_WORD: 'set' },
      },
      { ...options, readStartupMessage },
    );
    expect(started).toMatchObject({ kind: 'refused', message: 'set string' });
  });

  it('stops a host that reads standard input when it is closed', async () => {
    const pid = await pidFile();
    const started = await startHostProcess(
      {
        ...nodeCommand(
          `process.stdin.on('end', () => process.exit(0)).resume(); console.log(JSON.stringify({ kind: 'listening', port: 4100 }));`,
          pid.file,
        ),
        stdin: 'pipe',
      },
      { ...options, readStartupMessage, onSpawn: (kill) => kills.push(kill) },
    );
    if (started.kind !== 'listening') throw new Error('refused');

    started.process.closeStdin();

    expect(await started.process.exited).toBe(0);
  });

  it('refuses to close the standard input of a host started without one', async () => {
    const pid = await pidFile();
    const started = await startHostProcess(
      nodeCommand(
        `console.log(JSON.stringify({ kind: 'listening', port: 4100 })); setInterval(() => {}, 1_000);`,
        pid.file,
      ),
      { ...options, readStartupMessage, onSpawn: (kill) => kills.push(kill) },
    );
    if (started.kind !== 'listening') throw new Error('refused');

    expect(() => started.process.closeStdin()).toThrow(
      /stand-in host was started with no standard input to close/,
    );
  });
});

describe('running a process to its exit', () => {
  it('answers once the process exits zero', async () => {
    const pid = await pidFile();
    await expect(runProcessToExit(nodeCommand('', pid.file), { deadlineMs: 5_000 })).resolves.toBe(
      undefined,
    );
  });

  it('fails a process that exits non-zero, naming the code and its standard error', async () => {
    const pid = await pidFile();
    await expect(
      runProcessToExit(nodeCommand(`console.error('bad'); process.exit(4);`, pid.file), {
        deadlineMs: 5_000,
      }),
    ).rejects.toThrow(/stand-in host exited 4\nbad/);
  });

  it('names the standard error written before the stream ends, after the exit', async () => {
    const pid = await pidFile();
    await expect(
      runProcessToExit(
        nodeCommand(`${writesStderrAfterExit(200)} process.exitCode = 4;`, pid.file),
        {
          deadlineMs: 5_000,
        },
      ),
    ).rejects.toThrow(/^stand-in host exited 4\nlate\n$/);
  });

  it('kills a process that does not exit within the deadline, handing its kill over first', async () => {
    const pid = await pidFile();
    let handed = false;
    await expect(
      runProcessToExit(nodeCommand('setInterval(() => undefined, 1000);', pid.file), {
        deadlineMs: 500,
        onSpawn: () => {
          handed = true;
        },
      }),
    ).rejects.toThrow(/stand-in host did not exit within 500ms/);
    expect(handed).toBe(true);
    expect(await pid.gone()).toBe(true);
  });
});

/**
 * A caller handed standard error as it is written has shown it already, so a
 * failure that repeated it would say it twice.
 */
describe('a failure of a process whose standard error was handed over', () => {
  const SAYS = `console.error('said once');`;
  const STAYS = 'setInterval(() => undefined, 1000);';
  const ANNOUNCES = `console.log(JSON.stringify({ kind: 'listening', port: 4100 }));`;

  const run = (command: HostProcessCommand, deadlineMs: number) =>
    runProcessToExit(command, { deadlineMs });
  const start = (command: HostProcessCommand, startupDeadlineMs: number) =>
    startHostProcess(command, {
      ...options,
      startupDeadlineMs,
      readStartupMessage,
      onSpawn: (kill) => kills.push(kill),
    });
  const stop = async (command: HostProcessCommand, graceMs: number) => {
    const started = await start(command, 5_000);
    if (started.kind !== 'listening') throw new Error('refused');
    await started.process.stop(graceMs);
  };

  it.each([
    ['a run that exits non-zero', run, `${SAYS} process.exitCode = 4;`, 5_000, 'exited 4'],
    ['a run past its deadline', run, `${SAYS}${STAYS}`, 2_000, 'did not exit within 2000ms'],
    [
      'a start that never announces',
      start,
      `${SAYS}${STAYS}`,
      2_000,
      'did not announce within 2000ms',
    ],
    [
      'a stop that exits non-zero',
      stop,
      `process.on('SIGINT', () => process.exit(1));${SAYS}${ANNOUNCES}${STAYS}`,
      5_000,
      'exited 1 on SIGINT',
    ],
    [
      'a stop past its grace period',
      stop,
      `process.on('SIGINT', () => undefined);${SAYS}${ANNOUNCES}${STAYS}`,
      500,
      'did not exit within 500ms of SIGINT, and was killed',
    ],
  ])('leaves it out: %s', async (_, drive, script, deadlineMs, failure) => {
    const { file } = await pidFile();
    const written: string[] = [];
    const command = {
      ...nodeCommand(script, file),
      onStderr: (text: string) => written.push(text),
    };

    await expect(drive(command, deadlineMs)).rejects.toMatchObject({
      message: `stand-in host ${failure}`,
    });
    expect(written.join('')).toBe('said once\n');
  });
});

describe('a host started in the background of a terminal', () => {
  it('hands over standard error as it is written', async () => {
    const { file } = await pidFile();
    const written: string[] = [];
    const started = await startHostProcess(
      {
        ...nodeCommand(`console.error('starting up');${listens(0)}`, file),
        onStderr: (text) => written.push(text),
      },
      { ...options, readStartupMessage, onSpawn: (kill) => kills.push(kill) },
    );
    if (started.kind !== 'listening') throw new Error('Expected the host to listen');

    await expect.poll(() => written.join('')).toBe('starting up\n');
    await started.process.stop(5_000);
  });

  // A terminal sends Ctrl-C to its whole foreground process group. A host in
  // that group would be signalled twice, by the terminal and by its owner, and
  // the Rust CLI exits at once on a second signal (Storage ST-63).
  it.skipIf(process.platform === 'win32').each([
    ['leads a process group of its own when detached', true],
    ['shares its owner’s process group otherwise', false],
  ])('%s', async (_, detached) => {
    const { file, pid } = await pidFile();
    const started = await startHostProcess(
      { ...nodeCommand(listens(0), file), detached },
      { ...options, readStartupMessage, onSpawn: (kill) => kills.push(kill) },
    );
    if (started.kind !== 'listening') throw new Error('Expected the host to listen');

    const child = await pid();
    const group = execFileSync('ps', ['-o', 'pgid=', '-p', String(child)], { encoding: 'utf8' });
    expect(Number(group) === child).toBe(detached);
    await started.process.stop(5_000);
  });
});
