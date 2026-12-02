import { expect, test } from '@playwright/test';
import { PLUGIN_KINDS } from '@project/core';
import { boxOf } from '../e2e/graph';

const STORY = '/?story=surfaces--resources-popover--available-resources&mode=preview';
const story = (name: string) => `/?story=surfaces--resources-popover--${name}&mode=preview`;

test(
  'Resources list draws a row per Resource and narrows the available Resources',
  { tag: '@parity:resources-popover-adds-existing-map-members' },
  async ({ page }) => {
    await page.goto(STORY);

    await page.getByRole('button', { name: 'Resources' }).click();
    await expect(page.getByRole('dialog', { name: 'Resources' })).toBeVisible();

    await expect(page.getByRole('button', { name: /^Add .* to Map$/ })).toHaveCount(5);
    await expect(page.locator('.react-flow__handle')).toHaveCount(0);

    // Every kind starts shown, so narrowing to Reference Resources means pressing the
    // other three off rather than choosing one. Each names the count it is
    // contributing, which is what the glyph alone could not say.
    for (const name of [
      /^Markdown Resources, \d+$/,
      /^Space Resources in this Space, \d+$/,
      /^Spaces in this Meta Space, \d+$/,
    ]) {
      const toggle = page.getByRole('button', { name });
      await expect(toggle).toHaveAttribute('aria-pressed', 'true');
      await toggle.click();
    }
    await expect(page.getByRole('button', { name: 'Add Constraints to Map' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Add Architecture to Map' })).toHaveCount(0);

    await page.getByRole('textbox', { name: 'Search resources' }).fill('missing');
    await expect(page.getByText('No Resources match your search or filters.')).toBeVisible();
  },
);

test(
  'Resources list offers the Meta Space’s Spaces beside the Resources, and the toggle takes them away',
  { tag: '@parity:resources-popover-offers-the-meta-spaces-beside-the-resources' },
  async ({ page }) => {
    await page.goto(story('meta-spaces'));
    await page.getByRole('button', { name: 'Resources' }).click();

    // Interleaved by name rather than sectioned by source: the reader is
    // looking for a name, and the glyph on each row says which it is.
    await expect(page.getByRole('button', { name: /^Add .* to Map$/ })).toHaveCount(7);
    const spaceRow = page.getByRole('button', {
      name: 'Add Blueprint as a new Space Resource to Map',
    });
    await expect(spaceRow).toHaveAttribute('data-space-id', /.+/);

    await expect(spaceRow.locator('[data-icon="space"]')).toBeVisible();
    await expect(
      page
        .getByRole('button', { name: /^Spaces in this Meta Space, \d+$/ })
        .locator('[data-icon="parent"]'),
    ).toBeVisible();
    await expect(
      page
        .getByRole('button', { name: /^Space Resources in this Space, \d+$/ })
        .locator('[data-icon="space"]'),
    ).toBeVisible();

    await spaceRow.click();
    await expect(page.getByText('Added: Blueprint')).toBeVisible();

    await page.getByRole('button', { name: /^Spaces in this Meta Space, \d+$/ }).click();
    await expect(
      page.getByRole('button', { name: 'Add Yardstick as a new Space Resource to Map' }),
    ).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Add Architecture to Map' })).toBeVisible();
  },
);

test(
  'a Space row drags onto the canvas as a Resource row does, and the list stays open',
  { tag: '@parity:resources-popover-drags-a-space-onto-the-canvas' },
  async ({ page }) => {
    await page.goto(story('meta-spaces'));
    await page.getByRole('button', { name: 'Resources' }).click();

    const spaceRow = page.getByRole('button', {
      name: 'Add Blueprint as a new Space Resource to Map',
    });
    await expect(spaceRow).toHaveAttribute('draggable', 'true');
    await expect(spaceRow.locator('.resources-popover__row-grip')).toBeAttached();
    await spaceRow.hover();
    await expect(page.locator('[data-slot="tooltip-content"]')).toContainText('drag to place');

    await spaceRow.dragTo(page.getByRole('button', { name: 'The canvas behind it' }));

    await expect(page.getByText('Added: Blueprint')).toBeVisible();
    await expect(page.getByRole('dialog', { name: 'Resources' })).toBeVisible();
    await expect(page.getByRole('alert')).toHaveCount(0);
  },
);

test(
  'a Resource row ends in Delete from Space, drawn on hover or focus, and a Space row has none',
  { tag: '@parity:resources-popover-offers-delete-from-space-on-a-resource-row' },
  async ({ page }) => {
    await page.goto(story('meta-spaces'));
    await page.getByRole('button', { name: 'Resources' }).click();

    const row = page.getByRole('button', { name: 'Add Architecture to Map' });
    const deleteControl = page.getByRole('button', { name: 'Delete Architecture from Space' });
    // Not drawn on a row nobody is pointing at, and still in the tab order.
    await expect(deleteControl).toHaveCSS('opacity', '0');
    await row.focus();
    await page.keyboard.press('Tab');
    await expect(deleteControl).toBeFocused();
    await expect(deleteControl).toHaveCSS('opacity', '1');
    await deleteControl.blur();
    await expect(deleteControl).toHaveCSS('opacity', '0');
    // Delete is laid over the row: the row keeps its geometry when Delete is drawn.
    const restingRow = await row.boundingBox();
    await row.hover();
    await expect(deleteControl).toHaveCSS('opacity', '1');
    expect(await row.boundingBox()).toEqual(restingRow);

    // At the end of its row, on the row's line, not wrapped beneath it.
    const rowBox = await row.boundingBox();
    const deleteBox = await deleteControl.boundingBox();
    expect(rowBox, 'the row is drawn').not.toBeNull();
    expect(deleteBox, 'the delete control is drawn').not.toBeNull();
    if (rowBox === null || deleteBox === null) return;
    expect(deleteBox.y).toBeGreaterThanOrEqual(rowBox.y - 1);
    expect(deleteBox.y + deleteBox.height).toBeLessThanOrEqual(rowBox.y + rowBox.height + 1);
    expect(deleteBox.x).toBeGreaterThan(rowBox.x + rowBox.width / 2);
    expect(deleteBox.x + deleteBox.width).toBeLessThanOrEqual(rowBox.x + rowBox.width + 1);

    // A Space is not a Resource of this Space, so there is nothing to delete.
    await expect(
      page.getByRole('button', { name: 'Add Blueprint as a new Space Resource to Map' }),
    ).toBeVisible();
    await expect(page.getByRole('button', { name: /^Delete Blueprint/ })).toHaveCount(0);

    // The press asks for the delete; it does not add the Resource.
    await deleteControl.click();
    await expect(page.getByText('Delete requested: Architecture')).toBeVisible();
    await expect(page.getByText('Added: Architecture')).toHaveCount(0);
    await expect(row).toBeVisible();
  },
);

test(
  'a drawn Delete hides the capsules under it, and a drag or a pointer press draws the capsules instead',
  { tag: '@parity:resources-popover-delete-takes-the-place-of-the-capsules' },
  async ({ page }) => {
    await page.goto(story('placed-elsewhere'));
    await page.getByRole('button', { name: 'Resources' }).click();

    const row = page.getByRole('button', { name: 'Add Resource 4 to Map' });
    const deleteControl = page.getByRole('button', { name: 'Delete Resource 4 from Space' });
    const capsule = row.locator('[data-map-id]').first();
    await expect(capsule).toBeVisible();
    await expect(deleteControl).toHaveCSS('opacity', '0');

    await row.hover();
    await expect(deleteControl).toHaveCSS('opacity', '1');
    await expect(capsule).toBeHidden();

    // A drag the canvas stand-in does not take: the row stays in the list.
    await page.mouse.down();
    const canvas = await page.getByRole('button', { name: 'The canvas behind it' }).boundingBox();
    expect(canvas, 'the canvas stand-in is drawn').not.toBeNull();
    if (canvas === null) return;
    await page.mouse.move(canvas.x + canvas.width / 2, canvas.y + canvas.height / 2, {
      steps: 8,
    });
    await expect(deleteControl).toHaveCSS('opacity', '0');
    await expect(capsule).toBeVisible();
    await page.mouse.up();

    // The pressed row keeps focus once the pointer has left it; Delete is the
    // pointer's to draw, so it stays undrawn.
    await expect(row).toBeFocused();
    await expect(deleteControl).toHaveCSS('opacity', '0');
    await expect(capsule).toBeVisible();

    // From the keyboard it is drawn again.
    await page.keyboard.press('Tab');
    await expect(deleteControl).toBeFocused();
    await expect(deleteControl).toHaveCSS('opacity', '1');
    await expect(capsule).toBeHidden();
  },
);

test(
  'a name longer than its row is cut short before the marks at its end',
  { tag: '@parity:resources-popover-cuts-a-long-name-short' },
  async ({ page }) => {
    await page.goto(story('long-names'));
    await page.getByRole('button', { name: 'Resources' }).click();

    for (const name of [
      'A Resource whose name runs far past the width the list can give it',
      'A Space whose name runs far past the width the list can give it',
    ]) {
      const row = page.getByRole('button', { name: new RegExp(`^Add ${name}`) });
      const title = row.getByText(name, { exact: true });
      const rowBox = await row.boundingBox();
      const titleBox = await title.boundingBox();
      expect(rowBox, 'the row is drawn').not.toBeNull();
      expect(titleBox, 'the name is drawn').not.toBeNull();
      if (rowBox === null || titleBox === null) return;
      expect(titleBox.x + titleBox.width).toBeLessThanOrEqual(rowBox.x + rowBox.width);
    }

    // The Resource's name ends before its capsule, and before Delete over it.
    const row = page.getByRole('button', { name: /^Add A Resource whose name/ });
    const titleBox = await row
      .getByText('A Resource whose name runs far past the width the list can give it')
      .boundingBox();
    const capsuleBox = await row.locator('[data-map-id]').boundingBox();
    await row.hover();
    const deleteBox = await page
      .getByRole('button', { name: /^Delete A Resource whose name/ })
      .boundingBox();
    expect(titleBox, 'the name is drawn').not.toBeNull();
    expect(capsuleBox, 'the capsule is drawn').not.toBeNull();
    expect(deleteBox, 'Delete is drawn').not.toBeNull();
    if (titleBox === null || capsuleBox === null || deleteBox === null) return;
    expect(titleBox.x + titleBox.width).toBeLessThanOrEqual(capsuleBox.x);
    expect(titleBox.x + titleBox.width).toBeLessThanOrEqual(deleteBox.x);
  },
);

test(
  'the filter counts what each switch contributes under the current search',
  { tag: '@parity:resources-popover-counts-what-each-filter-contributes' },
  async ({ page }) => {
    await page.goto(STORY);
    await page.getByRole('button', { name: 'Resources' }).click();

    await expect(page.getByRole('button', { name: 'Markdown Resources, 3' })).toBeVisible();

    await page.getByRole('textbox', { name: 'Search resources' }).fill('arch');

    // The count answers the search, not the Space. A number beside a name that
    // disagrees with the rows under it is worse than no number.
    await expect(page.getByRole('button', { name: 'Markdown Resources, 1' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Reference Resources, 0' })).toBeVisible();
    await expect(page.getByRole('button', { name: /^Add .* to Map$/ })).toHaveCount(1);
  },
);

/**
 * The row is one line in a popover of fixed width and gains a toggle with every
 * kind module, so it is measured against the registry rather than a list
 * written here: the next kind that would push a toggle off the panel fails
 * this rather than shipping.
 */
test('every filter toggle sits inside the popover on one line, its count still drawn', async ({
  page,
}) => {
  await page.goto(story('meta-spaces'));
  await page.getByRole('button', { name: 'Resources' }).click();
  const popup = page.getByRole('dialog', { name: 'Resources' });
  await expect(popup).toBeVisible();

  const toggles = popup.getByRole('group', { name: 'Filter the list by kind' }).getByRole('button');
  await expect(toggles).toHaveCount(PLUGIN_KINDS.length + 1);
  const panel = await boxOf(popup, 'the Resources popover');
  expect(panel.width).toBe(288);
  const tops = new Set<number>();
  for (const toggle of await toggles.all()) {
    const box = await boxOf(toggle, 'a filter toggle');
    tops.add(Math.round(box.y));
    // A crowded row shrinks its toggles rather than overflowing, so a box that
    // still fits is not proof the row does.
    expect(box.width).toBe(32);
    expect(box.x).toBeGreaterThanOrEqual(panel.x);
    expect(box.x + box.width).toBeLessThanOrEqual(panel.x + panel.width);
    const count = toggle.locator('.resources-popover__count');
    await expect(count).toBeVisible();
    const badge = await boxOf(count, 'a filter count');
    expect(badge.x + badge.width).toBeLessThanOrEqual(panel.x + panel.width);
    expect(badge.y).toBeGreaterThanOrEqual(panel.y);
  }
  expect(tops.size).toBe(1);
});

test(
  'Resources list tells rows sharing a Space’s name apart by what each adds',
  { tag: '@parity:resources-popover-names-each-space-selection' },
  async ({ page }) => {
    await page.goto(story('space-selections'));
    await page.getByRole('button', { name: 'Resources' }).click();

    const plan = page
      .getByRole('button', { name: 'Add Roadmap to Map' })
      .filter({ hasText: 'Plan · Milestones' });
    await expect(plan).toBeVisible();
    await expect(plan).toHaveAccessibleDescription(/Shows Plan · Milestones/);
    const risks = page
      .getByRole('button', { name: 'Add Roadmap to Map' })
      .filter({ hasText: 'Risks · Security' });
    await expect(risks).toContainText('Risks · Security');
    await expect(risks).toHaveAccessibleDescription(/Also in Deep dive/);
    const space = page.getByRole('button', { name: 'Add Roadmap as a new Space Resource to Map' });
    await expect(space).toContainText('New Space Resource');
  },
);

test(
  'Resources list names an empty Map',
  { tag: '@parity:resources-popover-distinguishes-an-empty-map' },
  async ({ page }) => {
    await page.goto(story('empty'));
    await page.getByRole('button', { name: 'Resources' }).click();
    await expect(page.getByText('Every Resource is already on this Map.')).toBeVisible();
  },
);

test(
  'Resources list keeps a long list searchable and scrollable on a narrow screen',
  { tag: '@parity:resources-popover-scrolls-a-long-list-on-a-narrow-screen' },
  async ({ page }) => {
    await page.setViewportSize({ width: 480, height: 360 });
    await page.goto(story('long-list'));
    await page.getByRole('button', { name: 'Resources' }).click();

    await expect(page.getByRole('textbox', { name: 'Search resources' })).toBeVisible();
    const list = page.locator('.resources-popover__list');
    expect(await list.evaluate((element) => element.scrollHeight > element.clientHeight)).toBe(
      true,
    );
  },
);

test(
  'Resources list trigger is disabled while authoring is unavailable',
  { tag: '@parity:resources-popover-withdraws-while-authoring-is-unavailable' },
  async ({ page }) => {
    await page.goto(story('disabled'));
    await expect(page.getByRole('button', { name: 'Resources' })).toBeDisabled();
  },
);

test(
  'a keyboard Add keeps the reader in the list, on the filter',
  { tag: '@parity:resources-popover-keeps-the-reader-in-the-list-after-a-keyboard-add' },
  async ({ page }) => {
    await page.goto(STORY);
    await page.getByRole('button', { name: 'Resources' }).click();

    const row = page.getByRole('button', { name: 'Add Architecture to Map' });
    await row.focus();
    await row.press('Enter');

    // Activating a row unmounts it, and a popover has no roving list to hand
    // the caret on to — so the surface puts it back in the filter, which is
    // where a reader adding several Resources is going next. The row going is
    // asserted first: it is the premise the focus claim rests on, and a
    // fixture where the row stayed would pass the second line while proving
    // nothing about the first.
    await expect(row).toHaveCount(0);
    await expect(page.getByRole('textbox', { name: 'Search resources' })).toBeFocused();
    await expect(page.getByRole('dialog', { name: 'Resources' })).toBeVisible();
  },
);

test(
  'Resources list keeps an Add refusal on its own surface',
  { tag: '@parity:resources-popover-keeps-an-add-refusal-on-its-surface' },
  async ({ page }) => {
    await page.goto(story('refused'));
    await page.getByRole('button', { name: 'Resources' }).click();
    await page.getByRole('button', { name: 'Add Resource 3 to Map' }).evaluate((button) => {
      button.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      button.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });

    await expect(page.getByRole('alert')).toContainText('This Resource is already in this Map.');
  },
);

test(
  'Resources list remains available beside a retryable persistence failure',
  { tag: '@parity:resources-popover-coexists-with-persistence-failure' },
  async ({ page }) => {
    await page.goto(story('persistence-failure'));
    const notice = page.getByTestId('persistence-failure');
    await expect(notice).toContainText('Your device could not reach the server.');
    await page.getByRole('button', { name: 'Resources' }).click();
    await expect(page.getByRole('dialog', { name: 'Resources' })).toBeVisible();
  },
);

test(
  'Resources list opens, dismisses on Escape, and leaves the surface behind it live',
  { tag: '@parity:resources-popover-opens-and-dismisses-without-locking-the-canvas' },
  async ({ page }) => {
    await page.goto(STORY);

    const trigger = page.getByRole('button', { name: 'Resources' });
    const behind = page.getByRole('button', { name: 'The canvas behind it' });
    const list = page.getByRole('dialog', { name: 'Resources' });

    await expect(list).toHaveCount(0);
    await trigger.click();
    await expect(list).toBeVisible();

    // Escape from inside the list hands focus back to the control that opened
    // it, rather than dropping it on the document.
    await page.keyboard.press('Escape');
    await expect(list).toHaveCount(0);
    await expect(trigger).toBeFocused();

    // The viewport spans the screen so the popup can sit against the edge. A
    // press on the canvas must reach the canvas, not the viewport, and must not
    // dismiss the list — dropping a Resource is exactly that press, and declining
    // that dismissal is the comparison's own reason for this surface.
    await trigger.click();
    await expect(list).toBeVisible();
    await behind.click();
    await expect(page.getByText('Added: canvas')).toBeVisible();
    await expect(list).toBeVisible();
  },
);

test(
  'a Resource placed in another Map carries that Map’s capsule, named on focus and wrapped inside the tooltip',
  { tag: '@parity:resources-popover-marks-where-else-a-resource-is-placed' },
  async ({ page }) => {
    await page.goto(story('placed-elsewhere'));
    await page.getByRole('button', { name: 'Resources' }).click();

    // Resource 3 sits on three of Collection 1's Graphs, Resource 5 on one, and
    // Resource 4 on ten: past the capsule's three dots.
    const three = page.getByRole('button', { name: 'Add Resource 3 to Map' });
    const four = page.getByRole('button', { name: 'Add Resource 4 to Map' });
    const five = page.getByRole('button', { name: 'Add Resource 5 to Map' });
    await expect(three.locator('[data-map-id]')).toHaveCount(1);
    await expect(three.locator('[data-graph-id]')).toHaveCount(3);
    await expect(five.locator('[data-graph-id]')).toHaveCount(1);
    await expect(four.locator('[data-graph-id]')).toHaveCount(3);
    await expect(four.locator('[data-more-graphs]')).toHaveText('+7');
    await expect(three).toHaveAccessibleDescription('Also in Collection 1: Long, Mid, Short');

    // The names reach the keyboard: the tooltip opens on focus, not only hover.
    // Rows sort by name, so Resource 3 is first: the filter group is one tab
    // stop and the first row is the next.
    await page.getByRole('textbox', { name: 'Search resources' }).focus();
    await page.keyboard.press('Tab');
    await page.keyboard.press('Tab');
    await expect(three).toBeFocused();
    const tooltip = page.locator('[data-slot="tooltip-content"]');
    await expect(tooltip).toBeVisible();
    await expect(tooltip).toContainText('Collection 1');
    await expect(tooltip).toContainText('Long');
    await expect(tooltip).toContainText('Short');

    // Resource 4 is the next row, past Resource 3's Delete from Space control.
    // Its ten Graph names wrap inside the tooltip rather than running past it
    // and the viewport.
    await page.keyboard.press('Tab');
    await expect(page.getByRole('button', { name: 'Delete Resource 3 from Space' })).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(four).toBeFocused();
    const dots = tooltip.locator('[data-graph-id]');
    await expect(dots).toHaveCount(10);
    const bounds = await tooltip.boundingBox();
    expect(bounds, 'the tooltip is drawn').not.toBeNull();
    if (bounds === null) return;
    const viewport = page.viewportSize();
    expect(viewport, 'the viewport has a size').not.toBeNull();
    if (viewport === null) return;
    expect(bounds.x + bounds.width, 'the tooltip ends inside the viewport').toBeLessThanOrEqual(
      viewport.width,
    );
    // Each Graph's entry is its dot's parent: the dot and the name beside it.
    for (const dot of await dots.all()) {
      const entry = await dot.locator('xpath=..').boundingBox();
      expect(entry, 'each Graph entry is drawn').not.toBeNull();
      if (entry === null) continue;
      expect(entry.x + entry.width, 'each Graph name ends inside the tooltip').toBeLessThanOrEqual(
        bounds.x + bounds.width,
      );
    }
  },
);
