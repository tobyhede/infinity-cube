import {
  COLLAPSED_RESOURCE_SIZE,
  encodeCompactUuid,
  resourcePlacementSchema,
  uuidSchema,
  type ResourcePlacement,
} from '@project/core';
import { productDestinationPath } from '@project/http';
import { z } from 'zod';
import type { Locator, Page } from '@playwright/test';
import { expect, test } from './fixtures';
import { closeEdit, editorPaneSave, editorPane } from './editor-pane';
import { markdownSource, PRIMARY_MODIFIER } from './markdown-source';
import {
  AUTHORING_HANDLE_SIDES,
  activateGraph,
  presentedName,
  activeGraph,
  beginRename,
  allPositions,
  authoringHandle,
  boxOf,
  confirmDeletion,
  connectHandles,
  createResource,
  createResourceControl,
  dock,
  dockNavigation,
  dragBy,
  expectAvailable,
  expectWithheld,
  expectMenuGroups,
  expectResourceFillsNode,
  mapChoices,
  mapMenu,
  deleteActiveGraph,
  graphMenu,
  graphLegendLineStroke,
  newMap,
  newGraph,
  openGraphColourPicker,
  openGraphHeadShapePicker,
  changeActiveGraphHeadShape,
  drawnHeadShape,
  settleNewMapName,
  nodeByTitle,
  openResourcePersisted,
  openResources,
  persistedAt,
  persistedRevision,
  positionOf,
  presentControl,
  recolorActiveGraph,
  selectCanvas,
  selectedCanvas,
  settled,
  spaceName,
  resourceControls,
  resourceToolbar,
  selectResource,
  viewportTransform,
  waitForInitialFit,
} from './graph';
import { seedPositionedMap, storeText } from './seed';
import {
  canvasZoom,
  edgeChrome,
  edgeNamed,
  edgeSpan,
  edgeToolbar,
  isEllipsed,
  pointOnEdge,
  restingTitle,
  topmostIsWithin,
} from './edge-chrome';

/**
 * The barrier a *negative* assertion needs.
 *
 * `toHaveAttribute` and `toHaveText` retry, but they succeed on their first poll
 * when the value already matches — so "the revision did not move" passes
 * instantly and cannot see an edit that arrives a moment later. Only elapsed
 * time makes it mean anything. `settled` is not that: it gates the camera, and
 * the delay it happens to take is incidental to what it promises.
 *
 * A completed edit installs its snapshot synchronously and reaches the DOM
 * within a frame or two, so this is generous against the case being ruled out.
 */
async function quiescent(page: Page): Promise<void> {
  await settled(page);
  await page.waitForTimeout(250);
}

/**
 * Everything a Resource offers — its face and its floating toolbar — selecting it
 * first when the toolbar is not drawn, since a Resource's commands are drawn only
 * while it is the one selected or an edit is running (ADR 0102).
 */
function controls(resource: Locator): Promise<Locator> {
  return resourceControls(resource.page(), resource);
}

/**
 * Open a Resource in place, without beginning content editing (ADR 0064).
 *
 * No pointer gesture on a Resource's body opens it (ADR 0036) — its toolbar's
 * Open does, drawn once the Resource is selected (ADR 0102).
 */
async function openResource(node: Locator, title: string): Promise<void> {
  await (await controls(node)).getByRole('button', { name: `Open Resource ${title}` }).click();
}

/** Select a placed Resource so its toolbar is drawn, and open its actions menu. */
async function resourceActions(page: Page, title: string): Promise<Locator> {
  const resource = nodeByTitle(page, title).first();
  await (
    await controls(resource)
  )
    .getByRole('button', { name: `Actions for Resource ${title}` })
    .click({ delay: 120 });
  const menu = page.getByRole('menu').last();
  await expect(menu).toBeVisible();
  return menu;
}

async function addExistingResource(page: Page, title: string): Promise<void> {
  await page.getByRole('button', { name: 'Resources', exact: true }).click();
  await page.getByRole('button', { name: `Add ${title} to Map` }).click();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog', { name: 'Resources' })).toHaveCount(0);
}

function sameEdgeGeometry(left: string | null, right: string | null): boolean {
  if (left === null || right === null) return left === right;
  const numbers = (path: string) => (path.match(/-?\d+(?:\.\d+)?/g) ?? []).map(Number);
  const leftNumbers = numbers(left);
  const rightNumbers = numbers(right);
  return (
    leftNumbers.length === rightNumbers.length &&
    leftNumbers.every((value, index) => Math.abs(value - (rightNumbers[index] ?? Infinity)) < 0.01)
  );
}

/**
 * A point on the pane far enough from every handle that React Flow resolves no
 * connection target — `connectionRadius` is 20 at the pinned 12.11.2, so a
 * release nearer than that reads as aiming at a handle rather than at canvas.
 */
async function emptyCanvasPoint(page: Page): Promise<{ x: number; y: number }> {
  const pane = await boxOf(page.locator('.react-flow__pane'), 'the React Flow pane');
  const point = { x: pane.x + 24, y: pane.y + 24 };
  const clear = await page.evaluate((at) => {
    // Optional chaining would turn a null hit into `undefined`, which is neither
    // `=== null` nor `!== null` in the way either check reads — so the element is
    // required first and only then asked what it is under.
    const hit = document.elementFromPoint(at.x, at.y);
    return hit !== null && hit.closest('.react-flow__node') === null;
  }, point);
  expect(clear, 'the chosen point is over a Resource rather than empty canvas').toBe(true);
  return point;
}

/**
 * Select one focusable Edge by focusing it, and answer the accessible name it
 * carries. Only the Active Graph's Edges are focusable, and focusing one selects
 * it.
 *
 * Not by clicking it: hovering an Edge reveals its chrome, and an untitled
 * Edge's toolbar is drawn on its midpoint and can cover the whole of a short
 * Edge, so a press could land on a disabled toolbar button and leave the caret
 * on the page with the Edge selected.
 */
async function selectAnEdge(page: Page): Promise<string> {
  await page.locator('.react-flow__edge[tabindex]').first().focus();
  const selected = page.locator('.react-flow__edge.selected');
  await expect(selected).toHaveCount(1);
  await expect(selected).toBeFocused();
  return (await selected.getAttribute('aria-label')) ?? '';
}

test(
  'inline title editing persists without moving or opening the Resource',
  { tag: '@parity:canvas-resource-owns-title-editing-and-refusal' },
  async ({ page }) => {
    await page.goto('/');
    await selectCanvas(page, 'Collection 1');
    const resource = nodeByTitle(page, 'A').first();
    await expect(resource).toBeVisible();
    await settled(page);
    const before = await allPositions(page);

    // Hovering reveals no commands: they are drawn, outside the Resource, only
    // while it is the one selected (ADR 0102) — and unmounted otherwise.
    const toolbar = await resourceToolbar(page, resource);
    await resource.hover();
    await expect(toolbar).toHaveCount(0);
    await selectResource(resource);
    await expect(toolbar).toBeVisible();
    const edit = toolbar.getByRole('button', { name: 'Open Resource A' });
    // The affordance draws a glyph, so nothing about its own content keeps it in
    // shape or in place. Sized square in CSS, and floated above the Resource's
    // top-right corner — a name is what a screen reader gets, and the box is all
    // a pointer gets.
    const editBox = await boxOf(edit, 'the Resource affordance');
    const resourceBox = await boxOf(resource, 'Resource A');
    expect(Math.abs(editBox.width - editBox.height)).toBeLessThanOrEqual(1);
    expect(editBox.x).toBeGreaterThanOrEqual(resourceBox.x);
    expect(editBox.x + editBox.width).toBeLessThanOrEqual(resourceBox.x + resourceBox.width);
    expect(editBox.y + editBox.height).toBeLessThanOrEqual(resourceBox.y);

    // Deselected, so the Title's claim below starts from nothing selected.
    await page.locator('.react-flow__pane').click({ position: { x: 20, y: 20 } });
    await expect(toolbar).toHaveCount(0);

    // The displayed Title is its own control (ADR 0065): activating it neither
    // selects nor opens the Resource around it.
    await expect(page.locator('.react-flow__node.selected')).toHaveCount(0);
    await resource.getByRole('button', { name: 'Edit Title A' }).click();
    await expect(page.locator('.react-flow__node.selected')).toHaveCount(0);
    await expect(openResources(page)).toHaveCount(0);
    const title = page.getByRole('textbox', { name: 'Resource title' });
    await title.fill('Renamed A');
    await title.press('Enter');

    const renamed = nodeByTitle(page, 'Renamed A').first();
    await expect(renamed).toBeVisible();
    await expect(page.getByTestId('persistence-status')).toHaveAttribute('data-revision', '1');
    await expect(page.getByTestId('persistence-status')).toHaveText('Persisted');
    expect(await allPositions(page)).toEqual(before);

    await openResource(renamed, 'Renamed A');
    await (
      await controls(renamed)
    )
      .getByRole('button', { name: 'Close Resource Renamed A' })
      .click();
    await renamed.click();
    await page.keyboard.press('F2');
    const keyboardTitle = page.getByRole('textbox', { name: 'Resource title' });
    await expect(keyboardTitle).toBeVisible();
    await keyboardTitle.fill('');
    await nodeByTitle(page, 'B').first().click();
    await expect(keyboardTitle).toHaveAttribute('aria-invalid', 'true');
    await expect(openResources(page)).toHaveCount(0);
    await quiescent(page);
    await expect(page.getByTestId('persistence-status')).toHaveAttribute('data-revision', '3');
    await keyboardTitle.focus();
    await page.keyboard.press('Escape');

    await page.reload();
    await expect(nodeByTitle(page, 'Renamed A').first()).toBeVisible();
  },
);

test("a short Title control's hit-area hugs its text, not the whole Resource body", async ({
  page,
}) => {
  await page.goto('/');
  await selectCanvas(page, 'Collection 1');
  const resource = nodeByTitle(page, 'A').first();
  await expect(resource).toBeVisible();
  await settled(page);

  const resourceBox = await boxOf(resource, 'Resource A');
  const titleBox = await boxOf(
    resource.getByRole('button', { name: 'Edit Title A' }),
    "Resource A's Title",
  );

  // Editing is the Title's own activation (ADR 0065), so its target
  // must claim only the pixels it draws — a one-letter title next to a much
  // wider resource is the case that tells a shrunk-to-fit title apart from one
  // stretched to the resource's full width.
  expect(titleBox.width).toBeLessThan(resourceBox.width - 40);

  // A point in the blank band to the title's right, still inside the resource body
  // and at the title's own height — over the resource, but off its text.
  const blankSpace = {
    x: (titleBox.x + titleBox.width + resourceBox.x + resourceBox.width) / 2,
    y: titleBox.y + titleBox.height / 2,
  };
  await page.mouse.click(blankSpace.x, blankSpace.y);
  await expect(page.getByRole('textbox', { name: 'Resource title' })).toHaveCount(0);
  await expect(openResources(page)).toHaveCount(0);
});

test('a click selects a Resource, and no pointer gesture on its body opens it', async ({
  page,
}) => {
  await page.goto('/');
  const resource = nodeByTitle(page, 'A').first();
  await expect(resource).toBeVisible();
  await waitForInitialFit(page);
  const transform = await viewportTransform(page);

  await resource.click();
  await expect(resource).toHaveClass(/selected/);
  await expect(openResources(page)).toHaveCount(0);

  // Off the Title, which has its own control. React Flow zooms on a double click
  // by default and its filter exempts only `.nopan`, which a Resource is not.
  await resource.dblclick({ position: { x: 24, y: 12 } });
  await expect(openResources(page)).toHaveCount(0);
  expect(await viewportTransform(page)).toEqual(transform);
});

test('the Resource affordance opens rendered Markdown and edits it in place', async ({ page }) => {
  await page.goto('/');
  await selectCanvas(page, 'Collection 1');
  const resource = nodeByTitle(page, 'A').first();
  await expect(resource).toBeVisible();
  await settled(page);

  const openedRevision = await openResourcePersisted(resource, 'A');

  await expect(resource).toContainText('entry point');
  await (await controls(resource)).getByRole('button', { name: 'Edit Resource A' }).click();
  const source = page.getByRole('textbox', { name: 'Markdown source of A' });
  await source.fill('Authored from the graph');
  await editorPaneSave(page, 'A').click();
  await persistedAt(page, openedRevision + 1);

  await expect(resource).toContainText('Authored from the graph');
  await page.reload();
  const reopened = nodeByTitle(page, 'A').first();
  await expect(reopened).toContainText('Authored from the graph');
});

/**
 * A draft lives with the drawing that began it, so a Map change would drop it
 * with the Resource it unmounts. While the edit runs the Map is held, by the
 * Dock and by Back alike, and the Graph stays live (ADR 0192).
 */
test('a source edit holds its Map, so an attempted Map change keeps the draft', async ({
  page,
}) => {
  await page.goto('/');
  // Two entries, so Back from the second would move to another Map.
  await selectCanvas(page, 'Collection 2');
  await selectCanvas(page, 'Collection 1');
  const resource = nodeByTitle(page, 'A').first();
  await settled(page);
  await openResource(resource, 'A');
  await (await controls(resource)).getByRole('button', { name: 'Edit Resource A' }).click();
  const source = page.getByRole('textbox', { name: 'Markdown source of A' });
  await source.fill('A draft the Map change must not drop');
  const heldUrl = page.url();

  const [openSpaces, spaceButton, mapButton, graphButton] = dockNavigation(page);
  if (
    openSpaces === undefined ||
    spaceButton === undefined ||
    mapButton === undefined ||
    graphButton === undefined
  ) {
    throw new Error('the Dock draws its four navigation buttons');
  }
  await expectWithheld([openSpaces, spaceButton, mapButton]);
  await expectAvailable([graphButton]);

  // Each entry the browser arrives at, in order: Back's arrival, then the
  // held traversal's return to the entry it left.
  const left = await page.evaluate(() => {
    const { dataset } = document.documentElement;
    window.addEventListener('popstate', () => {
      const at = String(window.navigation.currentEntry?.index);
      dataset['arrivals'] = dataset['arrivals'] === undefined ? at : `${dataset['arrivals']} ${at}`;
    });
    const index = window.navigation.currentEntry?.index;
    window.history.back();
    return index;
  });
  if (left === undefined) throw new Error('the browser reports the entry it is at');
  await expect
    .poll(() => page.evaluate(() => document.documentElement.dataset['arrivals']))
    .toBe(`${left - 1} ${left}`);
  await settled(page);
  expect(page.url()).toBe(heldUrl);
  await expect(selectedCanvas(page)).toHaveText('Collection 1');
  await expect(source).toContainText('A draft the Map change must not drop');

  await closeEdit(page, 'A', true);
  await expect(source).toHaveCount(0);
  await expectAvailable([openSpaces, spaceButton, mapButton]);
  await selectCanvas(page, 'Collection 2');
  await expect(selectedCanvas(page)).toHaveText('Collection 2');
});

test(
  'Edit on another Resource while an edit is open parks it behind its tab, keeping its draft',
  { tag: '@parity:editor-pane-keeps-several-source-edits' },
  async ({ page }) => {
    await page.goto('/');
    await selectCanvas(page, 'Collection 1');
    const resourceA = nodeByTitle(page, 'A').first();
    const resourceB = nodeByTitle(page, 'B').first();
    await expect(resourceA).toBeVisible();
    await settled(page);

    await resourceA.click();
    await (await controls(resourceA)).getByRole('button', { name: 'Edit Resource A' }).click();
    const sourceA = page.getByRole('textbox', { name: 'Markdown source of A' });
    await expect(sourceA).toBeFocused();
    await sourceA.fill('A draft kept while parked');

    await resourceB.click();
    const railB = await controls(resourceB);
    const borderB = railB.getByRole('button', { name: 'Border of Resource B', exact: true });
    const editB = railB.getByRole('button', { name: 'Edit Resource B' });
    await expect(editB).toBeVisible();
    await expect(borderB).toBeVisible();
    await resourceB.getByRole('button', { name: 'Edit Title B' }).click();
    const title = page.getByRole('textbox', { name: 'Resource title' });
    await title.fill('Cancelled');
    await title.press('Escape');
    await expect(sourceA).toContainText('A draft kept while parked');
    await resourceB.click();
    await editB.click();
    const sourceB = page.getByRole('textbox', { name: 'Markdown source of B' });
    await expect(sourceB).toBeFocused();
    const tabs = page.getByRole('tablist', { name: 'Edits' });
    await expect(tabs.getByRole('tab', { name: /^B/u })).toHaveAttribute('aria-selected', 'true');

    await tabs.getByRole('tab', { name: /^A/u }).click();
    await expect(sourceA).toBeFocused();
    await expect(sourceA).toContainText('A draft kept while parked');

    await closeEdit(page, 'A', true);
    await expect(tabs.getByRole('tab', { name: /^B/u })).toHaveAttribute('aria-selected', 'true');
    await closeEdit(page, 'B', false);
    await resourceB.click();
    await expect(borderB).toBeVisible();
  },
);

test(
  'Edit on the rail of a Resource whose edit is open returns focus to its editor',
  { tag: '@parity:running-edit-returns-to-its-editor-from-the-rail' },
  async ({ page }) => {
    await page.goto('/');
    await selectCanvas(page, 'Collection 1');
    const resourceA = nodeByTitle(page, 'A').first();
    await settled(page);
    await openResource(resourceA, 'A');
    const rail = await controls(resourceA);
    const edit = rail.getByRole('button', { name: 'Edit Resource A' });
    await edit.click();
    const source = page.getByRole('textbox', { name: 'Markdown source of A' });
    await expect(source).toBeFocused();
    await source.fill('A draft kept while focus is away');

    await expect(edit).toBeEnabled();
    // Close and Open run beside the edit and keep its draft (ADR 0205).
    await rail.getByRole('button', { name: 'Close Resource A' }).click();
    await rail.getByRole('button', { name: 'Open Resource A' }).click();
    await expect(rail.getByRole('button', { name: 'Close Resource A' })).toBeEnabled();
    await expect(resourceA).toContainText('entry point');
    await expect(source).toContainText('A draft kept while focus is away');
    await edit.focus();
    await expect(source).not.toBeFocused();
    await edit.press('Enter');
    await expect(source).toBeFocused();
    await expect(source).toContainText('A draft kept while focus is away');
    await expect(editorPane(page, 'A').getByRole('tab')).toHaveCount(1);
    await closeEdit(page, 'A', true);
  },
);

test(
  'the open Markdown Resource owns exact source, cancellation and commit',
  { tag: '@parity:open-markdown-resource-owns-its-editing-lifecycle' },
  async ({ page }) => {
    await page.goto('/');
    await selectCanvas(page, 'Collection 1');
    const resourceA = nodeByTitle(page, 'A').first();
    await settled(page);
    await openResource(resourceA, 'A');
    await resourceA.hover();
    const bodyTarget = resourceA.getByRole('button', { name: 'Edit Markdown source of A' });
    await expect(bodyTarget).toHaveCSS('opacity', '0');
    await expect(bodyTarget.locator('svg')).toHaveCount(0);
    expect(
      await (
        await resourceToolbar(page, resourceA)
      )
        .getByTestId('canvas-resource-actions')
        .getByRole('button')
        .evaluateAll((buttons) => buttons.map((button) => button.getAttribute('aria-label'))),
      // The toolbar carries the Resource's own actions menu ahead of Edit and Close:
      // a Resource's addresses and its deletion belong to the Resource (ADR 0073), and
      // the Space's command surface does not draw them at all (ADR 0082). The
      // list is asserted whole rather than by presence, so a control appearing
      // here is a decision rather than a drift.
    ).toEqual([
      'Actions for Resource A',
      'Border of Resource A',
      'Edit Resource A',
      'Close Resource A',
    ]);
    await bodyTarget.click();
    const source = page.getByRole('textbox', { name: 'Markdown source of A' });
    await expect(source).toBeFocused();
    await expect(editorPane(page, 'A').getByRole('tab', { name: 'A' })).toBeVisible();
    const lineNumbers = page.locator('[data-slot="markdown-source-line-numbers"]');
    await expect(lineNumbers).toBeVisible();
    const originalLineNumbers = await lineNumbers.elementHandle();
    expect(originalLineNumbers).not.toBeNull();

    // A quarter of `--canvas-resource-muted-color`, as Chrome serialises the
    // `color-mix` in `markdown-resource-body.css` — the Resource's own muted ink,
    // washed. Not `--accent`, the chrome's highlighted-row fill, which on the
    // light theme is a near-white and would leave a selection nobody could see
    // on the Resource's face.
    expect(
      await source.evaluate((element) =>
        getComputedStyle(element.firstElementChild ?? element, '::selection').getPropertyValue(
          'background-color',
        ),
      ),
    ).toBe('color(srgb 0.301961 0.301961 0.301961 / 0.25)');

    const exact = '# Exact\n\n  two spaces and `code`';
    await source.fill(exact);
    expect(await originalLineNumbers?.evaluate((element) => element.isConnected)).toBe(true);
    await expect(lineNumbers).toBeVisible();
    await expect(source).toContainText('two spaces and `code`');
    await source.press(`${PRIMARY_MODIFIER}+z`);
    await expect(source).toContainText('entry point');
    await source.press(`${PRIMARY_MODIFIER}+Shift+z`);
    await expect(source).toContainText('two spaces and `code`');

    // A press on the canvas keeps the draft and the Editor Pane, and Escape
    // discards nothing (ADR 0193).
    await page.locator('.react-flow__pane').click({ position: { x: 20, y: 140 } });
    await expect(source).toBeVisible();
    await expect(editorPane(page, 'A')).toBeVisible();
    await source.press('Escape');
    await expect(source).toContainText('two spaces and `code`');
    // The tab's close asks before a changed draft is discarded.
    await editorPane(page, 'A').locator('button[aria-label="Close A"]').click();
    await page
      .getByRole('alertdialog', { name: 'Discard your changes to A?' })
      .getByRole('button', { name: 'Discard' })
      .click();
    await expect(source).toHaveCount(0);
    await expect(resourceA).toContainText('entry point');

    // The click on the pane above deselected the Resource, so its toolbar is
    // drawn again only once it is selected (ADR 0102).
    await (await controls(resourceA)).getByRole('button', { name: 'Edit Resource A' }).click();
    const committedSource = page.getByRole('textbox', { name: 'Markdown source of A' });
    await committedSource.fill(exact);
    const editingRevision = await persistedRevision(page);
    await committedSource.press(`${PRIMARY_MODIFIER}+Enter`);
    await persistedAt(page, editingRevision + 1);
    await expect(resourceA).toContainText('two spaces and code');
    await page.reload();
    const persisted = nodeByTitle(page, 'A').first();
    await expect(persisted).toContainText('two spaces and code');
    await (await controls(persisted)).getByRole('button', { name: 'Edit Resource A' }).click();
    await expect(page.getByRole('textbox', { name: 'Markdown source of A' })).toContainText(
      'two spaces and `code`',
    );
  },
);

/**
 * The tab's close is a *discard*: a changed draft asks first, and Discard
 * ends the edit without committing it (ADR 0193).
 */
test("the tab's close discards edited source once asked", async ({ page }) => {
  await page.goto('/');
  await selectCanvas(page, 'Collection 1');
  const resourceA = nodeByTitle(page, 'A').first();
  await settled(page);

  await openResource(resourceA, 'A');
  await (await controls(resourceA)).getByRole('button', { name: 'Edit Resource A' }).click();
  const source = page.getByRole('textbox', { name: 'Markdown source of A' });
  await expect(source).toContainText('entry point');
  await expect(source).toBeFocused();
  await source.fill('Discarded rewrite');
  expect(await markdownSource(source)).toBe('Discarded rewrite');
  const revision = await persistedRevision(page);

  // Keep editing leaves the draft as it was.
  const tab = editorPane(page, 'A').getByRole('tab').first();
  await tab.focus();
  await tab.press('Delete');
  const ask = page.getByRole('alertdialog', { name: 'Discard your changes to A?' });
  await ask.getByRole('button', { name: 'Keep editing' }).click();
  // The question hands the caret back to the editor as it finishes closing.
  await expect(ask).toHaveCount(0);
  await expect(source).toBeFocused();
  expect(await markdownSource(source)).toBe('Discarded rewrite');

  await closeEdit(page, 'A', true);
  await expect(resourceA).toContainText('entry point');
  expect(await persistedRevision(page)).toBe(revision);
  await (await controls(resourceA)).getByRole('button', { name: 'Edit Resource A' }).click();
  await expect(page.getByRole('textbox', { name: 'Markdown source of A' })).toContainText(
    'entry point',
  );
});

