import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { runCommand } from '../support/infinity-cube-command';

const repositoryRoot = fileURLToPath(new URL('../..', import.meta.url));
const missingParent = '/no-such-infinity-cube-sqlite-parent/infinity-cube.db';

/*
 * `dev:sqlite` prints one line and exits 1 for a `SQLITE_PATH` it will not
 * accept. The resolution happens in the script, so the script owns that
 * diagnostic; an unresolvable path must not reach the migration or either
 * host, which is what the empty stdout holds.
 */
describe('pnpm dev:sqlite', () => {
  it.each([
    [
      'is relative',
      'relative/infinity-cube.db',
      'SQLITE_PATH must be an absolute path: relative/infinity-cube.db',
    ],
    [
      'names a missing parent',
      missingParent,
      'SQLite parent directory is missing or unwritable: /no-such-infinity-cube-sqlite-parent',
    ],
  ])(
    'reports as one line, and starts nothing, when SQLITE_PATH %s',
    async (_, configured, message) => {
      const result = await runCommand(
        'node',
        [
          '--import',
          'tsx',
          '--disable-warning=DEP0205',
          join(repositoryRoot, 'scripts/dev.ts'),
          'sqlite',
        ],
        {
          cwd: repositoryRoot,
          env: { SQLITE_PATH: configured },
          timeoutMs: 20_000,
          timeoutLabel: 'dev:sqlite',
        },
      );

      expect(result).toEqual({ status: 1, stdout: '', stderr: `${message}\n` });
    },
    30_000,
  );
});
