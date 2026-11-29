import { defineConfig } from '@prisma-next/sqlite/config';
import { sqliteMigrationComposition } from './src/sqlite/composition';

/*
 * The SQLite contract the TypeScript runtime queries through, and the file
 * `prisma-next db verify --schema-only` checks it against. Prisma Next
 * migrates nothing: `infinity-cube migrate --store sqlite` does (ADR 0174).
 *
 * `SQLITE_PATH` is resolved through the one SQLite policy rather than read
 * raw (ticket 26): a path must be absolute and have a writable parent, and
 * one that is not is refused here. Emitting the contract is still done with
 * no path at all — an unset or blank `SQLITE_PATH` omits the `db` binding
 * below (`test/unit/prisma-sqlite-foundation.test.ts`).
 */
const sqlitePath = sqliteMigrationComposition().path;

const config: Parameters<typeof defineConfig>[0] = sqlitePath
  ? {
      contract: './src/sqlite/contract.prisma',
      db: { connection: sqlitePath },
    }
  : {
      contract: './src/sqlite/contract.prisma',
    };

export default defineConfig(config);
