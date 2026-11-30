import { defineConfig, devices } from '@playwright/test';
import { requirePinnedNode } from '../require-pinned-node';

// Before any test runs, a Node older than `.node-version` fails here, by name.
requirePinnedNode();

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
