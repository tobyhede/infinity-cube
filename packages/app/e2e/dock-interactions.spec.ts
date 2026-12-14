import type { Locator, Page } from '@playwright/test';
import { expect, test } from './fixtures';
import { editorDrawer } from './editor-drawer';
import {
  boxOf,
  closedResources,
  createResource,
  dock,
  nodeByTitle,
  openResources,
  resourceToolbar,
  resourceControls,
  selectResource,
  settled,
  beginRename,
  spaceName,
  selectedCanvas,
  activeGraph,
} from './graph';

for (const delay of [0, 120]) {
  test(`Dock disclosures switch on one press (${delay}ms)`, async ({ page }) => {
    await page.goto('/');
    await expect(nodeByTitle(page, 'A')).toBeVisible();
    await settled(page);
    const surface = dock(page);
    await surface.getByRole('button', { name: /^Map: / }).click({ delay });
    await expect(page.getByRole('menuitem', { name: 'New Map', exact: true })).toBeVisible();
    await surface.getByRole('button', { name: /^Active Graph: / }).click({ delay });
    await expect(page.getByRole('menuitem', { name: 'New Graph', exact: true })).toBeVisible();
    await expect(page.getByRole('menuitem', { name: 'New Map', exact: true })).toHaveCount(0);
    await surface.getByRole('button', { name: /^Space: / }).click({ delay });
    await expect(page.getByRole('menuitem', { name: /^Copy link/ })).toBeVisible();
    await expect(page.getByRole('menuitem', { name: 'New Graph', exact: true })).toHaveCount(0);
  });

  for (const kind of ['Map', 'Graph']) {
    test(`${kind} rename is isolated from the canvas with a menu open (${delay}ms)`, async ({
      page,
    }) => {
      await page.goto('/');
      await expect(nodeByTitle(page, 'A')).toBeVisible();
      await settled(page);
      const persistence = page.getByTestId('persistence-status');
      const revision = await persistence.getAttribute('data-revision');
      const closed = await closedResources(page).count();
      await dock(page)
        .getByRole('button', { name: /^Space: / })
        .click({ delay });
      await expect(page.getByRole('menuitem', { name: /^Copy link/ })).toBeVisible();
      await dock(page)
        .getByRole('button', { name: kind === 'Map' ? /^Map: / : /^Active Graph: / })
        .click({ delay });
      await page.getByRole('menuitem', { name: 'Rename' }).click();
      const editor = page.getByRole('textbox', { name: `${kind} name`, exact: true });
      await expect(editor).toBeFocused();
      await expect(page.getByRole('menu')).toHaveCount(0);
      await editor.fill('Cancelled rename');
      await editor.press('Escape');
      await expect(editor).toHaveCount(0);
      // Give an unintended asynchronous Edit time to publish before checking
      // the unchanged revision, as the editing suite does for negative gestures.
      await page.waitForTimeout(250);
      await expect(closedResources(page)).toHaveCount(closed);
      await expect(openResources(page)).toHaveCount(0);
      await expect(persistence).toHaveAttribute('data-revision', revision ?? '');
    });
  }
}

/**
 * The Open command is not on the Dock name: a pointer Open is the Resource's
 * own control (ADR 0036), and a keyboard Open sits on React Flow's wrapper and
 * declines a `button` or textbox (`SpaceCanvas` `NOT_A_CANVAS_COMMAND`). These
 * are the rename gestures that could reach it — no menu, a Resource already
 * selected, Enter completing the rename, and activating the name from the
 * keyboard.
 */
test('renaming a Space, Map or Graph from the Dock does not Open a selected Resource', async ({
  page,
}) => {
  await page.goto('/');
  const resource = nodeByTitle(page, 'A');
  await expect(resource).toBeVisible();
  await settled(page);
  await resource.click();

  const identities = {
    Space: spaceName(page),
    Map: selectedCanvas(page),
    Graph: activeGraph(page),
  } as const;

  for (const kind of ['Space', 'Map', 'Graph'] as const) {
    await beginRename(page, identities[kind]);
    const editor = page.getByRole('textbox', { name: `${kind} name`, exact: true });
    await expect(editor).toBeFocused();
    await editor.press('Enter');
    await expect(editor).toHaveCount(0);
    await expect(openResources(page)).toHaveCount(0);
  }

  for (const key of ['Enter', ' '] as const) {
    const mapControl = selectedCanvas(page);
    await mapControl.focus();
    await page.keyboard.press(key);
    await expect(page.getByRole('menu')).toBeVisible();
    await expect(openResources(page)).toHaveCount(0);
    await page.getByRole('menuitem', { name: 'Rename' }).click();
    const editor = page.getByRole('textbox', { name: 'Map name', exact: true });
    await expect(editor).toBeFocused();
    await editor.press('Escape');
    await expect(openResources(page)).toHaveCount(0);
  }
});

