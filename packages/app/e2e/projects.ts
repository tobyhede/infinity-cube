/**
 * The Playwright projects whose Rust host runs a directory `infinity-cube init`
 * wrote, the one-resource new Space (ADR 0018), in place of a copy of the
 * tracked fixture: one in Chromium and one in WebKit (ADR 0157).
 *
 * Shared because two files have to agree on them: `playwright.config.ts`
 * declares the projects, and `vite-server.ts` (`e2eAggregateOf`) chooses `init`
 * by comparing against them. Renaming one alone would quietly serve the tracked
 * fixture to the new-space spec — a green run asserting the wrong catalog.
 *
 * The `e2e` matrix in `.github/workflows/ci.yml` names every project too, these
 * two among them, as copies a workflow cannot import.
 * `test/unit/ci-e2e-engines.test.ts` holds those copies to the config.
 *
 * Their siblings, the tracked-fixture projects, are deliberately *not* here.
 * These constants exist because a name is compared; those are only ever selected,
 * by `playwright.config.ts` declaring it and the `e2e:fixture` script asking
 * for it. An npm script cannot read a TypeScript constant, so exporting one
 * would leave the script's copy of the literal exactly as unlinked as it is now
 * while making the pair look shared. Renaming that project fails loudly —
 * Playwright reports the project as not found — and `e2eAggregateOf` reaches the
 * tracked fixture by falling through this comparison rather than by matching a
 * name, so nothing can silently serve the wrong catalog from it.
 */
export const NEW_SPACE_PROJECT = 'new-space';
export const WEBKIT_NEW_SPACE_PROJECT = 'new-space-webkit';

/** Whether a project's hosts run a directory `init` wrote. */
export const isNewSpaceProject = (projectName: string): boolean =>
  projectName === NEW_SPACE_PROJECT || projectName === WEBKIT_NEW_SPACE_PROJECT;

/**
 * The default suite's first Vite host port. Each worker takes
 * `E2E_PORT_BASE + workerIndex`, so the range is open-ended upward and its
 * width is whatever worker count Playwright picks. Each test's Rust host takes
 * a free loopback port of its own, which Vite passes server requests to.
 *
 * Shared because `vite-server.ts` computes the default suite's ports and the
 * mount project fixes its own (`MOUNT_E2E_PORT`), and both bind under
 * `strictPort`. An overlap fails the host rather than retrying, which reads as
 * an unrelated startup fault. `MOUNT_E2E_PORT` sits *below* the base so no
 * worker index can reach it — a rule arithmetic enforces, rather than a gap
 * that holds only until someone raises `--workers`.
 */
export const E2E_PORT_BASE = Number(process.env['INFINITY_CUBE_E2E_PORT_BASE'] ?? 5300);
if (!Number.isInteger(E2E_PORT_BASE) || E2E_PORT_BASE < 5300 || E2E_PORT_BASE > 64000) {
  throw new Error('INFINITY_CUBE_E2E_PORT_BASE must be an integer between 5300 and 64000.');
}

/**
 * Vite's dependency optimizer mutates its cache while a cold host starts. The
 * E2E suite starts one host per test and runs workers concurrently, so sharing
 * Vite's default cache lets one worker invalidate another worker's first page.
 * Hosts are sequential within a worker and can safely reuse that worker's
 * cache, retaining the startup benefit without cross-worker mutation.
 */
export function workerScopedViteCacheDir(appRoot: string, workerIndex: number): string {
  return path.join(appRoot, 'node_modules', '.vite-e2e', String(workerIndex));
}

/**
 * The mount project's static server port (`playwright.mount.config.ts`).
 *
 * Below `E2E_PORT_BASE`, so the two suites can run beside each other. The
 * restart proofs' Rust hosts take free loopback ports and hold none fixed.
 */
export const MOUNT_E2E_PORT = 5282;

/**
 * The GitHub location the mount project builds as its default: a branch, so
 * opening `/` proves the default is pinned to a commit. `test/fake-github.ts`
 * resolves it, and `mount.spec.ts` serves that answer.
 */
export const MOUNT_DEFAULT_SOURCE = 'github:tobyhede/spaces@main';
import path from 'node:path';