test('a long edit tab leaves its close control reachable in a narrow Editor Pane', async ({
  page,
}) => {
  await page.goto('/');
  await selectCanvas(page, 'Collection 1');
  const resource = nodeByTitle(page, 'A').first();
  await resource.getByRole('button', { name: 'Edit Title A' }).click();
  const title = page.getByRole('textbox', { name: 'Resource title' });
  const longTitle = 'A long Resource title '.repeat(10).trim();
  await title.fill(longTitle);
  await title.press('Enter');
  const renamed = nodeByTitle(page, longTitle).first();
  await (
    await controls(renamed)
  )
    .getByRole('button', { name: `Edit Resource ${longTitle}` })
    .click();
  await page.setViewportSize({ width: 520, height: 720 });
  const pane = editorPane(page, longTitle);
  await pane.getByRole('textbox').fill('Unsaved draft');
  const close = pane.locator(`button[aria-label="Close ${longTitle}"]`);
  await expect.poll(() => topmostIsWithin(page, close)).toBe(true);
  await close.click();
  await expect(
    page.getByRole('alertdialog', { name: `Discard your changes to ${longTitle}?` }),
  ).toBeVisible();
});

test('a refused pointer Save keeps the draft and typing focus in the Editor Pane', async ({
  page,
}) => {
  await page.goto('/');
  await selectCanvas(page, 'Collection 1');
  const resource = nodeByTitle(page, 'A').first();
  await (await controls(resource)).getByRole('button', { name: 'Edit Resource A' }).click();
  const pane = editorPane(page, 'A');
  const source = pane.getByRole('textbox');
  await expect(source).toContainText('entry point');
  // The shortcut selects the document in CodeMirror before the next key is sent.
  await source.press('ControlOrMeta+a');
  await page.keyboard.type('Keep this draft');
  expect(await markdownSource(source)).toBe('Keep this draft');
  await page.route(
    (url) => url.pathname === '/assets',
    (route) => route.fulfill({ status: 500 }),
  );
  await editorPaneSave(page, 'A').click();
  await expect(pane.getByRole('alert')).toContainText('Save refused');
  await expect(source).toBeFocused();
  await page.keyboard.type(' here');
  expect(await markdownSource(source)).toBe('Keep this draft here');
  await page.keyboard.press('Tab');
  await expect(editorPaneSave(page, 'A')).toBeFocused();
  await page.keyboard.press('Tab');
  await expect
    .poll(() => pane.evaluate((region) => region.contains(document.activeElement)))
    .toBe(false);
});

test('the Markdown editor code loads only when a Markdown Resource opens', async ({ page }) => {
  const editorRequests: string[] = [];
  page.on('request', (request) => {
    if (request.url().includes('MarkdownSourceEditor')) editorRequests.push(request.url());
  });

  await page.goto('/');
  await selectCanvas(page, 'Collection 1');
  const resource = nodeByTitle(page, 'A').first();
  await expect(resource).toBeVisible();
  await settled(page);
  expect(editorRequests).toEqual([]);

  const reference = nodeByTitle(page, 'A′').first();
  await openResource(reference, 'A′');
  await expect(reference).toContainText('entry point');
  await expect(reference.getByRole('textbox')).toHaveCount(0);
  expect(editorRequests).toEqual([]);
  await (await controls(reference)).getByRole('button', { name: 'Close Resource A′' }).click();

  await openResource(resource, 'A');
  expect(editorRequests).toEqual([]);
  await (await controls(resource)).getByRole('button', { name: 'Edit Resource A' }).click();
  await expect(page.getByRole('textbox', { name: 'Markdown source of A' })).toBeVisible();
  expect(editorRequests).toHaveLength(1);
});

/**
 * The flat paper treatment ADR 0051 settled stays on the Resource while its
 * source is edited, and the editor is drawn on the Editor Pane's own surface
 * in its ink, a writing surface rather than a form control (ADR 0193).
 *
 * Pinned because nothing else asserts it. With the treatment colocated in its
 * own stylesheet, the cascade it wins is a fact about the module graph rather
 * than about one file's line numbers, and a reordered import would silently
 * return the editor to the generic dark pane with every other assertion still
 * green.
 */
test('the opened Resource keeps its paper face, and its editor takes the Editor Pane surface', async ({
  page,
}) => {
  await page.goto('/');
  await selectCanvas(page, 'Collection 1');
  const resource = nodeByTitle(page, 'A').first();
  await expect(resource).toBeVisible();
  await settled(page);

  await openResource(resource, 'A');

  const face = resource.getByTestId('resource');
  await expect(face).toHaveCSS('background-color', 'rgb(255, 255, 255)');
  await (await controls(resource)).getByRole('button', { name: 'Edit Resource A' }).click();
  await expect(face).toHaveCSS('background-color', 'rgb(255, 255, 255)');

  const pane = editorPane(page, 'A');
  const source = pane.getByRole('textbox', { name: 'Markdown source of A' });
  await expect(source).toBeFocused();
  const graphInk = await graphLegendLineStroke(page, 'Long');
  await expect(pane.getByRole('tab').locator('..')).toHaveCSS('border-top-color', graphInk);
  const frame = pane.locator('[data-slot="markdown-source-editor"]');
  await expect(frame).toHaveCSS('outline-style', 'solid');
  await expect(frame).toHaveCSS('outline-color', graphInk);
  await expect(source).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
  const editorPaneInk = await editorPane(page, 'A').evaluate(
    (element) => getComputedStyle(element).color,
  );
  await expect(source).toHaveCSS('color', editorPaneInk);
});

/**
 * Opening never changes a size (ADR 0178): an unresized Markdown Resource
 * Opens at the Closed Size, its content clipped to that rect, and its
 * neighbour stays where the Map put it. Closing keeps both, and an Edit
 * Saved while Open moves nobody. The authored-size case is "Open and Close
 * move nobody and keep the size" below.
 */
test('Opening an unresized Markdown Resource keeps the Closed Size and moves nobody', async ({
  page,
}) => {
  await seedGeometry(page, 'Closed Size Geometry', {
    [SUBJECT.id]: { x: 0, y: 0 },
    [NEIGHBOUR.id]: { x: 320, y: 0 },
  });
  const resource = seededNode(page, SUBJECT);
  const rect = async () =>
    resource.evaluate((element) => ({
      width: Number.parseFloat(getComputedStyle(element).width),
      height: Number.parseFloat(getComputedStyle(element).height),
    }));
  await settled(page);
  const before = await allPositions(page);
  expect(await rect()).toEqual(COLLAPSED_RESOURCE_SIZE);

  await openResourcePersisted(resource, SUBJECT.title);
  await expect(resource.locator('.canvas-resource__plugin [data-open="true"]')).toHaveCount(1);
  await settled(page);
  expect(await allPositions(page), 'Opening moved a Resource').toEqual(before);
  expect(await rect(), 'Opening changed the size').toEqual(COLLAPSED_RESOURCE_SIZE);

  await (await controls(resource)).getByRole('button', { name: 'Edit Resource A' }).click();
  await page.getByRole('textbox', { name: 'Markdown source of A' }).fill('# Edited\n\nNew source');
  await editorPaneSave(page, 'A').click();
  await expect(page.getByRole('textbox', { name: 'Markdown source of A' })).toHaveCount(0);
  await expect(page.getByTestId('persistence-status')).toHaveText('Persisted');
  expect(await allPositions(page)).toEqual(before);

  await (await controls(resource)).getByRole('button', { name: 'Close Resource A' }).click();
  await expect(resource.locator('.canvas-resource__plugin [data-open="true"]')).toHaveCount(0);
  await settled(page);
  expect(await allPositions(page), 'Closing moved a Resource').toEqual(before);
  expect(await rect(), 'Closing changed the size').toEqual(COLLAPSED_RESOURCE_SIZE);
});

const SHORT_NOTE = { id: uuidSchema.parse('00000000-0000-4000-8000-000000000095'), title: 'Note' };

async function seedResourceMap(
  page: Page,
  title: string,
  size: { width: number; height: number },
  open = true,
) {
  const url = await storeText(page, 'Short note');
  return seedPositionedMap(
    page,
    title,
    () => ({
      [SHORT_NOTE.id]: { x: 0, y: 300, size, content: { open } },
      [NEIGHBOUR.id]: { x: 900, y: 0 },
    }),
    [
      {
        id: SHORT_NOTE.id,
        document: { title: SHORT_NOTE.title, kind: 'markdown', content: { url } },
      },
    ],
  );
}

function resourceRect(resource: Locator) {
  return resource.evaluate(async (element) => {
    await Promise.all(element.getAnimations().map((animation) => animation.finished));
    return {
      width: Number.parseFloat(getComputedStyle(element).width),
      height: Number.parseFloat(getComputedStyle(element).height),
    };
  });
}

/**
 * Edit on a Closed Resource begins editing without Opening it (ADR 0178): the
 * Save commits the text and nothing else, and the Resource is drawn Closed at
 * its canvas size again. Editing is not stored, so a reload during an edit
 * draws the Resource as stored, Closed (ADR 0042).
 */
test('Edit on a Closed Resource saves its text and leaves it Closed, and a reload ends the edit', async ({
  page,
}) => {
  await seedGeometry(page, 'Edit From Closed Geometry', {
    [SUBJECT.id]: { x: 0, y: 0 },
    [NEIGHBOUR.id]: { x: 900, y: 0 },
  });
  const resource = seededNode(page, SUBJECT);
  const source = page.getByRole('textbox', { name: 'Markdown source of A' });
  const drawnOpen = resource.locator('.canvas-resource__plugin [data-open="true"]');
  const rect = async () =>
    resource.evaluate((element) => ({
      width: Number.parseFloat(getComputedStyle(element).width),
      height: Number.parseFloat(getComputedStyle(element).height),
    }));
  await expect(drawnOpen).toHaveCount(0);
  expect(await rect()).toEqual(COLLAPSED_RESOURCE_SIZE);
  const revision = await persistedRevision(page);

  await (await controls(resource)).getByRole('button', { name: 'Edit Resource A' }).click();
  await expect(source).toBeVisible();
  await expect(
    (await controls(resource)).getByRole('button', { name: 'Open Resource A' }),
  ).toBeEnabled();
  await source.fill('# Edited from Closed\n\nSaved without Opening');
  await editorPaneSave(page, 'A').click();
  await expect(source).toHaveCount(0);
  await persistedAt(page, revision + 1);
  await expect(drawnOpen).toHaveCount(0);
  await expect.poll(rect).toEqual(COLLAPSED_RESOURCE_SIZE);
  await expect(
    (await controls(resource)).getByRole('button', { name: 'Open Resource A' }),
  ).toBeEnabled();

  // A reload during an edit draws the Resource as stored: Closed, at its size.
  await (await controls(resource)).getByRole('button', { name: 'Edit Resource A' }).click();
  await expect(source).toContainText('Saved without Opening');
  await page.reload();
  await expect(selectedCanvas(page)).toContainText('Edit From Closed Geometry');
  await settled(page);
  await expect(source).toHaveCount(0);
  await expect(drawnOpen).toHaveCount(0);
  expect(await rect()).toEqual(COLLAPSED_RESOURCE_SIZE);
  expect(await persistedRevision(page)).toBe(revision + 1);

  // The saved text is the Resource's: Opening it draws it.
  await openResourcePersisted(resource, SUBJECT.title);
  await expect(resource).toContainText('Saved without Opening');
});

/**
 * An edit is drawn in the Editor Pane (ADR 0193), so the Resource stays at
 * its stored size, Open or Closed, and neither the edit nor its Save writes
 * anything to the Map.
 */
for (const open of [true, false]) {
  test(`An edit from ${open ? 'Open' : 'Closed'} draws the Resource at its size, and Save writes no Edit size`, async ({
    page,
  }) => {
    const SIZE = { width: 700, height: 350 };
    const seeded = await seedResourceMap(page, 'Edit Size Geometry', SIZE, open);
    await page.goto(`/spaces/${encodeCompactUuid(seeded.snapshot.id)}`);
    await expect(selectedCanvas(page)).toContainText('Edit Size Geometry');
    await settled(page);
    const resource = seededNode(page, SHORT_NOTE);
    const rect = () => resourceRect(resource);
    const stored = async () => (await storedPositions(page, seeded.snapshot.id))?.[SHORT_NOTE.id];
    const source = page.getByRole('textbox', { name: 'Markdown source of Note' });
    const drawnOpen = resource.locator('.canvas-resource__plugin [data-open="true"]');
    const persistence = page.getByTestId('persistence-status');
    // The Open and Close control stays in place and available throughout (ADR 0205).
    const openOrClose = async () =>
      (await controls(resource)).getByRole('button', {
        name: `${open ? 'Close' : 'Open'} Resource Note`,
        exact: true,
      });
    await expect.poll(rect).toEqual(SIZE);
    const revision = await persistedRevision(page);

    await (await controls(resource)).getByRole('button', { name: 'Edit Resource Note' }).click();
    await expect(source).toBeFocused();
    await expect(editorPane(page, 'Note')).toBeVisible();
    await expect(await openOrClose()).toBeEnabled();
    await expect.poll(rect).toEqual(SIZE);
    await expect(drawnOpen).toHaveCount(open ? 1 : 0);

    await closeEdit(page, 'Note', false);
    await expect(source).toHaveCount(0);
    await expect(drawnOpen).toHaveCount(open ? 1 : 0);
    await expect(await openOrClose()).toBeEnabled();
    expect(await rect()).toEqual(SIZE);
    await expect(persistence).toHaveAttribute('data-revision', String(revision));

    const entry = await stored();
    await (await controls(resource)).getByRole('button', { name: 'Edit Resource Note' }).click();
    // A draft longer than the Resource's rect does not grow it.
    const longLine = 'A longer line of Markdown source for the editor to lay out. '.repeat(2);
    await source.fill(`${longLine.trimEnd()}\n`.repeat(18));
    await expect.poll(rect).toEqual(SIZE);
    await editorPaneSave(page, 'Note').click();
    await expect(source).toHaveCount(0);
    await persistedAt(page, revision + 1);
    expect(await stored()).toEqual(entry);
    expect(entry).not.toHaveProperty('editSize');
    await expect.poll(rect).toEqual(SIZE);
  });
}

for (const side of ['left', 'right'] as const) {
  test(`Editing pans the Resource just clear of the Editor Pane on the ${side}`, async ({
    page,
  }) => {
    const seeded = await seedPositionedMap(page, 'Camera clearance', () => ({
      [SUBJECT.id]: { x: side === 'left' ? 0 : 650, y: 0 },
      [NEIGHBOUR.id]: { x: side === 'left' ? 650 : 0, y: 0 },
    }));
    await page.goto(`/spaces/${encodeCompactUuid(seeded.snapshot.id)}`);
    const resource = seededNode(page, SUBJECT);
    const edit = (await controls(resource)).getByRole('button', { name: 'Edit Resource A' });
    await settled(page);
    if (side === 'left') {
      // The Editor Pane opens on the right until it is docked on the left, and remembers it.
      await edit.click();
      await editorPane(page, 'A').getByRole('button', { name: 'Dock editor on the left' }).click();
      await closeEdit(page, 'A', false);
      await settled(page);
    }
    const rail = await resourceToolbar(page, resource);
    const edge = async () => {
      const boxes = await Promise.all([boxOf(resource, 'Resource'), boxOf(rail, 'toolbar')]);
      return side === 'left'
        ? Math.min(...boxes.map((box) => box.x))
        : Math.max(...boxes.map((box) => box.x + box.width));
    };
    const before = await edge();
    const zoom = await canvasZoom(page);
    const revision = await persistedRevision(page);
    await edit.click();
    const editingRegion = editorPane(page, 'A');
    await expect(editingRegion).toBeVisible();
    await expect
      .poll(async () => {
        const box = await boxOf(editingRegion, 'Editor Pane');
        const resourceEdge = await edge();
        const gap = side === 'left' ? resourceEdge - (box.x + box.width) : box.x - resourceEdge;
        return Math.abs(gap - (side === 'left' ? Math.max(24, before + 1) : 24));
      })
      .toBeLessThan(2);
    expect(Math.abs((await edge()) - before)).toBeGreaterThan(2);
    expect(await canvasZoom(page)).toBe(zoom);
    const cleared = await viewportTransform(page);
    const divider = page.getByRole('separator', { name: 'Resize editor' });
    await divider.press(side === 'left' ? 'ArrowLeft' : 'ArrowRight');
    await settled(page);
    expect(await viewportTransform(page)).toBe(cleared);
    await closeEdit(page, 'A', false);
    await settled(page);
    expect(await viewportTransform(page)).toBe(cleared);
    await edit.click();
    await expect(editingRegion).toBeVisible();
    await settled(page);
    expect(await viewportTransform(page)).toBe(cleared);
    expect(await persistedRevision(page)).toBe(revision);
  });
}

/** The Resource each source kind below is edited on, seeded with its text. */
const EDITED = { id: uuidSchema.parse('00000000-0000-4000-8000-000000000096'), title: 'Edited' };

const EDITED_SOURCES = [
  {
    kind: 'markdown',
    label: 'Markdown',
    media: 'text/markdown',
    text: '# Resting',
    saved: '# Saved',
  },
  {
    kind: 'mermaid',
    label: 'Mermaid',
    media: 'text/vnd.mermaid',
    text: 'graph LR\nA',
    saved: 'graph LR\nB',
  },
] as const;

/**
 * While a Resource is edited its rect is the stored one, so a stored Edit
 * size is not drawn, its Title is not reflowed,
 * and no neighbour or Edge moves; Save commits the text and still moves
 * nobody (ADR 0193).
 */
for (const { kind, label, media, text, saved } of EDITED_SOURCES) {
  test(`An edit of a ${label} source moves no neighbour and draws no stored Edit size`, async ({
    page,
  }) => {
    const SIZE = { width: 300, height: 200 };
    const EDIT_SIZE = { width: 640, height: 360 };
    const url = await storeText(page, text, media);
    const seeded = await seedPositionedMap(
      page,
      'Displaced Edit Geometry',
      () => ({
        [EDITED.id]: { x: 0, y: 300, size: SIZE, editSize: EDIT_SIZE, content: { open: true } },
        [NEIGHBOUR.id]: { x: 400, y: 300 },
      }),
      [{ id: EDITED.id, document: { title: EDITED.title, kind, content: { url } } }],
      [{ from: EDITED.id, to: NEIGHBOUR.id }],
    );
    await page.goto(`/spaces/${encodeCompactUuid(seeded.snapshot.id)}`);
    await expect(selectedCanvas(page)).toContainText('Displaced Edit Geometry');
    await settled(page);
    const resource = seededNode(page, EDITED);
    const neighbour = seededNode(page, NEIGHBOUR);
    const edge = edgeNamed(page, `Edge from ${EDITED.title} to ${NEIGHBOUR.title} in Graph 1`);
    const persistence = page.getByTestId('persistence-status');
    const revision = Number((await persistence.getAttribute('data-revision')) ?? '');
    const stored = { x: 400, y: 300 };
    const anchors = () =>
      edge.locator('.react-flow__edge-path').evaluate((path) => {
        if (!(path instanceof SVGPathElement)) throw new Error('The Edge draws no path.');
        return [0, path.getTotalLength()].map((length) => {
          const { x, y } = path.getPointAtLength(length);
          return { x, y };
        });
      });
    await expect.poll(() => positionOf(neighbour)).toEqual(stored);
    const restingAnchors = await anchors();
    const heading = resource.getByRole('heading', { name: EDITED.title });
    const restingTitleBox = await boxOf(heading, 'Title on the stored rect');
    const textbox = editorPane(page, EDITED.title).getByRole('textbox', {
      name: `${label} source of ${EDITED.title}`,
    });

    await (
      await controls(resource)
    )
      .getByRole('button', { name: `Edit Resource ${EDITED.title}` })
      .click();
    await expect(textbox).toBeVisible();
    await settled(page);
    expect(await resourceRect(resource)).toEqual(SIZE);
    expect((await boxOf(heading, 'Title while the source is edited')).height).toBeCloseTo(
      restingTitleBox.height,
      0,
    );
    expect(await positionOf(neighbour)).toEqual(stored);
    expect(await anchors()).toEqual(restingAnchors);
    // The Resource's toolbar stays drawn while its source is edited.
    await expect(
      (await controls(resource)).getByRole('button', { name: `Close Resource ${EDITED.title}` }),
    ).toBeEnabled();

    await textbox.fill(saved);
    await editorPaneSave(page, EDITED.title).click();
    await expect(textbox).toHaveCount(0);
    await persistedAt(page, revision + 1);
    expect(await positionOf(neighbour)).toEqual(stored);
    expect(await anchors()).toEqual(restingAnchors);
    expect((await storedPositions(page, seeded.snapshot.id))?.[EDITED.id]).toMatchObject({
      size: SIZE,
      editSize: EDIT_SIZE,
    });
  });
}

/**
 * Dragging a resource writes its placement into the Map.
 *
 * The fixture opens in its declared default Map. A Resource goes where the
 * author puts it and nothing else moves.
 */

test('a dragged resource stays where it is dropped, and nothing else moves', async ({ page }) => {
  await page.goto('/');
  await selectCanvas(page, 'Collection 1');
  const a = nodeByTitle(page, 'A').first();
  await expect(a).toBeVisible();

  // Wait for the placement to resolve — before it does, the space is not yet
  // draggable and every resource sits at the origin.
  await expect(page.locator('.react-flow__edge-path').first()).toHaveAttribute('d', /./);

  await settled(page);
  const before = await allPositions(page);
  const from = await positionOf(a);
  const persistence = page.getByTestId('persistence-status');
  await expect(persistence).toHaveAttribute('data-revision', '0');

  await dragBy(page, a, 0, 260);

  await expect(persistence).toHaveAttribute('data-revision', '1');
  await expect(persistence).toHaveText('Persisted');
  await expect(selectedCanvas(page)).toContainText('Collection 1');

  const to = await positionOf(a);
  expect(to.y).toBeGreaterThan(from.y + 100);

  // Every other resource is exactly where it was. Not "roughly" — a global
  // optimiser is what this rules out, and it moves resources by pixels as readily
  // as by hundreds.
  const after = await allPositions(page);
  const draggedId = await a.getAttribute('data-id');
  for (const [id, position] of Object.entries(before)) {
    if (id === draggedId) continue;
    expect(after[id], `resource ${id} moved`).toEqual(position);
  }
});

/**
 * Moving a Resource is one gesture, and the affordances that begin the others
 * are no part of it.
 *
 * The Resource is Opened first so all of them are on it at once — its toolbar,
 * the four Edge anchors and the one resize control — and each is observed at
 * rest before the drag, so the withdrawal below is evidence of the gesture
 * rather than of a Resource that was never offering anything. Mid-drag the
 * pointer is on the Resource and React Flow has Selected it, which is every
 * condition the toolbar (ADR 0102) and either hover reveal reads.
 */