test(
  'a side-edge Dock keeps names and opens disclosures into the canvas',
  {
    tag: '@parity:command-dock-keeps-its-names-on-a-side-edge',
  },
  async ({ page }) => {
    await page.goto('/');
    await expect(nodeByTitle(page, 'A')).toBeVisible();
    // The same gate every other test in this file opens with. A visible node
    // says the projection arrived, not that
    // the opening camera animation has stopped — and animation frames still
    // being spent on the canvas are what stretch a menu's own exit animation in
    // wall-clock time, which is the gap the press below has to clear.
    await settled(page);
    await dock(page)
      .getByRole('button', { name: /^Move Command Dock/ })
      .click();
    // The slot menu orders the four labelled edge groups clockwise: the second
    // Middle item is the left edge's midpoint.
    await page.getByRole('menuitemradio', { name: 'Middle', exact: true }).nth(1).click();
    await expect(dock(page)).toHaveAttribute('data-orientation', 'vertical');
    // **The grip's own menu has to be gone before the next trigger is pressed.**
    // At most one Dock disclosure is open at a time — one open id under the
    // whole row — so a press landing while the slot menu is still closing is an
    // *outside* press, which Base UI spends on the dismissal, and the menu this
    // asks for never opens. The assertions above usually cover the gap and that
    // is exactly the problem: this failed on CI's first attempt and passed on
    // retry #1, which `failOnFlakyTests` correctly refuses to call a pass.
    await expect(page.getByRole('menu')).toHaveCount(0);
    await expect(page.getByTestId('space-title')).toHaveText('Map fixture');
    await expect(page.getByTestId('selected-canvas')).toHaveText('Collection 1');
    await expect(page.getByTestId('active-graph')).toHaveText('Long');
    await dock(page)
      .getByRole('button', { name: /^Map: / })
      .click();
    const menu = page.getByRole('menu');
    await expect(menu).toBeVisible();
    await expect(menu).toHaveAttribute('data-side', 'right');
    const frame = await dock(page).boundingBox();
    const popup = await menu.boundingBox();
    if (frame === null || popup === null) throw new Error('Dock or menu has no visible box');
    expect(popup.x).toBeGreaterThanOrEqual(frame.x);
    expect(popup.x + popup.width).toBeGreaterThan(frame.x + frame.width);
    await menu.getByRole('menuitemradio', { name: 'Collection 2', exact: true }).click();
    await expect(page.getByTestId('selected-canvas')).toHaveText('Collection 2');
  },
);

/**
 * **The grip answers the primary button and nothing else.**
 *
 * The grip is not a `Menu.Trigger`, so every semantic a trigger would have come
 * with is this control's to state — and button filtering is the one it never
 * stated. A `pointerdown` is a `pointerdown` whatever pressed it, so a
 * right-button press took hold of the dock, a right-button drag moved it, and
 * the release docked it in whatever slot the pointer had reached. There is no
 * command in the Dock that a secondary button performs, and moving the whole
 * command surface is not a reasonable answer to a request for a context menu.
 *
 * Read off the grip's own accessible name, which is where the dock says which
 * of the twelve slots it is in — the same sentence a screen reader is given.
 */
test('a secondary-button drag on the grip leaves the Dock in its slot', async ({ page }) => {
  await page.goto('/');
  await expect(nodeByTitle(page, 'A')).toBeVisible();
  await settled(page);

  const grip = dock(page).getByRole('button', { name: /^Move Command Dock/ });
  await expect(grip).toHaveAccessibleName('Move Command Dock. Top edge, centre.');
  const box = await boxOf(grip, 'the grip');
  const viewport = page.viewportSize();
  if (viewport === null) throw new Error('The page has no viewport size.');

  // Far enough to clear `DRAG_THRESHOLD` several times over and to land in a
  // different edge's half of the container, so a gesture that is taken at all
  // redocks visibly rather than settling back where it started.
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down({ button: 'right' });
  await page.mouse.move(viewport.width - 20, viewport.height / 2, { steps: 10 });
  await page.mouse.up({ button: 'right' });

  await expect(grip).toHaveAccessibleName('Move Command Dock. Top edge, centre.');
  await expect(dock(page)).toHaveAttribute('data-orientation', 'horizontal');
});

