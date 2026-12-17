import { expect, test, type Locator, type Page } from '@playwright/test';

/**
 * The Editor Drawer's stable story (ADR 0192, ADR 0193): the behaviour that
 * needs a browser's layout, pointer and storage, on the production
 * `SourceEditDrawer` over a Markdown Resource drawn by its plugin.
 */

const story = (name: string): string => `/?story=components--editor-drawer--${name}&mode=preview`;

const drawer = (page: Page): Locator => page.getByRole('region', { name: 'Editing Field notes' });
const container = (page: Page): Locator => page.getByTestId('editor-drawer-container');
const edge = (page: Page): Locator => page.getByRole('separator', { name: 'Resize editor' });
const source = (page: Page): Locator =>
  page.getByRole('textbox', { name: 'Markdown source of Field notes' });

/** A tab's close control: a pointer target alone, hidden from assistive technology. */
const closeControl = (page: Page): Locator =>
  drawer(page).locator('button[aria-label="Close Field notes"]');

const box = async (locator: Locator) => {
  const found = await locator.boundingBox();
  if (found === null) throw new Error('The element is not drawn.');
  return found;
};

/** Open the story and begin the edit from the Resource's rail, as an author does. */
const beginEdit = async (page: Page, name: string): Promise<void> => {
  await page.goto(story(name));
  await page.getByRole('button', { name: 'Edit Resource Field notes' }).click({ timeout: 20_000 });
  await expect(source(page)).toBeFocused();
};

/** Drag the Editor Drawer's inner edge `by` pixels across, as an author resizes it. */
const dragEdge = async (page: Page, by: number): Promise<void> => {
  const grip = await box(edge(page));
  await page.mouse.move(grip.x + grip.width / 2, grip.y + grip.height / 2);
  await page.mouse.down();
  await page.mouse.move(grip.x + grip.width / 2 + by, grip.y + grip.height / 2, { steps: 6 });
  await page.mouse.up();
};

/** The Editor Drawer once it has stopped sliding in, moving sides or resizing. */
const settled = async (page: Page) => {
  let previous = { x: Number.NaN, width: Number.NaN };
  await expect
    .poll(async () => {
      const { x, width } = await box(drawer(page));
      const still = x === previous.x && width === previous.width;
      previous = { x, width };
      return still;
    })
    .toBe(true);
  return box(drawer(page));
};

test(
  'shares the right of its container, traps no focus, and Escape or a press outside leave it standing',
  { tag: '@parity:editor-pane-splits-without-trapping-or-dismissing' },
  async ({ page }) => {
    await beginEdit(page, 'desktop');
    const [drawn, over] = [await settled(page), await box(container(page))];
    expect(Math.round(drawn.x + drawn.width)).toBe(Math.round(over.x + over.width));
    expect(drawn.width).toBeLessThan(over.width);

    // The Resource behind it takes a press, and the Editor Drawer stays.
    const heading = page.getByRole('heading', { name: 'Field notes', exact: true }).first();
    await heading.click();
    await expect(drawer(page)).toBeVisible();

    // Escape in the editor discards nothing and leaves the Editor Drawer standing.
    await source(page).focus();
    await page.keyboard.type('Kept. ');
    await source(page).press('Escape');
    await expect(drawer(page)).toBeVisible();
    await expect(source(page)).toContainText('Kept.');

    // Non-modal: Shift+Tab walks from the editor out of the Editor Drawer,
    // back to the Resource it is rendered after. Nothing follows the Editor
    // Drawer here, so forwards there is nowhere in the page to go. The Editor
    // Drawer is placed inside its container, so arriving on the Resource is
    // the proof, not arriving in the container.
    const resource = page.getByRole('group', { name: 'Field notes on the canvas' });
    const onResource = () =>
      resource.evaluate((element) => element.contains(document.activeElement));
    for (let press = 0; press < 8 && !(await onResource()); press += 1)
      await page.keyboard.press('Shift+Tab');
    expect(await onResource()).toBe(true);
    await expect(drawer(page)).toBeVisible();
  },
);

test(
  'moves to the left edge and resizes by its edge, and opens there at that width after a reload',
  { tag: '@parity:editor-drawer-moves-resizes-and-remembers' },
  async ({ page }) => {
    await beginEdit(page, 'desktop');
    const before = await settled(page);

    await page.getByRole('button', { name: 'Dock editor on the left' }).click();
    const over = await box(container(page));
    const moved = await settled(page);
    expect(Math.round(moved.x)).toBe(Math.round(over.x));

    await dragEdge(page, 140);
    const resized = await settled(page);
    expect(resized.width).toBeGreaterThan(before.width + 100);
    // Dragging the edge resizes it and nothing else: it does not swipe away.
    expect(Math.round(resized.x)).toBe(Math.round(over.x));

    await beginEdit(page, 'desktop');
    const again = await settled(page);
    expect(Math.round(again.x)).toBe(Math.round(over.x));
    expect(Math.round(again.width)).toBe(Math.round(resized.width));
    await expect(page.getByRole('button', { name: 'Dock editor on the right' })).toBeVisible();
  },
);

test('opens at the width it was resized to after its edit closes and another starts', async ({
  page,
}) => {
  await beginEdit(page, 'desktop');
  await settled(page);
  // A width is remembered when the author drags the edge.
  await dragEdge(page, -140);
  const resized = await settled(page);

  await closeControl(page).click();
  await expect(drawer(page)).toHaveCount(0);
  await page.getByRole('button', { name: 'Edit Resource Field notes' }).click();

  expect(Math.round((await settled(page)).width)).toBe(Math.round(resized.width));
});