test(
  'a Resource being moved draws neither its toolbar, its Edge handles nor its resize control, and offers them again on release',
  { tag: '@parity:dragged-resource-returns-its-chrome-to-rest' },
  async ({ page }) => {
    await page.goto('/');
    await selectCanvas(page, 'Collection 1');
    const resource = nodeByTitle(page, 'A').first();
    await expect(resource).toBeVisible();
    await openResourcePersisted(resource, 'A');
    // A Resource's rect is drawn through a transition, so it may still be moving
    // for a moment: a drag started inside it would be measuring the animation.
    await resource.evaluate(async (element) => {
      await Promise.all(element.getAnimations().map((animation) => animation.finished));
    });

    const inner = resource.locator('.rf-resource-node__inner');
    const toolbar = await resourceToolbar(page, resource);
    const handle = authoringHandle(resource, 'source', 'right');
    const control = resource.locator('.react-flow__resize-control.handle.bottom.right');

    // Opening Selected it, so its toolbar is drawn; hovering reveals the rest.
    await expect(toolbar).toBeVisible();
    await resource.hover();
    await expect(handle).toHaveCSS('opacity', '1');
    await expect(control).toHaveCSS('opacity', '1');

    await dragBy(page, resource, 160, 120, async () => {
      await expect(inner).toHaveAttribute('data-dragging', 'true');
      await expect(resource).toHaveClass(/\bselected\b/);
      // Unmounted rather than hidden: `NodeToolbar` draws nothing while the
      // Resource is dragged, though it is the one selected (ADR 0102).
      await expect(toolbar).toHaveCount(0);
      await expect(handle).toHaveCSS('opacity', '0');
      await expect(control).toHaveCSS('opacity', '0');
      // The anchors are not the toolbar's case — they stay mounted and
      // measurable, because React Flow measures a handle to place an Edge on it
      // and a `display: none` one reports 0x0 (ADR 0087).
      await expect(resource.locator('.rf-resource-node__authoring-handle')).toHaveCount(8);
      const anchor = await boxOf(handle, "the dragged Resource's right source anchor");
      expect(anchor.width).toBeGreaterThan(0);
      expect(anchor.height).toBeGreaterThan(0);
    });

    // Released under the same pointer that carried it: still the one selected, so
    // its toolbar is drawn again, and hover is true again, so is everything hover
    // reveals.
    await expect(inner).toHaveAttribute('data-dragging', 'false');
    await expect(toolbar).toBeVisible();
    await expect(handle).toHaveCSS('opacity', '1');
    await expect(control).toHaveCSS('opacity', '1');
  },
);

/* -------------------------------------------------------------------------- */
/* Displacement is applied by the Edit that causes it (ADR 0084)               */
/* -------------------------------------------------------------------------- */

/**
 * A resized Resource's size, and the room it holds beyond the Closed Size.
 *
 * Arithmetic over the domain's Closed Size rather than the number it currently
 * is, so a change to it moves these tests with it.
 */
const RESIZED = { width: 560, height: 420 } as const;
const RESIZED_GROWTH = {
  width: RESIZED.width - COLLAPSED_RESOURCE_SIZE.width,
  height: RESIZED.height - COLLAPSED_RESOURCE_SIZE.height,
} as const;

/**
 * The fixture Resources the three geometries below place, by id and by title.
 *
 * Placed by id and read back by id, so none of this depends on the order
 * `snapshot.resources` happens to arrive in; the titles are the fixture's own, and
 * are what a Resource's own controls are named for.
 */
const SUBJECT = { id: uuidSchema.parse('00000000-0000-4000-8000-000000000002'), title: 'A' };
const NEIGHBOUR = { id: uuidSchema.parse('00000000-0000-4000-8000-000000000003'), title: 'B' };
const BEHIND = { id: uuidSchema.parse('00000000-0000-4000-8000-000000000005'), title: 'C' };

/**
 * Open the Space in a Map whose geometry the test states.
 *
 * The tracked fixture's Map is a hand-set grid in the space file, so a test written against it would
 * be reverse-engineering coordinates it never chose — and every claim below is
 * about a distance between two Resources. Seeding goes through the same HTTP
 * boundary the browser uses, so the Map the app opens is the one written
 * here.
 */
async function seedGeometry(
  page: Page,
  title: string,
  positions: Record<string, ResourcePlacement>,
): Promise<void> {
  const seeded = await seedPositionedMap(page, title, () => positions);
  await page.goto(`/spaces/${encodeCompactUuid(seeded.snapshot.id)}`);
  await expect(selectedCanvas(page)).toContainText(title);
  await settled(page);
}

/** The node React Flow drew for one seeded Resource. */
const seededNode = (page: Page, resource: { readonly id: string }): Locator =>
  page.locator(`.react-flow__node[data-id="${resource.id}"]`);

/** The positions a seeded Space's first Map stores, read back from the server. */
async function storedPositions(
  page: Page,
  spaceId: string,
): Promise<Record<string, z.infer<typeof resourcePlacementSchema>> | undefined> {
  const response = await page.request.get(`/api/spaces/${spaceId}`);
  expect(response.ok()).toBe(true);
  const loaded = z
    .object({
      snapshot: z.object({
        document: z.object({
          maps: z.array(z.object({ positions: z.record(resourcePlacementSchema) })),
        }),
      }),
    })
    .parse(await response.json());
  return loaded.snapshot.document.maps[0]?.positions;
}

/**
 * One seeded Resource's position out of a frame `allPositions` read.
 *
 * Required rather than optional: a Resource that is not on the canvas is a broken
 * seed, and saying so here beats an assertion against `undefined` several lines
 * later.
 */
function at(
  positions: Record<string, { x: number; y: number }>,
  resource: { readonly id: string; readonly title: string },
): { x: number; y: number } {
  const position = positions[resource.id];
  if (position === undefined) throw new Error(`Resource ${resource.title} is not on the canvas.`);
  return position;
}

/**
 * An Open Resource's size does not decide where its neighbours are drawn
 * (ADR 0084): dragging it across a neighbour moves nothing but itself.
 *
 * The neighbour is before the subject on both axes, so opening the subject
 * displaces nothing and what follows is about the drag alone. The rule is
 * per-axis, so the geometry only has to cross one: the Resources are a hundred and
 * twenty apart on `x` and far enough apart on `y` never to overlap, and a short
 * drag leftwards carries the subject across the neighbour's `x` and nothing
 * else. A neighbour moved at that crossing and moved back on the return would
 * be invisible in both resting frames. `whileDragging` is what makes the
 * mid-gesture frame visible at all, and the delta is chosen so the halfway move
 * is already past the crossing.
 */
test('dragging an Open Resource across a neighbour moves nothing but the dragged Resource', async ({
  page,
}) => {
  // Apart on `y` by more than a Resource's height, so the two never overlap and
  // the drag below crosses `x` alone.
  await seedGeometry(page, 'Drag Geometry', {
    [SUBJECT.id]: { x: 120, y: 400 },
    [NEIGHBOUR.id]: { x: 0, y: 0 },
  });
  const subject = seededNode(page, SUBJECT);

  await openResource(subject, SUBJECT.title);
  await expect(
    (await controls(subject)).getByRole('button', { name: `Close Resource ${SUBJECT.title}` }),
  ).toBeVisible();
  await settled(page);

  // The resting frame, read before any pointer goes down. Everything below is
  // measured against it, including whether the drag started at all.
  const resting = await allPositions(page);
  expect(at(resting, SUBJECT)).toEqual({ x: 120, y: 400 });
  expect(at(resting, NEIGHBOUR)).toEqual({ x: 0, y: 0 });

  const neighbourStill = async (): Promise<void> => {
    const midGesture = await allPositions(page);
    expect(at(midGesture, NEIGHBOUR), 'the neighbour moved mid-drag').toEqual(
      at(resting, NEIGHBOUR),
    );
  };

  // 280 puts the halfway move at x = -20, already past the neighbour's origin.
  await dragBy(page, subject, -280, 0, neighbourStill);
  await expect(page.getByTestId('persistence-status')).toHaveText('Persisted');

  const crossed = await allPositions(page);
  expect(at(crossed, SUBJECT).x, 'the drag never started').toBeCloseTo(
    at(resting, SUBJECT).x - 280,
    -1,
  );
  expect(at(crossed, SUBJECT).y).toBeCloseTo(at(resting, SUBJECT).y, -1);
  expect(at(crossed, NEIGHBOUR), 'the neighbour moved at release').toEqual(at(resting, NEIGHBOUR));

  // And back. The return crosses the same origin the other way, so a rule that
  // fired on the way out fires again here.
  await dragBy(page, subject, 280, 0, neighbourStill);

  const returned = await allPositions(page);
  expect(at(returned, SUBJECT).x).toBeCloseTo(at(resting, SUBJECT).x, -1);
  expect(at(returned, NEIGHBOUR), 'the neighbour moved on the return').toEqual(
    at(resting, NEIGHBOUR),
  );
});

/**
 * A drop inside a resized Resource's rect settles exactly where the author
 * released it, because a canvas coordinate is an authored one (ADR 0084).
 *
 * This drops half the resized Resource's growth past its origin on both axes.
 */
test('a closed Resource released inside a resized Open Resource lands at the drop point', async ({
  page,
}) => {
  await seedGeometry(page, 'Drop Geometry', {
    [SUBJECT.id]: { x: 150, y: 150, size: RESIZED },
    [NEIGHBOUR.id]: { x: 0, y: 0 },
  });
  const subject = seededNode(page, SUBJECT);
  const mover = seededNode(page, NEIGHBOUR);

  await openResource(subject, SUBJECT.title);
  await expect(
    (await controls(subject)).getByRole('button', { name: `Close Resource ${SUBJECT.title}` }),
  ).toBeVisible();
  await settled(page);

  // The resting frame, before the pointer goes down.
  const resting = await allPositions(page);
  const open = at(resting, SUBJECT);
  const from = at(resting, NEIGHBOUR);
  expect(open).toEqual({ x: 150, y: 150 });
  expect(from).toEqual({ x: 0, y: 0 });

  // Inside the Open Resource's drawn box: half its growth beyond its origin on
  // each axis.
  const dropAt = { x: open.x + RESIZED_GROWTH.width / 2, y: open.y + RESIZED_GROWTH.height / 2 };
  const openBox = await boxOf(subject, 'the Open Resource');
  await dragBy(page, mover, dropAt.x - from.x, dropAt.y - from.y);
  await expect(page.getByTestId('persistence-status')).toHaveText('Persisted');

  // Drawn inside the Open Resource, which is the premise the flow-space assertions
  // below rest on.
  const moverBox = await boxOf(mover, 'the dropped Resource');
  expect(moverBox.x).toBeGreaterThan(openBox.x);
  expect(moverBox.y).toBeGreaterThan(openBox.y);
  expect(moverBox.x).toBeLessThan(openBox.x + openBox.width);
  expect(moverBox.y).toBeLessThan(openBox.y + openBox.height);

  const landed = await allPositions(page);
  expect(at(landed, NEIGHBOUR).x - from.x, 'the drag never started').toBeGreaterThan(
    RESIZED_GROWTH.width / 4,
  );
  // Where it was released, not the Open Resource's origin.
  expect(at(landed, NEIGHBOUR).x).toBeCloseTo(dropAt.x, -1);
  expect(at(landed, NEIGHBOUR).y).toBeCloseTo(dropAt.y, -1);
  expect(at(landed, SUBJECT), 'the Open Resource moved').toEqual(open);
});

/**
 * Open and Close change what a Resource draws and no rect, so they move
 * nobody and keep the Resource's size; a Resize is what displaces, once, and
 * dragging never displaces again (ADR 0084).
 *
 * The neighbour is clear of the subject on both axes, so a Resize moves it by
 * the width change alone — its one room axis is `x` (ADR 0093) — and the
 * Resource behind the subject on both axes does not move at all.
 */
test('Open and Close move nobody and keep the size, a Resize displaces once, and dragging never does', async ({
  page,
}) => {
  await seedGeometry(page, 'Open Geometry', {
    [SUBJECT.id]: { x: 0, y: 0, size: RESIZED },
    [NEIGHBOUR.id]: { x: 600, y: 450 },
    [BEHIND.id]: { x: -400, y: -300 },
  });
  const subject = seededNode(page, SUBJECT);
  const rect = async () =>
    subject.evaluate((element) => ({
      width: Number.parseFloat(getComputedStyle(element).width),
      height: Number.parseFloat(getComputedStyle(element).height),
    }));
  const closed = await allPositions(page);
  expect(await rect()).toEqual(RESIZED);

  await openResource(subject, SUBJECT.title);
  await expect(
    (await controls(subject)).getByRole('button', { name: `Close Resource ${SUBJECT.title}` }),
  ).toBeVisible();
  await settled(page);
  expect(await allPositions(page), 'Opening moved a Resource').toEqual(closed);
  expect(await rect(), 'Opening changed the size').toEqual(RESIZED);

  // Resize through the real control: the neighbour takes the width change.
  const persistence = page.getByTestId('persistence-status');
  await expect(persistence).toHaveText('Persisted');
  const zoom = Number(/scale\(([\d.]+)\)/.exec(await viewportTransform(page))?.[1] ?? 1);
  await subject.hover();
  const control = subject.locator('.react-flow__resize-control.handle.bottom.right');
  const box = await boxOf(control, 'the subject resize control');
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + 100 * zoom, box.y + box.height / 2 + 60 * zoom, {
    steps: 6,
  });
  await page.mouse.up();
  await expect(persistence).toHaveText('Persisted');
  await subject.evaluate(async (element) => {
    await Promise.all(element.getAnimations().map((animation) => animation.finished));
  });
  const grown = await rect();
  expect(grown.width).toBeGreaterThan(RESIZED.width);
  expect(grown.height).toBeGreaterThan(RESIZED.height);
  await settled(page);

  const resized = await allPositions(page);
  expect(at(resized, SUBJECT), 'the resizing Resource moved').toEqual(at(closed, SUBJECT));
  expect(at(resized, NEIGHBOUR).x).toBeCloseTo(
    at(closed, NEIGHBOUR).x + grown.width - RESIZED.width,
    0,
  );
  expect(at(resized, NEIGHBOUR).y).toBe(at(closed, NEIGHBOUR).y);
  // Strictly before the subject on both axes, so it takes no room at all.
  expect(at(resized, BEHIND)).toEqual(at(closed, BEHIND));

  // Close moves nobody and keeps the size.
  await (
    await controls(subject)
  )
    .getByRole('button', { name: `Close Resource ${SUBJECT.title}` })
    .click();
  await expect(subject.locator('.canvas-resource__plugin [data-open="false"]')).toHaveCount(1);
  await settled(page);
  expect(await allPositions(page), 'Closing moved a Resource').toEqual(resized);
  expect(await rect(), 'Closing changed the size').toEqual(grown);

  const roomKept = async (): Promise<void> => {
    const midGesture = await allPositions(page);
    expect(at(midGesture, NEIGHBOUR), 'the neighbour moved mid-drag').toEqual(
      at(resized, NEIGHBOUR),
    );
    expect(at(midGesture, BEHIND), 'the Resource behind moved mid-drag').toEqual(
      at(resized, BEHIND),
    );
  };

  // Past the neighbour's origin on both axes: a drag displaces nobody.
  await dragBy(page, subject, 700, 520, roomKept);

  const dragged = await allPositions(page);
  expect(at(dragged, SUBJECT).x, 'the drag never started').toBeCloseTo(
    at(resized, SUBJECT).x + 700,
    -1,
  );
  expect(at(dragged, NEIGHBOUR), 'the neighbour moved at release').toEqual(at(resized, NEIGHBOUR));
  expect(at(dragged, BEHIND), 'the Resource behind moved at release').toEqual(at(resized, BEHIND));
});

test(
  'selecting Maps is navigation and does not persist',
  { tag: '@parity:command-dock-marks-one-current-map' },
  async ({ page }) => {
    await page.goto('/');
    const a = nodeByTitle(page, 'A').first();
    await expect(a).toBeVisible();
    await settled(page);
    const persistence = page.getByTestId('persistence-status');
    await expect(persistence).toHaveAttribute('data-revision', '0');

    // One list over the authored Maps with exactly one checked item, and the
    // cluster outside it naming the same one (ADR 0082, ADR 0079).
    const choices = await mapChoices(page);
    await expect(choices).toHaveCount(3);
    await expect(choices.and(page.locator('[aria-checked="true"]'))).toHaveCount(1);
    await expect(choices.and(page.locator('[aria-checked="true"]'))).toHaveText('Collection 1');
    await page.keyboard.press('Escape');
    await expect(selectedCanvas(page)).toContainText('Collection 1');
    await expect(activeGraph(page)).toContainText('Long');

    await selectCanvas(page, 'Collection 2');
    const afterSwitch = await mapChoices(page);
    await expect(afterSwitch.and(page.locator('[aria-checked="true"]'))).toHaveText('Collection 2');
    await page.keyboard.press('Escape');
    await expect(persistence).toHaveAttribute('data-revision', '0');

    await selectCanvas(page, 'Collection 1');
    const afterReturn = await mapChoices(page);
    await expect(afterReturn.and(page.locator('[aria-checked="true"]'))).toHaveText('Collection 1');
    await page.keyboard.press('Escape');
    await expect(persistence).toHaveAttribute('data-revision', '0');
  },
);

test(
  'New Map creates an empty selected Map and persists it through reload',
  { tag: '@parity:command-dock-adds-an-empty-map' },
  async ({ page }) => {
    await page.goto('/');
    await expect(nodeByTitle(page, 'A').first()).toBeVisible();
    await settled(page);
    const persistence = page.getByTestId('persistence-status');
    await expect(persistence).toHaveAttribute('data-revision', '0');

    // In the Map menu, beside the list it adds to: the Dock finds room by
    // disclosure (ADR 0082). The command creates and selects an *empty* Map
    // in one Edit (ADR 0079, ADR 0080).
    await newMap(page);

    // The command opens nothing and continues in the new Map's name, so there
    // is no dialog to dismiss here.
    await settleNewMapName(page, 'Map 1');
    await expect(selectedCanvas(page)).toContainText('Map 1');
    await expect(persistence).toHaveAttribute('data-revision', '1');
    expect(await allPositions(page)).toEqual({});

    await page.reload();
    await expect(selectedCanvas(page)).toContainText('Map 1');
    expect(await allPositions(page)).toEqual({});

    // Rename is a command in the Map list: the name discloses, and the
    // editor is the same in-place draft it was.
    await beginRename(page, selectedCanvas(page));
    const title = page.getByRole('textbox', { name: 'Map name' });
    await title.fill('Workshop');
    await title.press('Enter');
    await expect(selectedCanvas(page)).toContainText('Workshop');
    await expect(persistence).toHaveAttribute('data-revision', '2');

    await page.reload();
    await expect(selectedCanvas(page)).toContainText('Workshop');
    const menu = await mapMenu(page);
    await menu.getByRole('menuitem', { name: 'Delete Workshop' }).click();
    await confirmDeletion(page, 'Delete “Workshop” from this Space?');
    await expect(selectedCanvas(page)).toContainText('Collection 1');
    await expect(nodeByTitle(page, 'A').first()).toBeVisible();
    await expect(persistence).toHaveAttribute('data-revision', '3');

    await page.reload();
    await expect(selectedCanvas(page)).toContainText('Collection 1');
    await expect(nodeByTitle(page, 'A').first()).toBeVisible();
  },
);

test(
  'resizing an open Resource persists its authored rect through reload',
  {
    tag: '@parity:canvas-resource-fills-authored-node-rect',
  },
  async ({ page }) => {
    await page.goto('/');
    await selectCanvas(page, 'Collection 1');
    const resource = nodeByTitle(page, 'A').first();
    await expect(resource).toBeVisible();
    await openResource(resource, 'A');
    await expectResourceFillsNode(resource);
    await resource.click({ position: { x: 8, y: 8 } });

    const size = async () =>
      resource.evaluate((element) => ({
        width: Number.parseFloat(getComputedStyle(element).width),
        height: Number.parseFloat(getComputedStyle(element).height),
      }));
    const beforeSize = await size();
    const beforePosition = await positionOf(resource);
    const handle = resource.locator('.react-flow__resize-control.handle.bottom.right');
    await expect(handle).toBeVisible();
    const box = await boxOf(handle, 'the bottom-right Resource resize handle');

    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width / 2 + 120, box.y + box.height / 2 + 80, { steps: 6 });
    await expectResourceFillsNode(resource);
    await page.mouse.up();

    await expect(page.getByTestId('persistence-status')).toHaveText('Persisted');
    await resource.evaluate(async (element) => {
      await Promise.all(element.getAnimations().map((animation) => animation.finished));
    });
    await expectResourceFillsNode(resource);
    const resized = await size();
    expect(resized.width).toBeGreaterThan(beforeSize.width);
    expect(resized.height).toBeGreaterThan(beforeSize.height);
    expect(await positionOf(resource)).toEqual(beforePosition);

    await page.reload();
    await selectCanvas(page, 'Collection 1');
    const persisted = nodeByTitle(page, 'A').first();
    await expect(
      (await controls(persisted)).getByRole('button', { name: 'Close Resource A' }),
    ).toBeVisible();
    const persistedSize = await persisted.evaluate((element) => ({
      width: Number.parseFloat(getComputedStyle(element).width),
      height: Number.parseFloat(getComputedStyle(element).height),
    }));
    await expectResourceFillsNode(persisted);
    expect(persistedSize).toEqual(resized);
    await (
      await controls(persisted)
    )
      .getByRole('button', { name: 'Close Resource A', exact: true })
      .click();
    // Closing changes what is drawn, never the size.
    await expect(persisted.locator('.canvas-resource__plugin [data-open="false"]')).toHaveCount(1);
    await expect(persisted).toHaveCSS('width', `${resized.width}px`);
    await expectResourceFillsNode(persisted);
    await (
      await controls(persisted)
    )
      .getByRole('button', { name: 'Edit Resource A', exact: true })
      .click();
    await expect(page.getByRole('textbox', { name: 'Markdown source of A' })).toBeVisible();
    await persisted.evaluate(async (element) => {
      await Promise.all(element.getAnimations().map((animation) => animation.finished));
    });
    await expectResourceFillsNode(persisted);
    // The editor keeps the Resource's top-left.
    expect(await positionOf(persisted)).toEqual(beforePosition);
  },
);