/**
 * The handles sit half outside the Resource's own box, so a pointer moving from the
 * Resource onto one leaves `.canvas-resource` without leaving the Resource — and the
 * handles the hover revealed must not drop away under a pointer that is still on
 * the Resource's furniture.
 *
 * Hover reveals no commands (ADR 0102): a Resource's toolbar is drawn while it is
 * selected, outside the Resource, so the same move onto a handle must leave a
 * selected Resource's toolbar, entity actions included, drawn. The handle's own
 * colour is asserted here too, because the handles carry the Active Graph's
 * colour while the toolbar stays neutral.
 */
test("hovering a Resource handle keeps its handles revealed and a selected Resource's toolbar drawn", async ({
  page,
}) => {
  await page.goto('/');
  const resource = nodeByTitle(page, 'A');
  await expect(resource).toBeVisible();
  await settled(page);
  const handle = resource.locator('[data-handleid="authoring-source-right"]');
  const toolbar = await resourceToolbar(page, resource);

  await page.mouse.move(1, 1);
  await expect(handle).toHaveCSS('opacity', '0');
  await resource.hover();
  const box = await boxOf(handle, "Resource A's right source handle");
  // The outside half is beyond the Resource face but inside the handle hit target.
  const ontoHandle = () => page.mouse.move(box.x + box.width - 2, box.y + box.height / 2);
  const color = await handle.evaluate((element) => getComputedStyle(element).backgroundColor);
  expect(color).not.toBe('rgba(0, 0, 0, 0)');
  await ontoHandle();
  await expect(handle).toHaveCSS('opacity', '1');
  await expect(toolbar).toHaveCount(0);

  await selectResource(resource);
  await ontoHandle();
  await expect(handle).toHaveCSS('opacity', '1');
  await expect(toolbar.getByTestId('canvas-resource-actions')).toBeVisible();
  await expect(
    toolbar.getByRole('button', { name: 'Actions for Resource A', exact: true }),
  ).toBeVisible();
});

/**
 * A refused Copy link, reported over a Dock moved into the same corner.
 *
 * The two tests below are the two halves of one rule and neither is worth
 * asserting alone: the report is drawn above the bar, and the reader can put it
 * away again. Sharing the setup is what stops the second one being written
 * against a Dock that never overlapped, which would pass while proving nothing.
 */
async function clipboardFailureNotice(page: Page, slot: 'Right' | 'Middle'): Promise<Locator> {
  await page.addInitScript(() => {
    Object.defineProperty(navigator.clipboard, 'writeText', {
      value: () => Promise.reject(new Error('Clipboard unavailable')),
    });
  });
  await page.goto('/');
  await expect(nodeByTitle(page, 'A')).toBeVisible();
  await dock(page)
    .getByRole('button', { name: /^Move Command Dock/ })
    .click();
  await page.getByRole('menuitemradio', { name: slot, exact: true }).first().click();
  await expect(page.getByRole('menu')).toHaveCount(0);
  await dock(page)
    .getByRole('button', { name: /^Map: / })
    .click({ delay: 120 });
  await page.getByRole('menuitem', { name: /^Copy link/ }).click();
  const notice = page.getByRole('alert').filter({ hasText: 'Link not copied' });
  await expect(notice).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('menu')).toHaveCount(0);
  return notice;
}

/** The box the report and the bar share, which both tests aim their hit test at. */
async function sharedCorner(
  surface: Locator,
  notice: Locator,
): Promise<{ readonly x: number; readonly y: number }> {
  const frame = await surface.boundingBox();
  const report = await notice.boundingBox();
  if (frame === null || report === null) throw new Error('Surface or notice has no visible box');
  const overlap = {
    left: Math.max(frame.x, report.x),
    right: Math.min(frame.x + frame.width, report.x + report.width),
    top: Math.max(frame.y, report.y),
    bottom: Math.min(frame.y + frame.height, report.y + report.height),
  };
  expect(overlap.right).toBeGreaterThan(overlap.left);
  expect(overlap.bottom).toBeGreaterThan(overlap.top);
  return { x: (overlap.left + overlap.right) / 2, y: (overlap.top + overlap.bottom) / 2 };
}

test('a failed clipboard command reports above an overlapping Dock', async ({ page }) => {
  const notice = await clipboardFailureNotice(page, 'Right');
  const corner = await sharedCorner(dock(page), notice);
  const onTop = await page.evaluate((at) => {
    const hit = document.elementFromPoint(at.x, at.y);
    return hit !== null && hit.closest('.shell__notice') !== null;
  }, corner);
  expect(onTop).toBe(true);
});