test('keeps its width between a floor and a strip of its container it always leaves', async ({
  page,
}) => {
  await beginEdit(page, 'desktop');
  await settled(page);
  const over = await box(container(page));

  await edge(page).focus();
  await page.keyboard.press('End');
  for (let press = 0; press < 60; press += 1) await page.keyboard.press('ArrowRight');
  expect(Math.round((await settled(page)).width)).toBe(320);

  await page.keyboard.press('Home');
  for (let press = 0; press < 60; press += 1) await page.keyboard.press('ArrowLeft');
  // The strip is 300px wide, give or take the edge's own pixel.
  const clear = (await settled(page)).x - over.x;
  expect(clear).toBeGreaterThanOrEqual(299);
  expect(clear).toBeLessThanOrEqual(301);
});

test('a drag across the editor selects text and leaves the Editor Drawer where it is', async ({
  page,
}) => {
  await beginEdit(page, 'desktop');
  const before = await settled(page);

  const text = await box(source(page));
  await page.mouse.move(text.x + 80, text.y + 40);
  await page.mouse.down();
  await page.mouse.move(text.x + 320, text.y + 40, { steps: 6 });
  await page.mouse.up();

  expect(await settled(page)).toEqual(before);
});

test(
  'in a narrow container it takes the whole width, below the Map with a resizable divider',
  { tag: '@parity:editor-pane-stacks-when-narrow' },
  async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await beginEdit(page, 'phone');

    // The container's own border, which the Editor Drawer is drawn inside.
    const BORDER = 1;
    const [drawn, over] = [await settled(page), await box(container(page))];
    expect(Math.round(drawn.x)).toBe(Math.round(over.x) + BORDER);
    expect(Math.round(drawn.width)).toBe(Math.round(over.width) - 2 * BORDER);
    await expect(edge(page)).toHaveAttribute('aria-orientation', 'horizontal');
    expect(drawn.height / over.height).toBeCloseTo(0.4, 2);
    await edge(page).press('ArrowUp');
    const taller = await settled(page);
    expect(taller.height).toBeGreaterThan(drawn.height);
    await closeControl(page).click();
    await expect(drawer(page)).toHaveCount(0);
    await page.getByRole('button', { name: 'Edit Resource Field notes' }).click();
    expect(Math.round((await settled(page)).height)).toBe(Math.round(taller.height));
    await expect(page.getByRole('button', { name: /^Dock editor/ })).toHaveCount(0);
  },
);
test('retains the draft and independent dimensions across orientation changes', async ({
  page,
}) => {
  await beginEdit(page, 'desktop');
  await dragEdge(page, -100);
  const desktop = await settled(page);
  await source(page).fill('Keep this draft');
  await page.setViewportSize({ width: 320, height: 750 });
  await expect(edge(page)).toHaveAttribute('aria-orientation', 'horizontal');
  const grip = await box(edge(page));
  await page.mouse.move(grip.x + 20, grip.y + grip.height / 2);
  await page.mouse.down();
  await page.mouse.move(grip.x + 20, grip.y - 55, { steps: 6 });
  await page.mouse.up();
  const stacked = await settled(page);
  expect(stacked.height).toBeGreaterThan(340);
  await page.setViewportSize({ width: 1280, height: 720 });
  expect(Math.round((await settled(page)).width)).toBe(Math.round(desktop.width));
  await page.setViewportSize({ width: 390, height: 844 });
  expect(Math.round((await settled(page)).height)).toBe(Math.round(stacked.height));
  await expect(source(page)).toContainText('Keep this draft');
});

test('keeps the editor, its caret, scroll and an open discard question across orientation changes', async ({
  page,
}) => {
  await beginEdit(page, 'desktop');
  await settled(page);
  const lines = Array.from({ length: 200 }, (_, line) => `Line ${String(line + 1)}`);
  await source(page).fill(lines.join('\n'));
  await page.keyboard.press('ControlOrMeta+Home');
  for (let press = 0; press < 39; press += 1) await page.keyboard.press('ArrowDown');
  await page.keyboard.press('End');
  const scroller = drawer(page).locator('.cm-scroller');
  const scrollTop = () => scroller.evaluate((element) => element.scrollTop);
  // The editor brings the caret into view first; the scroll is set after it.
  await expect.poll(scrollTop).toBeGreaterThan(0);
  await scroller.evaluate((element) => {
    element.scrollTop = 600;
  });
  await expect.poll(scrollTop).toBe(600);
  await drawer(page).evaluate((element) => {
    element.dataset['probe'] = 'kept';
  });
  const tab = page.getByRole('tab', { name: /^Field notes/ });
  await expect(tab).toHaveAttribute('aria-selected', 'true');

  await page.setViewportSize({ width: 390, height: 844 });
  await expect(edge(page)).toHaveAttribute('aria-orientation', 'horizontal');
  await settled(page);
  // The same editor, not a new one drawn in its place.
  await expect(drawer(page)).toHaveAttribute('data-probe', 'kept');
  await expect(tab).toHaveAttribute('aria-selected', 'true');
  await expect(source(page)).toBeFocused();
  expect(await scrollTop()).toBe(600);
  await page.keyboard.type('X');
  await expect(source(page)).toContainText('Line 40X');

  await closeControl(page).click();
  const question = page.getByRole('alertdialog', { name: 'Discard your changes to Field notes?' });
  await expect(question).toBeVisible();
  await page.setViewportSize({ width: 1280, height: 720 });
  // The open question hides the page behind it from assistive technology.
  await expect(
    page.getByRole('separator', { name: 'Resize editor', includeHidden: true }),
  ).toHaveAttribute('aria-orientation', 'vertical');
  await expect(question).toBeVisible();
  await question.getByRole('button', { name: 'Keep editing' }).click();
  await expect(drawer(page)).toHaveAttribute('data-probe', 'kept');
  await expect(source(page)).toContainText('Line 40X');
});
