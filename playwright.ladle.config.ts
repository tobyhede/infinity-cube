// A Node older than `.node-version` fails here, by name. Imported first, it runs before
// every repository module this config imports.
import './scripts/check-pinned-node';
import { defineConfig, devices } from '@playwright/test';

const PORT = 61_100;

export default defineConfig({
  testDir: './packages/app/ladle-e2e',
  fullyParallel: true,
  forbidOnly: !!process.env['CI'],
  // One flake policy for both suites, matching `playwright.config.ts`. The
  // retries do not buy blip tolerance and are not here for it: with
  // `failOnFlakyTests` set, a test that fails once and passes on retry is
  // flaky, and a flaky run still exits non-zero. What they buy is the
  // diagnosis. `trace: 'on-first-retry'` below captures nothing at all under
  // `retries: 0`, so a red CI run would arrive with no artifact to open; and a
  // failure that reproduces three times reads differently from one that does
  // not, which is the distinction worth having before deciding whether the
  // suite or the runner is at fault.
  failOnFlakyTests: !!process.env['CI'],
  retries: process.env['CI'] ? 2 : 0,
  // The list reporter and nothing else, for the reasons `playwright.config.ts`
  // sets out: the exactly-one-tagged-test invariant is `pnpm ui:catalog:check`'s
  // — for this suite it holds over every claim, none being exempt from Ladle
  // evidence — and `failOnFlakyTests` above is what makes a green run mean each
  // of those tests passed without a retry.
  reporter: [['list']],
  // Chromium only, and that is decided (UI-110, issue 642): ADR 0157 left it to
  // the change that added WebKit to `playwright.config.ts`. A story is evidence
  // that a component behaves as the application does, and nothing ships it. The
  // application is what the desktop applications draw in WebKit, and its suite
  // runs there. A second engine here would double this repository's longest
  // browser job to test a surface no presenter opens.
  use: {
    ...devices['Desktop Chrome'],
    baseURL: `http://localhost:${PORT}`,
    trace: 'on-first-retry',
  },
  webServer: {
    command: `pnpm --filter @project/app exec ladle serve --port ${PORT} --noWatch`,
    url: `http://localhost:${PORT}`,
    reuseExistingServer: false,
    timeout: 120_000,
    // This is the only CI command that spawns a server and waits on a port —
    // the app E2E fixtures start their Vite hosts in-process. Playwright
    // forwards a spawned server's stdout only when this is `'pipe'`
    // (`playwright/lib/runner/index.js:871`), and Vite logs its startup and
    // most of its failures there, so without it a container-side problem —
    // the port, `localhost` resolving to `::1` while Vite bound `127.0.0.1`,
    // a plugin throwing — reaches the log as a bare 120s timeout with nothing
    // under it to read.
    stdout: 'pipe',
  },
});
