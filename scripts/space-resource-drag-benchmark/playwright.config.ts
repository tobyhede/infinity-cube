// A Node older than `.node-version` fails here, by name. Imported first, it runs before
// every repository module this config imports.
import '../check-pinned-node';
import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: '.',
  testMatch: 'drag.benchmark.ts',
  workers: 1,
  retries: 0,
  reporter: [['list']],
  use: {
    ...devices['Desktop Chrome'],
    viewport: { width: 1440, height: 1000 },
    trace: 'retain-on-failure',
  },
});
