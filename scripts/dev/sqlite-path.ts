import { parse as parseEnv } from 'dotenv';
import { accessSync, constants, mkdirSync, readFileSync } from 'node:fs';
import { dirname, isAbsolute, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

/*
 * Which file `pnpm dev:sqlite` hands to migration and to the Rust host
 * (Storage ST-126). The `infinity-cube` binary checks the path it is handed
 * again, trimming it and refusing a relative one or a missing parent in the
 * same words (`crates/host/tests/sqlite.rs` › `given_a_sqlite_path`). The script
 * reads `SQLITE_PATH` first because it alone has a default.
 */

const repositoryFile = (path: string): string =>
  fileURLToPath(new URL(`../../${path}`, import.meta.url));

/** The repository root's environment file. */
const ENV_PATH = repositoryFile('.env');

/** The file the script uses when `SQLITE_PATH` names none. */
export const DEFAULT_SQLITE_PATH = repositoryFile('.scratch/sqlite/infinity-cube.db');

/** A `SQLITE_PATH` the script refuses, whose message is the whole diagnostic. */
export class SqlitePathError extends Error {}

/** The `SQLITE_PATH` an environment file carries. A file that cannot be read carries none. */
const environmentFilePath = (envPath: string): string | undefined => {
  let contents: string;
  try {
    contents = readFileSync(envPath, 'utf8');
  } catch {
    return undefined;
  }
  return parseEnv(contents)['SQLITE_PATH'];
};

/**
 * SQLite does not create a missing parent directory, and an unwritable one
 * surfaces later as a driver error, so either is refused here by name.
 */
const requireWritableParent = (path: string): void => {
  const parent = dirname(path);
  try {
    accessSync(parent, constants.W_OK);
  } catch {
    throw new SqlitePathError(`SQLite parent directory is missing or unwritable: ${parent}`);
  }
};

/**
 * The database file to develop against: `SQLITE_PATH` from the process, else
 * from the environment file, else `defaultPath`. A blank one names none. Only
 * the default's parent is made, and only when the default is the file used; the
 * parent of a file `SQLITE_PATH` names is the operator's to prepare.
 */
export const developmentSqlitePath = (
  envPath: string = ENV_PATH,
  defaultPath: string = DEFAULT_SQLITE_PATH,
): string => {
  const configured = (process.env['SQLITE_PATH'] ?? environmentFilePath(envPath))?.trim();
  if (configured === undefined || configured === '') {
    mkdirSync(dirname(defaultPath), { recursive: true });
    requireWritableParent(defaultPath);
    return defaultPath;
  }
  if (!isAbsolute(configured)) {
    throw new SqlitePathError(`SQLITE_PATH must be an absolute path: ${configured}`);
  }
  const absolute = resolve(configured);
  requireWritableParent(absolute);
  return absolute;
};
