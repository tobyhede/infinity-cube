import { expect, type Browser, type BrowserContext, type Page } from '@playwright/test';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  EMPTY_ASSET_REF,
  encodeCompactUuid,
  type ResourceBorder,
  type SpaceSnapshot,
  type UUID,
} from '@project/core';
import { type SpaceRepository, AGGREGATE_FILE_NAME } from '@project/aggregate';
import { exportAggregate } from '../../src/export/export-aggregate';
import {
  dragBy,
  nodeByTitle,
  positionOf,
  resourceControls,
  settled,
} from '../../packages/app/e2e/graph';

/**
 * The browser durability steps shared by the PostgreSQL and SQLite proofs,
 * against either HTTP host.
 */

export interface OpenedStoredSpace {
  readonly context: BrowserContext;
  readonly page: Page;
}

interface RestartProofInput {
  readonly spaceId: UUID;
  readonly resourceId: UUID;
  readonly mapId: UUID;
  readonly otherMapId: UUID;
  readonly graphId: UUID;
  readonly otherGraphId: UUID;
  readonly title: string;
}

const restartProofBorder = {
  shown: false,
  width: 'thick',
  style: 'dashed',
  opacity: 0,
} as const satisfies ResourceBorder;

export const restartProofFixture = (
  input: RestartProofInput,
  position = { x: 0, y: 0 },
  shown = false,
): SpaceSnapshot => ({
  id: input.spaceId,
  document: {
    version: 1,
    title: input.title,
    maps: [
      {
        id: input.mapId,
        title: 'Map 1',
        kind: 'positioned',
        positions: {
          [input.resourceId]: { ...position, border: { ...restartProofBorder, shown } },
        },
        graphs: [{ id: input.graphId, title: 'Graph 1', edges: [] }],
        activeGraph: input.graphId,
      },
      {
        id: input.otherMapId,
        title: 'Map 2',
        kind: 'positioned',
        positions: { [input.resourceId]: { x: 0, y: 0 } },
        graphs: [{ id: input.otherGraphId, title: 'Graph 2', edges: [] }],
      },
    ],
    defaultMap: input.mapId,
  },
  resources: [
    {
      id: input.resourceId,
      document: { title: 'Restart resource', kind: 'markdown', content: { url: EMPTY_ASSET_REF } },
    },
  ],
});

export async function expectRestartProofExport(
  repository: SpaceRepository,
  expected: SpaceSnapshot,
): Promise<void> {
  const directory = await mkdtemp(join(tmpdir(), 'infinity-cube-restart-proof-export-'));
  try {
    await expect(exportAggregate(repository, directory)).resolves.toMatchObject({
      kind: 'exported',
    });
    const aggregateFile: unknown = JSON.parse(
      await readFile(join(directory, AGGREGATE_FILE_NAME), 'utf8'),
    );
    expect(aggregateFile).toEqual({ version: 1, metaSpaceId: expected.id });
    const spaceFile: unknown = JSON.parse(
      await readFile(join(directory, expected.id, 'space.json'), 'utf8'),
    );
    expect(spaceFile).toEqual({ id: expected.id, ...expected.document });
    await expect(repository.loadSpace(expected.id)).resolves.toMatchObject({
      revision: 2n,
      exportedRevision: 2n,
    });
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}

async function openBorderMenu(page: Page, title: string) {
  const controls = await resourceControls(page, nodeByTitle(page, title));
  await controls.getByRole('button', { name: `Border of Resource ${title}`, exact: true }).click();
  return page.getByRole('menuitemcheckbox', { name: 'Show border' });
}

export async function enableResourceBorder(page: Page, title: string): Promise<void> {
  const toggle = await openBorderMenu(page, title);
  await expect(toggle).toHaveAttribute('aria-checked', 'false');
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-checked', 'true');
  await page.keyboard.press('Escape');
  await expect(toggle).toBeHidden();
  await expect(page.getByTestId('persistence-status')).toHaveAttribute('data-revision', '2');
}

export async function expectResourceBorderEnabled(page: Page, title: string): Promise<void> {
  const toggle = await openBorderMenu(page, title);
  await expect(toggle).toHaveAttribute('aria-checked', 'true');
  await page.keyboard.press('Escape');
  await expect(toggle).toBeHidden();
  await expect(page.getByTestId('persistence-status')).toHaveAttribute('data-revision', '2');
}

/**
 * Open a Space already stored at `spaceId`, and wait for the Dock to name it.
 *
 * **The Space's name is a label, not a heading** (ADR 0082). The Command Dock
 * draws it through the same `IdentitySurface` the Map and Graph use, so the slot
 * is addressed the way every other spec addresses it, and the visible filter
 * is the open-Spaces rule: every open Space stays mounted, and only the one on
 * the canvas is showing. It is matched with `toContainText`, the matcher
 * `space-resource.spec.ts` spends on this same locator. The title
 * carries the Space's own UUID, so containment is unambiguous here.
 */
export async function openStoredSpace(
  browser: Browser,
  baseURL: string,
  spaceId: UUID,
  title: string,
): Promise<OpenedStoredSpace> {
  const context = await browser.newContext({ baseURL });
  const page = await context.newPage();
  await page.goto(`/spaces/${encodeCompactUuid(spaceId)}`);
  await expect(page.locator('[data-testid="space-title"]:visible')).toContainText(title);
  return { context, page };
}

/**
 * Drag the named Resource by a flow-space delta, wait for the commit to reach
 * `revision`, and answer where React Flow actually put it.
 */
export async function dragResourceAndCapturePosition(
  page: Page,
  title: string,
  dx: number,
  dy: number,
  revision: string,
): Promise<{ x: number; y: number }> {
  const resource = nodeByTitle(page, title);
  await settled(page);
  await dragBy(page, resource, dx, dy);
  await expect(page.getByTestId('persistence-status')).toHaveAttribute('data-revision', revision);
  return positionOf(resource);
}

/**
 * Assert the named Resource reappears at `position` on a freshly opened host,
 * once it reports `revision`.
 */
export async function expectResourceRestoredAt(
  page: Page,
  title: string,
  position: { x: number; y: number },
  revision: string,
): Promise<void> {
  const reloaded = nodeByTitle(page, title);
  await expect(reloaded).toBeVisible();
  await settled(page);
  expect(await positionOf(reloaded)).toEqual(position);
  await expect(page.getByTestId('persistence-status')).toHaveAttribute('data-revision', revision);
}