test(
  'a selected Open Resource offers one resize control, and an unselected one offers none',
  { tag: '@parity:selected-resource-offers-one-resize-control' },
  async ({ page }) => {
    await page.goto('/');
    await selectCanvas(page, 'Collection 1');
    const resource = nodeByTitle(page, 'A').first();
    const closed = nodeByTitle(page, 'B').first();
    await expect(resource).toBeVisible();
    const openedRevision = await openResourcePersisted(resource, 'A');
    const persistence = page.getByTestId('persistence-status');
    const beforePosition = await positionOf(resource);
    // A Resource's rect is drawn through a CSS transition, so it may still be
    // moving for a moment after the Edit persists. Settling it first is what
    // makes the mid-gesture growth below evidence of the drag rather than of
    // an animation that had not finished.
    await resource.evaluate(async (element) => {
      await Promise.all(element.getAnimations().map((animation) => animation.finished));
    });
    const beforeSize = await resource.evaluate((element) => ({
      width: Number.parseFloat(getComputedStyle(element).width),
      height: Number.parseFloat(getComputedStyle(element).height),
    }));
    const neighbour = nodeByTitle(page, 'B').first();
    const beforeNeighbourPosition = await positionOf(neighbour);
    const edgePath = page.locator('.react-flow__edge-path').first();
    const beforeEdgePath = await edgePath.getAttribute('d');

    // An unselected Resource offers no control, Open or Closed. Selecting an
    // Edge leaves every Resource unselected.
    await selectAnEdge(page);
    await expect(page.locator('.react-flow__edge.selected')).toHaveCount(1);
    await expect(page.locator('.react-flow__node.selected')).toHaveCount(0);
    await expect(closed.locator('.react-flow__resize-control')).toHaveCount(0);
    await expect(resource.locator('.react-flow__resize-control')).toHaveCount(0);

    // Selected, the Open Resource offers exactly one, at its bottom-right
    // corner, and it stays revealed with the pointer away.
    await selectResource(resource);
    await expect(page.locator('.react-flow__edge.selected')).toHaveCount(0);
    const control = resource.locator('.react-flow__resize-control.handle.bottom.right');
    await expect(resource.locator('.react-flow__resize-control')).toHaveCount(1);
    await page.mouse.move(0, 0);
    await expect(control).toHaveCSS('opacity', '1');

    const box = await boxOf(control, "Resource A's resize control");
    // A hit target a hand can find. React Flow's own two-class `.handle` rule
    // declares a 5px box and outranks a rule naming one class, so this is
    // asserted as a size rather than inferred from the drag below succeeding:
    // a pointer driven by test code hits 5px exactly, and a person does not.
    // Browser geometry may carry a fractional-pixel rounding remainder, but
    // the rendered hit target must stay within 0.01 CSS pixels of 48px.
    const hitTargetTolerance = 0.01;
    expect(Math.abs(box.width - 48)).toBeLessThanOrEqual(hitTargetTolerance);
    expect(Math.abs(box.height - 48)).toBeLessThanOrEqual(hitTargetTolerance);
    const markLocator = resource.locator('.rf-resource-node__resize-mark');
    await expect.poll(async () => (await markLocator.boundingBox())?.width).toBeCloseTo(20, 1);
    const mark = await markLocator.boundingBox();
    if (mark === null) throw new Error("Resource A's resize control draws no mark");
    expect(mark.height).toBeCloseTo(20, 1);
    const innerBox = await boxOf(
      resource.locator('.rf-resource-node__inner'),
      "Resource A's inner box",
    );
    expect(mark.x + mark.width).toBeGreaterThan(innerBox.x + innerBox.width);
    expect(mark.y + mark.height).toBeGreaterThan(innerBox.y + innerBox.height);
    await expect(markLocator).toHaveCSS('translate', '1px 1px');
    await expect(markLocator).toHaveCSS('background-color', 'rgb(0, 0, 0)');

    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width / 2 + 120, box.y + box.height / 2 + 80, { steps: 6 });
    // Mid-gesture, before release: the Resource is already following the pointer.
    // Beginning a resize Selects the Resource, and the selected Resource is an input to
    // the projection, so a reprojection lands mid-drag — the render adapter has
    // to hold the live rect through it or every frame redraws the Resource at the
    // size it had before the gesture and nothing moves until release. Polled
    // rather than sampled once: the last pointer move and the frame that paints
    // it are not the same tick, and a single read races that.
    await expect
      .poll(async () =>
        resource.evaluate((element) => Number.parseFloat(getComputedStyle(element).width)),
      )
      .toBeGreaterThan(beforeSize.width);
    // The neighbour does **not** move while the pointer is down (ADR 0084).
    // The draft previews the resizing Resource's own rect and nothing else, so
    // every other Resource is drawn from the authored placement until the Edit
    // lands. This read alone would also pass if the Resource were simply at rest,
    // so it is the pair with the assertion after release — where the neighbour
    // is required to have moved — that says the room is taken at the Edit and
    // not at the frame.
    await expect.poll(async () => positionOf(neighbour)).toEqual(beforeNeighbourPosition);
    // The Edge does move, and it is the resizing Resource's own growth that moves
    // it: A's handles travel with its rect, so the curve is redrawn from the
    // live draft while B stays exactly where it was authored.
    await expect.poll(async () => edgePath.getAttribute('d')).not.toBe(beforeEdgePath);
    // The gesture has Selected the Resource, and still no toolbar is drawn: a
    // resize owns the pointer while it lasts (ADR 0102).
    await expect(await resourceToolbar(page, resource)).toHaveCount(0);
    await expect(resource.locator('.rf-resource-node__authoring-handle--source').first()).toHaveCSS(
      'opacity',
      '0',
    );
    // Pointer movement owns only the canvas draft. Persistence sees nothing
    // until the gesture releases.
    await expect(persistence).toHaveAttribute('data-revision', String(openedRevision));

    await page.mouse.up();

    // The Resource stays Selected through the gesture, and Selection was never
    // a second Edit.
    await expect(resource).toHaveClass(/selected/);
    await expect(page.locator('.react-flow__edge.selected')).toHaveCount(0);
    await expect(persistence).toHaveText('Persisted');
    await expect(persistence).toHaveAttribute('data-revision', String(openedRevision + 1));

    await resource.evaluate(async (element) => {
      await Promise.all(element.getAnimations().map((animation) => animation.finished));
    });
    const afterSize = await resource.evaluate((element) => ({
      width: Number.parseFloat(getComputedStyle(element).width),
      height: Number.parseFloat(getComputedStyle(element).height),
    }));
    expect(afterSize.width).toBeGreaterThan(beforeSize.width);
    expect(afterSize.height).toBeGreaterThan(beforeSize.height);
    // The authored top-left origin is unchanged: only the box grew.
    expect(await positionOf(resource)).toEqual(beforePosition);

    // Released, and only now does the neighbour take the room: the completed
    // Resize applied the difference between the old growth and the new one and
    // wrote B's position into the Map (ADR 0084). This is the other half of
    // the mid-gesture assertion above — together they place the movement at the
    // Edit rather than at the frame.
    const afterNeighbourPosition = await positionOf(neighbour);
    expect(afterNeighbourPosition).not.toEqual(beforeNeighbourPosition);
    const afterEdgePath = await edgePath.getAttribute('d');
    const completedRevision = await persistence.getAttribute('data-revision');
    const secondBox = await boxOf(control, "Resource A's resize control after completion");
    await page.mouse.move(secondBox.x + secondBox.width / 2, secondBox.y + secondBox.height / 2);
    await page.mouse.down();
    await page.mouse.move(
      secondBox.x + secondBox.width / 2 + 90,
      secondBox.y + secondBox.height / 2 + 60,
      { steps: 4 },
    );
    await expect
      .poll(async () =>
        resource.evaluate((element) => Number.parseFloat(getComputedStyle(element).width)),
      )
      .toBeGreaterThan(afterSize.width);
    await page.evaluate(() => window.dispatchEvent(new PointerEvent('pointercancel')));
    await page.mouse.up();

    await expect
      .poll(async () =>
        resource.evaluate((element) => Number.parseFloat(getComputedStyle(element).width)),
      )
      .toBe(afterSize.width);
    await expect.poll(async () => positionOf(neighbour)).toEqual(afterNeighbourPosition);
    await expect
      .poll(async () => sameEdgeGeometry(await edgePath.getAttribute('d'), afterEdgePath))
      .toBe(true);
    await quiescent(page);
    await expect(persistence).toHaveAttribute('data-revision', completedRevision ?? '');
  },
);

/**
 * Resizing is pointer *and* touch (ADR 0066), and touch is the half that only a
 * real browser can answer.
 *
 * `NodeResizeControl` lists its resize callbacks among an effect's dependencies
 * and that effect's cleanup is `selection.on('.drag', null)`, which strips every
 * `.drag` listener the control element carries. d3-drag leaves a touch gesture's
 * `touchmove`/`touchend` on that element for the whole gesture and relocates
 * only the mouse's pair to the window at `mousedown` — so a callback rebuilt
 * mid-drag takes a touch resize down with it while a mouse resize survives by
 * accident. This node re-renders mid-drag by construction: the render adapter
 * republishes the projection on every preview frame.
 *
 * `SpaceCanvas.test.tsx` asserts the same behaviour in jsdom, where `TouchEvent` is
 * a synthetic object with none of the browser's `touch-action` or passivity
 * semantics and no compatibility `pointer*` events at all — which is precisely
 * why the release cannot be proven there. Here it is Chromium's own input
 * pipeline, so both halves are real.
 */
test.describe('resizing by touch', () => {
  test.use({ hasTouch: true });
  // Not checked in WebKit (ADR 0157): Playwright sends a touch drag only
  // through the Chrome DevTools Protocol, as `beginTouchGesture` explains.
  test.skip(
    ({ browserName }) => browserName !== 'chromium',
    'A touch drag is sent through the Chrome DevTools Protocol, which only Chromium has.',
  );

  /** A touch gesture already under way: one finger, moved and then ended. */
  interface TouchGesture {
    moveTo(x: number, y: number): Promise<void>;
    release(): Promise<void>;
    /** End the gesture the way the platform takes it away, rather than the way a hand does. */
    cancel(): Promise<void>;
  }

  /**
   * Press one finger, through CDP.
   *
   * `page.touchscreen` offers `tap()` and nothing else, and a `TouchEvent`
   * constructed inside `page.evaluate` arrives untrusted: Chromium derives no
   * `pointerdown`/`pointerup` from it, so the release — the resource `ResourceNode`'s
   * window listener answers with `finishResize` — would never happen. CDP's
   * `Input.dispatchTouchEvent` is what `touchscreen.tap()` uses underneath and
   * produces actual browser behaviour, compatibility pointer events included.
   *
   * `id` is what d3-drag tracks the gesture by. `touchEnd` carries no points:
   * the array is the fingers still down, so an empty one releases the gesture
   * and leaves Chromium to fill `changedTouches` with what it lifted.
   */
  async function beginTouchGesture(page: Page, x: number, y: number): Promise<TouchGesture> {
    const session = await page.context().newCDPSession(page);
    const point = { id: 0, radiusX: 8, radiusY: 8, force: 1 };
    await session.send('Input.dispatchTouchEvent', {
      type: 'touchStart',
      touchPoints: [{ ...point, x, y }],
    });
    return {
      async moveTo(nextX, nextY) {
        await session.send('Input.dispatchTouchEvent', {
          type: 'touchMove',
          touchPoints: [{ ...point, x: nextX, y: nextY }],
        });
      },
      async release() {
        await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
        await session.detach();
      },
      async cancel() {
        await session.send('Input.dispatchTouchEvent', { type: 'touchCancel', touchPoints: [] });
        await session.detach();
      },
    };
  }

  // No `@parity` tag: the reporter wants exactly one test per claim, and the
  // mouse tests above already carry the two this Resource's resize control owns.
  test('a touch drag commits one resize Edit on release and preserves the source draft', async ({
    page,
  }) => {
    await page.goto('/');
    await selectCanvas(page, 'Collection 1');
    const resource = nodeByTitle(page, 'A').first();
    await expect(resource).toBeVisible();
    const openedRevision = await openResourcePersisted(resource, 'A');
    await (await controls(resource)).getByRole('button', { name: 'Edit Resource A' }).click();
    const source = page.getByRole('textbox', { name: 'Markdown source of A' });
    await source.fill('Draft kept through a canvas resize');
    await expect(source).toContainText('Draft kept through a canvas resize');
    const persistence = page.getByTestId('persistence-status');
    const beforePosition = await positionOf(resource);
    // A Resource's rect is drawn through a CSS transition, so it may still be
    // moving for a moment after the Edit persists — settling it first is what
    // makes the growth below evidence of the drag.
    await resource.evaluate(async (element) => {
      await Promise.all(element.getAnimations().map((animation) => animation.finished));
    });
    const width = async () =>
      resource.evaluate((element) => Number.parseFloat(getComputedStyle(element).width));
    const size = async () =>
      resource.evaluate((element) => ({
        width: Number.parseFloat(getComputedStyle(element).width),
        height: Number.parseFloat(getComputedStyle(element).height),
      }));
    const beforeSize = await size();

    await resource.hover();
    const control = resource.locator('.react-flow__resize-control.handle.bottom.right');
    const box = await boxOf(control, "Resource A's resize control");
    const from = { x: box.x + box.width / 2, y: box.y + box.height / 2 };

    // The drag is expressed in screen pixels and the Resource's rect is in flow
    // units, so the expected rect is the one the pointer described, divided
    // through the camera. Asserting the whole delta — not merely "bigger" —
    // is what makes every frame after the first load-bearing.
    const dragX = 140;
    const dragY = 90;
    const zoom = Number(/scale\(([\d.]+)\)/.exec(await viewportTransform(page))?.[1] ?? 1);
    const expected = {
      width: beforeSize.width + dragX / zoom,
      height: beforeSize.height + dragY / zoom,
    };

    const gesture = await beginTouchGesture(page, from.x, from.y);
    // The first frame is already the regression: against inline callbacks this
    // poll never moves off the Resource's opened width, because the re-render the
    // gesture's own start schedules — `setResizeActive(true)`, before any
    // preview — lands before the browser delivers the next touch. The later
    // frames are not redundant, though: the rect asserted after release is
    // absolute rather than accumulated, so a gesture that dies part-way through
    // would still finish at whatever frame it last saw.
    await gesture.moveTo(from.x + dragX / 2, from.y + dragY / 2);
    await expect.poll(width).toBeGreaterThan(beforeSize.width);
    await gesture.moveTo(from.x + dragX * 0.8, from.y + dragY * 0.8);
    await gesture.moveTo(from.x + dragX, from.y + dragY);
    // Pointer movement owns only the canvas draft; persistence sees nothing
    // until the gesture releases.
    await expect(persistence).toHaveAttribute('data-revision', String(openedRevision));

    await gesture.release();

    // Chromium raises `pointerup` from the touch release, which is the signal
    // `ResourceNode` turns into the one completing Edit.
    await expect(persistence).toHaveText('Persisted');
    await expect(persistence).toHaveAttribute('data-revision', String(openedRevision + 1));

    await resource.evaluate(async (element) => {
      await Promise.all(element.getAnimations().map((animation) => animation.finished));
    });
    const resized = await size();
    expect(resized.width).toBeCloseTo(expected.width, 0);
    expect(resized.height).toBeCloseTo(expected.height, 0);
    // The authored top-left origin is unchanged: only the box grew.
    expect(await positionOf(resource)).toEqual(beforePosition);
    // Exactly one Edit, not one-so-far: the revision assertion above succeeds on
    // its first poll, so only elapsed time can rule out a second arriving behind
    // it — and touch is the path where a stray `pointerup`/`touchend` pair could
    // plausibly complete the same gesture twice.
    await quiescent(page);
    await expect(persistence).toHaveAttribute('data-revision', String(openedRevision + 1));

    await expect(source).toContainText('Draft kept through a canvas resize');
    await closeEdit(page, 'A', true);
    await page.reload();
    await selectCanvas(page, 'Collection 1');
    const persisted = nodeByTitle(page, 'A').first();
    await expect(
      (await controls(persisted)).getByRole('button', { name: 'Close Resource A' }),
    ).toBeVisible();
    await persisted.evaluate(async (element) => {
      await Promise.all(element.getAnimations().map((animation) => animation.finished));
    });
    expect(
      await persisted.evaluate((element) => ({
        width: Number.parseFloat(getComputedStyle(element).width),
        height: Number.parseFloat(getComputedStyle(element).height),
      })),
    ).toEqual(resized);
    expect(await positionOf(persisted)).toEqual(beforePosition);
  });

  /**
   * Cancellation, on the one signal touch actually delivers.
   *
   * d3-drag sets `touch-action: none` on the control, which takes away the
   * browser's usual reason to seize a touch gesture — but the platform can
   * still take one (a call arriving, a system gesture, the page backgrounded),
   * and CDP `touchCancel` raises a real `pointercancel` on `window` in this
   * Chromium. `pointercancel` is the *whole* of what reaches `window`
   * here: `touchstart`, `touchmove`, `touchend` and `touchcancel` never arrive,
   * because d3-drag calls `stopImmediatePropagation` on each and leaves the
   * compatibility `pointer*` pair alone. The observed sequence for a cancelled
   * gesture is `pointerdown, pointermove, pointercancel` and nothing after it.
   *
   * Nothing underneath answers that signal either. `shouldResize` always
   * returns false, so `XYResizer` never sets `resizeDetected` and its `end`
   * handler returns early every time — React Flow never calls `onResizeEnd`,
   * and d3-drag contributes nothing to ending or cancelling. `ResourceNode`'s three
   * `window` listeners are the entire lifecycle. Miss the cancellation and
   * `resizing.current` stays true with the draft still live, so the *next*
   * `pointerup` anywhere on the page finishes a gesture the author abandoned
   * and authors a rect they never released. The last assertion here is that
   * one, and nothing else in the stack would catch it.
   */
  test('a cancelled touch resize discards the draft and leaves no gesture armed for the next pointerup', async ({
    page,
  }) => {
    await page.goto('/');
    await selectCanvas(page, 'Collection 1');
    const resource = nodeByTitle(page, 'A').first();
    await expect(resource).toBeVisible();
    const openedRevision = await openResourcePersisted(resource, 'A');
    const persistence = page.getByTestId('persistence-status');
    const beforePosition = await positionOf(resource);
    // A Resource's rect is drawn through a CSS transition, so it may still be
    // moving for a moment after the Edit persists — settling it first is what
    // makes this the authored rect the cancellation has to restore.
    await resource.evaluate(async (element) => {
      await Promise.all(element.getAnimations().map((animation) => animation.finished));
    });
    const size = async () =>
      resource.evaluate((element) => ({
        width: Number.parseFloat(getComputedStyle(element).width),
        height: Number.parseFloat(getComputedStyle(element).height),
      }));
    const authored = await size();

    await resource.hover();
    const control = resource.locator('.react-flow__resize-control.handle.bottom.right');
    const box = await boxOf(control, "Resource A's resize control");
    const from = { x: box.x + box.width / 2, y: box.y + box.height / 2 };

    const gesture = await beginTouchGesture(page, from.x, from.y);
    await gesture.moveTo(from.x + 70, from.y + 45);
    await gesture.moveTo(from.x + 140, from.y + 90);
    // The draft has to be live before it can be discarded: a cancellation of a
    // gesture that never grew the Resource would restore the authored rect by
    // having never left it, and prove nothing.
    await expect.poll(async () => (await size()).width).toBeGreaterThan(authored.width);
    await expect(persistence).toHaveAttribute('data-revision', String(openedRevision));

    await gesture.cancel();

    // The draft is discarded: the Resource is the rect it was authored at, not the
    // rect the finger dragged to, and its origin never moved either.
    await expect.poll(size).toEqual(authored);
    expect(await positionOf(resource)).toEqual(beforePosition);
    await quiescent(page);
    await expect(persistence).toHaveAttribute('data-revision', String(openedRevision));

    // And the gesture is disarmed. A later, unrelated press anywhere on the
    // page raises the `pointerup` that `finish()` answers, so a cancellation
    // that only *looked* like one — draft discarded but `resizing.current` left
    // true — commits the abandoned rect here, one click after the author
    // stopped thinking about it.
    const elsewhere = await emptyCanvasPoint(page);
    await page.mouse.click(elsewhere.x, elsewhere.y);
    await quiescent(page);
    await expect(persistence).toHaveAttribute('data-revision', String(openedRevision));
    expect(await size()).toEqual(authored);
  });
});

test(
  'an active Resource resize does not animate its dimensions behind the pointer',
  { tag: '@parity:active-resource-resize-tracks-pointer-without-dimension-animation' },
  async ({ page }) => {
    await page.goto('/');
    await selectCanvas(page, 'Collection 1');
    const resource = nodeByTitle(page, 'A').first();
    await expect(resource).toBeVisible();
    // The growth the Open Edit starts is the transition to wait out before the
    // control is measured.
    await openResourcePersisted(resource, 'A');
    await resource.evaluate(async (element) => {
      await Promise.all(element.getAnimations().map((animation) => animation.finished));
    });

    const control = resource.locator('.react-flow__resize-control.handle.bottom.right');
    await resource.hover();
    const box = await boxOf(control, "Resource A's resize control");
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width / 2 + 45, box.y + box.height / 2 + 35, {
      steps: 2,
    });
    await expect(resource.locator('.rf-resource-node__inner')).toHaveAttribute(
      'data-resizing',
      'true',
    );

    const dimensionAnimationRunning = await resource.evaluate((element) =>
      element.getAnimations().some((animation) => {
        if (!(animation instanceof CSSTransition) || animation.playState !== 'running') {
          return false;
        }
        return (
          animation.transitionProperty === 'width' || animation.transitionProperty === 'height'
        );
      }),
    );
    expect(dimensionAnimationRunning).toBe(false);
    await page.mouse.up();
  },
);

test('a completed Resize animates the neighbours it displaces from the one duration token', async ({
  page,
}) => {
  await page.goto('/');
  await selectCanvas(page, 'Collection 1');
  const resource = nodeByTitle(page, 'A').first();
  await openResourcePersisted(resource, 'A');
  await page.addStyleTag({
    content: '.graph-area { --resource-placement-duration: 10s !important; }',
  });

  await resource.hover();
  const control = resource.locator('.react-flow__resize-control.handle.bottom.right');
  const box = await boxOf(control, "Resource A's resize control");
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + 160, box.y + box.height / 2 + 100, { steps: 6 });
  await page.mouse.up();

  const animatedProperties = async () =>
    page.locator('.react-flow__node').evaluateAll((nodes) =>
      nodes.map((node) => ({
        id: node.getAttribute('data-id'),
        properties: node.getAnimations().flatMap((animation) => {
          animation.pause();
          return animation.effect instanceof KeyframeEffect
            ? animation.effect.getKeyframes().flatMap((frame) => Object.keys(frame))
            : [];
        }),
      })),
    );
  const resizedId = await resource.getAttribute('data-id');
  await expect
    .poll(async () =>
      (await animatedProperties()).some(
        ({ id, properties }) => id !== resizedId && properties.includes('transform'),
      ),
    )
    .toBe(true);
});

/**
 * **It opens nothing, and the author continues in the name.**
 *
 * New Map discloses nothing — the Edit creates and selects an empty Map and
 * the caret lands in its name — so what this holds is that the canvas really
 * is empty, that the Space's existing Resources are still there to be placed on
 * it, and that the empty Map is durable. The Resources are read from the list
 * the author opens themselves.
 */
