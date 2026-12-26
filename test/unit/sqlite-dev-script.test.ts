import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { DEFAULT_SQLITE_PATH } from '../../scripts/dev/sqlite-path';
import { runCommand } from '../support/infinity-cube-command';

const repositoryRoot = fileURLToPath(new URL('../..', import.meta.url));
const missingParent = '/no-such-infinity-cube-sqlite-parent/infinity-cube.db';

/*
 * `dev:sqlite` prints one line and exits 1 for a `SQLITE_PATH` it will not
 * accept. The resolution happens in the script, so the script owns that
 * diagnostic; an unresolvable path must not reach the migration or either
 * host, which is what the empty stdout holds. Nor is the default file's parent
 * made for a file it does not name, which shows only in a checkout without one.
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
      const defaultParent = dirname(DEFAULT_SQLITE_PATH);
      const hadDefaultParent = existsSync(defaultParent);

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
      expect(existsSync(defaultParent)).toBe(hadDefaultParent);
    },
    30_000,
  );
});
