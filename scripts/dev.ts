import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseTargetConfigurationError } from '../src/database/database-target';
import { DEFAULT_SQLITE_PATH, sqliteDevelopmentPath } from '../src/sqlite/path';
import { runScript } from './dev/run-script';
import { DEVELOPMENT_SCRIPTS, isDevelopmentScriptName } from './dev/scripts';

/** `scripts/dev.ts <name>`: the development script `package.json` calls `dev` or `dev:<name>`. */

const fail = (message: string): never => {
  console.error(message);
  process.exit(1);
};

/**
 * The one path `pnpm dev:sqlite` hands to migration and to the Rust host.
 *
 * Only the default's parent is made; a `SQLITE_PATH` naming anywhere else is
 * the operator's to prepare. A path the one policy refuses is an operator
 * mistake rather than a defect, so it is reported as one line and nothing is
 * started (`test/unit/sqlite-dev-script.test.ts`).
 */
const developmentSqlitePath = (): string => {
  mkdirSync(dirname(DEFAULT_SQLITE_PATH), { recursive: true });
  try {
    return sqliteDevelopmentPath();
  } catch (error) {
    if (!(error instanceof DatabaseTargetConfigurationError)) throw error;
    return fail(error.message);
  }
};

const [name = '', ...rest] = process.argv.slice(2);
if (!isDevelopmentScriptName(name) || rest.length > 0) {
  fail(`Usage: scripts/dev.ts <${Object.keys(DEVELOPMENT_SCRIPTS).join('|')}>, and nothing more`);
} else {
  const { port, store } = DEVELOPMENT_SCRIPTS[name];
  await runScript(store, {
    port,
    env: name === 'sqlite' ? { SQLITE_PATH: developmentSqlitePath() } : undefined,
  });
}