test('New Map creates an empty Map, continues in its name, and persists', async ({ page }) => {
  await page.goto('/');
  await newMap(page);

  await settleNewMapName(page, 'Map 1');
  await expect(page.locator('.react-flow__node')).toHaveCount(0);
  await expect(page.locator('.react-flow__edge')).toHaveCount(0);
  await expect(page.getByRole('dialog', { name: 'Resources' })).toHaveCount(0);
  await expect(selectedCanvas(page)).toContainText('Map 1');

  // The Space kept its Resources; only this Map is empty. Opened by hand,
  // because New Map opens nothing.
  await page.getByRole('button', { name: 'Resources' }).click();
  await expect(page.getByRole('button', { name: 'Add A to Map' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog', { name: 'Resources' })).toHaveCount(0);
  await expect(page.getByTestId('persistence-status')).toHaveAttribute('data-revision', '1');
  await expect(page.getByTestId('persistence-status')).toHaveText('Persisted');

  // `Persisted` says the commit was acknowledged, not that this Map reopens.
  // Reload against the same repository to prove the empty Map is durable.
  await page.reload();
  await expect(page.locator('.react-flow__node')).toHaveCount(0);
  await expect(selectedCanvas(page)).toContainText('Map 1');
  await expect(page.locator('.react-flow__edge')).toHaveCount(0);
});

test(
  'New Graph creates an empty active Graph and persists through reload',
  { tag: '@parity:command-dock-adds-graph' },
  async ({ page }) => {
    await page.goto('/');
    await selectCanvas(page, 'Collection 1');
    await settled(page);
    const persistence = page.getByTestId('persistence-status');
    const edgesBefore = await page.locator('.react-flow__edge').count();
    await expect(persistence).toHaveAttribute('data-revision', '0');

    await newGraph(page);
    await expect(activeGraph(page)).toContainText('Graph 1');
    await expect(page.locator('.react-flow__edge')).toHaveCount(edgesBefore);
    await expect(persistence).toHaveAttribute('data-revision', '1');

    await page.reload();
    await selectCanvas(page, 'Collection 1');
    await expect(activeGraph(page)).toContainText('Graph 1');

    await deleteActiveGraph(page);
    await expect(activeGraph(page)).toContainText('Long');

    const graph = activeGraph(page);
    await graph.focus();
    await page.keyboard.press('Enter');
    await page.getByRole('menuitem', { name: 'New Graph' }).click();
    await expect(activeGraph(page)).toContainText('Graph 1');
  },
);

test(
  'recolouring the active Graph persists the stored colour',
  { tag: '@parity:command-dock-recolors-graph' },
  async ({ page }) => {
    await page.goto('/');
    await selectCanvas(page, 'Collection 1');
    await settled(page);

    await recolorActiveGraph(page, 'Green');
    await expect(page.getByTestId('persistence-status')).toHaveAttribute('data-revision', '1');

    await page.reload();
    await selectCanvas(page, 'Collection 1');
    await openGraphColourPicker(page);
    const palette = page.getByRole('group', { name: 'Graph colour' });
    await expect(
      palette.getByRole('menuitemradio', { name: 'Green', exact: true }),
    ).toHaveAttribute('aria-checked', 'true');
  },
);

test(
  'Delete Map asks first, and Cancel or Escape keep the Map and return the caret',
  { tag: '@parity:delete-confirmation-asks-before-deleting-a-map' },
  async ({ page }) => {
    await page.goto('/');
    await selectCanvas(page, 'Collection 1');
    await settled(page);
    const question = page.getByRole('alertdialog', {
      name: 'Delete “Collection 1” from this Space?',
    });

    await (await mapMenu(page)).getByRole('menuitem', { name: 'Delete Collection 1' }).click();
    await expect(question).toBeVisible();
    await expect(question).toContainText(
      'Deletes this Map and all its Graphs. Its Resources stay in the Space.',
    );
    await question.getByRole('button', { name: 'Cancel' }).click();
    await expect(question).toHaveCount(0);
    await expect(selectedCanvas(page)).toBeFocused();

    await (await mapMenu(page)).getByRole('menuitem', { name: 'Delete Collection 1' }).click();
    await expect(question).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(question).toHaveCount(0);
    await expect(selectedCanvas(page)).toBeFocused();
    await expect(selectedCanvas(page)).toContainText('Collection 1');

    await (await mapMenu(page)).getByRole('menuitem', { name: 'Delete Collection 1' }).click();
    await confirmDeletion(page, 'Delete “Collection 1” from this Space?');
    await expect(selectedCanvas(page)).not.toContainText('Collection 1');
    await expect(page.getByTestId('persistence-status')).toHaveAttribute('data-revision', '1');
    await expect(await mapChoices(page)).not.toContainText(['Collection 1']);
  },
);

test(
  'Delete Graph asks first, and Cancel or Escape keep the Graph and return the caret',
  { tag: '@parity:delete-confirmation-asks-before-deleting-a-graph' },
  async ({ page }) => {
    await page.goto('/');
    await selectCanvas(page, 'Collection 1');
    await settled(page);
    await newGraph(page);
    await expect(activeGraph(page)).toContainText('Graph 1');
    const question = page.getByRole('alertdialog', {
      name: 'Delete “Graph 1” from “Collection 1”?',
    });

    await (await graphMenu(page)).getByRole('menuitem', { name: 'Delete Graph 1' }).click();
    await expect(question).toBeVisible();
    await expect(question).toContainText('Deletes this Graph and all its Edges.');
    await question.getByRole('button', { name: 'Cancel' }).click();
    await expect(question).toHaveCount(0);
    await expect(activeGraph(page)).toBeFocused();

    await (await graphMenu(page)).getByRole('menuitem', { name: 'Delete Graph 1' }).click();
    await expect(question).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(question).toHaveCount(0);
    await expect(activeGraph(page)).toBeFocused();
    await expect(activeGraph(page)).toContainText('Graph 1');
    await expect(page.getByTestId('persistence-status')).toHaveAttribute('data-revision', '1');
  },
);

test(
  'Delete Graph removes the active Graph and withholds the last one',
  { tag: '@parity:command-dock-deletes-graph' },
  async ({ page }) => {
    await page.goto('/');
    await selectCanvas(page, 'Collection 2');
    await settled(page);

    const lone = await graphMenu(page);
    await expect(lone.getByRole('menuitem', { name: 'Delete Echo' })).toHaveAttribute(
      'aria-disabled',
      'true',
    );
    await page.keyboard.press('Escape');

    await selectCanvas(page, 'Collection 1');
    await newGraph(page);
    await expect(activeGraph(page)).toContainText('Graph 1');
    await deleteActiveGraph(page);
    await expect(activeGraph(page)).toContainText('Long');
    await expect(page.getByTestId('persistence-status')).toHaveAttribute('data-revision', '2');
  },
);

test(
  'adding an existing Resource from the Resources list authors Map membership',
  { tag: '@parity:resources-popover-adds-existing-map-members' },
  async ({ page }) => {
    await page.goto('/');
    await selectCanvas(page, 'Collection 1');
    await settled(page);

    await page.getByRole('button', { name: 'Resources' }).click();
    const source = page.getByRole('button', { name: 'Add E to Map' });
    await expect(source).toBeVisible();
    await source.click();

    await expect(source).not.toBeVisible();
    await expect(nodeByTitle(page, 'E')).toBeVisible();
    await expect(nodeByTitle(page, 'E')).toHaveClass(/selected/);
  },
);

test(
  'the Resources list names an empty Map after every absent Resource is added',
  { tag: '@parity:resources-popover-distinguishes-an-empty-map' },
  async ({ page }) => {
    await page.goto('/');
    await selectCanvas(page, 'Collection 1');
    await settled(page);

    await page.getByRole('button', { name: 'Resources' }).click();
    // Spaces stay offered after a press — placing one authors another Space
    // Resource, it does not take the Space away — so the loop that empties the
    // list has to stop looking at that source first. The fixture already
    // holds ordinary Spaces; leaving them on would never reach the empty
    // sentence this claim is about.
    await page.getByRole('button', { name: /^Spaces in this Meta Space, \d+$/ }).click();
    const choices = page.getByRole('button', { name: /^Add .* to Map$/ });
    while ((await choices.count()) > 0) {
      const before = await choices.count();
      await choices.first().click();
      await expect(choices).toHaveCount(before - 1);
    }

    await expect(page.getByText('Every Resource is already on this Map.')).toBeVisible();
  },
);

test(
  'the Resources filter counts what each switch contributes under the current search',
  { tag: '@parity:resources-popover-counts-what-each-filter-contributes' },
  async ({ page }) => {
    await page.goto('/');
    await selectCanvas(page, 'Collection 1');
    await settled(page);

    await page.getByRole('button', { name: 'Resources' }).click();
    const markdown = page.getByRole('button', { name: /^Markdown Resources, \d+$/ });
    await expect(markdown).toBeVisible();

    // Narrowed to the one kind the count is read against, because the claim is
    // that the number agrees with the rows *under it* — and the rows are four
    // sources interleaved, this Space leaving a Reference Resource unplaced beside its
    // Markdown Resources. Turning the other three off is also the gesture that
    // proves a switch narrows the list at all.
    for (const other of [
      'Reference Resources',
      'Space Resources in this Space',
      'Spaces in this Meta Space',
    ]) {
      await page.getByRole('button', { name: new RegExp(`^${other}, \\d+$`) }).click();
    }

    const rows = page.getByRole('button', { name: /^Add .* to Map$/ });
    const before = await rows.count();
    expect(before, 'this Map leaves Markdown Resources unplaced').toBeGreaterThan(0);
    await expect(markdown).toHaveAccessibleName(`Markdown Resources, ${String(before)}`);

    // The count answers the search rather than the Space, which is the whole of
    // why it is worth drawing — a number that disagreed with the rows under it
    // would be a second claim about the same set.
    await page.getByRole('textbox', { name: 'Search resources' }).fill('zzzz');
    await expect(rows).toHaveCount(0);
    await expect(markdown).toHaveAccessibleName('Markdown Resources, 0');

    // And a switch the reader turns off goes on counting, because the number is
    // what says whether turning it back on is worth the press.
    await page.getByRole('textbox', { name: 'Search resources' }).fill('');
    await markdown.click();
    await expect(markdown).toHaveAttribute('aria-pressed', 'false');
    await expect(markdown).toHaveAccessibleName(`Markdown Resources, ${String(before)}`);
  },
);

test(
  'a Resource placed in another Map carries that Map’s capsule in the Resources list',
  { tag: '@parity:resources-popover-marks-where-else-a-resource-is-placed' },
  async ({ page }) => {
    await page.goto('/');
    await selectCanvas(page, 'Collection 1');
    await settled(page);

    await page.getByRole('button', { name: 'Resources' }).click();
    // E is outside Collection 1 and placed in Collection 2, on its one Graph.
    const row = page.getByRole('button', { name: 'Add E to Map' });
    await expect(row.locator('[data-map-id]')).toHaveCount(1);
    await expect(row.locator('[data-graph-id]')).toHaveCount(1);
    await expect(row).toHaveAccessibleDescription('Also in Collection 2: Echo');

    await row.hover();
    const tooltip = page.locator('[data-slot="tooltip-content"]');
    await expect(tooltip).toContainText('Collection 2');
    await expect(tooltip).toContainText('Echo');
  },
);

test(
  'a long Resources list scrolls independently on a narrow screen',
  { tag: '@parity:resources-popover-scrolls-a-long-list-on-a-narrow-screen' },
  async ({ page }) => {
    await page.goto('/');
    await selectCanvas(page, 'Collection 1');
    await settled(page);
    await page.setViewportSize({ width: 480, height: 360 });

    await page.getByRole('button', { name: 'Resources' }).click();
    await expect(page.getByRole('textbox', { name: 'Search resources' })).toBeVisible();
    // **The application half proves containment; the Ladle half proves the
    // scrolling.** This Space's selected Map leaves five Resources unplaced, and
    // five rows do not overflow any sane bound. What is
    // provable against the real Space is the invariant that actually bites on a
    // short screen: an anchored popover is bounded by the room it has and stays
    // inside the viewport, where a fixed height would put the last rows under
    // the edge with no way to reach them. `resources-popover.spec.ts` mounts
    // eighteen rows against the same bound and asserts it scrolls.
    const list = page.locator('.resources-popover__list');
    const box = await boxOf(list, 'the Resources list');
    const viewport = page.viewportSize();
    expect(viewport, 'the viewport was sized above').not.toBeNull();
    expect(box.y + box.height, 'the list ends inside the viewport').toBeLessThanOrEqual(
      viewport?.height ?? 0,
    );
    expect(
      await list.evaluate((element) => getComputedStyle(element).overflowY),
      'the list scrolls rather than clipping what the bound cuts off',
    ).toBe('auto');
  },
);

test(
  'the Resources list dismisses on Escape and survives working on the canvas behind it',
  { tag: '@parity:resources-popover-opens-and-dismisses-without-locking-the-canvas' },
  async ({ page }) => {
    await page.goto('/');
    await selectCanvas(page, 'Collection 1');
    await settled(page);

    const trigger = page.getByRole('button', { name: 'Resources' });
    const list = page.getByRole('dialog', { name: 'Resources' });

    await expect(list).toHaveCount(0);
    await trigger.click();
    await expect(list).toBeVisible();

    // Selecting a Resource on the canvas is the ordinary press this list has to
    // live through: it is how a Resource is dropped, and a surface that closed on
    // it could only ever add one Resource per opening. That is why the list is
    // anchored rather than drawn from the screen edge.
    await nodeByTitle(page, 'A').click();
    await expect(nodeByTitle(page, 'A')).toHaveClass(/selected/);
    await expect(list).toBeVisible();

    await page.keyboard.press('Escape');
    await expect(list).toHaveCount(0);
    await expect(trigger).toBeFocused();
  },
);

test('the open Resources list takes no width from the canvas it feeds', async ({ page }) => {
  await page.goto('/');
  await selectCanvas(page, 'Collection 1');
  await settled(page);

  const legend = page.getByTestId('graph-legend');
  const overview = page.getByRole('img', { name: 'Graph overview' });
  const canvas = page.getByTestId('selected-canvas');
  await expect(legend).toBeVisible();
  const before = await boxOf(canvas, 'the canvas');

  await page.getByRole('button', { name: 'Resources' }).click();
  const list = page.getByRole('dialog', { name: 'Resources' });
  await expect(list).toBeVisible();

  // **The obligation ADR 0082 binds.** The list must neither occlude the edge
  // being dropped onto nor narrow the canvas. An anchored popover floats: the
  // canvas is the same box open or closed, and the Graph key and the pannable
  // overview stay where they were.
  const after = await boxOf(canvas, 'the canvas');
  expect(after.width, 'the canvas keeps its width while the list is open').toBe(before.width);
  expect(after.x, 'the canvas keeps its position while the list is open').toBe(before.x);

  // And they are still the reader's to operate, not just to look at.
  await expect(legend.locator('.legend__item')).toHaveCount(3);
  await overview.click({ position: { x: 4, y: 4 } });
  await expect(list).toBeVisible();
});

test('leaving a presentation closes the Resources list rather than reopening it over the canvas', async ({
  page,
}) => {
  await page.goto('/');
  await selectCanvas(page, 'Collection 1');
  await settled(page);

  const list = page.getByRole('dialog', { name: 'Resources' });
  await page.getByRole('button', { name: 'Resources' }).click();
  await expect(list).toBeVisible();

  await presentControl(page).click();
  await expect(page.getByTestId('exit-presenting')).toBeVisible();
  await expect(list).toHaveCount(0);

  // A list that sprang back would also take focus with it — a popover moves
  // focus in on every open, however that open was caused — landing the reader
  // in the Resources instead of on the canvas they returned to. What the Dock drops
  // on the way into presenting is the *request* that opened it, so there is
  // nothing left to reopen from.
  await page.getByTestId('exit-presenting').click();
  await expect(presentControl(page)).toBeVisible();
  await expect(list).toHaveCount(0);
});

test(
  'a keyboard Add keeps the reader in the Resources list, on the filter',
  { tag: '@parity:resources-popover-keeps-the-reader-in-the-list-after-a-keyboard-add' },
  async ({ page }) => {
    await page.goto('/');
    await selectCanvas(page, 'Collection 1');
    await settled(page);

    await page.getByRole('button', { name: 'Resources' }).click();
    const source = page.getByRole('button', { name: 'Add E to Map' });
    await source.focus();
    await source.press('Enter');

    // The Resource is placed, and the reader has not been taken anywhere: an anchored
    // list is a surface you spend repeatedly, and it must not be taken away by the
    // Resource it placed.
    await expect(nodeByTitle(page, 'E')).toBeVisible();
    await expect(page.getByRole('dialog', { name: 'Resources' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Add E to Map' })).toHaveCount(0);

    // On the filter rather than on the popup Base UI would otherwise park it on:
    // the reader's next move is to name the next Resource.
    await expect(page.getByRole('textbox', { name: 'Search resources' })).toBeFocused();

    // And Escape is the way out to the canvas, returning focus to the control the
    // list hangs off rather than dropping it on the document.
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog', { name: 'Resources' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Resources' })).toBeFocused();
  },
);

/**
 * Deleting a Resource is the Resource rail's (ADR 0073), so its withdrawal is read
 * there.
 *
 * The Command Dock has no Resource
 * commands at all — that is its organising rule — so the command lives in the
 * Resource's own actions menu, and "withdrawn" means the row is absent from that
 * menu rather than a button absent from the chrome.
 */
test('Delete Resource confirms before removing the Resource from the whole Space', async ({
  page,
}) => {
  await page.goto('/');
  await selectCanvas(page, 'Collection 1');
  await settled(page);

  const resource = nodeByTitle(page, 'B');
  await resource.click();
  await (
    await resourceActions(page, 'B')
  )
    .getByRole('menuitem', { name: 'Delete from Space' })
    .click();

  // The dialog is drawn at the App root rather than in the menu that armed it:
  // the menu closes on the press and would take the question with it.
  const confirmation = page.getByRole('alertdialog', { name: 'Delete “B” from this Space?' });
  await expect(confirmation).toBeVisible();
  await confirmation.getByRole('button', { name: 'Cancel' }).click();
  await expect(resource).toBeVisible();

  await (
    await resourceActions(page, 'B')
  )
    .getByRole('menuitem', { name: 'Delete from Space' })
    .click();
  await confirmation.getByRole('button', { name: 'Delete Resource' }).click();

  await expect(nodeByTitle(page, 'B')).toHaveCount(0);
  await page.getByRole('button', { name: 'Resources' }).click();
  await expect(page.getByRole('button', { name: 'Add B to Map' })).toHaveCount(0);
  await expect(page.getByTestId('persistence-status')).toHaveAttribute('data-revision', '1');
});

test(
  'the rail’s Delete from Space names the Maps and Graphs the deletion reaches',
  { tag: '@parity:delete-confirmation-lists-what-a-resource-deletion-reaches' },
  async ({ page }) => {
    await page.goto('/');
    await selectCanvas(page, 'Collection 1');
    await settled(page);

    await nodeByTitle(page, 'B').click();
    await (
      await resourceActions(page, 'B')
    )
      .getByRole('menuitem', { name: 'Delete from Space' })
      .click();

    const confirmation = page.getByRole('alertdialog', { name: 'Delete “B” from this Space?' });
    const reach = confirmation.getByRole('list', { name: 'Maps and Graphs' });
    await expect(reach.locator(':scope > li')).toHaveCount(1);
    await expect(
      reach.getByRole('list', { name: 'Collection 1' }).getByRole('listitem'),
    ).toHaveText(['Long', 'Mid', 'Short']);
    await expect(confirmation.getByRole('button', { name: 'Delete Resource' })).toBeFocused();

    await confirmation.getByRole('button', { name: 'Cancel' }).click();
    await expect(nodeByTitle(page, 'B')).toBeVisible();
  },
);

/**
 * The menu row that armed the question closes with its menu, so the caret
 * returns to the control that disclosed it — the Resource's Actions trigger —
 * and, once the Resource and its rail are gone, to the canvas.
 */
test('the rail’s Delete from Space returns the caret to a live element', async ({ page }) => {
  await page.goto('/');
  await selectCanvas(page, 'Collection 1');
  await settled(page);

  const confirmation = page.getByRole('alertdialog', { name: 'Delete “B” from this Space?' });
  await (
    await resourceActions(page, 'B')
  )
    .getByRole('menuitem', { name: 'Delete from Space' })
    .click();
  await confirmation.getByRole('button', { name: 'Cancel' }).click();
  await expect(confirmation).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Actions for Resource B' })).toBeFocused();

  await (
    await resourceActions(page, 'B')
  )
    .getByRole('menuitem', { name: 'Delete from Space' })
    .click();
  await confirmation.getByRole('button', { name: 'Delete Resource' }).click();
  await expect(nodeByTitle(page, 'B')).toHaveCount(0);
  await expect
    .poll(() =>
      page.evaluate(() => {
        const active = document.activeElement;
        return active === null || active === document.body ? 'BODY' : active.isConnected;
      }),
    )
    .toBe(true);
});

test(
  'a Resource the Map no longer places is deleted from the Resources list',
  { tag: '@parity:resources-popover-offers-delete-from-space-on-a-resource-row' },
  async ({ page }) => {
    await page.goto('/');
    await selectCanvas(page, 'Collection 1');
    await settled(page);

    await (
      await resourceActions(page, 'B')
    )
      .getByRole('menuitem', { name: 'Remove from Map' })
      .click();
    // B ends Edges in this Map's Graphs, so the removal asks first (UI-85).
    await page
      .getByRole('alertdialog', { name: 'Remove “B” from “Collection 1”?' })
      .getByRole('button', { name: 'Remove from Map' })
      .click();
    await expect(nodeByTitle(page, 'B')).toHaveCount(0);

    await page.getByRole('button', { name: 'Resources' }).click();
    const add = page.getByRole('button', { name: 'Add B to Map' });
    const deleteControl = page.getByRole('button', { name: 'Delete B from Space' });
    // Drawn only while its row is pointed at.
    await expect(deleteControl).toHaveCSS('opacity', '0');
    await add.hover();
    await expect(deleteControl).toHaveCSS('opacity', '1');
    // At the end of its row, on the row's line, not wrapped beneath it.
    const addBox = await boxOf(add, 'the row');
    const deleteControlBox = await boxOf(deleteControl, 'the delete control');
    expect(deleteControlBox.y).toBeGreaterThanOrEqual(addBox.y - 1);
    expect(deleteControlBox.y + deleteControlBox.height).toBeLessThanOrEqual(
      addBox.y + addBox.height + 1,
    );
    expect(deleteControlBox.x).toBeGreaterThan(addBox.x + addBox.width / 2);
    expect(deleteControlBox.x + deleteControlBox.width).toBeLessThanOrEqual(
      addBox.x + addBox.width + 1,
    );

    await deleteControl.click();
    await page
      .getByRole('alertdialog', { name: 'Delete “B” from this Space?' })
      .getByRole('button', { name: 'Delete Resource' })
      .click();

    // The row goes from a list still open, not with the list: its absence alone
    // would also hold if the confirmation had dismissed the list.
    await expect(page.getByRole('alertdialog')).toHaveCount(0);
    await expect(page.getByRole('dialog', { name: 'Resources' })).toBeVisible();
    await expect(add).toHaveCount(0);
    await expect(page.getByTestId('persistence-status')).toHaveAttribute('data-revision', '2');
  },
);

test(
  'a Resources list row shows its capsules while dragged and Delete in their place while hovered',
  { tag: '@parity:resources-popover-delete-takes-the-place-of-the-capsules' },
  async ({ page }) => {
    await page.goto('/');
    await selectCanvas(page, 'Collection 2');
    await settled(page);

    // B is placed in Collection 1 and not here, so its row carries a capsule.
    await page.getByRole('button', { name: 'Resources' }).click();
    const add = page.getByRole('button', { name: 'Add B to Map' });
    const deleteControl = page.getByRole('button', { name: 'Delete B from Space' });
    const capsule = add.locator('[data-map-id]').first();
    await expect(capsule).toBeVisible();

    await add.hover();
    await expect(deleteControl).toHaveCSS('opacity', '1');
    await expect(capsule).toBeHidden();

    const pane = await boxOf(page.locator('.react-flow__pane'), 'the React Flow pane');
    await page.mouse.down();
    await page.mouse.move(pane.x + pane.width * 0.5, pane.y + pane.height * 0.8, { steps: 8 });
    await expect(deleteControl).toHaveCSS('opacity', '0');
    await expect(capsule).toBeVisible();
    await page.mouse.up();

    // The drop placed B, and the list it came from draws Delete again.
    await expect(nodeByTitle(page, 'B')).toBeVisible();
    await expect(add).toHaveCount(0);
    const next = page.getByRole('button', { name: /^Add .* to Map$/ }).first();
    await next.hover();
    await expect(page.getByRole('button', { name: /^Delete .* from Space$/ }).first()).toHaveCSS(
      'opacity',
      '1',
    );
  },
);

test(
  'a Resource name longer than its Resources list row is cut short before its capsule',
  { tag: '@parity:resources-popover-cuts-a-long-name-short' },
  async ({ page }) => {
    const long = 'B, renamed to run far past the width the Resources list can give it';
    await page.goto('/');
    await selectCanvas(page, 'Collection 1');
    await settled(page);
    const resource = nodeByTitle(page, 'B').first();
    await resourceControls(page, resource);
    await resource.getByRole('button', { name: 'Edit Title B' }).click();
    const title = page.getByRole('textbox', { name: 'Resource title' });
    await title.fill(long);
    await title.press('Enter');
    await expect(nodeByTitle(page, long).first()).toBeVisible();

    // Not placed in Collection 2, so its row there carries Collection 1's capsule.
    await selectCanvas(page, 'Collection 2');
    await settled(page);
    await page.getByRole('button', { name: 'Resources' }).click();
    const add = page.getByRole('button', { name: `Add ${long} to Map` });
    const addBox = await boxOf(add, 'the row');
    const nameBox = await boxOf(add.getByText(long, { exact: true }), 'the name');
    const capsuleBox = await boxOf(add.locator('[data-map-id]'), 'the capsule');
    expect(nameBox.x + nameBox.width).toBeLessThanOrEqual(capsuleBox.x);
    expect(nameBox.x + nameBox.width).toBeLessThanOrEqual(addBox.x + addBox.width);
  },
);

test('Delete Resource is withdrawn while presenting', async ({ page }) => {
  await page.goto('/');
  await selectCanvas(page, 'Collection 1');
  await settled(page);

  await expect(
    (await resourceActions(page, 'B')).getByRole('menuitem', { name: 'Delete from Space' }),
  ).toBeVisible();
  await page.keyboard.press('Escape');

  await presentControl(page).click();
  await expect(page.getByTestId('exit-presenting')).toBeVisible();

  // The toolbar itself is withdrawn while presenting, so there is no menu to
  // open: the audience is looking at the Space, not at the tools. Asserted
  // without selecting the Resource again, because the camera has closed in on
  // the presented one and `B` is off frame — which is the same reason the
  // toolbar would be unreachable even if it were drawn.
  await expect(page.getByRole('button', { name: 'Actions for Resource B' })).toHaveCount(0);
});

test('an Open Resource is deleted like any other, and does not withdraw Delete from its neighbours', async ({
  page,
}) => {
  await page.goto('/');
  await selectCanvas(page, 'Collection 1');
  await settled(page);

  await selectResource(nodeByTitle(page, 'B').first());
  await page.getByRole('button', { name: 'Open Resource B' }).click();
  await expect(page.getByRole('button', { name: 'Close Resource B' })).toBeVisible();

  await expect(
    (await resourceActions(page, 'A')).getByRole('menuitem', { name: 'Delete from Space' }),
  ).toBeVisible();
  await page.keyboard.press('Escape');

  await (
    await resourceActions(page, 'B')
  )
    .getByRole('menuitem', { name: 'Delete from Space' })
    .click();
  await page
    .getByRole('alertdialog', { name: 'Delete “B” from this Space?' })
    .getByRole('button', { name: 'Delete Resource' })
    .click();

  await expect(nodeByTitle(page, 'B')).toHaveCount(0);
  await expect(page.getByTestId('persistence-status')).toHaveAttribute('data-revision', '2');
});

test('dragging from the Resources list uses transformed canvas coordinates then ordinary Resource dragging', async ({
  page,
}) => {
  await page.goto('/');
  await selectCanvas(page, 'Collection 1');
  await settled(page);
  await page.getByRole('button', { name: 'Zoom in' }).click();
  await settled(page);

  await page.getByRole('button', { name: 'Resources' }).click();
  const source = page.getByRole('button', { name: 'Add E to Map' });
  const pane = page.locator('.react-flow__pane');
  const paneBox = await boxOf(pane, 'the React Flow pane');
  const targetPosition = { x: paneBox.width * 0.5, y: paneBox.height * 0.8 };
  const dropPoint = { x: paneBox.x + targetPosition.x, y: paneBox.y + targetPosition.y };
  await source.dragTo(pane, { targetPosition });

  const added = nodeByTitle(page, 'E');
  await expect(added).toBeVisible();
  // Zoomed in, so a screen pixel is a fraction of a flow unit — sub-pixel
  // rounding through that scale is expected, not evidence of a wrong drop.
  const addedBox = await boxOf(added, 'the added Resource');
  expect(addedBox.x + addedBox.width / 2).toBeCloseTo(dropPoint.x, -1);
  expect(addedBox.y + addedBox.height / 2).toBeCloseTo(dropPoint.y, -1);

  const dropped = await positionOf(added);
  await dragBy(page, added, 48, 32);
  await expect
    .poll(async () => {
      const moved = await positionOf(added);
      return moved.x > dropped.x + 30 && moved.y > dropped.y + 20;
    })
    .toBe(true);
});

test(
  'the Resources toggle is withdrawn while presenting, matching the list it controls',
  {
    tag: '@parity:resources-popover-withdraws-while-authoring-is-unavailable',
  },
  async ({ page }) => {
    await page.goto('/');
    await selectCanvas(page, 'Collection 1');
    await settled(page);

    const toggle = dock(page).getByRole('button', { name: 'Resources' });
    await expect(toggle).not.toHaveAttribute('aria-disabled', 'true');

    await presentControl(page).click();
    await expect(page.getByTestId('exit-presenting')).toBeVisible();

    // **Withdrawn by the surface being hidden, not by the toggle greying out.**
    // Presenting hides the Dock's commands (ADR 0082) — it does not remove the
    // Dock, which stays mounted at `data-presenting='true'` so the persistence
    // report keeps its slot (`command-dock.css`). `visibility: hidden`
    // takes the toolbar out of the accessibility tree, so `toggle` is scoped
    // inside a locator matching nothing and its `toHaveCount(0)` would be
    // satisfied by a Dock that had never rendered at all. The trigger is
    // therefore addressed through the frame, which is still there, and the
    // list it controls is closed rather than left hidden behind a still-true
    // `open`.
    const surface = page.locator('.command-dock__surface');
    await expect(surface).toBeAttached();
    await expect(surface).toBeHidden();
    await expect(
      page.getByTestId('command-dock').locator('.command-dock__resources-trigger'),
    ).toHaveCount(1);
    await expect(toggle).toHaveCount(0);
    await expect(page.getByRole('dialog', { name: 'Resources' })).toHaveCount(0);
  },
);

test('editing an existing Map updates it instead of creating another one', async ({ page }) => {
  await page.goto('/');
  await selectCanvas(page, 'Collection 1');
  const a = nodeByTitle(page, 'A').first();
  await expect(a).toBeVisible();
  await settled(page);

  await dragBy(page, a, 0, 220);
  await expect(page.getByTestId('persistence-status')).toHaveAttribute('data-revision', '1');
  await expect(selectedCanvas(page)).toContainText('Collection 1');

  await selectCanvas(page, 'Collection 2');
  await expect(page.getByTestId('persistence-status')).toHaveAttribute('data-revision', '1');
  await selectCanvas(page, 'Collection 1');
  await expect(page.getByTestId('persistence-status')).toHaveAttribute('data-revision', '1');
  await settled(page);

  await dragBy(page, a, 0, 160);
  await expect(page.getByTestId('persistence-status')).toHaveAttribute('data-revision', '2');
  await expect(selectedCanvas(page)).toContainText('Collection 1');
});

test(
  'Space, Map and Graph names edit from the Dock and survive reload',
  { tag: '@parity:command-dock-edits-identity-names' },
  async ({ page }) => {
    await page.goto('/');
    await selectCanvas(page, 'Collection 1');
    await settled(page);

    // **One name, one disclosure, one draft.** The name opens the list; Rename
    // in that list continues in the editor the Dock already used. Escape,
    // Enter and a refused draft stay as they were.
    await beginRename(page, selectedCanvas(page));
    const mapName = page.getByRole('textbox', { name: 'Map name' });
    await expect(mapName).toBeFocused();
    await mapName.fill('');
    await mapName.press('Enter');
    // Refused and still open, with the author's words still theirs.
    await expect(page.getByText('A Map needs a name.')).toBeVisible();
    await expect(page.getByTestId('persistence-status')).toHaveAttribute('data-revision', '0');
    await mapName.fill('Workshop');
    await mapName.press('Enter');
    await expect(page.getByTestId('persistence-status')).toHaveAttribute('data-revision', '1');
    await expect(selectedCanvas(page)).toContainText('Workshop');

    // Begun again from the same list, and cancelled: Escape drops the draft
    // rather than committing it.
    await beginRename(page, selectedCanvas(page));
    const cancelled = page.getByRole('textbox', { name: 'Map name' });
    await cancelled.fill('Studio');
    await cancelled.press('Escape');
    await expect(selectedCanvas(page)).toContainText('Workshop');
    await expect(page.getByTestId('persistence-status')).toHaveAttribute('data-revision', '1');

    await beginRename(page, activeGraph(page));
    const graphName = page.getByRole('textbox', { name: 'Graph name' });
    await graphName.fill('Journey');
    await graphName.press('Enter');
    await expect(page.getByTestId('persistence-status')).toHaveAttribute('data-revision', '2');
    await expect(activeGraph(page)).toContainText('Journey');

    // **The Space's own name, from inside the Space, as one Edit on its session.**
    // It writes `document.title` and nothing else: no Space Resource pointing here
    // moves with it, and ADR 0083 keeps this name off any drawn Resource, so the
    // reload below is reading the stored document rather than a Resource that
    // happened to agree with it.
    await beginRename(page, spaceName(page));
    const spaceTitle = page.getByRole('textbox', { name: 'Space name' });
    await expect(spaceTitle).toBeFocused();
    // Whitespace rather than nothing, because that is the case the schema cannot
    // refuse — `z.string().min(1)` counts characters — and the surface refuses it
    // on the trim before the Edit is asked, exactly as it does for a Map.
    await spaceTitle.fill('   ');
    await spaceTitle.press('Enter');
    await expect(page.getByText('A Space needs a name.')).toBeVisible();
    // Refused and still open, with the author's words still theirs.
    await expect(spaceTitle).toBeVisible();
    await expect(page.getByTestId('persistence-status')).toHaveAttribute('data-revision', '2');
    await spaceTitle.fill('Atlas');
    await spaceTitle.press('Enter');
    await expect(page.getByTestId('persistence-status')).toHaveAttribute('data-revision', '3');
    await expect(spaceName(page)).toContainText('Atlas');

    // Begun again from the same control and cancelled: Escape drops the draft,
    // and the caret goes back to the name it was begun from rather than falling
    // to the body the unmounted editor left it on.
    await beginRename(page, spaceName(page));
    const cancelledSpace = page.getByRole('textbox', { name: 'Space name' });
    await cancelledSpace.fill('Ledger');
    await cancelledSpace.press('Escape');
    await expect(spaceName(page)).toContainText('Atlas');
    await expect(spaceName(page)).toBeFocused();
    await expect(page.getByTestId('persistence-status')).toHaveAttribute('data-revision', '3');

    await page.reload();
    await selectCanvas(page, 'Workshop');
    await expect(activeGraph(page)).toContainText('Journey');
    await expect(spaceName(page)).toContainText('Atlas');
  },
);

/**
 * Dragged in an authored Map, because that is where a Resource and the Edges
 * around it stay together.
 *
 * The fixture's own `Collection 1` owns Long,
 * Mid and Short over
 * the spine, so dragging A there updates that Map in place and its Edges are
 * still drawn around the Resource that moved.
 */
test('edges follow a resource that has been dragged', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('.react-flow__edge-path').first()).toHaveAttribute('d', /./);
  await selectCanvas(page, 'Collection 1');
  const a = nodeByTitle(page, 'A').first();
  await expect(a).toBeVisible();

  const edgePath = () =>
    page
      .locator('.react-flow__edge-path')
      .first()
      .evaluate((el) => el.getAttribute('d') ?? '');
  await settled(page);
  const before = await edgePath();
  const from = await positionOf(a);

  await dragBy(page, a, 0, 260);
  // Assert the drag landed, so a silent no-drag fails here rather than
  // masquerading as an edge that did not redraw.
  expect((await positionOf(a)).y).toBeGreaterThan(from.y + 100);

  // Whatever geometry the placement computed described where the resources were,
  // so it is stale the moment one leaves it. The edge is redrawn between where
  // the resources now are.
  await expect.poll(edgePath).not.toBe(before);
});

test('a completed drag persists automatically', async ({ page }) => {
  await page.goto('/');
  await selectCanvas(page, 'Collection 1');
  const a = nodeByTitle(page, 'A').first();
  await expect(a).toBeVisible();
  await expect(page.locator('.react-flow__edge-path').first()).toHaveAttribute('d', /./);
  await settled(page);

  await expect(page.getByTestId('persistence-status')).toHaveText('Persisted');

  await dragBy(page, a, 0, 260);
  await expect(page.getByTestId('persistence-status')).toHaveAttribute('data-revision', '1');
  await expect(page.getByTestId('persistence-status')).toHaveText('Persisted');

  // Automatic means automatic: the status is the whole indicator and there is
  // nothing to press (ADR 0030). A reintroduced Save would still let every
  // assertion above pass.
  await expect(page.getByRole('button', { name: /save/i })).toHaveCount(0);
});

test('a selected Resource exposes four circular handles coloured as the active Graph', async ({
  page,
}) => {
  await page.goto('/');
  await selectCanvas(page, 'Collection 1');
  const a = nodeByTitle(page, 'A').first();
  await expect(a).toBeVisible();
  await expect(page.locator('.react-flow__edge-path').first()).toHaveAttribute('d', /./);
  await settled(page);
  // Selecting is all this needs, and it keeps the Active Graph the fixture's
  // own first one — a drag here would convert the View and activate the empty
  // Graph the conversion mints, leaving no Edge to read a colour from.
  await a.click();
  await expect(a).toHaveClass(/selected/);

  const handles = a.locator('.rf-resource-node__authoring-handle--source');
  await expect(handles).toHaveCount(4);
  await expect(handles.first()).toHaveCSS('width', '24px');
  await expect(handles.first()).toHaveCSS('height', '24px');
  const graphStroke = await page
    .locator('.rf-graph-edge--active')
    .filter({ has: page.locator('.react-flow__edge-path') })
    .first()
    .locator('.react-flow__edge-path')
    .evaluate((edge) => getComputedStyle(edge).stroke);
  const handleColors = await handles.evaluateAll((elements) =>
    elements.map((element) => getComputedStyle(element).backgroundColor),
  );
  expect(handleColors).toEqual(Array(4).fill(graphStroke));
  expect(
    await handles.evaluateAll((elements) =>
      elements.every((element) => getComputedStyle(element).borderRadius === '50%'),
    ),
  ).toBe(true);
  // The target anchors on the same Resource stay hidden: no drag is in flight, so
  // the Resource is offering where an Edge may start and nothing else.
  await expect(a.locator('.rf-resource-node__authoring-handle--target').first()).toHaveCSS(
    'opacity',
    '0',
  );
});

test('drawing between existing Resources persists one active-Graph Edge and selects the target', async ({
  page,
}) => {
  await page.goto('/');
  await selectCanvas(page, 'Collection 1');
  await addExistingResource(page, 'E');
  const source = nodeByTitle(page, 'A').first();
  const target = nodeByTitle(page, 'E').first();
  const initialEdgeCount = await page.locator('.react-flow__edge').count();
  await expect(source).toBeVisible();
  await expect(target).toBeVisible();

  // Explicit creation captures the computed placement into the authored Map.
  await expect(page.getByTestId('persistence-status')).toHaveAttribute('data-revision', '1');
  await settled(page);
  await source.hover();

  const sourceHandle = authoringHandle(source, 'source', 'right');
  const targetHandle = authoringHandle(target, 'target', 'top');
  await expect(sourceHandle).toHaveCSS('opacity', '1');
  await expect(targetHandle).toHaveCSS('opacity', '0');
  // The Graph this Edge will join is the one conversion minted, and it is what
  // colours both the handle and the preview (ADR 0033). Read off the handle
  // rather than written down, so the assertion below is that the two agree
  // rather than that either matches a palette entry a test knows by heart.
  const activeGraphColor = await sourceHandle.evaluate(
    (element) => getComputedStyle(element).backgroundColor,
  );

  await connectHandles(page, sourceHandle, targetHandle, async () => {
    // Seeking handles show only on near, eligible Resources — here the drop target
    // under the pointer — not on every Resource in the Map (ADR 0090). A neighbour inside the
    // proximity magnet may also seek; lighting *every* Resource is the regression.
    await expect(target.locator('.rf-resource-node__inner')).toHaveAttribute(
      'data-connection-seeking',
      'target',
    );
    await expect(target.locator('.rf-resource-node__authoring-handle--target').first()).toHaveCSS(
      'opacity',
      '1',
    );
    await expect(target.locator('.rf-resource-node__authoring-handle--target')).toHaveCount(
      AUTHORING_HANDLE_SIDES,
    );
    await expect(source.locator('.rf-resource-node__authoring-handle--target').first()).toHaveCSS(
      'opacity',
      '0',
    );
    const resourceCount = await page.locator('.rf-resource-node__inner').count();
    expect(
      await page.locator('.rf-resource-node__inner[data-connection-seeking="target"]').count(),
    ).toBeLessThan(resourceCount);
    const preview = page.locator('.react-flow__connection-path');
    // `toBeAttached`, not `toBeVisible`: a connection drawn between two Resources
    // whose centres share a row is a horizontal `path`, and a zero-height
    // bounding box is what Playwright calls hidden. What the assertion is about
    // is the line's colour and its head shape, both read below.
    await expect(preview).toBeAttached();
    await expect(preview).toHaveCSS('stroke', activeGraphColor);
    await expect(preview).toHaveAttribute('marker-end', /url/);
    // The Active Graph stores no head shape, so the preview ends in the arrow.
    const head = connectionPreviewHead(page);
    await expect(head).toHaveAttribute('data-head-shape', 'arrow');
    await expect(head).toHaveCSS('fill', activeGraphColor);
  });

  await expect(page.locator('.react-flow__edge')).toHaveCount(initialEdgeCount + 1);
  // An Edge names its Resources and its Graph for a screen reader. Matched loosely
  // on the Graph, whose neutral title depends on how many the Space already had.
  await expect(page.getByLabel(/^Edge from A to E in /)).toBeVisible();
  await expect(page.getByTestId('persistence-status')).toHaveAttribute('data-revision', '2');
  await expect(page.getByTestId('persistence-status')).toHaveText('Persisted');
  await expect(target.locator('.rf-resource-node__authoring-handle--source').first()).toHaveCSS(
    'opacity',
    '1',
  );
  await expect(openResources(page)).toHaveCount(0);
});

/** The head shape the connection preview ends in, through the marker its path names. */
const connectionPreviewHead = (page: Page): Locator =>
  page.locator('marker#graph-authoring-connection-head [data-slot="graph-head-shape"]');

/**
 * The preview ends in the head shape of the Graph the Edge will join, in that
 * Graph's colour (ADR 0105) — so activating a Graph with a different head
 * shape changes the next preview. The tracked fixture's Mid stores `dot` and
 * Short `diamond`.
 */
test('the connection preview ends in the Active Graph’s head shape', async ({ page }) => {
  await page.goto('/');
  await selectCanvas(page, 'Collection 1');
  await addExistingResource(page, 'E');
  const source = nodeByTitle(page, 'A').first();
  const target = nodeByTitle(page, 'E').first();
  await expect(target).toBeVisible();
  await expect(page.getByTestId('persistence-status')).toHaveAttribute('data-revision', '1');

  let revision = 1;
  for (const [title, headShape] of [
    ['Mid', 'dot'],
    ['Short', 'diamond'],
  ] as const) {
    await activateGraph(page, title);
    await expect(activeGraph(page)).toContainText(title);
    await settled(page);
    await source.hover();
    const sourceHandle = authoringHandle(source, 'source', 'right');
    const targetHandle = authoringHandle(target, 'target', 'top');
    await expect(sourceHandle).toHaveCSS('opacity', '1');
    const graphColor = await sourceHandle.evaluate(
      (element) => getComputedStyle(element).backgroundColor,
    );

    await connectHandles(page, sourceHandle, targetHandle, async () => {
      const head = connectionPreviewHead(page);
      await expect(head).toHaveAttribute('data-head-shape', headShape);
      await expect(head).toHaveCSS('fill', graphColor);
    });
    revision += 1;
    await expect(page.getByTestId('persistence-status')).toHaveAttribute(
      'data-revision',
      String(revision),
    );
  }
});

test('an authored Edge is immediately available when presenting the Graph', async ({ page }) => {
  await page.goto('/');
  await selectCanvas(page, 'Collection 1');
  await addExistingResource(page, 'E');
  const source = nodeByTitle(page, 'E').first();
  const target = nodeByTitle(page, 'A').first();
  await expect(source).toBeVisible();
  await expect(target).toBeVisible();

  // Create a Map explicitly, then author E → A into its empty Graph. It is that
  // Graph's only Edge, so E is where presenting it begins.
  const persistence = page.getByTestId('persistence-status');
  await expect(persistence).toHaveAttribute('data-revision', '1');
  await settled(page);

  await connectHandles(
    page,
    authoringHandle(source, 'source', 'right'),
    authoringHandle(target, 'target', 'top'),
  );

  await expect(page.getByLabel(/^Edge from E to A in /)).toBeAttached();
  await expect(persistence).toHaveAttribute('data-revision', '2');
  await expect(persistence).toHaveText('Persisted');

  await presentControl(page).click();
  await expect(page.getByTestId('presenting-chrome')).toBeVisible();
  await expect(presentedName(page)).toHaveText('E');
  await expect(page.getByTestId('presenting-moves').getByRole('button')).toHaveText('A');

  await page.keyboard.press('ArrowRight');
  await expect(presentedName(page)).toHaveText('A');
  await page.keyboard.press('ArrowLeft');
  await expect(presentedName(page)).toHaveText('E');
});

test('no connection handle is visible or reachable on the presented Resource or a neighbour', async ({
  page,
}) => {
  await page.goto('/');
  const a = nodeByTitle(page, 'A').first();
  const b = nodeByTitle(page, 'B').first();
  await expect(a).toBeVisible();
  await settled(page);
  // Selected going in, so the selected-Resource reveal is in play as well as
  // the hover one.
  await a.click();
  await expect(a).toHaveClass(/selected/);

  await presentControl(page).click();
  await expect(page.getByTestId('presenting-chrome')).toBeVisible();
  await expect(presentedName(page)).toHaveText('A');
  await settled(page);
  // By coordinates: the Stage covers the canvas while presenting, so
  // Playwright's actionable hover would wait on it forever.
  const presented = await boxOf(a, 'the presented Resource');
  await page.mouse.move(presented.x + presented.width / 2, presented.y + presented.height / 2);

  for (const [node, handles] of [
    [a, a.locator('.rf-resource-node__authoring-handle')],
    [b, b.locator('.rf-resource-node__authoring-handle')],
  ] as const) {
    await expect(node).toBeAttached();
    await expect(handles).toHaveCount(8);
    for (const handle of await handles.all()) {
      await expect(handle).toHaveCSS('opacity', '0');
      await expect(handle).toHaveCSS('pointer-events', 'none');
      await expect(handle).not.toHaveClass(/connectable/);
      await expect(handle).not.toHaveAttribute('aria-label');
    }
  }
});

/**
 * Explicit creation preserves the active Graph. A → E is absent from it, so the
 * first is accepted and repeating it is the duplicate refusal asserted below.
 */
test('drawing an Edge into an explicitly created Map then refuses its duplicate', async ({
  page,
}) => {
  await page.goto('/');
  await selectCanvas(page, 'Collection 1');
  await addExistingResource(page, 'E');
  await addExistingResource(page, 'F');
  const source = nodeByTitle(page, 'A').first();
  const target = nodeByTitle(page, 'E').first();
  const initialEdgeCount = await page.locator('.react-flow__edge').count();
  await settled(page);
  const before = await allPositions(page);
  const persistence = page.getByTestId('persistence-status');
  await expect(persistence).toHaveAttribute('data-revision', '2');

  await source.hover();
  await connectHandles(
    page,
    authoringHandle(source, 'source', 'right'),
    authoringHandle(target, 'target', 'left'),
  );

  // Attached rather than visible: A and B are on the same hand-set row, so this Edge
  // is a dead-horizontal line with a zero-height box, which Playwright reads as
  // hidden.
  await expect(page.getByLabel(new RegExp(`^Edge from A to E in `))).toBeAttached();
  await expect(page.locator('.react-flow__edge')).toHaveCount(initialEdgeCount + 1);
  await expect(persistence).toHaveAttribute('data-revision', '3');
  await expect(persistence).toHaveText('Persisted');
  await expect(selectedCanvas(page)).toContainText('Collection 1');
  // Adding an Edge moves nothing.
  expect(await allPositions(page)).toEqual(before);

  // Drawn a second time, in the Map that now owns the Graph holding it, it is
  // the duplicate the rule is about — refused, with nothing persisted. Asserted
  // live mid-drag: eligibility withholds seeking handles on a refused target
  // (`edge-already-exists`), so `connectHandles` cannot gate on them here.
  // Neighbours inside the proximity magnet may still seek; E itself must not.
  await source.hover();
  const duplicateFrom = authoringHandle(source, 'source', 'right');
  const refused = authoringHandle(target, 'target', 'left');
  const from = await boxOf(duplicateFrom, "Resource A's source handle");
  const drop = await boxOf(refused, "Resource E's refused target handle");
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await page.mouse.down();
  try {
    await page.mouse.move(from.x + from.width / 2 + 30, from.y + from.height / 2, { steps: 4 });
    await page.mouse.move(drop.x + drop.width / 2, drop.y + drop.height / 2, { steps: 8 });
    await expect(target.locator('.rf-resource-node__inner')).toHaveAttribute(
      'data-connection-seeking',
      'none',
    );
    await expect(refused).toHaveCSS('opacity', '0');
  } finally {
    await page.mouse.up();
  }
  await quiescent(page);
  await expect(page.locator('.react-flow__edge')).toHaveCount(initialEdgeCount + 1);
  await expect(persistence).toHaveAttribute('data-revision', '3');
  await expect(persistence).toHaveText('Persisted');
});

/**
 * Two connections in one session, chained so the second starts from the Resource the
 * first selected.
 *
 * The second one is the whole point: a completed connection must leave every
 * Resource's handles where the next gesture can resolve them, and the damage, when
 * there is any, is done to the gesture after. One connection cannot see it. This is
 * one of the tests that fails when `ResourceNode` forces React Flow to re-measure
 * with `useUpdateNodeInternals`.
 */
test('a second connection drawn in the same session resolves its handles', async ({ page }) => {
  await page.goto('/');
  await selectCanvas(page, 'Collection 1');
  await addExistingResource(page, 'E');
  await addExistingResource(page, 'F');
  const a = nodeByTitle(page, 'A').first();
  const e = nodeByTitle(page, 'E').first();
  const f = nodeByTitle(page, 'F').first();
  const initialEdgeCount = await page.locator('.react-flow__edge').count();
  await expect(a).toBeVisible();

  await expect(page.getByTestId('persistence-status')).toHaveAttribute('data-revision', '2');
  // Newly added Resources use the same initial placement. Separate F so its target
  // handle is not covered by E during the chained gesture.
  await dragBy(page, f, 260, 0);
  await expect(page.getByTestId('persistence-status')).toHaveAttribute('data-revision', '3');
  await settled(page);

  // The drag above left the pointer on `F`, and a handle reveals with the Resource
  // it belongs to — an unrevealed handle takes no pointer events, so the press
  // that starts the connection would land on the pane instead.
  await a.hover();
  await connectHandles(
    page,
    authoringHandle(a, 'source', 'right'),
    authoringHandle(e, 'target', 'top'),
  );
  await expect(page.locator('.react-flow__edge')).toHaveCount(initialEdgeCount + 1);
  await expect(page.getByTestId('persistence-status')).toHaveAttribute('data-revision', '4');
  await settled(page);
  // The Resource the connection reached is the selected one, which is what the
  // chain above is named for and what the continuation `endPointerDrag`
  // requests is owed. Asserted rather than assumed, and *after* the barrier:
  // a selection installed and then undone by React Flow's own release handling
  // is exactly the failure this has to catch — which it cannot do
  // while React Flow is still settling the gesture that would undo it.
  await expect(e).toHaveClass(/selected/);

  await e.hover();
  await connectHandles(
    page,
    authoringHandle(e, 'source', 'right'),
    authoringHandle(f, 'target', 'top'),
  );
  await expect(page.locator('.react-flow__edge')).toHaveCount(initialEdgeCount + 2);
  await expect(page.getByTestId('persistence-status')).toHaveAttribute('data-revision', '5');
  await expect(page.getByTestId('persistence-status')).toHaveText('Persisted');
});

test('changing the active Graph recolours authoring handles without persisting or filtering', async ({
  page,
}) => {
  await page.goto('/');
  await selectCanvas(page, 'Collection 1');
  const source = nodeByTitle(page, 'A').first();
  await expect(page.locator('.react-flow__edge-path').first()).toHaveAttribute('d', /./);
  await settled(page);
  const persistence = page.getByTestId('persistence-status');
  await expect(persistence).toHaveAttribute('data-revision', '0');
  // Collection 1 owns several Graphs, so changing the active one recolours the
  // authored handles without changing which overview Edges are drawn.
  await source.hover();
  const handle = source.locator('.rf-resource-node__authoring-handle--source').first();
  const longColour = await handle.evaluate((element) => getComputedStyle(element).backgroundColor);
  const drawn = await page.locator('.react-flow__edge').count();

  await activateGraph(page, 'Mid');

  await source.hover();
  await expect(handle).not.toHaveCSS('background-color', longColour);
  await expect(page.locator('.react-flow__edge')).toHaveCount(drawn);
  await expect(persistence).toHaveAttribute('data-revision', '0');
  await expect(persistence).toHaveText('Persisted');
});

/**
 * The authoring handle is a drag affordance, and a click is not a drag.
 *
 * A press and release inside React Flow's drag threshold never starts a
 * connection, so the click reached the Resource underneath and opened it to read —
 * from a control whose whole purpose is to begin an Edge.
 */
test('clicking a Resource authoring handle neither opens the Resource nor draws an Edge', async ({
  page,
}) => {
  await page.goto('/');
  await selectCanvas(page, 'Collection 1');
  const resource = nodeByTitle(page, 'A').first();
  await expect(resource).toBeVisible();
  await expect(page.locator('.react-flow__edge-path').first()).toHaveAttribute('d', /./);
  await settled(page);
  await resource.hover();
  const drawn = await page.locator('.react-flow__edge').count();

  const handleBox = (await authoringHandle(resource, 'source', 'right').boundingBox())!;
  await page.mouse.click(handleBox.x + handleBox.width / 2, handleBox.y + handleBox.height / 2);

  await expect(openResources(page)).toHaveCount(0);
  await expect(page.locator('.react-flow__edge')).toHaveCount(drawn);
  await expect(page.getByTestId('persistence-status')).toHaveAttribute('data-revision', '0');
});

/**
 * The app-owned canvas key routes the selected Edge through its authoring
 * operation, asking first. React Flow receives `deleteKeyCode={null}` and
 * installs no document-level delete listener of its own.
 */
for (const key of ['Backspace', 'Delete'] as const) {
  test(`${key} asks, then removes the selected Edge from its Graph and nothing else`, async ({
    page,
  }) => {
    await page.goto('/');
    await expect(nodeByTitle(page, 'A').first()).toBeVisible();
    // An Edge belongs to a Map's Graph, so an Edge Edit needs one selected.
    await selectCanvas(page, 'Collection 1');
    await settled(page);
    const drawnResources = await page.locator('.react-flow__node').count();
    const drawn = await page.locator('.react-flow__edge').count();
    const persistence = page.getByTestId('persistence-status');
    await expect(persistence).toHaveAttribute('data-revision', '0');

    await selectAnEdge(page);
    const selected = page.locator('.react-flow__edge.selected');
    await expect(selected).toHaveCount(1);
    await page.keyboard.press(key);

    // Escape leaves the Edge, its selection and the caret where they were.
    const question = page.getByRole('alertdialog', { name: /^Delete Edge .+\?$/ });
    await expect(question).toContainText('Deletes this Edge from its Graph.');
    // Once the question holds the caret: an Escape that reaches the still
    // focused Edge is React Flow's, which deselects it.
    await expect
      .poll(() =>
        page.evaluate(() => document.activeElement?.closest('[role="alertdialog"]') != null),
      )
      .toBe(true);
    await page.keyboard.press('Escape');
    await expect(question).toHaveCount(0);
    await expect(page.locator('.react-flow__edge')).toHaveCount(drawn);
    await expect(selected).toHaveCount(1);
    await expect(selected).toBeFocused();

    await page.keyboard.press(key);
    await question.getByRole('button', { name: 'Delete Edge' }).click();
    await expect(question).toHaveCount(0);

    await expect(page.locator('.react-flow__edge')).toHaveCount(drawn - 1);
    // The caret lands on the deleted Edge's source Resource, not the page.
    await expect(page.locator('.react-flow__node:focus')).toHaveCount(1);
    await expect(page.locator('.react-flow__node')).toHaveCount(drawnResources);
    await expect(persistence).toHaveAttribute('data-revision', '1');
    await expect(persistence).toHaveText('Persisted');
  });
}

/**
 * The app-owned canvas key removes a selected Resource from this Map through the
 * completed Space Edit lifecycle. The Resource still belongs to the Space; the
 * projection loses it and the Map-owned Edges incident to it together. Because
 * Edges would go, it asks first, naming each Graph that loses them, and Escape
 * keeps everything and returns the caret to the Resource (UI-85).
 */
for (const key of ['Backspace', 'Delete'] as const) {
  test(`${key} with a Resource selected asks, then removes it and its Edges from this Map`, async ({
    page,
  }) => {
    await page.goto('/');
    const resource = nodeByTitle(page, 'A').first();
    await expect(resource).toBeVisible();
    await selectCanvas(page, 'Collection 1');
    await settled(page);
    const drawnResources = await page.locator('.react-flow__node').count();
    const drawn = await page.locator('.react-flow__edge').count();
    // Every Edge this Resource is an endpoint of, counted before the Edit, so the
    // assertion below is an exact remainder rather than "fewer than before" —
    // which a single incident Edge going, with the rest staying, would satisfy.
    const incident = await page.getByLabel(/^Edge (from A to|from .* to A) /).count();
    expect(incident).toBeGreaterThan(0);

    const resourceBox = (await resource.boundingBox())!;
    await page.mouse.click(
      resourceBox.x + resourceBox.width / 2,
      resourceBox.y + resourceBox.height / 2,
    );
    await expect(resource).toHaveClass(/selected/);

    await page.keyboard.press(key);
    const question = page.getByRole('alertdialog', { name: 'Remove “A” from “Collection 1”?' });
    await expect(question).toContainText(
      'Removes “A” from this Map and deletes its Edges in each Graph listed. It stays in the Space.',
    );
    const reach = question.getByRole('region', { name: 'Graphs that lose Edges' });
    for (const graph of ['Long', 'Mid', 'Short']) await expect(reach).toContainText(graph);
    await expect(question.getByRole('button', { name: 'Remove from Map' })).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(question).toHaveCount(0);
    await expect(page.locator('.react-flow__node')).toHaveCount(drawnResources);
    await expect(page.locator('.react-flow__edge')).toHaveCount(drawn);
    await expect(resource).toBeFocused();
    await expect(page.getByTestId('persistence-status')).toHaveAttribute('data-revision', '0');

    await page.keyboard.press(key);
    await expect(question.getByRole('button', { name: 'Remove from Map' })).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(question).toHaveCount(0);
    await expect(page.locator('.react-flow')).toBeFocused();
    await quiescent(page);

    await expect(page.locator('.react-flow__node')).toHaveCount(drawnResources - 1);
    await expect(page.locator('.react-flow__edge')).toHaveCount(drawn - incident);
    await expect(page.getByTestId('persistence-status')).toHaveAttribute('data-revision', '1');

    await page.getByRole('button', { name: 'Resources' }).click();
    const restoreMembership = page.getByRole('button', { name: 'Add A to Map' });
    await expect(restoreMembership).toBeVisible();
    await restoreMembership.click();

    await expect(page.locator('.react-flow__node')).toHaveCount(drawnResources);
    await expect(page.locator('.react-flow__edge')).toHaveCount(drawn - incident);
    await expect(page.getByTestId('persistence-status')).toHaveAttribute('data-revision', '2');
  });
}

/**
 * The assistive description names the keys that actually do something.
 *
 * Both descriptions name the application-owned operations rather than React
 * Flow's disabled local deletion.
 */
test('the graph advertises its Resource and Edge delete commands', async ({ page }) => {
  await page.goto('/');
  await selectCanvas(page, 'Collection 1');
  await expect(nodeByTitle(page, 'A').first()).toBeVisible();

  await expect(page.locator('[id^="react-flow__node-desc"]')).toContainText(
    /read a Resource in Full View/i,
  );
  // Enter opens no Resource on the canvas, so the description names none.
  await expect(page.locator('[id^="react-flow__node-desc"]')).not.toContainText(/\benter\b/i);
  await expect(page.locator('[id^="react-flow__node-desc"]')).toContainText(/remove.*Map/i);
  await expect(page.locator('[id^="react-flow__edge-desc"]')).toContainText(/delete/i);
});

/**
 * Only the Active Graph's Edges are tab stops, and each is named for a reader.
 *
 * An Edge belonging to another Graph the Map draws is there to be seen —
 * putting every Edge in the graph into the tab order would place inert stops
 * between a keyboard author and the ones they can act on.
 */
test('only Active Graph Edges are focusable, and focus selects the one reached', async ({
  page,
}) => {
  await page.goto('/');
  await expect(nodeByTitle(page, 'A').first()).toBeVisible();
  await selectCanvas(page, 'Collection 1');
  await settled(page);

  const activeTitle = ((await activeGraph(page).textContent()) ?? '').trim();
  const focusable = page.locator('.react-flow__edge[tabindex]');
  await expect(focusable.first()).toBeAttached();
  const names = await focusable.evaluateAll((edges) =>
    edges.map((edge) => edge.getAttribute('aria-label') ?? ''),
  );
  expect(names.length).toBeGreaterThan(0);
  for (const name of names) {
    expect(name).toMatch(/^Edge from .+ to .+ in .+$/);
    expect(name.endsWith(` in ${activeTitle}`), `${name} is not in ${activeTitle}`).toBe(true);
  }
  // Every other Edge the Map draws is out of the tab order entirely.
  expect(await page.locator('.react-flow__edge:not([tabindex])').count()).toBeGreaterThan(0);

  // React Flow does not select an Edge that receives focus; InfinityCube bridges that,
  // so the Delete key acts on the Edge a keyboard author reached.
  await focusable.first().focus();
  await expect(focusable.first()).toHaveClass(/selected/);
});

/**
 * React Flow's native Edge Escape clears the selection and calls `blur()`, which
 * can leave focus on `body` — not an authoring context, and not somewhere a
 * canvas command can be issued from. InfinityCube repairs that and only that: focus
 * already taken by another control is left alone.
 */
test('Escape on a focused Edge leaves focus on the canvas rather than the document', async ({
  page,
}) => {
  await page.goto('/');
  await expect(nodeByTitle(page, 'A').first()).toBeVisible();
  await selectCanvas(page, 'Collection 1');
  await settled(page);

  const edge = page.locator('.react-flow__edge[tabindex]').first();
  await edge.focus();
  await expect(edge).toHaveClass(/selected/);

  await page.keyboard.press('Escape');

  await expect(page.locator('.react-flow__edge.selected')).toHaveCount(0);
  await expect
    .poll(() => page.evaluate(() => document.activeElement?.tagName ?? 'NONE'))
    .not.toBe('BODY');
});

/**
 * An Active Graph Edge's Title and toolbar over the tracked fixture: drawn over
 * the real routed Edge, gated on selection, hover and the Active Graph, and
 * every command a persisted Edit redrawn from the Space.
 */
const AB = 'Edge from A to B in Long';

/** Open Collection 1 on the Long Graph and settle the camera. */
async function openLong(page: Page): Promise<void> {
  await page.goto('/');
  await expect(nodeByTitle(page, 'A').first()).toBeVisible();
  await selectCanvas(page, 'Collection 1');
  await activateGraph(page, 'Long');
  await settled(page);
}

/** Press empty canvas, clearing the selection and leaving every Edge at rest. */
async function deselect(page: Page): Promise<void> {
  const clear = await emptyCanvasPoint(page);
  await page.mouse.click(clear.x, clear.y);
  await expect(page.locator('.react-flow__edge.selected')).toHaveCount(0);
}

/** Write an Edge's Title from its toolbar, and wait for the caret to return to it. */
async function titleEdge(page: Page, label: string, name: string, title: string): Promise<void> {
  await edgeNamed(page, label).focus();
  await edgeToolbar(page, name)
    .getByRole('button', { name: `Rename Edge ${name}` })
    .click();
  const field = page.getByRole('textbox', { name: 'Edge Title' });
  await field.fill(title);
  await field.press('Enter');
  await expect(page.getByRole('button', { name: `Edit Title ${title}` })).toBeFocused();
}

test(
  'a selected Edge reveals its toolbar near its midpoint, and Delete removes the Edge',
  {
    tag: [
      '@parity:edge-toolbar-offers-edit-title-and-delete',
      '@parity:delete-confirmation-asks-before-deleting-an-edge',
    ],
  },
  async ({ page }) => {
    await openLong(page);
    const drawn = await page.locator('.react-flow__edge').count();
    await expect(edgeToolbar(page, 'A → B')).toHaveCount(0);

    await edgeNamed(page, AB).focus();

    const toolbar = edgeToolbar(page, 'A → B');
    const group = toolbar.getByRole('group', { name: 'Edge commands' });
    await expect(group.getByRole('button')).toHaveCount(3);
    await expect(group.getByRole('button').nth(0)).toHaveAccessibleName('Rename Edge A → B');
    await expect(group.getByRole('button').nth(1)).toHaveAccessibleName('Hide Title A → B');
    await expect(group.getByRole('button').nth(2)).toHaveAccessibleName('Delete Edge A → B');

    // Compare both positions again if the viewport or toolbar is still moving.
    // This short Edge's toolbar clears the connection handles above the midpoint.
    const edge = edgeNamed(page, AB);
    await expect(async () => {
      const [middle, box] = await Promise.all([
        pointOnEdge(edge, 0.5),
        boxOf(toolbar, 'the Edge toolbar'),
      ]);
      expect(Math.abs(box.x + box.width / 2 - middle.x)).toBeLessThan(8);
      expect(box.y + box.height).toBeLessThan(middle.y);
    }).toPass({ timeout: 5_000 });

    // **Gated on the Active Graph, not on selection alone.** Activating another
    // Graph is not an Edit and moves no Edge, but an Edge outside the Active
    // Graph cannot remain selected (CONTEXT.md) — so the toolbar goes with it.
    await activateGraph(page, 'Mid');
    await expect(edgeToolbar(page, 'A → B')).toHaveCount(0);
    await expect(page.locator('.react-flow__edge.selected')).toHaveCount(0);
    await activateGraph(page, 'Long');

    await edgeNamed(page, AB).focus();
    const deleteEdge = edgeToolbar(page, 'A → B').getByRole('button', {
      name: 'Delete Edge A → B',
    });
    await deleteEdge.click();
    const question = page.getByRole('alertdialog', { name: 'Delete Edge A → B?' });
    await question.getByRole('button', { name: 'Cancel' }).click();
    await expect(question).toHaveCount(0);
    await expect(page.locator('.react-flow__edge')).toHaveCount(drawn);
    await expect(deleteEdge).toBeFocused();

    await deleteEdge.click();
    await confirmDeletion(page, 'Delete Edge A → B?');

    await expect(page.locator('.react-flow__edge')).toHaveCount(drawn - 1);
    await expect(edgeNamed(page, AB)).toHaveCount(0);
    await expect(page.getByTestId('persistence-status')).toHaveAttribute('data-revision', '1');
    await expect(page.getByTestId('persistence-status')).toHaveText('Persisted');
  },
);

test(
  "hovering an Edge's line reveals its toolbar until a moment after the pointer leaves",
  { tag: '@parity:edge-toolbar-reveals-on-hover' },
  async ({ page }) => {
    await openLong(page);
    await waitForInitialFit(page);
    const edge = edgeNamed(page, 'Edge from B to C in Long');
    const toolbar = edgeToolbar(page, 'B → C');

    const onLine = await pointOnEdge(edge, 0.3);
    await page.mouse.move(onLine.x, onLine.y);
    await expect(toolbar).toBeVisible();

    // Across onto the toolbar on the line's middle: still there.
    await toolbar.hover();
    await page.waitForTimeout(400);
    await expect(toolbar).toBeVisible();

    await page.mouse.move(onLine.x, onLine.y + 200);
    await expect(toolbar).toHaveCount(0);
    // Hover is not selection: nothing was authored or selected on the way.
    await expect(page.locator('.react-flow__edge.selected')).toHaveCount(0);
    await expect(page.getByTestId('persistence-status')).toHaveAttribute('data-revision', '0');
  },
);

test(
  "an Edge's Title is written in place, persists, and hands focus back to the Title",
  { tag: '@parity:edge-title-is-written-in-place' },
  async ({ page }) => {
    await openLong(page);

    await titleEdge(page, AB, 'A → B', 'depends on');

    await expect(page.getByTestId('persistence-status')).toHaveAttribute('data-revision', '1');
    await expect(page.getByTestId('persistence-status')).toHaveText('Persisted');
    await expect(edgeToolbar(page, 'depends on')).toBeVisible();

    // The Title itself begins the next edit; Escape cancels and returns to it.
    await page.getByRole('button', { name: 'Edit Title depends on' }).click();
    const field = page.getByRole('textbox', { name: 'Edge Title' });
    await expect(field).toHaveValue('depends on');
    await field.fill('never written');
    await field.press('Escape');
    await expect(page.getByRole('button', { name: 'Edit Title depends on' })).toBeFocused();
    await expect(page.getByTestId('persistence-status')).toHaveAttribute('data-revision', '1');

    // Stored: a reload draws it at rest. The pointer leaves the canvas first,
    // since one still over the Edge after the reload would reveal it.
    await page.mouse.move(0, 0);
    await page.reload();
    await expect(nodeByTitle(page, 'A').first()).toBeVisible();
    await selectCanvas(page, 'Collection 1');
    await activateGraph(page, 'Long');
    const chrome = await edgeChrome(page, edgeNamed(page, AB));
    await expect(restingTitle(chrome, 'depends on')).toBeVisible();
  },
);

test(
  'the eye hides a Title at rest, dims it while revealed, and shows it again',
  { tag: '@parity:edge-title-hides-at-rest' },
  async ({ page }) => {
    await openLong(page);
    await titleEdge(page, AB, 'A → B', 'depends on');
    const chrome = await edgeChrome(page, edgeNamed(page, AB));

    await page.getByRole('button', { name: 'Hide Title depends on' }).click();
    await expect(page.getByTestId('persistence-status')).toHaveAttribute('data-revision', '2');
    const control = page.getByRole('button', { name: 'Edit Title depends on' });
    await expect(control).toHaveCSS('opacity', '0.55');

    // At rest, a hidden Title draws nothing at all.
    await deselect(page);
    await expect(edgeToolbar(page, 'depends on')).toHaveCount(0);
    await expect(chrome.locator('.edge-title')).toHaveCount(0);

    await edgeNamed(page, AB).focus();
    await page.getByRole('button', { name: 'Show Title depends on' }).click();
    await expect(page.getByTestId('persistence-status')).toHaveAttribute('data-revision', '3');
    await expect(control).toHaveCSS('opacity', '1');

    // An untitled Edge has nothing to hide.
    await edgeNamed(page, 'Edge from B to C in Long').focus();
    await expect(page.getByRole('button', { name: 'Hide Title B → C' })).toHaveAttribute(
      'aria-disabled',
      'true',
    );

    // Nor does a titled Edge while its Title is written: the eye draws the
    // Title last projected, not the draft, and pressing it keeps the caret.
    await edgeNamed(page, AB).focus();
    await page.getByRole('button', { name: 'Rename Edge depends on' }).click();
    const field = page.getByRole('textbox', { name: 'Edge Title' });
    await field.fill('');
    const eye = page.getByRole('button', { name: 'Hide Title depends on' });
    await expect(eye).toHaveAttribute('aria-disabled', 'true');
    // `force`: a pointer can press a disabled control, and this asks what that does.
    await eye.click({ force: true });
    await expect(field).toBeFocused();
    await field.press('Escape');
    await expect(control).toBeFocused();
    await expect(page.getByTestId('persistence-status')).toHaveAttribute('data-revision', '3');
  },
);

test(
  'a Title fits its Edge at rest, draws whole and raised while revealed, and belongs to the Active Graph',
  { tag: '@parity:edge-title-fits-its-edge' },
  async ({ page }) => {
    await openLong(page);
    const title = 'depends on the pilot having run';
    await titleEdge(page, AB, 'A → B', title);
    await deselect(page);
    const edge = edgeNamed(page, AB);
    const chrome = await edgeChrome(page, edge);

    // At rest: inside its Edge, ellipsed, whole in its tooltip.
    const resting = restingTitle(chrome, title);
    await expect(resting).toBeVisible();
    expect(await isEllipsed(resting.locator('.edge-title__text'))).toBe(true);
    const zoom = await canvasZoom(page);
    const rest = await boxOf(resting, 'the resting Title');
    expect(rest.width / zoom).toBeLessThan(await edgeSpan(page, edge));
    await expect(chrome).not.toHaveCSS('z-index', '2000');

    // Revealed: the whole Title, wider than it rested, raised over the Resources.
    await edge.focus();
    const whole = page.getByRole('button', { name: `Edit Title ${title}` });
    expect(await isEllipsed(whole.locator('.edge-title__text'))).toBe(false);
    expect((await boxOf(whole, 'the revealed Title')).width).toBeGreaterThan(rest.width);
    await expect(chrome).toHaveCSS('z-index', '2000');

    // Too short to hold one: B dragged up against A leaves the Title nothing at
    // rest, and it is still drawn whole when revealed.
    await deselect(page);
    await dragBy(page, nodeByTitle(page, 'B').first(), -130, 0);
    await expect(page.getByTestId('persistence-status')).toHaveAttribute('data-revision', '2');
    await expect(chrome.locator('.edge-title')).toHaveCount(0);
    await edge.focus();
    await expect(whole).toBeVisible();
    expect(
      await topmostIsWithin(page, page.getByRole('button', { name: `Delete Edge ${title}` })),
    ).toBe(true);

    // Only the Active Graph's Edges draw Titles.
    await deselect(page);
    await activateGraph(page, 'Mid');
    await expect(page.getByTitle(title)).toHaveCount(0);
  },
);

test(
  'Enter moves from a focused Edge into its toolbar, and Escape and Tab move on from it',
  { tag: '@parity:edge-toolbar-keyboard' },
  async ({ page }) => {
    await openLong(page);
    const edge = edgeNamed(page, AB);
    await edge.focus();

    await page.keyboard.press('Enter');
    await expect(page.getByRole('button', { name: 'Rename Edge A → B' })).toBeFocused();
    await page.keyboard.press('ArrowRight');
    await expect(page.getByRole('button', { name: 'Hide Title A → B' })).toBeFocused();
    await page.keyboard.press('ArrowRight');
    await expect(page.getByRole('button', { name: 'Delete Edge A → B' })).toBeFocused();

    await page.keyboard.press('Escape');
    await expect(edge).toBeFocused();

    await page.keyboard.press('Tab');
    await expect(page.locator('.react-flow__edge[tabindex]:focus')).toHaveCount(1);
    await expect(edge).not.toBeFocused();
    await expect(page.getByTestId('persistence-status')).toHaveAttribute('data-revision', '0');
  },
);

/**
 * The third `DropTarget` classification, and the reason the DOM half of the
 * empty-drop rule exists: a release over a Resource's *body* is far enough from any
 * handle that React Flow resolves no target, so without the hit-test an Alt-drop
 * there would author a Resource on top of the one underneath.
 */
test('an Alt-drop released over a Resource body creates no Resource', async ({ page }) => {
  await page.goto('/');
  await selectCanvas(page, 'Collection 1');
  const source = nodeByTitle(page, 'A').first();
  await expect(source).toBeVisible();
  await expect(page.locator('.react-flow__edge-path').first()).toHaveAttribute('d', /./);
  await settled(page);
  await source.hover();
  const drawnResources = await page.locator('.react-flow__node').count();

  const from = await boxOf(authoringHandle(source, 'source', 'right'), 'the source handle');
  const over = await boxOf(nodeByTitle(page, 'C').first(), 'Resource C');
  try {
    await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
    await page.mouse.down();
    await page.mouse.move(from.x + from.width / 2 + 30, from.y + from.height / 2, { steps: 4 });
    await page.keyboard.down('Alt');
    // The centre of a 260x146 Resource is some 73px from its nearest handle, well
    // outside React Flow's connection radius of 20 — so `toNode` is null here
    // and only the DOM says this is a Resource.
    await page.mouse.move(over.x + over.width / 2, over.y + over.height / 2, { steps: 4 });
    await expect(page.getByTestId('new-resource-preview')).toHaveCount(0);
  } finally {
    await page.mouse.up();
    await page.keyboard.up('Alt');
  }

  await quiescent(page);
  await expect(page.locator('.react-flow__node')).toHaveCount(drawnResources);
  await expect(page.getByTestId('persistence-status')).toHaveAttribute('data-revision', '0');
});

/**
 * A duplicate Edge is refused before release, not silently after it.
 *
 * The rule already existed — Edit completion drops a duplicate — but it ran only
 * once the author let go, so a target that could not accept the Edge advertised
 * itself as valid for the whole drag. React Flow asks `isValidConnection` during
 * the gesture for exactly this, and drives the handle's own `valid` state from
 * the answer.
 *
 * It is a rule about the Active Graph of a selected Map. Explicit creation
 * preserves its Graphs; the first A → E connection below establishes the duplicate.
 */
test('a duplicate Edge is marked invalid while the drag is still live', async ({ page }) => {
  await page.goto('/');
  await selectCanvas(page, 'Collection 1');
  await addExistingResource(page, 'E');
  const source = nodeByTitle(page, 'A').first();
  const initialEdgeCount = await page.locator('.react-flow__edge').count();
  await expect(source).toBeVisible();
  await settled(page);
  await expect(page.getByTestId('persistence-status')).toHaveAttribute('data-revision', '1');
  await settled(page);

  const startDrag = async () => {
    await source.hover();
    const from = (await authoringHandle(source, 'source', 'right').boundingBox())!;
    await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
    await page.mouse.down();
    await page.mouse.move(from.x + from.width / 2 + 30, from.y + from.height / 2, { steps: 3 });
  };
  const dragOnto = async (title: string) => {
    const handle = authoringHandle(nodeByTitle(page, title).first(), 'target', 'left');
    const box = (await handle.boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 4 });
    return handle;
  };

  // Author A→E into the Map's own Graph, so the Active Graph now holds it.
  await startDrag();
  await expect(await dragOnto('E')).toHaveClass(/valid/);
  await page.mouse.up();
  await expect(page.locator('.react-flow__edge')).toHaveCount(initialEdgeCount + 1);
  await expect(page.getByTestId('persistence-status')).toHaveAttribute('data-revision', '2');
  await settled(page);

  // A→E is now an Edge of the Active Graph.
  await startDrag();
  const overDuplicate = await dragOnto('E');
  // Wait for React Flow to mark the handle as the drag's current target before
  // asserting what it did *not* mark. Asserting the absence of `valid` straight
  // after the move can pass because no connection class has landed yet, which
  // would make this test green even if `isValidConnection` were never consulted.
  await expect(overDuplicate).toHaveClass(/connectingto/);
  await expect(overDuplicate).not.toHaveClass(/valid/);
  await page.mouse.up();
  await expect(page.locator('.react-flow__edge')).toHaveCount(initialEdgeCount + 1);

  await startDrag();
  await expect(await dragOnto('C')).toHaveClass(/valid/);
  await page.mouse.up();
  await expect(page.locator('.react-flow__edge')).toHaveCount(initialEdgeCount + 2);
  await expect(page.getByTestId('persistence-status')).toHaveAttribute('data-revision', '3');
});

