// A Node older than `.node-version` fails here, by name. Imported first, it runs before
// every repository module this config imports.
import './scripts/check-pinned-node';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const resolve = (path: string) => fileURLToPath(new URL(path, import.meta.url));

export default defineConfig({
  resolve: {
    alias: {
      '@project/aggregate': resolve('./packages/aggregate/src/index.ts'),
      '@project/core': resolve('./packages/core/src/index.ts'),
      '@project/graph': resolve('./packages/graph/src/index.ts'),
      '@project/host-process': resolve('./packages/host-process/src/index.ts'),
      '@project/http': resolve('./packages/http/src/index.ts'),
      '@project/persistence': resolve('./packages/persistence/src/index.ts'),
      '@project/react-flow-adapter': resolve('./packages/react-flow-adapter/src/index.ts'),
      '@project/ui': resolve('./packages/ui/src/index.ts'),
    },
  },
  test: {
    environment: 'node',
    include: ['test/integration/**/*.test.ts'],
    exclude: ['test/integration/sqlite-*.test.ts'],
    /**
     * Which database this run can reach. `test:integration:postgres` migrates
     * `DATABASE_URL` and performs no SQLite migration, so the `database-*`
     * files — which declare one arm per database target — read this to run
     * their PostgreSQL arm alone. Their SQLite arm runs under
     * `vitest.sqlite.config.ts`, in the job that owns a migrated `SQLITE_PATH`.
     */
    env: { INFINITY_CUBE_DATABASE_TARGET: 'postgres' },
    testTimeout: 30_000,
    /**
     * One database, so one file at a time (issue `12`).
     *
     * Truncation here is global by design — `--dangerous-replace` deletes all
     * InfinityCube content (ADR 0030), and `truncateInfinityCubeContent` is what the
     * truncate-mode tests exercise. Run in parallel worker threads against the
     * single `DATABASE_URL`, one file's truncation deletes rows another file is
     * mid-assertion on, and the failure surfaces in whichever file lost the
     * race. No amount of per-test fixture cleanup can fix that, because the
     * behaviour under test is *supposed* to delete other spaces' rows.
     */
    fileParallelism: false,
  },
});
