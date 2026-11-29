import { spawnSync } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createSqliteDatabase } from '../../src/sqlite/db';
import { SqlSpaceRepository } from '../../src/persistence/sql-space-repository';
import { sqliteSqlStore } from '../../src/sqlite/sql-store';

const repositoryRoot = fileURLToPath(new URL('../..', import.meta.url));

/**
 * Create and migrate the SQLite file at `path` with the one migrator,
 * `infinity-cube migrate --store sqlite` (ADR 0174). The first call may
 * compile the binary, hence the long timeout; `test:integration:sqlite`
 * builds it before any test runs.
 */
export const migrateSqliteFile = (path: string): void => {
  const command = spawnSync(
    'cargo',
    ['run', '-p', 'infinity-cube', '--locked', '-q', '--', 'migrate', '--store', 'sqlite'],
    {
      cwd: repositoryRoot,
      encoding: 'utf8',
      env: { ...process.env, SQLITE_PATH: path },
      timeout: 600_000,
    },
  );
  if (command.status !== 0) {
    throw new Error(
      `SQLite migrate failed\nstatus: ${command.status ?? 'not launched'}\nsignal: ${command.signal ?? 'none'}\nerror: ${command.error?.message ?? 'none'}\nstdout: ${command.stdout || '<empty>'}\nstderr: ${command.stderr || '<empty>'}`,
      { cause: command.error },
    );
  }
};

export const openSqliteRepository = async () => {
  const directory = await mkdtemp(join(tmpdir(), 'infinity-cube-sqlite-'));
  const path = join(directory, 'infinity-cube.db');
  migrateSqliteFile(path);
  const database = createSqliteDatabase(path);
  let activeDatabase = database;
  return {
    path,
    database,
    repository: new SqlSpaceRepository(sqliteSqlStore(database)),
    reopenRepository: async () => {
      await activeDatabase.close();
      activeDatabase = createSqliteDatabase(path);
      return new SqlSpaceRepository(sqliteSqlStore(activeDatabase));
    },
    close: async () => {
      try {
        await activeDatabase.close();
      } catch {
        // Already closed by a close/reopen case that constructed a successor.
      }
      await rm(directory, { recursive: true, force: true });
    },
  };
};
