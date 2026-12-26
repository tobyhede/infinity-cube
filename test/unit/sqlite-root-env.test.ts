import { mkdir, mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { SQLITE_ENV_PATH } from '../../src/sqlite/path';
import { runCommand } from '../support/infinity-cube-command';

const repositoryRoot = fileURLToPath(new URL('../..', import.meta.url));
const appRoot = join(repositoryRoot, 'packages/app');
const moduleUrl = (path: string): string => pathToFileURL(join(repositoryRoot, path)).href;
const COMPOSITION = 'src/sqlite/composition.ts';
const originalPath = process.env['SQLITE_PATH'];
let temporaryRoot: string | undefined;

describe('SQLite root environment composition', () => {
  afterEach(async () => {
    if (originalPath === undefined) delete process.env['SQLITE_PATH'];
    else process.env['SQLITE_PATH'] = originalPath;
    if (temporaryRoot !== undefined) await rm(temporaryRoot, { recursive: true, force: true });
    temporaryRoot = undefined;
  });

  it('gives the real migration, host, CLI and development compositions one root .env path', async () => {
    expect(SQLITE_ENV_PATH).toBe(join(repositoryRoot, '.env'));
    delete process.env['SQLITE_PATH'];
    temporaryRoot = await mkdtemp(join(tmpdir(), 'infinity-cube-sqlite-root-env-'));
    const envPath = join(temporaryRoot, '.env');
    const databasePath = join(temporaryRoot, 'sqlite/infinity-cube.db');
    await mkdir(join(temporaryRoot, 'sqlite'), { recursive: true });
    await writeFile(envPath, `SQLITE_PATH=${databasePath}\n`);
    await writeFile(databasePath, '');

    for (const [module, composition, read] of [
      [COMPOSITION, 'sqliteMigrationComposition', '.path'],
      [COMPOSITION, 'sqliteHostComposition', '.path'],
      [COMPOSITION, 'sqliteCliComposition', '.path'],
      // Apart from the compositions, whose module loads the driver.
      ['src/sqlite/path.ts', 'sqliteDevelopmentPath', ''],
    ] as const) {
      const result = await runCommand(
        'node',
        [
          '--import',
          'tsx',
          '--disable-warning=DEP0205',
          '--input-type=module',
          '--eval',
          `import { ${composition} } from '${moduleUrl(module)}'; console.log(${composition}('${envPath}')${read})`,
        ],
        { cwd: appRoot, timeoutLabel: composition },
      );
      expect(result).toEqual({ status: 0, stdout: `${databasePath}\n`, stderr: '' });
    }
  }, 15_000);
});
