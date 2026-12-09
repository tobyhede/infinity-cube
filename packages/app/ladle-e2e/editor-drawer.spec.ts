import { expect, test, type Locator, type Page } from '@playwright/test';

/**
 * The Editor Drawer's review story (ADR 0192, issue #714): the behaviour that
 * needs a browser's layout, pointer and storage. It is staged in
 * `stories/review`, so nothing here is a parity claim.
 */

const story = (name: string): string => `/?story=review--editor-drawer--${name}&mode=preview`;

const drawer = (page: Page): Locator => page.getByRole('region', { name: 'Editing Field notes' });
const canvas = (page: Page): Locator => page.getByTestId('canvas');
const edge = (page: Page): Locator => page.getByRole('separator', { name: 'Resize editor' });
const source = (page: Page): Locator =>
  page.getByRole('textbox', { name: 'Source of Field notes' });

/**
 * A tab's close control: a pointer target alone, hidden from assistive
 * technology, so it is found with hidden elements included.
 */
const closeControl = (page: Page, name: string): Locator =>
  page.getByRole('button', { name: `Close ${name}`, includeHidden: true });

/** The canvas's own border, which the drawer is drawn inside. */
const BORDER = 1;

const box = async (locator: Locator) => {
  const found = await locator.boundingBox();
  if (found === null) throw new Error('The element is not drawn.');
  return found;
};

/** The drawer once it has stopped sliding in or moving sides. */
const settled = async (page: Page) => {
  let previous = Number.NaN;
  await expect
    .poll(async () => {
      const { x } = await box(drawer(page));
      const still = x === previous;
      previous = x;
      return still;
    })
    .toBe(true);
  return box(drawer(page));
};

test('floats over the canvas on the right, with the caret in the editor and the canvas still usable', async ({
  page,
}) => {
  await page.goto(story('desktop'));
  await expect(source(page)).toBeFocused();

  const [drawn, over] = [await settled(page), await box(canvas(page))];
  expect(Math.round(drawn.x + drawn.width)).toBe(Math.round(over.x + over.width) - BORDER);
  expect(drawn.width).toBeLessThan(over.width);

  await page.getByRole('button', { name: 'Reading list' }).click();
  await expect(page.getByRole('status', { name: 'Last pressed' })).toHaveText('Reading list');
  await expect(drawer(page)).toBeVisible();
});

test('traps no focus: Tab walks out of the drawer', async ({ page }) => {
  await page.goto(story('desktop'));
  await expect(source(page)).toBeFocused();

  await page.getByRole('button', { name: 'Save' }).focus();
  await page.keyboard.press('Tab');
  await page.keyboard.press('Tab');
  await expect(drawer(page).locator(':focus')).toHaveCount(0);
  await expect(drawer(page)).toBeVisible();
});

test('moves to the left edge, and opens there after a reload', async ({ page }) => {
  await page.goto(story('desktop'));
  await settled(page);

  await page.getByRole('button', { name: 'Dock editor on the left' }).click();
  const [moved, over] = [await settled(page), await box(canvas(page))];
  expect(Math.round(moved.x)).toBe(Math.round(over.x) + BORDER);

  await page.reload();
  const again = await settled(page);
  expect(Math.round(again.x)).toBe(Math.round(over.x) + BORDER);
  await expect(page.getByRole('button', { name: 'Dock editor on the right' })).toBeVisible();
});

test('resizes by its edge, and opens at that width after a reload', async ({ page }) => {
  await page.goto(story('desktop'));
  const before = await settled(page);

  const grip = await box(edge(page));
  await page.mouse.move(grip.x + grip.width / 2, grip.y + grip.height / 2);
  await page.mouse.down();
  await page.mouse.move(grip.x - 140, grip.y + grip.height / 2, { steps: 6 });
  await page.mouse.up();

  const after = await settled(page);
  expect(after.width).toBeGreaterThan(before.width + 100);
  // Dragging the edge resizes it and nothing else: it does not swipe away.
  const over = await box(canvas(page));
  expect(Math.round(after.x + after.width)).toBe(Math.round(over.x + over.width) - BORDER);

  await page.reload();
  expect(Math.round((await settled(page)).width)).toBe(Math.round(after.width));
});

