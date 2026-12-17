import type { Locator, Page } from '@playwright/test';
import { encodeCompactUuid, uuidSchema } from '@project/core';
import { expect, test } from './fixtures';
import { closeEdit, editorDrawer } from './editor-drawer';
import {
  authoringHandle,
  boxOf,
  connectHandles,
  dragBy,
  nodeByTitle,
  persistedAt,
  persistedRevision,
  positionOf,
  resourceControls,
  selectCanvas,
  settled,
} from './graph';
import { seedPositionedMap } from './seed';
import { beginPortalEdit } from './space-resource-frame';

/** A source tall enough that its editor scrolls. */
const TALL_SOURCE = Array.from({ length: 80 }, (_unused, index) => `line ${index + 1}`).join('\n');

async function editSource(page: Page, resource: Locator, title: string): Promise<Locator> {
  await (
    await resourceControls(page, resource)
  )
    .getByRole('button', { name: `Edit Resource ${title}` })
    .click();
  const source = page.getByRole('textbox', { name: `Markdown source of ${title}` });
  await expect(source).toBeFocused();
  return source;
}

const scrollTopOf = (source: Locator): Promise<number> =>
  source.evaluate((element) => element.closest('.cm-scroller')?.scrollTop ?? -1);

async function resourceMenu(page: Page, resource: Locator, title: string): Promise<Locator> {
  const actions = (await resourceControls(page, resource)).getByRole('button', {
    name: `Actions for Resource ${title}`,
  });
  await actions.focus();
  await actions.press('Enter');
  const menu = page.getByRole('menu').last();
  await expect(menu).toBeVisible();
  return menu;
}

test('Escape on a rename beside a source edit keeps its caret and scroll position', async ({
  page,
}) => {
  await page.goto('/');
  await selectCanvas(page, 'Collection 1');
  await settled(page);
  const a = nodeByTitle(page, 'A').first();
  const b = nodeByTitle(page, 'B').first();
  const source = await editSource(page, a, 'A');
  await source.fill(TALL_SOURCE);
  await page.keyboard.press(`${process.platform === 'darwin' ? 'Meta' : 'Control'}+Home`);
  for (let line = 1; line < 60; line += 1) await page.keyboard.press('ArrowDown');
  await page.keyboard.press('End');
  await expect.poll(() => scrollTopOf(source)).toBeGreaterThan(0);
  const scrolled = await scrollTopOf(source);

  await (await resourceControls(page, b)).getByRole('button', { name: 'Edit Title B' }).click();
  const title = page.getByRole('textbox', { name: 'Resource title' });
  await expect(title).toBeFocused();
  await title.fill('Cancelled');
  await title.press('Escape');
  await expect(title).toHaveCount(0);
  await expect(nodeByTitle(page, 'B')).toHaveCount(1);
  expect(await scrollTopOf(source)).toBe(scrolled);

  await (await resourceControls(page, a)).getByRole('button', { name: 'Edit Resource A' }).click();
  await expect(source).toBeFocused();
  expect(await scrollTopOf(source)).toBe(scrolled);
  await page.keyboard.type('!');
  await expect(source).toContainText('line 60!');
  await closeEdit(page, 'A', true);
});

test('Map Edits made beside a source edit stand once its draft is discarded', async ({ page }) => {
  await page.goto('/');
  await selectCanvas(page, 'Collection 1');
  await settled(page);
  const a = nodeByTitle(page, 'A').first();
  const b = nodeByTitle(page, 'B').first();
  const c = nodeByTitle(page, 'C').first();
  const opened = (await persistedRevision(page)) + 1;
  await (await resourceControls(page, a)).getByRole('button', { name: 'Open Resource A' }).click();
  await expect(
    (await resourceControls(page, a)).getByRole('button', { name: 'Close Resource A' }),
  ).toBeVisible();
  await persistedAt(page, opened);
  const source = await editSource(page, a, 'A');
  await source.fill('A draft the author discards');

  const from = await positionOf(b);
  await dragBy(page, b, 0, 200);
  await persistedAt(page, opened + 1);
  expect((await positionOf(b)).y).toBeGreaterThan(from.y + 100);

  await a.click({ position: { x: 8, y: 8 } });
  const size = () =>
    a.evaluate((element) => ({
      width: Number.parseFloat(getComputedStyle(element).width),
      height: Number.parseFloat(getComputedStyle(element).height),
    }));
  const before = await size();
  const handle = a.locator('.react-flow__resize-control.handle.bottom.right');
  await expect(handle).toBeVisible();
  const corner = await boxOf(handle, 'the bottom-right Resource resize handle');
  await page.mouse.move(corner.x + corner.width / 2, corner.y + corner.height / 2);
  await page.mouse.down();
  await page.mouse.move(corner.x + corner.width / 2 + 120, corner.y + corner.height / 2 + 80, {
    steps: 6,
  });
  await page.mouse.up();
  await persistedAt(page, opened + 2);
  await a.evaluate(async (element) => {
    await Promise.all(element.getAnimations().map((animation) => animation.finished));
  });
  const resized = await size();
  expect(resized.width).toBeGreaterThan(before.width);

  await a.hover();
  await connectHandles(
    page,
    authoringHandle(a, 'source', 'right'),
    authoringHandle(c, 'target', 'left'),
  );
  await expect(page.getByLabel(/^Edge from A to C in /u)).toBeVisible();
  await persistedAt(page, opened + 3);
  await expect(source).toContainText('A draft the author discards');
  const placed = await positionOf(b);

  await closeEdit(page, 'A', true);
  await expect(page.getByTestId('persistence-status')).toHaveText('Persisted');
  await page.reload();
  await selectCanvas(page, 'Collection 1');
  await settled(page);
  const reloaded = nodeByTitle(page, 'A').first();
  await expect(reloaded).not.toContainText('A draft the author discards');
  expect(await positionOf(nodeByTitle(page, 'B').first())).toEqual(placed);
  await expect
    .poll(() => reloaded.evaluate((element) => Number.parseFloat(getComputedStyle(element).width)))
    .toBe(resized.width);
  await expect(page.getByLabel(/^Edge from A to C in /u)).toBeVisible();
});

