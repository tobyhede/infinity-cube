import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { runSession } from '../support/mcp-session';

/**
 * A server that answers each request with an empty result and, once its
 * standard input closes, exits at once, leaving a process that shares its
 * standard output to write one more line after it has gone.
 */
const SERVER = `
const { spawn } = require('node:child_process');
const lines = require('node:readline').createInterface({ input: process.stdin });
lines.on('line', (line) => {
  const { id } = JSON.parse(line);
  process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id, result: {} }) + '\\n');
});
lines.on('close', () => {
  spawn(process.execPath, ['-e', 'setTimeout(() => console.log("late"), 200)'], {
    stdio: ['ignore', 'inherit', 'inherit'],
  });
  process.exit(0);
});
`;

/** A server that answers each request twice with the same empty result. */
const TWICE_SERVER = `
const lines = require('node:readline').createInterface({ input: process.stdin });
lines.on('line', (line) => {
  const { id } = JSON.parse(line);
  const answer = JSON.stringify({ jsonrpc: '2.0', id, result: {} }) + '\\n';
  process.stdout.write(answer + answer);
});
`;

/**
 * A server that writes its process id to the file its first argument names,
 * answers each request with an empty result, and runs until its standard
 * input closes.
 */
const RECORDED_SERVER = `
require('node:fs').writeFileSync(process.argv[1], String(process.pid));
const lines = require('node:readline').createInterface({ input: process.stdin });
lines.on('line', (line) => {
  const { id } = JSON.parse(line);
  process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id, result: {} }) + '\\n');
});
`;

/** Whether a process with the id `pid` exists. */
const running = (pid: number): boolean => {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
};

describe('runSession', () => {
  it('reads every line written to its standard output, even after it exits, as stray', async () => {
    const run = await runSession(
      [process.execPath, '-e', SERVER],
      [{ note: 'ping', method: 'ping' }],
      '/nowhere',
    );

    expect(run.answers, 'the answer').toStrictEqual([{}]);
    expect(run.stray, 'the line written after it exited').toStrictEqual(['late']);
    expect(run.exitCode, 'the exit code').toBe(0);
  });

  it('reads a second answer to one request as stray', async () => {
    const run = await runSession(
      [process.execPath, '-e', TWICE_SERVER],
      [{ note: 'ping', method: 'ping' }],
      '/nowhere',
    );

    expect(run.answers, 'the answer').toStrictEqual([{}]);
    expect(run.stray, 'the second answer to the request').toStrictEqual([
      '{"jsonrpc":"2.0","id":1,"result":{}}',
    ]);
    expect(run.exitCode, 'the exit code').toBe(0);
  });

  it('leaves no server running when an answer cannot be reduced', async () => {
    const parent = await mkdtemp(join(tmpdir(), 'infinity-cube-mcp-session-'));
    const recorded = join(parent, 'pid');
    try {
      await expect(
        runSession(
          [process.execPath, '-e', RECORDED_SERVER, recorded],
          [{ note: 'a tool result with no content', method: 'tools/call' }],
          '/nowhere',
        ),
        'the run',
      ).rejects.toThrow();

      const pid = Number(await readFile(recorded, 'utf8'));
      try {
        expect(running(pid), 'whether the server is still running').toBe(false);
      } finally {
        if (running(pid)) process.kill(pid);
      }
    } finally {
      await rm(parent, { recursive: true });
    }
  });
});