test('opens at the width it was resized to after its last edit closes and another starts', async ({
  page,
}) => {
  await page.goto(story('desktop'));
  await settled(page);

  const grip = await box(edge(page));
  await page.mouse.move(grip.x + grip.width / 2, grip.y + grip.height / 2);
  await page.mouse.down();
  await page.mouse.move(grip.x - 140, grip.y + grip.height / 2, { steps: 6 });
  await page.mouse.up();
  const resized = await settled(page);

  await closeControl(page, 'Field notes').click();
  await expect(drawer(page)).toHaveCount(0);
  await page.getByRole('button', { name: 'Edit Resource Field notes' }).click();

  expect(Math.round((await settled(page)).width)).toBe(Math.round(resized.width));
});

test('keeps its width between a floor and a strip of canvas it always leaves', async ({ page }) => {
  await page.goto(story('desktop'));
  await settled(page);
  const over = await box(canvas(page));

  await edge(page).focus();
  await page.keyboard.press('End');
  for (let press = 0; press < 60; press += 1) await page.keyboard.press('ArrowRight');
  expect(Math.round((await settled(page)).width)).toBe(320);

  await page.keyboard.press('Home');
  for (let press = 0; press < 60; press += 1) await page.keyboard.press('ArrowLeft');
  // The strip is 64px wide, give or take the edge's own pixel.
  const clear = (await settled(page)).x - over.x - BORDER;
  expect(clear).toBeGreaterThanOrEqual(63);
  expect(clear).toBeLessThanOrEqual(65);
});

test('a drag across the editor selects text and leaves the drawer where it is', async ({
  page,
}) => {
  await page.goto(story('desktop'));
  const before = await settled(page);

  const text = await box(source(page));
  await page.mouse.move(text.x + 80, text.y + 40);
  await page.mouse.down();
  await page.mouse.move(text.x + 320, text.y + 40, { steps: 6 });
  await page.mouse.up();

  expect(await settled(page)).toEqual(before);
});

test('the notice stays above the drawer, and the drawer stays out of the Command Dock’s band', async ({
  page,
}) => {
  await page.goto(story('desktop'));
  await settled(page);

  // Widen the drawer until it reaches past the Dock as well as under the notice.
  await edge(page).focus();
  for (let press = 0; press < 20; press += 1) await page.keyboard.press('ArrowLeft');
  const [drawn, dock] = [
    await settled(page),
    await box(page.getByRole('toolbar', { name: 'Command Dock' })),
  ];
  expect(drawn.x).toBeLessThan(dock.x);
  expect(drawn.y + drawn.height).toBeLessThanOrEqual(dock.y);

  // A click reaches only what is on top, so each of these is the proof.
  await page.getByRole('button', { name: 'Maps' }).click();
  await page.getByRole('button', { name: 'Save' }).click({ trial: true });
  await page.getByRole('button', { name: /^Dismiss/ }).click();
  await expect(page.getByText('Edits kept in this page only')).toHaveCount(0);
});

test('at phone width it takes the whole canvas, with no edge to resize and no side to choose', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(story('phone'));

  const [drawn, over] = [await settled(page), await box(canvas(page))];
  expect(Math.round(drawn.width)).toBe(Math.round(over.width) - 2 * BORDER);
  await expect(edge(page)).toBeHidden();
  await expect(page.getByRole('button', { name: /^Dock editor/ })).toBeHidden();
  await expect(source(page)).toBeFocused();

  // The Dock does not cover Save, and stays usable itself.
  const dock = await box(page.getByRole('toolbar', { name: 'Command Dock' }));
  expect(drawn.y + drawn.height).toBeLessThanOrEqual(dock.y);
  await page.getByRole('button', { name: 'Save' }).click({ trial: true });
  await page.getByRole('button', { name: 'Maps' }).click();
});

test('in the application it starts below a top Command Dock, with its heading in view', async ({
  page,
}) => {
  await page.goto(story('in-the-application'));

  const drawn = await settled(page);
  const dock = await box(page.locator('.command-dock:visible'));
  expect(drawn.y).toBeGreaterThanOrEqual(dock.y + dock.height);
  await page.getByRole('button', { name: 'Dock editor on the left' }).click({ trial: true });
});