test('keyboard Delete on the canvas refuses an edited Resource, and a selection holding it, whole', async ({
  page,
}) => {
  await page.goto('/');
  await selectCanvas(page, 'Collection 1');
  await settled(page);
  const a = nodeByTitle(page, 'A').first();
  const b = nodeByTitle(page, 'B').first();
  const source = await editSource(page, a, 'A');
  await source.fill('A draft kept through Delete');
  const revision = await persistedRevision(page);

  await a.click();
  await expect(page.locator('.react-flow__node.selected')).toHaveCount(1);
  await page.keyboard.press('Delete');
  await expect(page.getByText('Close the “A” tab first.').first()).toBeVisible();
  await expect(a).toBeVisible();

  await b.click({ modifiers: ['Meta'] });
  await expect(page.locator('.react-flow__node.selected')).toHaveCount(2);
  await page.keyboard.press('Delete');
  await expect(page.getByRole('alertdialog')).toHaveCount(0);
  await expect(a).toBeVisible();
  await expect(b).toBeVisible();
  await persistedAt(page, revision);

  await a.click({ modifiers: ['Meta'] });
  await expect(b).toHaveClass(/\bselected\b/u);
  await expect(page.locator('.react-flow__node.selected')).toHaveCount(1);
  await b.click();
  await page.keyboard.press('Delete');
  const question = page.getByRole('alertdialog', { name: 'Remove “B” from “Collection 1”?' });
  await question.getByRole('button', { name: 'Remove from Map' }).click();
  await expect(b).toHaveCount(0);
  await persistedAt(page, revision + 1);
  await expect(source).toContainText('A draft kept through Delete');
  await closeEdit(page, 'A', true);
});

test('a Reference that returns to a source edit takes no ownership of it', async ({ page }) => {
  await page.goto('/');
  await selectCanvas(page, 'Collection 1');
  await settled(page);
  const a = nodeByTitle(page, 'A').first();
  await (
    await resourceMenu(page, a, 'A')
  )
    .getByRole('menuitem', { name: 'Create Reference' })
    .click();
  const title = page.getByRole('textbox', { name: 'Resource title' });
  await title.fill('Recap');
  await title.press('Enter');
  const reference = nodeByTitle(page, 'Recap');
  await expect(reference).toHaveCount(1);
  await dragBy(page, reference, 0, 200);
  await (
    await resourceControls(page, reference)
  )
    .getByRole('button', { name: 'Open Resource Recap' })
    .click();

  const source = await editSource(page, a, 'A');
  await source.fill('A draft returned to from its Reference');
  await (
    await resourceControls(page, reference)
  )
    .getByRole('button', { name: 'Edit Resource Recap' })
    .click();
  await expect(source).toBeFocused();
  await expect(editorDrawer(page, 'A').getByRole('tab')).toHaveCount(1);

  const targetMenu = await resourceMenu(page, a, 'A');
  await expect(targetMenu.getByRole('menuitem', { name: /^Delete from Space/u })).toBeDisabled();
  await page.keyboard.press('Escape');

  await expect(
    (await resourceControls(page, reference)).getByRole('button', {
      name: 'Close Resource Recap',
    }),
  ).toBeEnabled();
  await (
    await resourceMenu(page, reference, 'Recap')
  )
    .getByRole('menuitem', { name: 'Delete from Space' })
    .click();
  const confirmation = page.getByRole('alertdialog', { name: 'Delete “Recap” from this Space?' });
  await confirmation.getByRole('button', { name: 'Delete Resource' }).click();
  await expect(reference).toHaveCount(0);
  await expect(source).toContainText('A draft returned to from its Reference');
  await expect(editorDrawer(page, 'A').getByRole('tab')).toHaveCount(1);
  await closeEdit(page, 'A', true);
});