test('the right Dock stays clear of the Editor Drawer and a notice receives presses above it', async ({
  page,
}) => {
  const notice = await clipboardFailureNotice(page, 'Middle');
  await expect(dock(page)).toHaveAttribute('data-orientation', 'vertical');
  const resource = nodeByTitle(page, 'A').first();
  await (
    await resourceControls(page, resource)
  )
    .getByRole('button', { name: 'Edit Resource A' })
    .click();
  const drawer = editorDrawer(page, 'A');
  await expect(drawer.getByRole('textbox')).toBeFocused();
  await expect(async () => {
    const bar = await boxOf(dock(page), 'the right Dock');
    const editor = await boxOf(drawer, 'the Editor Drawer');
    expect(editor.x + editor.width).toBeLessThanOrEqual(bar.x);
  }).toPass({ timeout: 5000 });
  const overlap = await sharedCorner(drawer, notice);
  expect(
    await notice.evaluate(
      (element, at) => element.contains(document.elementFromPoint(at.x, at.y)),
      overlap,
    ),
  ).toBe(true);
});

/**
 * **The other half of drawing a report above the bar: a way out from under it.**
 *
 * A clipboard failure clears itself on the next copy, and a Space command break
 * clears only when the next switch or exit is attempted — from the Space menu,
 * on the bar the report is sitting on. So the report owes the reader a
 * dismissal, and what it owes after that is the corner back.
 */
test('a reported failure is dismissed off the Dock it covers', async ({ page }) => {
  const notice = await clipboardFailureNotice(page, 'Right');
  const corner = await sharedCorner(dock(page), notice);

  await notice.getByRole('button', { name: 'Dismiss: Link not copied' }).click();

  await expect(notice).toHaveCount(0);
  const covered = await page.evaluate((at) => {
    const hit = document.elementFromPoint(at.x, at.y);
    return hit !== null && hit.closest('.shell__notice') !== null;
  }, corner);
  expect(covered).toBe(false);
  // And the bar takes the next press where the report was standing.
  await expect(page.getByRole('menu')).toHaveCount(0);
  await dock(page)
    .getByRole('button', { name: /^Map: / })
    .click({ delay: 120 });
  await expect(page.getByRole('menuitem', { name: 'New Map', exact: true })).toBeVisible();
});

/**
 * Create Resource, as four peers, through the running application.
 *
 * The Ladle half of this claim asserts the controls are present, named and
 * ungated; this half asserts what a press of one actually *does*, which the
 * catalogue cannot: an application Edit, on the real Space, against the real
 * Authoring composition.
 *
 * **The press count is the obligation, and it is the same count for every kind.**
 * Each kind completes its Edit on activation and continues in the Resource's
 * own Title editor, so none owes a second decision (ADR 0089).
 */
test(
  'each Resource kind is created in one press from the Dock',
  { tag: '@parity:command-dock-creates-each-kind-in-one-press' },
  async ({ page }) => {
    await page.goto('/');
    await expect(nodeByTitle(page, 'A').first()).toBeVisible();
    await settled(page);

    // Nothing is disclosed on the way: every kind is on the surface, so no
    // menu is opened by any press.
    await expect(page.getByRole('menu')).toHaveCount(0);

    await createResource(page, 'Markdown Resource');
    const title = page.getByRole('textbox', { name: 'Resource title' });
    await expect(title).toBeFocused();
    await title.press('Escape');

    // The same one press, and the same arrival: a Space Resource mints its own
    // Space and continues in the Resource's Title editor, seeded with the `Space N`
    // both were named from.
    await expect(
      page
        .getByRole('button', { name: 'Create Space Resource', exact: true })
        .locator('[data-icon="space"]'),
    ).toBeVisible();
    await createResource(page, 'Space Resource');
    const spaceTitle = page.getByRole('textbox', { name: 'Resource title' });
    await expect(spaceTitle).toBeFocused();
    await expect(spaceTitle).toHaveValue(/^Space \d+$/);
    await expect(page.getByRole('menu')).toHaveCount(0);
    await spaceTitle.press('Escape');
    await settled(page);

    // The Image Resource's one press opens the file picker rather than a menu,
    // and choosing a file completes the Edit and continues in the Title. What
    // the Resource records is `image-resource.spec.ts`'s.
    const createImage = page.getByRole('button', { name: 'Create Image Resource', exact: true });
    await expect(createImage.locator('svg')).toBeVisible();
    const chooser = page.waitForEvent('filechooser');
    await createImage.click();
    await expect(page.getByRole('menu')).toHaveCount(0);
    await (
      await chooser
    ).setFiles({
      name: 'diagram.png',
      mimeType: 'image/png',
      buffer: Buffer.from(
        'iVBORw0KGgoAAAANSUhEUgAAAAMAAAACCAIAAAASFvFNAAAAEElEQVR4nGP4z8AAQQxwFgBB0gX7h/C5SAAAAABJRU5ErkJggg==',
        'base64',
      ),
    });
    const imageTitle = page.getByRole('textbox', { name: 'Resource title' });
    await expect(imageTitle).toBeFocused();
    await expect(imageTitle).toHaveValue(/^Resource \d+$/u);
    await imageTitle.press('Escape');
    await settled(page);

    // An Ur Resource is the Markdown press over again with no content: one
    // press, and the caret in its Title (ADR 0113).
    const urResources = page.locator('.react-flow__node .canvas-resource[data-kind="ur"]');
    const urBefore = await urResources.count();
    await createResource(page, 'Ur Resource');
    const urTitle = page.getByRole('textbox', { name: 'Resource title' });
    await expect(urTitle).toBeFocused();
    await expect(urTitle).toHaveValue(/^Resource \d+$/u);
    await expect(page.getByRole('menu')).toHaveCount(0);
    await urTitle.press('Escape');
    await expect(urResources).toHaveCount(urBefore + 1);
  },
);

