import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';
import { editorDrawer, editorDrawerSave } from './editor-drawer';
import { boxOf, dock, nodeByTitle, resourceControls, selectCanvas, settled } from './graph';

/**
 * The Editor Pane as a surface in the application (ADR 0198): where it is
 * drawn beside the canvas, that the Map stays interactive and it dismisses
 * itself on nothing, and the side and width it remembers. What ends an edit
 * is `editing.spec.ts`'s.
 */

const resize = (page: Page) => page.getByRole('separator', { name: 'Resize editor' });

/** The Map’s share of the split. */
const graphArea = (page: Page) => page.locator('.graph-area');

/** Begin a source edit of Resource A from its rail, and wait for the Editor Pane to stop moving. */
async function beginEdit(page: Page) {
  await selectCanvas(page, 'Collection 1');
  await settled(page);
  const resource = nodeByTitle(page, 'A').first();
  await (
    await resourceControls(page, resource)
  )
    .getByRole('button', { name: 'Edit Resource A' })
    .click();
  const drawer = editorDrawer(page, 'A');
  await expect(drawer.getByRole('textbox')).toBeFocused();
  return drawer;
}

/** The Editor Pane's box once it has stopped moving sides or resizing. */
async function stillBox(page: Page) {
  const drawer = editorDrawer(page, 'A');
  let previous = { x: Number.NaN, width: Number.NaN };
  await expect
    .poll(async () => {
      const { x, width } = await boxOf(drawer, 'the Editor Pane');
      const still = x === previous.x && width === previous.width;
      previous = { x, width };
      return still;
    })
    .toBe(true);
  return boxOf(drawer, 'the Editor Pane');
}

test(
  'the Editor Pane opens beside the Map on the right, traps no focus and dismisses itself on nothing',
  { tag: '@parity:editor-pane-splits-without-trapping-or-dismissing' },
  async ({ page }) => {
    await page.goto('/');
    const drawer = await beginEdit(page);
    const drawn = await stillBox(page);
    // The default Dock lies along the top edge, so it insets neither side, and
    // the Editor Pane starts at the Map's right edge.
    await expect(dock(page)).toHaveAttribute('data-orientation', 'horizontal');
    const canvas = await boxOf(graphArea(page), 'the canvas');
    expect(Math.abs(drawn.x - canvas.x - canvas.width)).toBeLessThan(2);
    expect(drawn.width / (canvas.width + drawn.width)).toBeCloseTo(0.4, 2);
    expect(drawn.width).toBeLessThan(canvas.width);

    // Non-modal: Tab walks from the editor through Save and out of the Editor Pane,
    // and Shift+Tab walks from the editor back onto the adjacent canvas.
    const source = drawer.getByRole('textbox');
    await page.keyboard.press('Tab');
    await expect(editorDrawerSave(page, 'A')).toBeFocused();
    await page.keyboard.press('Tab');
    await expect
      .poll(() => drawer.evaluate((region) => region.contains(document.activeElement)))
      .toBe(false);
    await source.focus();
    const onCanvas = () =>
      page.locator('.react-flow').evaluate((flow) => flow.contains(document.activeElement));
    for (let press = 0; press < 8 && !(await onCanvas()); press += 1)
      await page.keyboard.press('Shift+Tab');
    expect(await onCanvas()).toBe(true);
    await expect(drawer).toBeVisible();

    // A press on the canvas beside it leaves it standing, and Escape in the
    // editor leaves it standing and discards nothing.
    await page.locator('.react-flow__pane').click({ position: { x: 20, y: 140 } });
    await expect(drawer).toBeVisible();
    await source.focus();
    await page.keyboard.type('Kept. ');
    await source.press('Escape');
    await expect(drawer).toBeVisible();
    await expect(source).toContainText('Kept.');
  },
);