const DEEP_DIVE_SPACE_ID = uuidSchema.parse('00000000-0000-4000-8000-000000000070');
const DEEP_DIVE_MAP_ID = uuidSchema.parse('00000000-0000-4000-8000-000000000071');
const DEEP_DIVE_GRAPH_ID = uuidSchema.parse('00000000-0000-4000-8000-000000000072');
const OPENING_ID = uuidSchema.parse('00000000-0000-4000-8000-000000000074');
const WHY_ID = uuidSchema.parse('00000000-0000-4000-8000-000000000073');
const WINDOW_ID = uuidSchema.parse('00000000-0000-4000-8000-0000000000d2');

test('an edit inside an Open Space Resource protects it on the containing Map, and nothing unrelated inside', async ({
  page,
}) => {
  const root = await seedPositionedMap(
    page,
    'Containing Map',
    () => ({
      [WINDOW_ID]: { x: 0, y: 0, size: { width: 640, height: 480 }, content: { open: true } },
    }),
    [
      {
        id: WINDOW_ID,
        document: {
          title: 'Window',
          kind: 'space',
          content: {
            spaceId: DEEP_DIVE_SPACE_ID,
            map: DEEP_DIVE_MAP_ID,
            graph: DEEP_DIVE_GRAPH_ID,
          },
        },
      },
    ],
  );
  await page.goto(`/spaces/${encodeCompactUuid(root.snapshot.id)}`);
  const parent = nodeByTitle(page, 'Window');
  const drawn = (id: string) =>
    page.locator(`.react-flow__node[data-id="embedded:${WINDOW_ID}:${id}"]`);
  await beginPortalEdit(page, parent);
  await settled(page);
  const edit = (await resourceControls(page, drawn(OPENING_ID))).getByRole('button', {
    name: 'Edit Resource Opening in place',
  });
  await edit.focus();
  await edit.press('Enter');
  const source = page.getByRole('textbox', { name: 'Markdown source of Opening in place' });
  await expect(source).toBeFocused();
  await source.fill('A nested draft');

  const unrelated = await resourceMenu(page, drawn(WHY_ID), 'Why placement is authored');
  await expect(unrelated.getByRole('menuitem', { name: /^Remove from Map/u })).toBeEnabled();
  await page.keyboard.press('Escape');
  await expect(unrelated).toHaveCount(0);

  const containing = await resourceMenu(page, parent, 'Window');
  await expect(containing.getByRole('menuitem', { name: /^Remove from Map/u })).toBeDisabled();
  await expect(containing.getByRole('menuitem', { name: /^Delete from Space/u })).toBeDisabled();
  await page.keyboard.press('Escape');
  await expect(containing).toHaveCount(0);
  await expect(source).toContainText('A nested draft');
  const tab = editorDrawer(page, 'Opening in place').getByRole('tab').first();
  await tab.focus();
  await tab.press('Delete');
  await page
    .getByRole('alertdialog', { name: 'Discard your changes to Window / Opening in place?' })
    .getByRole('button', { name: 'Discard' })
    .click();
  await expect(source).toHaveCount(0);

  const released = await resourceMenu(page, parent, 'Window');
  await expect(released.getByRole('menuitem', { name: /^Remove from Map/u })).toBeEnabled();
});

test('renaming an edited Resource updates the tab and source name without losing the draft', async ({
  page,
}) => {
  await page.goto('/');
  await selectCanvas(page, 'Collection 1');
  await settled(page);
  const a = nodeByTitle(page, 'A').first();
  const source = await editSource(page, a, 'A');
  await source.fill('Draft kept through rename');
  await (await resourceControls(page, a)).getByRole('button', { name: 'Edit Title A' }).click();
  const title = page.getByRole('textbox', { name: 'Resource title' });
  await title.fill('Revised');
  await title.press('Enter');
  await expect(page.getByRole('tab')).toHaveCount(1);
  await expect(source).toHaveCount(0);
  const pane = editorDrawer(page, 'Revised');
  await expect(pane.getByRole('tab', { name: /^Revised/u, selected: true })).toBeVisible();
  await expect(page.getByRole('textbox', { name: 'Markdown source of Revised' })).toContainText(
    'Draft kept through rename',
  );
  await closeEdit(page, 'Revised', true);
});
