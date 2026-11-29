import 'dotenv/config';
import { defineConfig } from '@prisma-next/postgres/config';

/*
 * The contract the TypeScript runtime queries through, and the database
 * `prisma-next db verify --schema-only` checks it against. Prisma Next
 * migrates nothing: `infinity-cube migrate --store postgres` does (ADR 0174).
 */
const databaseUrl = process.env['DATABASE_URL']?.trim();

const config: Parameters<typeof defineConfig>[0] = databaseUrl
  ? {
      contract: './src/prisma/contract.prisma',
      db: { connection: databaseUrl },
    }
  : {
      contract: './src/prisma/contract.prisma',
    };

export default defineConfig(config);
