import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';
import { editorDrawer, editorDrawerSave } from './editor-drawer';
import { boxOf, dock, nodeByTitle, resourceControls, selectCanvas, settled } from './graph';

/**
 * The Editor Drawer as a surface in the application (ADR 0192): where it is
 * drawn over the canvas, that nothing behind it is inert and it dismisses
 * itself on nothing, and the side and width it remembers. What ends an edit
 * is `editing.spec.ts`'s.
 */

const resize = (page: Page) => page.getByRole('separator', { name: 'Resize editor' });

/** Begin a source edit of Resource A from its rail, and wait for the drawer to stop moving. */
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

/** The drawer's box once it has stopped sliding in or moving sides. */
async function stillBox(page: Page) {
  const drawer = editorDrawer(page, 'A');
  let previous = { x: Number.NaN, width: Number.NaN };
  await expect
    .poll(async () => {
      const { x, width } = await boxOf(drawer, 'the Editor Drawer');
      const still = x === previous.x && width === previous.width;
      previous = { x, width };
      return still;
    })
    .toBe(true);
  return boxOf(drawer, 'the Editor Drawer');
}

test(
  'the drawer floats over the right of the canvas, traps no focus and dismisses itself on nothing',
  { tag: '@parity:editor-drawer-floats-without-trapping-or-dismissing' },
  async ({ page }) => {
    await page.goto('/');
    const drawer = await beginEdit(page);
    const drawn = await stillBox(page);
    const viewport = page.viewportSize();
    if (viewport === null) throw new Error('The page has no viewport.');
    expect(drawn.x).toBeGreaterThan(viewport.width / 3);
    expect(drawn.width).toBeLessThan(viewport.width);

    // Non-modal: Tab walks from the editor through Save and out of the drawer.
    await page.keyboard.press('Tab');
    await expect(editorDrawerSave(page, 'A')).toBeFocused();
    await page.keyboard.press('Tab');
    await expect
      .poll(() => drawer.evaluate((region) => region.contains(document.activeElement)))
      .toBe(false);
    await expect(drawer).toBeVisible();

    // A press on the canvas behind it reaches the canvas and leaves it standing,
    // and so does Escape in the editor.
    await page.locator('.react-flow__pane').click({ position: { x: 20, y: 20 } });
    await expect(drawer).toBeVisible();
    const source = drawer.getByRole('textbox');
    await source.focus();
    await source.press('Escape');
    await expect(drawer).toBeVisible();
  },
);

test(
  'the drawer opens on the side and at the width it was moved and resized to',
  { tag: '@parity:editor-drawer-moves-resizes-and-remembers' },
  async ({ page }) => {
    await page.goto('/');
    const drawer = await beginEdit(page);
    const before = await stillBox(page);
    const viewport = page.viewportSize();
    if (viewport === null) throw new Error('The page has no viewport.');

    await drawer.getByRole('button', { name: 'Dock editor on the left' }).click();
    const moved = await stillBox(page);
    expect(moved.x + moved.width / 2).toBeLessThan(viewport.width / 2);

    // A width is remembered when the author drags the edge.
    const grip = await boxOf(resize(page), 'the drawer’s edge');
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

test('under a top Command Dock the drawer starts below it, with its heading in reach', async ({
  page,
}) => {
  await page.goto('/');
  await expect(dock(page).getByRole('button', { name: /^Move Command Dock/ })).toHaveAccessibleName(
    'Move Command Dock. Top edge, centre.',
  );
  const drawer = await beginEdit(page);
  const drawn = await stillBox(page);
  const bar = await boxOf(dock(page), 'the top Dock');
  expect(drawn.y).toBeGreaterThanOrEqual(bar.y + bar.height);

  // A trial click succeeds only where nothing covers the control, so the Dock
  // covers neither the tab nor the control that moves the drawer.
  await drawer.getByRole('tab', { name: 'A' }).click({ trial: true });
  await drawer.getByRole('button', { name: 'Dock editor on the left' }).click({ trial: true });
});

test(
  'at phone width the drawer takes the canvas’s width, with no edge to resize and no side to choose',
  { tag: '@parity:editor-drawer-takes-the-whole-width-when-narrow' },
  async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/');
    const drawer = await beginEdit(page);
    const drawn = await stillBox(page);
    expect(drawn.width).toBeGreaterThan(300);
    await expect(resize(page)).toBeHidden();
    await expect(drawer.getByRole('button', { name: /^Dock editor/ })).toHaveCount(0);
  },
);