test('Escape discards nothing, and closing a changed edit asks first', async ({ page }) => {
  await page.goto(story('desktop'));
  await expect(source(page)).toBeFocused();

  await page.keyboard.type('A new first line. ');
  await page.keyboard.press('Escape');
  await expect(drawer(page)).toBeVisible();
  await expect(source(page)).toContainText('A new first line.');

  await closeControl(page, 'Field notes').click();
  const question = page.getByRole('alertdialog', { name: 'Discard your changes to Field notes?' });
  await question.getByRole('button', { name: 'Keep editing' }).click();
  await expect(source(page)).toContainText('A new first line.');

  await closeControl(page, 'Field notes').click();
  await question.getByRole('button', { name: 'Discard' }).click();
  await expect(drawer(page)).toHaveCount(0);
});

test('an unchanged edit closes at once, and the tab beside it is selected', async ({ page }) => {
  await page.goto(story('tabbed'));
  await expect(source(page)).toBeFocused();

  await closeControl(page, 'Field notes').click();
  await expect(page.getByRole('tab', { name: 'Field notes' })).toHaveCount(0);
  await expect(page.getByRole('tab', { name: 'Reading list' })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  await expect(page.getByRole('region', { name: 'Editing Reading list' })).toBeVisible();
});

test('the tab list holds only tabs, and Tab leaves it without stopping on a close control', async ({
  page,
}) => {
  await page.goto(story('tabbed'));
  await expect(source(page)).toBeFocused();

  const tabs = page.getByRole('tablist');
  await expect(tabs.getByRole('button')).toHaveCount(0);
  await expect(tabs.getByRole('tab', { name: 'Field notes' })).toHaveAttribute(
    'aria-keyshortcuts',
    'Delete',
  );

  await tabs.getByRole('tab', { name: 'Field notes' }).focus();
  await page.keyboard.press('Tab');
  await expect(tabs.locator(':focus')).toHaveCount(0);
});

test('Delete on a focused tab closes its edit, as its close control does', async ({ page }) => {
  await page.goto(story('tabbed'));
  await expect(source(page)).toBeFocused();

  await page.getByRole('tab', { name: 'Field notes' }).focus();
  await page.keyboard.press('Delete');
  await expect(page.getByRole('tab', { name: 'Field notes' })).toHaveCount(0);
  await expect(page.getByRole('tab', { name: 'Reading list' })).toHaveAttribute(
    'aria-selected',
    'true',
  );
});

test('a parked edit keeps its caret, and selecting its tab puts the caret back there', async ({
  page,
}) => {
  await page.goto(story('tabbed'));
  await expect(source(page)).toBeFocused();
  await page.keyboard.type('Alpha ');

  await page.getByRole('tab', { name: 'Reading list' }).click();
  await expect(page.getByRole('textbox', { name: 'Source of Reading list' })).toBeFocused();
  await page.getByRole('tab', { name: 'Field notes' }).click();

  await expect(source(page)).toBeFocused();
  await page.keyboard.type('Beta ');
  await expect(source(page)).toContainText('Alpha Beta # Field notes');
});

test('closing a parked edit leaves the selected edit selected', async ({ page }) => {
  await page.goto(story('tabbed'));
  await page.getByRole('tab', { name: 'Request flow' }).click();
  await expect(page.getByRole('textbox', { name: 'Source of Request flow' })).toBeFocused();

  await closeControl(page, 'Field notes').click();
  await expect(page.getByRole('tab', { name: 'Field notes' })).toHaveCount(0);
  await expect(page.getByRole('tab', { name: 'Request flow' })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  await expect(page.getByRole('tab', { name: 'Reading list' })).toHaveAttribute(
    'aria-selected',
    'false',
  );
  await expect(page.getByRole('region', { name: 'Editing Request flow' })).toBeVisible();
});

test('the notice takes the corner away from the drawer, whichever side it is docked on', async ({
  page,
}) => {
  await page.goto(story('desktop'));
  const notice = page.getByRole('status').filter({ hasText: 'Edits kept in this page only' });

  const [right, noticed] = [await settled(page), await box(notice)];
  expect(noticed.x + noticed.width).toBeLessThanOrEqual(right.x);

  await page.getByRole('button', { name: 'Dock editor on the left' }).click();
  const left = await settled(page);
  await expect.poll(async () => (await box(notice)).x).toBeGreaterThanOrEqual(left.x + left.width);
});
