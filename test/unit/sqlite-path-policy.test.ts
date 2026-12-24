import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { developmentSqlitePath } from '../../scripts/dev/sqlite-path';

const originalPath = process.env['SQLITE_PATH'];
let temporaryRoot: string | undefined;

const restoreConfiguredPath = (): void => {
  if (originalPath === undefined) delete process.env['SQLITE_PATH'];
  else process.env['SQLITE_PATH'] = originalPath;
};

describe('SQLite path policy', () => {
  afterEach(async () => {
    restoreConfiguredPath();
    if (temporaryRoot !== undefined) await rm(temporaryRoot, { recursive: true, force: true });
    temporaryRoot = undefined;
  });

  it('accepts a POSIX absolute path and refuses a relative one', async () => {
    delete process.env['SQLITE_PATH'];
    temporaryRoot = await mkdtemp(join(tmpdir(), 'infinity-cube-sqlite-path-policy-'));
    const envPath = join(temporaryRoot, 'absolute.env');
    const databasePath = join(temporaryRoot, 'infinity-cube.db');
    await writeFile(envPath, `SQLITE_PATH=${databasePath}\n`);

    expect(developmentSqlitePath(envPath)).toBe(databasePath);

    const relativeEnvPath = join(temporaryRoot, 'relative.env');
    await writeFile(relativeEnvPath, 'SQLITE_PATH=relative/infinity-cube.db\n');
    delete process.env['SQLITE_PATH'];

    expect(() => developmentSqlitePath(relativeEnvPath)).toThrow(
      'SQLITE_PATH must be an absolute path: relative/infinity-cube.db',
    );
  });

  it('resolves every call against the environment file that call names', async () => {
    delete process.env['SQLITE_PATH'];
    temporaryRoot = await mkdtemp(join(tmpdir(), 'infinity-cube-sqlite-path-policy-'));
    const first = join(temporaryRoot, 'first/infinity-cube.db');
    const second = join(temporaryRoot, 'second/infinity-cube.db');
    await mkdir(dirname(first), { recursive: true });
    await mkdir(dirname(second), { recursive: true });
    const firstEnv = join(temporaryRoot, 'first.env');
    const secondEnv = join(temporaryRoot, 'second.env');
    await writeFile(firstEnv, `SQLITE_PATH=${first}\n`);
    await writeFile(secondEnv, `SQLITE_PATH=${second}\n`);

    expect(developmentSqlitePath(firstEnv)).toBe(first);
    expect(developmentSqlitePath(secondEnv)).toBe(second);
  });

  it('trims a configured SQLITE_PATH', async () => {
    temporaryRoot = await mkdtemp(join(tmpdir(), 'infinity-cube-sqlite-path-policy-'));
    const databasePath = join(temporaryRoot, 'infinity-cube.db');
    process.env['SQLITE_PATH'] = `  ${databasePath}  `;

    expect(developmentSqlitePath(join(temporaryRoot, 'absent.env'))).toBe(databasePath);
  });

  it.each([
    ['names a file', true],
    ['is unset', false],
    ['is blank', false],
  ])(
    "makes the development default's parent only when the default is used: SQLITE_PATH %s",
    async (state, named) => {
      delete process.env['SQLITE_PATH'];
      temporaryRoot = await mkdtemp(join(tmpdir(), 'infinity-cube-sqlite-path-policy-'));
      const envPath = join(temporaryRoot, '.env');
      const elsewhere = join(temporaryRoot, 'elsewhere.db');
      const defaultPath = join(temporaryRoot, 'default/infinity-cube.db');
      if (state !== 'is unset')
        await writeFile(envPath, `SQLITE_PATH=${named ? elsewhere : ' '}\n`);

      expect(developmentSqlitePath(envPath, defaultPath)).toBe(named ? elsewhere : defaultPath);
      expect(existsSync(dirname(defaultPath))).toBe(!named);
    },
  );

  it('keeps a configured SQLITE_PATH ahead of the environment file', async () => {
    temporaryRoot = await mkdtemp(join(tmpdir(), 'infinity-cube-sqlite-path-policy-'));
    const fromFile = join(temporaryRoot, 'file/infinity-cube.db');
    const exported = join(temporaryRoot, 'exported/infinity-cube.db');
    await mkdir(dirname(fromFile), { recursive: true });
    await mkdir(dirname(exported), { recursive: true });
    const envPath = join(temporaryRoot, '.env');
    await writeFile(envPath, `SQLITE_PATH=${fromFile}\n`);
    process.env['SQLITE_PATH'] = exported;

    expect(developmentSqlitePath(envPath)).toBe(exported);
  });
});
