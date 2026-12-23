import { fileURLToPath } from 'node:url';

/**
 * The repository's root directory. It is its own module so a host command
 * reads it without loading the fixture's helpers, which load the directory
 * lock, a module that calls on Node's SQLite driver: the SQLite restart proof
 * loads host commands and must load no SQLite driver
 * (`test/unit/restart-proof-imports.test.ts`).
 */
export const REPOSITORY_ROOT = fileURLToPath(new URL('../..', import.meta.url));
