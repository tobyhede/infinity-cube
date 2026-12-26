import { execFileSync } from 'node:child_process';
import { lstatSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';

/**
 * The Rust CLI, `infinity-cube`, is the one server and the one CLI (ADR 0202).
 * This holds the repository to having no second one: no TypeScript server
 * source, no script or dependency that runs one, and no current instruction
 * naming the retired `pnpm cube`.
 */

const repoRoot = fileURLToPath(new URL('../../', import.meta.url));

const trackedFiles = (...pathspecs: readonly string[]): readonly string[] =>
  execFileSync('git', ['ls-files', '-z', '--', ...pathspecs], { cwd: repoRoot, encoding: 'utf8' })
    .split('\0')
    .filter((file) => file !== '');

const packageSchema = z.object({
  scripts: z.record(z.string()).default({}),
  dependencies: z.record(z.string()).default({}),
  devDependencies: z.record(z.string()).default({}),
});

/** What only the TypeScript server used: its ORM, its driver, its listener and its MCP server. */
const SERVER_PACKAGES = [
  /^@?prisma-next(\/|$)/u,
  /^pg$/u,
  /^@hono\/node-server$/u,
  /^@modelcontextprotocol\/sdk$/u,
];

/**
 * Where a retired command may still be named: the record of what was decided
 * and done, and the tests that refuse it.
 */
const HISTORY = [
  ':!docs/adr',
  ':!docs/requirements/trace',
  ':!docs/requirements/conflicts',
  ':!docs/requirements/DECISIONS.md',
  ':!.scratch',
  ':!test/unit/typescript-server-retired.test.ts',
];

describe('the retired TypeScript server', () => {
  it('has no source under src/', () => {
    expect(trackedFiles('src')).toEqual([]);
  });

  it.each(['package.json', 'packages/app/package.json'])(
    'is run and depended on by nothing in %s',
    (file) => {
      const packageJson = packageSchema.parse(
        JSON.parse(readFileSync(new URL(`../../${file}`, import.meta.url), 'utf8')),
      );

      expect(Object.keys(packageJson.scripts)).not.toEqual(
        expect.arrayContaining([expect.stringMatching(/^(infinity-)?cube$/u)]),
      );
      expect(
        Object.entries(packageJson.scripts).filter(([, command]) =>
          /prisma-next|(^|[\s"'])src\//u.test(command),
        ),
      ).toEqual([]);
      expect(
        Object.keys({ ...packageJson.dependencies, ...packageJson.devDependencies }).filter(
          (name) => SERVER_PACKAGES.some((pattern) => pattern.test(name)),
        ),
      ).toEqual([]);
    },
  );

  it('leaves no current file naming `pnpm cube`', () => {
    const naming = trackedFiles('.', ...HISTORY).filter(
      (file) =>
        // A linked skill directory is read where it is, not through its link.
        lstatSync(`${repoRoot}${file}`).isFile() &&
        /pnpm (--silent )?(infinity-)?cube\b/u.test(readFileSync(`${repoRoot}${file}`, 'utf8')),
    );
    expect(naming).toEqual([]);
  });
});
