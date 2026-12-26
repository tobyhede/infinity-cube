import sqlite from '@prisma-next/sqlite/runtime';
import type { Contract } from './contract.d';
import contractJson from './contract.json' with { type: 'json' };
import { requireWritableParent } from './path';

/*
 * `verifyMarker: false` disables the contract-marker check for the reason and
 * with the test coverage recorded on `postgresOptionsFor` (`src/prisma/db.ts`)
 * — `@prisma-next/sqlite`'s runtime extends the same
 * `@prisma-next/sql-runtime` `SqlRuntimeBase` and passes `verifyMarker`
 * straight through, so the same reasoning applies here.
 */
const optionsFor = (path: string | undefined): Parameters<typeof sqlite<Contract>>[0] =>
  path === undefined
    ? { contractJson, verifyMarker: false }
    : { contractJson, path, verifyMarker: false };

export const createSqliteDatabase = (path?: string) =>
  sqlite<Contract>(optionsFor(path === undefined ? undefined : requireWritableParent(path)));

export type SqliteDatabase = ReturnType<typeof createSqliteDatabase>;
