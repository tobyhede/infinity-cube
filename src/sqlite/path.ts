import { parse as parseEnv } from 'dotenv';
import { accessSync, constants, existsSync, mkdirSync, readFileSync } from 'node:fs';
import { dirname, isAbsolute, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseTargetConfigurationError } from '../database/database-target';

/*
 * Which file `SQLITE_PATH` names (Storage ST-126). Apart from `db.ts`, which
 * opens it, so `pnpm dev:sqlite` reads the policy and loads no driver
 * (`test/unit/restart-proof-imports.test.ts`).
 */

/**
 * Fail before the driver opens a connection the parent cannot support.
 *
 * SQLite will not create missing parents, and an unwritable directory surfaces
 * later as a driver error whose message is not ours, so this fails clearly at
 * composition (`test/unit/prisma-sqlite-foundation.test.ts`).
 */
export const requireWritableParent = (path: string): string => {
  const absolute = resolve(path);
  const parent = dirname(absolute);
  try {
    accessSync(parent, constants.W_OK);
  } catch {
    throw new DatabaseTargetConfigurationError(
      `SQLite parent directory is missing or unwritable: ${parent}`,
    );
  }
  return absolute;
};

const repositoryRoot = fileURLToPath(new URL('../..', import.meta.url));
export const SQLITE_ENV_PATH = fileURLToPath(new URL('../../.env', import.meta.url));
export const DEFAULT_SQLITE_PATH = resolve(repositoryRoot, '.scratch/sqlite/infinity-cube.db');

export interface SqlitePathOptions {
  readonly envPath?: string;
  readonly required?: boolean;
  readonly existing?: boolean;
}

/**
 * The `SQLITE_PATH` a named environment file carries, read without writing to
 * `process.env`.
 *
 * `dotenv`'s `config` loads into the process and then declines to overwrite a
 * key the process already holds — including the one it wrote itself. So a
 * second composition naming a different file kept the first file's path, and
 * `envPath` meant nothing after the first call in a process. Reading the file
 * per call keeps dotenv's precedence — a variable already in the environment
 * still wins — without the process-wide memory.
 */
const environmentFilePath = (envPath: string): string | undefined => {
  let contents: string;
  try {
    contents = readFileSync(envPath, 'utf8');
  } catch {
    // No environment file to read: the process environment and the caller's
    // default are what is left.
    return undefined;
  }
  return parseEnv(contents)['SQLITE_PATH'];
};

/** Resolve SQLite configuration from the named repository-root environment. */
export const configuredSqlitePath = (options: SqlitePathOptions = {}): string | undefined => {
  const configured = (
    process.env['SQLITE_PATH'] ?? environmentFilePath(options.envPath ?? SQLITE_ENV_PATH)
  )?.trim();
  if (configured === undefined || configured === '') {
    if (options.required === true) {
      throw new DatabaseTargetConfigurationError('SQLITE_PATH must name the SQLite database file');
    }
    return undefined;
  }
  /*
   * `node:path`, not a leading-separator test: a drive-letter or UNC path is
   * absolute on Windows and `resolve` below already treats it as one.
   */
  if (!isAbsolute(configured))
    throw new DatabaseTargetConfigurationError(
      `SQLITE_PATH must be an absolute path: ${configured}`,
    );
  const absolute = requireWritableParent(configured);
  if (options.existing === true && !existsSync(absolute)) {
    throw new Error(
      `SQLite database file does not exist: ${absolute}. Run infinity-cube migrate --store sqlite first.`,
    );
  }
  return absolute;
};

/**
 * `configuredSqlitePath`, or the one message a host and a CLI both report for
 * an unset `SQLITE_PATH`. The host lets the throw propagate at composition
 * (`src/http/sqlite-http-runtime.ts`); the CLI catches it and writes the same
 * message to stderr ahead of every other setup failure
 * (`src/cli/database-entry.ts`).
 */
export const requireConfiguredSqlitePath = (
  options: { readonly envPath?: string; readonly existing?: boolean } = {},
): string => {
  const configured =
    options.envPath === undefined
      ? configuredSqlitePath(
          options.existing === undefined
            ? { required: true }
            : { required: true, existing: options.existing },
        )
      : configuredSqlitePath(
          options.existing === undefined
            ? { required: true, envPath: options.envPath }
            : { required: true, envPath: options.envPath, existing: options.existing },
        );
  if (configured === undefined) throw new Error('SQLITE_PATH must name the SQLite database file');
  return configured;
};

export const sqliteMigrationPath = (envPath?: string): string | undefined =>
  configuredSqlitePath(envPath === undefined ? {} : { envPath });
export const sqliteHostPath = (envPath?: string): string =>
  requireConfiguredSqlitePath(envPath === undefined ? {} : { envPath });
export const sqliteCliPath = (envPath?: string): string =>
  requireConfiguredSqlitePath(
    envPath === undefined ? { existing: true } : { envPath, existing: true },
  );

/**
 * The file `pnpm dev:sqlite` uses: the one `SQLITE_PATH` names, or else the
 * default. Only the default's parent is made, and only when the default is the
 * file used; the parent of a file `SQLITE_PATH` names is the operator's to
 * prepare.
 */
export const sqliteDevelopmentPath = (
  envPath?: string,
  defaultPath: string = DEFAULT_SQLITE_PATH,
): string => {
  const configured = configuredSqlitePath(envPath === undefined ? {} : { envPath });
  if (configured !== undefined) return configured;
  mkdirSync(dirname(defaultPath), { recursive: true });
  return requireWritableParent(defaultPath);
};