/**
 * Add Resource after explicit Map creation, and the naming that follows it.
 *
 * Explicit creation happens exactly once and the created Resource really is under
 * the caret, in a browser where focus is the browser's to give.
 */
test('Add Resource names the new Resource in place in the selected Map', async ({ page }) => {
  await page.goto('/');
  await expect(nodeByTitle(page, 'A').first()).toBeVisible();
  await settled(page);
  const before = await allPositions(page);
  await expect(createResourceControl(page)).not.toHaveAttribute('aria-disabled', 'true');

  await createResource(page, 'Markdown Resource');

  const title = page.getByRole('textbox', { name: 'Resource title' });
  await expect(title).toBeFocused();
  await expect(title).toHaveValue('Resource 1');
  await expect(selectedCanvas(page)).toContainText('Collection 1');
  await expect(page.getByTestId('persistence-status')).toHaveAttribute('data-revision', '1');
  const after = await allPositions(page);
  expect(after).not.toEqual(before);

  await title.fill('Consequences');
  await title.press('Enter');

  await expect(nodeByTitle(page, 'Consequences')).toBeVisible();
  await expect(page.getByTestId('persistence-status')).toHaveAttribute('data-revision', '2');
  await expect(await mapChoices(page)).toHaveCount(3);
});

/**
 * Create Reference is a command on the Resource it points at (ADR 0089).
 *
 * The gesture supplies the Target, so there is no picker, no pane and nothing to
 * cancel: one row, one press, and the Reference Resource exists. The Title is the Target's,
 * copied once, with the caret in it — which is the only resource on the canvas that
 * says what the Reference Resource points at, ADR 0083 keeping the Target's name off the
 * drawn Resource.
 */