/**
 * The Resources cluster packs onto one row on a side edge, in the application.
 *
 * The Ladle half measures the arrangement against a story's dock. This half
 * measures it on the real Dock, moved to a real slot through the position menu
 * the author uses — so what is asserted is the column the product actually
 * draws, not one a story arranged.
 */
test(
  'a side-edge Dock packs Resources onto one row at its neighbours’ height',
  { tag: '@parity:command-dock-packs-resources-onto-one-row' },
  async ({ page }) => {
    await page.goto('/');
    await expect(nodeByTitle(page, 'A').first()).toBeVisible();
    await settled(page);

    await dock(page)
      .getByRole('button', { name: /^Move Command Dock/ })
      .click();
    await page.getByRole('menuitemradio', { name: 'Middle', exact: true }).nth(1).click();
    const surface = page.getByRole('toolbar', { name: 'Command Dock' });
    await expect(surface).toHaveAttribute('data-orientation', 'vertical');
    // The slot transition is 160ms of `top`; measure where the column rests.
    await page.waitForTimeout(400);

    const resources = await boxOf(
      surface.getByRole('group', { name: 'Resources' }),
      'the Resources cluster',
    );
    const graph = await boxOf(surface.getByRole('group', { name: 'Graph' }), 'the Graph cluster');

    // One row, so the cluster carrying five controls stands at the height of
    // the one carrying three. Loose siblings would auto-place onto a row each.
    expect(Math.abs(resources.height - graph.height)).toBeLessThanOrEqual(1);

    // And its trailing edge is still the surface's, so packing bought the room
    // without pushing a command out of the column.
    expect(resources.x + resources.width).toBeLessThanOrEqual(graph.x + graph.width + 1);
  },
);

test(
  "the Dock's theme cluster turns the application over and keeps the choice",
  { tag: '@parity:command-dock-chooses-theme' },
  async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'dark' });
    await page.goto('/');
    await expect(nodeByTitle(page, 'A')).toBeVisible();
    await settled(page);
    const root = page.locator('html');
    // System until chosen, so the dark system draws dark.
    await expect(root).toHaveAttribute('data-theme', 'dark');
    const ground = () =>
      root.evaluate((element) => getComputedStyle(element).getPropertyValue('--background').trim());
    const darkGround = await ground();

    await dock(page).getByRole('button', { name: 'Theme: System', exact: true }).click();
    const menu = page.getByRole('menu').last();
    await expect(menu.getByRole('menuitemradio')).toHaveText(['Light', 'Dark', 'System']);
    await menu.getByRole('menuitemradio', { name: 'Light' }).click();
    await expect(root).toHaveAttribute('data-theme', 'light');
    // The tokens follow the attribute, not the system, which is still dark.
    expect(await ground()).not.toBe(darkGround);

    await page.reload();
    await expect(nodeByTitle(page, 'A')).toBeVisible();
    await expect(root).toHaveAttribute('data-theme', 'light');
    await expect(
      dock(page).getByRole('button', { name: 'Theme: Light', exact: true }),
    ).toBeVisible();
  },
);
