import { readFileSync, writeFileSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { runSession, sessionDirectory, sessionSchema } from '../support/mcp-session';

const repositoryRoot = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const SESSION = join(repositoryRoot, 'conformance/mcp/session.json');

/**
 * Set to rewrite each step's `expect` from what `pnpm cube mcp` answers. The
 * Rust binary is then held to the rewritten answers by
 * `crates/cli/tests/mcp.rs`.
 */
const WRITE_SESSION = process.env['INFINITY_CUBE_WRITE_MCP_SESSION'] === '1';

describe('the MCP conformance session against pnpm cube mcp', () => {
  it('answers every step as the session expects, writing nothing but protocol to standard output', async () => {
    const session = sessionSchema.parse(JSON.parse(readFileSync(SESSION, 'utf8')));
    const directory = await sessionDirectory(repositoryRoot);
    try {
      const run = await runSession(
        ['pnpm', '--silent', '--dir', repositoryRoot, 'cube', 'mcp', directory],
        session,
        directory,
      );

      if (WRITE_SESSION) {
        const steps = session.steps.map((step, index) =>
          step.notification === true ? step : { ...step, expect: run.answers[index] },
        );
        writeFileSync(SESSION, `${JSON.stringify({ steps }, null, 2)}\n`);
      }
      expect(run.answers, 'each step’s answer').toStrictEqual(
        session.steps.map((step) => step.expect),
      );
      expect(run.stray, 'standard output lines that answered nothing').toStrictEqual([]);
      expect(run.exitCode, 'the exit code once standard input closes').toBe(0);
      expect(
        readFileSync(join(dirname(directory), 'outside.txt'), 'utf8'),
        'the file outside the directory',
      ).toBe('outside\n');
    } finally {
      await rm(dirname(directory), { recursive: true });
    }
  }, 60_000);
});