test(
  'the Editor Pane opens on the side and at the width it was moved and resized to',
  { tag: '@parity:editor-drawer-moves-resizes-and-remembers' },
  async ({ page }) => {
    await page.goto('/');
    const drawer = await beginEdit(page);
    const before = await stillBox(page);
    // The default Dock lies along the top edge, so it insets neither side.
    await expect(dock(page)).toHaveAttribute('data-orientation', 'horizontal');
    const canvas = await boxOf(graphArea(page), 'the canvas');

    await drawer.getByRole('button', { name: 'Dock editor on the left' }).click();
    const moved = await stillBox(page);
    expect(Math.round(moved.x)).toBe(Math.round(canvas.x));

    // A width is remembered when the author drags the edge.
    const grip = await boxOf(resize(page), 'the Editor Pane’s edge');
    await page.mouse.move(grip.x + grip.width / 2, grip.y + grip.height / 2);
    await page.mouse.down();
    await page.mouse.move(grip.x + grip.width / 2 + 140, grip.y + grip.height / 2, { steps: 6 });
    await page.mouse.up();
    const resized = await stillBox(page);
    expect(resized.width).toBeGreaterThan(before.width + 100);

    await page.reload();
    await beginEdit(page);
    const again = await stillBox(page);
    expect(Math.round(again.x)).toBe(Math.round(resized.x));
    expect(Math.round(again.width)).toBe(Math.round(resized.width));
    await expect(
      editorDrawer(page, 'A').getByRole('button', { name: 'Dock editor on the right' }),
    ).toBeVisible();
  },
);

test('beside a top Command Dock the Editor Pane starts to its right, with its heading in reach', async ({
  page,
}) => {
  await page.goto('/');
  await expect(dock(page).getByRole('button', { name: /^Move Command Dock/ })).toHaveAccessibleName(
    'Move Command Dock. Top edge, centre.',
  );
  const drawer = await beginEdit(page);
  const drawn = await stillBox(page);
  const bar = await boxOf(dock(page), 'the top Dock');
  expect(drawn.x).toBeGreaterThanOrEqual(bar.x + bar.width);

  // A trial click succeeds only where nothing covers the control, so the Dock
  // covers neither the tab nor the control that moves the Editor Pane.
  await drawer.getByRole('tab', { name: 'A' }).click({ trial: true });
  await drawer.getByRole('button', { name: 'Dock editor on the left' }).click({ trial: true });
});

test(
  'at phone width the Editor Pane takes the canvas’s width, with a vertical split and no side to choose',
  { tag: '@parity:editor-pane-stacks-when-narrow' },
  async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/');
    const drawer = await beginEdit(page);
    const drawn = await stillBox(page);
    // The Dock lies along an edge at phone width, so it insets neither side,
    // and the Editor Pane spans the canvas from edge to edge.
    await expect(dock(page)).toHaveAttribute('data-orientation', 'horizontal');
    const canvas = await boxOf(graphArea(page), 'the canvas');
    expect(Math.round(drawn.x)).toBe(Math.round(canvas.x));
    expect(Math.round(drawn.x + drawn.width)).toBe(Math.round(canvas.x + canvas.width));
    await expect(resize(page)).toBeVisible();
    expect(drawn.y).toBeGreaterThanOrEqual(canvas.y + canvas.height - 1);
    await expect(drawer.getByRole('button', { name: /^Dock editor/ })).toHaveCount(0);

    // A trial click succeeds only where nothing covers the control: the Dock
    // covers no part of Save, and the Editor Pane covers no part of the
    // Dock's own controls.
    await editorDrawerSave(page, 'A').click({ trial: true });
    // The Active Graph stays live through an edit (NV-92), unlike leaving the Map.
    await dock(page)
      .getByRole('button', { name: /^Active Graph: / })
      .click({ trial: true });
  },
);

test('the Dock stays scrollable at the shortest stacked Map height', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await beginEdit(page);
  await page.setViewportSize({ width: 320, height: 360 });
  const grip = await boxOf(resize(page), 'divider');
  await page.mouse.move(160, grip.y + grip.height / 2);
  await page.mouse.down();
  await page.mouse.move(160, 0, { steps: 6 });
  await page.mouse.up();
  const bar = dock(page);
  expect(await bar.evaluate((el) => el.scrollHeight - el.clientHeight)).toBeLessThanOrEqual(1);
  for (const button of await bar.getByRole('button', { disabled: false }).all())
    await button.click({ trial: true });
});
