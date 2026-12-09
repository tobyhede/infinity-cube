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
});