test('Create Reference on a Resource makes a Reference Resource of it and names it after its Target', async ({
  page,
}) => {
  await page.goto('/');
  await selectCanvas(page, 'Collection 1');
  await expect(nodeByTitle(page, 'A').first()).toBeVisible();
  await settled(page);
  const nodes = await page.locator('.react-flow__node').count();

  const menu = await resourceActions(page, 'B');
  await menu.getByRole('menuitem', { name: 'Create Reference' }).click();

  const title = page.getByRole('textbox', { name: 'Resource title' });
  await expect(title).toBeFocused();
  await expect(title).toHaveValue('B');
  await title.press('Escape');

  // Two Resources called B now, and the second is the Reference Resource: the Title is copied
  // once and the two are independent afterwards, so nothing here is a link.
  await expect(page.locator('.react-flow__node')).toHaveCount(nodes + 1);
  await expect(nodeByTitle(page, 'B')).toHaveCount(2);
  await expect(selectedCanvas(page)).toContainText('Collection 1');
  await expect(page.getByTestId('persistence-status')).toHaveAttribute('data-revision', '1');
});

/**
 * The whole gesture: the Reference Resource is renamed by the editor its creation opens, and
 * the Target keeps its own name.
 *
 * The Titles agree at creation and diverge freely afterwards, which is the same
 * rule the Space and Space Resource pair follows.
 */
