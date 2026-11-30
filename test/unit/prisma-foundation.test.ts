import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import contractJson from '../../src/prisma/contract.json' with { type: 'json' };

/** The plain-SQL migration that adds repository state (ADR 0174: the one schema history). */
const repositoryStateMigration = readFileSync(
  fileURLToPath(
    new URL('../../migrations-sql/postgres/202608310159_add_repository_state.sql', import.meta.url),
  ),
  'utf8',
);

interface MutationDefault {
  readonly onCreate: { readonly kind: string; readonly id: string };
  readonly onUpdate: { readonly kind: string; readonly id: string };
  readonly ref: { readonly namespace: string; readonly table: string; readonly column: string };
}

const emittedContract: {
  readonly execution?: {
    readonly mutations: { readonly defaults: readonly MutationDefault[] };
  };
} = contractJson;

describe('Prisma Next foundation', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it.each([
    ['Space', 'spaces'],
    ['Resource', 'resources'],
  ] as const)('advances %s.updatedAt when a record is updated', (_modelName, table) => {
    const updatedAt = emittedContract.execution?.mutations.defaults.find(
      (entry) => entry.ref.table === table && entry.ref.column === 'updated_at',
    );

    expect(updatedAt).toMatchObject({
      onCreate: { kind: 'generator', id: 'timestampNow' },
      onUpdate: { kind: 'generator', id: 'timestampNow' },
      ref: {
        namespace: 'public',
        table,
        column: 'updated_at',
      },
    });
  });

  it('omits a database connection when DATABASE_URL is blank', async () => {
    vi.stubEnv('DATABASE_URL', ' \t ');

    const { default: config } = await import('../../prisma-next.config');

    expect(config.db).toBeUndefined();
  });

  it('trims a configured DATABASE_URL', async () => {
    vi.stubEnv('DATABASE_URL', '  postgresql://user:password@localhost:5432/app  ');

    const { default: config } = await import('../../prisma-next.config');

    expect(config.db).toEqual({
      connection: 'postgresql://user:password@localhost:5432/app',
    });
  });

  it('constructs the runtime client without a blank DATABASE_URL binding', async () => {
    vi.stubEnv('DATABASE_URL', ' \t ');

    const { createPostgresDatabase } = await import('../../src/prisma/db');
    const db = createPostgresDatabase();

    expect(db.contract.domain.namespaces.public.models).toHaveProperty('Space');
    await db.close();
  });

  it('bootstraps singleton repository state from the legacy Entry Space', () => {
    const repositoryState = emittedContract.execution?.mutations.defaults.filter(
      (entry) => entry.ref.table === 'repository_state',
    );

    expect(repositoryState).toEqual([]);
    expect(contractJson.domain.namespaces.public.models).toHaveProperty('RepositoryState');
    expect(repositoryStateMigration).toContain('CREATE TABLE "public"."repository_state"');
    expect(repositoryStateMigration).toContain(
      'ADD CONSTRAINT "repository_state_singleton_id_check"',
    );
    expect(repositoryStateMigration).toContain(
      'INSERT INTO "public"."repository_state" ("meta_space_id", "singleton_id")',
    );
    expect(repositoryStateMigration).toContain(
      'SELECT "id", 1 FROM "public"."spaces" WHERE "entry" = TRUE LIMIT 1',
    );
  });
});
