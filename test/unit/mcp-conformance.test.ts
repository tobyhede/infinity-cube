import { readFileSync, writeFileSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseJsonText } from '@project/core';
import { describe, expect, it } from 'vitest';
import {
  runSession,
  sessionDirectory,
  sessionSchema,
  type SessionRun,
  type Steps,
} from '../support/mcp-session';

const repositoryRoot = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const SESSION = join(repositoryRoot, 'conformance/mcp/session.json');

/**
 * Set to rewrite each step's `expect` from what `pnpm cube mcp` answers. The
 * Rust binary is then held to the rewritten answers by
 * `crates/cli/tests/mcp.rs`.
 */
const WRITE_SESSION = process.env['INFINITY_CUBE_WRITE_MCP_SESSION'] === '1';

const serve = (steps: Steps, directory: string): Promise<SessionRun> =>
  runSession(
    ['pnpm', '--silent', '--dir', repositoryRoot, 'cube', 'mcp', directory],
    steps,
    directory,
  );

/** `steps` with each request's `expect` replaced by what `run` answered. */
const rewritten = (steps: Steps, run: SessionRun): Steps =>
  steps.map((step, index) =>
    step.notification === true ? step : { ...step, expect: run.answers[index] },
  );

const expectRun = (run: SessionRun, steps: Steps): void => {
  expect(run.answers, 'each step’s answer').toStrictEqual(steps.map((step) => step.expect));
  expect(run.stray, 'standard output lines that answered nothing').toStrictEqual([]);
  expect(run.exitCode, 'the exit code once standard input closes').toBe(0);
};

describe('the MCP conformance session against pnpm cube mcp', () => {
  it('answers every step as the session expects, writing nothing but protocol to standard output', async () => {
    const session = sessionSchema.parse(parseJsonText(readFileSync(SESSION, 'utf8')));
    const directory = await sessionDirectory(repositoryRoot);
    try {
      const run = await serve(session.steps, directory);
      const empty = await serve(session.emptyDirectorySteps, join(dirname(directory), 'empty'));

      const expected = WRITE_SESSION
        ? {
            steps: rewritten(session.steps, run),
            emptyDirectorySteps: rewritten(session.emptyDirectorySteps, empty),
          }
        : session;
      if (WRITE_SESSION) writeFileSync(SESSION, `${JSON.stringify(expected, null, 2)}\n`);
      expectRun(run, expected.steps);
      expectRun(empty, expected.emptyDirectorySteps);
      expect(
        readFileSync(join(dirname(directory), 'outside.txt'), 'utf8'),
        'the file outside the directory',
      ).toBe('outside\n');
    } finally {
      await rm(dirname(directory), { recursive: true });
    }
  }, 60_000);
});