test('a Reference Resource is renamed by the shared Title editor creation begins', async ({
  page,
}) => {
  await page.goto('/');
  await selectCanvas(page, 'Collection 1');
  await expect(nodeByTitle(page, 'A').first()).toBeVisible();
  await settled(page);

  const menu = await resourceActions(page, 'B');
  await menu.getByRole('menuitem', { name: 'Create Reference' }).click();

  const title = page.getByRole('textbox', { name: 'Resource title' });
  await expect(title).toHaveValue('B');
  await expect(title).toBeFocused();
  await title.fill('Recap');
  await title.press('Enter');

  await expect(nodeByTitle(page, 'Recap')).toHaveCount(1);
  // The Target keeps its own: one Resource called B, the one that was always there.
  await expect(nodeByTitle(page, 'B')).toHaveCount(1);
  await expect(page.getByTestId('persistence-status')).toHaveAttribute('data-revision', '2');
  await expect(page.getByTestId('persistence-status')).toHaveText('Persisted');

  // And the rename outlives the editor rather than being held by it.
  await quiescent(page);
  await expect(nodeByTitle(page, 'Recap')).toHaveCount(1);
  await expect(page.getByTestId('persistence-status')).toHaveAttribute('data-revision', '2');
});

/**
 * The rename is a pending field, so Escape discards it — one press, no field
 * intercepting it (ADR 0048).
 *
 * The Reference Resource itself is *not* a pending field and does not go with it: it was
 * created on the press, one revision earlier, and Escape here discards a draft
 * rather than undoing an Edit. That is the whole point of the test — the two are
 * told apart, and only one of them is a draft.
 */
test('Escape discards a Reference Resource rename without undoing the Reference Resource', async ({
  page,
}) => {
  await page.goto('/');
  await selectCanvas(page, 'Collection 1');
  await expect(nodeByTitle(page, 'A').first()).toBeVisible();
  await settled(page);

  const menu = await resourceActions(page, 'B');
  await menu.getByRole('menuitem', { name: 'Create Reference' }).click();
  const title = page.getByRole('textbox', { name: 'Resource title' });
  await title.fill('Recap');

  await title.press('Escape');

  await quiescent(page);
  await expect(nodeByTitle(page, 'Recap')).toHaveCount(0);
  await expect(nodeByTitle(page, 'B')).toHaveCount(2);
  await expect(page.getByTestId('persistence-status')).toHaveAttribute('data-revision', '1');
});

test('the Resource menu groups Create Reference, Connect, Full View and Present from here, both copy links, then Remove and Delete', async ({
  page,
}) => {
  await page.goto('/');
  await selectCanvas(page, 'Collection 1');
  await expect(nodeByTitle(page, 'A').first()).toBeVisible();
  await settled(page);

  const menu = await resourceActions(page, 'B');
  await expectMenuGroups(menu, [
    ['Create Reference'],
    ['Connect to Resource'],
    ['Read in Full View', 'Present from here'],
    ['Copy link to Resource in Map', 'Copy link to Resource'],
    ['Remove from Map', 'Delete from Space'],
  ]);
});

/**
 * The dropdown and the context menu draw the identical list
 * (`EntityActionItems`), so the actions control and a right click on the
 * Resource itself offer the same ordered menu — asserted here by opening both.
 */
test(
  'a Resource opens the same ordered menu from its actions control and a right click',
  { tag: '@parity:canvas-resource-actions-menu' },
  async ({ page }) => {
    await page.goto('/');
    await selectCanvas(page, 'Collection 1');
    await expect(nodeByTitle(page, 'A').first()).toBeVisible();
    await settled(page);

    const groups = [
      ['Create Reference'],
      ['Connect to Resource'],
      ['Read in Full View', 'Present from here'],
      ['Copy link to Resource in Map', 'Copy link to Resource'],
      ['Remove from Map', 'Delete from Space'],
    ];

    await expectMenuGroups(await resourceActions(page, 'B'), groups);
    await page.keyboard.press('Escape');
    await expect(page.getByRole('menu')).toHaveCount(0);

    await nodeByTitle(page, 'B').first().click({ button: 'right' });
    await expectMenuGroups(page.getByRole('menu'), groups);
  },
);

/**
 * **Present and unavailable on a Reference Resource, not absent.**
 *
 * ADR 0070 forbids a Reference Resource of a Reference Resource, and a Reference Resource is otherwise a regular
 * Resource — so the menu stays consistent with every other Resource's, and the greyed
 * row is where the product says that referencing terminates. Create Reference
 * leads its group as on every other Resource.
 */
test('Create Reference is drawn unavailable on a Reference Resource, still leading its menu', async ({
  page,
}) => {
  await page.goto('/');
  await selectCanvas(page, 'Collection 1');
  await expect(nodeByTitle(page, 'A').first()).toBeVisible();
  await settled(page);

  const first = await resourceActions(page, 'B');
  await first.getByRole('menuitem', { name: 'Create Reference' }).click();
  const title = page.getByRole('textbox', { name: 'Resource title' });
  await title.fill('Reference Resource of B');
  await title.press('Enter');
  await settled(page);

  const menu = await resourceActions(page, 'Reference Resource of B');
  const row = menu.getByRole('menuitem', { name: /^Create Reference/ });
  await expect(row).toBeVisible();
  await expect(row).toHaveAttribute('aria-disabled', 'true');
  await expectMenuGroups(menu, [
    [/^Create Reference/],
    ['Connect to Resource'],
    // A Resource created just now is on no Graph, so it has nowhere to present
    // from.
    ['Read in Full View', /^Present from here/],
    ['Copy link to Resource in Map', 'Copy link to Resource', 'Copy link to Target'],
    ['Remove from Map', 'Delete from Space'],
  ]);
});

/**
 * Copy link to Target copies the Target's own canonical Resource address, not a
 * within-Map one — the Target is frequently absent from the Map the
 * Reference Resource itself lives on.
 */
const FIXTURE_SPACE_ID = uuidSchema.parse('00000000-0000-4000-8000-000000000040');
const RESOURCE_B_ID = uuidSchema.parse('00000000-0000-4000-8000-000000000003');

test('Copy link to Target on a Reference Resource copies its Target’s own address', async ({
  page,
}) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', {
      value: {
        writeText: (value: string) => {
          sessionStorage.setItem('copied-product-url', value);
          return Promise.resolve();
        },
        readText: () => Promise.resolve(sessionStorage.getItem('copied-product-url') ?? ''),
      },
    });
  });
  await page.goto('/');
  await selectCanvas(page, 'Collection 1');
  await expect(nodeByTitle(page, 'B').first()).toBeVisible();
  await settled(page);

  const first = await resourceActions(page, 'B');
  await first.getByRole('menuitem', { name: 'Create Reference' }).click();
  const title = page.getByRole('textbox', { name: 'Resource title' });
  await title.fill('Reference Resource of B');
  await title.press('Enter');
  await settled(page);

  const menu = await resourceActions(page, 'Reference Resource of B');
  await menu.getByRole('menuitem', { name: /^Copy link to Target/ }).click();

  await expect
    .poll(() => page.evaluate(() => navigator.clipboard.readText()))
    .toBe(
      `${new URL(page.url()).origin}${productDestinationPath({
        kind: 'resource',
        spaceId: FIXTURE_SPACE_ID,
        resourceId: RESOURCE_B_ID,
      })}`,
    );
});

/**
 * Shape… is one Edit that the canvas redraws the Active Graph's Edges with,
 * and choosing the head shape the Graph already has is no Edit (ADR 0105).
 * Long stores none, so it draws — and Shape… marks — the arrow.
 */
test(
  'changing the Active Graph head shape redraws its Edges and persists',
  { tag: '@parity:command-dock-changes-graph-head-shape' },
  async ({ page }) => {
    await page.goto('/');
    await selectCanvas(page, 'Collection 1');
    await expect(nodeByTitle(page, 'A').first()).toBeVisible();
    await settled(page);
    const longAToB = page.locator(
      '.react-flow__edge[data-id="00000000-0000-4000-8000-000000000023::00000000-0000-4000-8000-000000000002::00000000-0000-4000-8000-000000000003"]',
    );
    expect(await drawnHeadShape(longAToB)).toBe('arrow');
    const status = page.getByTestId('persistence-status');
    const revision = (await status.getAttribute('data-revision')) ?? '';

    const current = await openGraphHeadShapePicker(page);
    await expect(
      current.getByRole('menuitemradio', { name: 'Arrow', exact: true }),
    ).toHaveAttribute('aria-checked', 'true');
    await current.getByRole('menuitemradio', { name: 'Arrow', exact: true }).click();
    await expect(page.getByRole('menu')).toHaveCount(0);
    await settled(page);
    await expect(page.getByTestId('persistence-status')).toHaveAttribute('data-revision', revision);

    // One revision past the start: the Arrow choice committed nothing.
    await changeActiveGraphHeadShape(page, 'Vee');
    await expect(page.getByRole('menu')).toHaveCount(0);
    await expect(status).toHaveAttribute('data-revision', String(Number(revision) + 1));
    await expect.poll(() => drawnHeadShape(longAToB)).toBe('vee');

    await page.reload();
    await selectCanvas(page, 'Collection 1');
    await expect.poll(() => drawnHeadShape(longAToB)).toBe('vee');
    const reopened = await openGraphHeadShapePicker(page);
    await expect(reopened.getByRole('menuitemradio', { name: 'Vee', exact: true })).toHaveAttribute(
      'aria-checked',
      'true',
    );
  },
);

test(
  'recolouring the Active Graph persists through the swatch picker',
  { tag: '@parity:command-dock-recolors-graph-through-swatch-picker' },
  async ({ page }) => {
    await page.goto('/');
    await selectCanvas(page, 'Collection 1');
    await expect(nodeByTitle(page, 'A').first()).toBeVisible();
    await settled(page);

    const handle = authoringHandle(nodeByTitle(page, 'A').first(), 'source', 'right');
    const before = await handle.evaluate((element) => getComputedStyle(element).backgroundColor);
    const revision = await page.getByTestId('persistence-status').getAttribute('data-revision');

    await recolorActiveGraph(page, 'Orange');

    await expect(page.getByTestId('persistence-status')).not.toHaveAttribute(
      'data-revision',
      revision ?? '',
    );
    const after = await handle.evaluate((element) => getComputedStyle(element).backgroundColor);
    expect(after).not.toBe(before);
    await expect(presentControl(page)).toBeVisible();
  },
);

test('a Mermaid draft and a refused Markdown Save survive independent Map authoring', async ({
  page,
}) => {
  await page.goto('/');
  await selectCanvas(page, 'Collection 1');
  await settled(page);
  const a = nodeByTitle(page, 'A').first();
  await (await controls(a)).getByRole('button', { name: 'Edit Resource A' }).click();
  const source = page.getByRole('textbox', { name: 'Markdown source of A' });
  await source.fill('Kept through authoring');
  await openResource(nodeByTitle(page, 'B').first(), 'B');
  await createResource(page, 'Mermaid Resource');
  const title = page.getByRole('textbox', { name: 'Resource title' });
  await expect(title).toBeFocused();
  await title.fill('Sequence');
  await title.press('Enter');
  const diagram = nodeByTitle(page, 'Sequence').first();
  await (await controls(diagram)).getByRole('button', { name: 'Edit Resource Sequence' }).click();
  const mermaid = page.getByRole('textbox', { name: 'Mermaid source of Sequence' });
  await mermaid.fill('flowchart LR\nA --> B');
  await page.getByRole('tab', { name: /^A/u }).click();
  await expect(source).toBeFocused();
  await page.route(
    (url) => url.pathname === '/assets',
    (route) => route.fulfill({ status: 500 }),
    { times: 1 },
  );
  await editorPaneSave(page, 'A').click();
  await expect(editorPane(page, 'A').getByRole('alert')).toContainText('Save refused');
  await expect(source).toBeFocused();
  await editorPaneSave(page, 'A').click();
  await expect(mermaid).toBeFocused();
  await expect(mermaid).toContainText('A --> B');
  const beforeSequence = await persistedRevision(page);
  await editorPaneSave(page, 'Sequence').click();
  await expect(mermaid).toHaveCount(0);
  await persistedAt(page, beforeSequence + 1);
  const drawnNodes = diagram.locator('svg[aria-roledescription] .node');
  await expect(drawnNodes).toHaveCount(2, { timeout: 20000 });
  await page.reload();
  await expect(drawnNodes).toHaveCount(2, { timeout: 20000 });
  await openResource(a, 'A');
  await expect(a).toContainText('Kept through authoring');
  await expect(
    (await controls(nodeByTitle(page, 'B').first())).getByRole('button', {
      name: 'Close Resource B',
    }),
  ).toBeVisible();
});
