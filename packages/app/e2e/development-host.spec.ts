import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  layOutAsAggregate,
  startDevelopmentHost,
  type DevelopmentStore,
} from '../development-host';
import { runWithCleanup } from '../run-with-cleanup';
import { TRACKED_FIXTURE } from '../rust-host';
import { expect, test as base } from './fixtures';
import { dragBy, nodeByTitle, positionOf, selectCanvas, settled } from './graph';
import { E2E_PORT_BASE } from './projects';

/**
 * The hosts a `pnpm dev*` script runs (Storage ST-133), on the built Rust CLI:
 * the one place the scripts' own host is driven by a browser. The other specs
 * run `vite-server.ts`'s, and `test/unit/development-host.test.ts` runs this
 * one over a stand-in CLI.
 */

const test = base.extend<{ store: DevelopmentStore }>({
  store: [{ kind: 'copy', from: TRACKED_FIXTURE }, { option: true }],
  // The development host in place of the suite's own, on this worker's port.
  e2eServer: async ({ store }, run, testInfo) => {
    const cacheDir = await mkdtemp(path.join(tmpdir(), 'infinity-cube-e2e-vite-'));
    await runWithCleanup(async () => {
      const host = await startDevelopmentHost(store, {
        port: E2E_PORT_BASE + testInfo.workerIndex,
        vite: { cacheDir },
      });
      await runWithCleanup(() => run(host.server), [host.stop]);
    }, [() => rm(cacheDir, { recursive: true, force: true })]);
  },
});

/** Every file under `directory`, by its relative path, with its bytes. */
const filesOf = async (directory: string): Promise<ReadonlyMap<string, string>> => {
  const entries = await readdir(directory, { recursive: true, withFileTypes: true });
  const files = entries
    .filter((entry) => entry.isFile())
    .map((entry) => path.join(entry.parentPath, entry.name))
    .sort();
  return new Map(
    await Promise.all(
      files.map(
        async (file) => [path.relative(directory, file), await readFile(file, 'base64')] as const,
      ),
    ),
  );
};

test('an Edit reaches the Rust host and never the tracked fixture', async ({ page }) => {
  const before = await filesOf(TRACKED_FIXTURE);
  await page.goto('/');
  await selectCanvas(page, 'Collection 1');
  const resource = nodeByTitle(page, 'A').first();
  await expect(resource).toBeVisible();
  await settled(page);

  await dragBy(page, resource, 0, 180);
  const revision = page.getByTestId('persistence-status');
  await expect(revision).toHaveAttribute('data-revision', '1');
  const moved = await positionOf(resource);

  // The browser holds nothing across a reload: what it shows is what the Rust host stored.
  await page.reload();
  const reloaded = nodeByTitle(page, 'A').first();
  await expect(reloaded).toBeVisible();
  await settled(page);
  expect(await positionOf(reloaded)).toEqual(moved);
  await expect(revision).toHaveAttribute('data-revision', '1');

  // `run` writes the directory it runs about a second after an Edit (ST-63).
  await page.waitForTimeout(1_500);
  expect(await filesOf(TRACKED_FIXTURE)).toEqual(before);
});

test.describe('a single Space directory, as `pnpm dev:roadmap` runs', () => {
  test.use({
    store: {
      kind: 'copy',
      from: fileURLToPath(new URL('../example', import.meta.url)),
      amend: layOutAsAggregate,
    },
  });

  test('opens on that Space', async ({ page }) => {
    await page.goto('/');

    await expect(page).toHaveURL(/\/spaces\//u);
    await expect(page.locator('.react-flow__node').first()).toBeVisible();
  });
});
