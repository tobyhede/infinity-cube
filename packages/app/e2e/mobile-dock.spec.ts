import { expect, test } from './fixtures';
import type { Route } from '@playwright/test';
import {
  confirmDeletion,
  activateGraph,
  activeGraph,
  boxOf,
  createResource,
  createResourceControl,
  dock,
  mapMenu,
  graphMenu,
  graphOverviewToggle,
  newMap,
  newGraph,
  settleNewMapName,
  nodeByTitle,
  presentControl,
  recolorActiveGraph,
  selectCanvas,
  selectedCanvas,
  settled,
  resourceActions,
  resourceControls,
  presentedName,
} from './graph';

/**
 * The app's chrome at phone width (ADR 0082).
 *
 * The Dock's answer to a narrow screen is one constraint rather than a second
 * arrangement. It never takes the canvas away: it is furniture over it, it
 * takes no layout space, and at 390px it still covers a strip rather than a
 * screen. So there is nothing to
 * dismiss and no dismissal to get right — what it owes is to **fit**, with every
 * cluster keeping its name, its disclosure and its place in the roving order.
 * Nothing is withdrawn at a breakpoint, which is what would make the phone a
 * different product.
 *
 * 390x844 is a phone. The suite's own project is a desktop, so this file is the
 * only place the narrow branch is exercised at all.
 */
test.use({ viewport: { width: 390, height: 844 } });

test(
  'every cluster keeps its name and its commands at phone width',
  { tag: '@parity:command-dock-fits-a-narrow-container' },
  async ({ page }) => {
    await page.goto('/');
    await expect(nodeByTitle(page, 'A').first()).toBeVisible();
    await settled(page);

    // Capped to the container it docks in rather than to a media query, so the
    // strip never exceeds the viewport it is furniture over. **Both edges**: a
    // width assertion alone passes a 380px strip sitting at x = 40, which
    // overflows by thirty and is exactly what "never exceeds the viewport"
    // means to a reader who cannot reach the end of the bar.
    const box = await page.getByTestId('command-dock').boundingBox();
    expect(box).not.toBeNull();
    if (box !== null) {
      expect(box.width).toBeLessThanOrEqual(390);
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(390);
    }

    // All four names, none of them withdrawn to fit.
    await expect(page.getByTestId('space-title')).toBeVisible();
    await expect(selectedCanvas(page)).toContainText('Collection 1');
    await expect(page.getByTestId('active-graph')).toBeVisible();
    await expect(dock(page).getByRole('button', { name: 'Resources' })).toBeVisible();

    // And every disclosure still discloses. The Map menu is opened, a choice
    // is made, and the result is on the canvas with nothing dismissed in
    // between.
    await selectCanvas(page, 'Collection 2');
    await expect(dock(page)).toBeVisible();
    await expect(page.getByTestId('active-graph')).toContainText('Echo');

    await selectCanvas(page, 'Collection 1');
    await activateGraph(page, 'Mid');
    await expect(dock(page)).toBeVisible();
  },
);

/**
 * A command whose result opens an editor on the canvas.
 *
 * The editor takes focus as it mounts, so nothing over the canvas may trap
 * focus. The strip is beside the result rather than over it, and the caret
 * lands where the author is looking.
 */
/**
 * At phone width the canvas HUD would cover the canvas it describes, so the
 * Graph key and the minimap start hidden behind their toggle, and the toggle
 * shows them. The toggle is the one part left in the corner, so there is
 * always a way back.
 */
test(
  'the Graph overview starts hidden at phone width and its toggle shows it',
  { tag: '@parity:graph-hud-starts-hidden-on-a-small-canvas' },
  async ({ page }) => {
    await page.goto('/');
    await expect(nodeByTitle(page, 'A').first()).toBeVisible();
    await settled(page);

    const toggle = graphOverviewToggle(page);
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await expect(page.getByTestId('graph-legend')).toHaveCount(0);
    await expect(page.locator('.react-flow__minimap')).toHaveCount(0);

    await toggle.click();
    await expect(toggle).toHaveAttribute('aria-expanded', 'true');
    await expect(page.getByTestId('graph-legend').locator('.legend__item')).toHaveCount(3);
    await expect(page.locator('.react-flow__minimap')).toBeVisible();

    await toggle.click();
    await expect(page.locator('.react-flow__minimap')).toHaveCount(0);
  },
);

test('Create Resource from the strip names the new Resource on the canvas', async ({ page }) => {
  await page.goto('/');
  await expect(nodeByTitle(page, 'A').first()).toBeVisible();
  await settled(page);

  await createResource(page, 'Markdown Resource');

  const title = page.getByRole('textbox', { name: 'Resource title' });
  await expect(title).toBeFocused();
  await expect(title).toHaveValue('Resource 1');
  await expect(dock(page)).toBeVisible();
});

/** The other kind, which mints its own Space and names both from one `Space N`. */
test('Create Space Resource from the strip names the new Resource on the canvas', async ({
  page,
}) => {
  await page.goto('/');
  await expect(nodeByTitle(page, 'A').first()).toBeVisible();
  await settled(page);

  await createResource(page, 'Space Resource');

  const title = page.getByRole('textbox', { name: 'Resource title' });
  await expect(title).toBeFocused();
  await expect(title).toHaveValue(/^Space \d+$/);
  await expect(dock(page)).toBeVisible();
  await title.press('Escape');
  await settled(page);
});

/**
 * New Map at phone width, and the Delete that undoes it.
 *
 * Both are rows in the Map menu rather than a permanent control and a row
 * menu, which is the one detail the narrower box changed about them.
 */
test('New Map selects an empty authored Map, and Delete returns to the one before', async ({
  page,
}) => {
  await page.goto('/');
  await expect(nodeByTitle(page, 'A').first()).toBeVisible();
  await settled(page);

  await newMap(page);

  // New Map continues in the new Map's name at this width exactly as it
  // does at any other — the caret, not a disclosure, is what the command leaves
  // behind, so there is nothing overlaying the strip to dismiss.
  await settleNewMapName(page, 'Map 1');
  await expect(selectedCanvas(page)).toContainText('Map 1');
  await expect(page.getByTestId('persistence-status')).toHaveAttribute('data-revision', '1');
  await expect(page.getByRole('dialog', { name: 'Resources' })).toHaveCount(0);

  const menu = await mapMenu(page);
  await menu.getByRole('menuitem', { name: 'Delete Map 1' }).click();
  await confirmDeletion(page, 'Delete “Map 1” from this Space?');
  await expect(selectedCanvas(page)).toContainText('Collection 1');
});

/**
 * New Graph at phone width, and the Delete that undoes it.
 *
 * Both are rows in the Graph menu rather than a permanent control, which is the
 * one detail the narrower box changed about them.
 */
test('New Graph activates an empty Graph, and Delete returns to the one before', async ({
  page,
}) => {
  await page.goto('/');
  await expect(nodeByTitle(page, 'A').first()).toBeVisible();
  await settled(page);
  await selectCanvas(page, 'Collection 1');

  await newGraph(page);
  await expect(activeGraph(page)).toContainText('Graph 1');
  await expect(page.getByTestId('persistence-status')).toHaveAttribute('data-revision', '1');

  const menu = await graphMenu(page);
  await menu.getByRole('menuitem', { name: 'Delete Graph 1' }).click();
  await confirmDeletion(page, 'Delete “Graph 1” from “Collection 1”?');
  await expect(activeGraph(page)).toContainText('Long');
});

test('recolouring the active Graph from the Graph menu persists at phone width', async ({
  page,
}) => {
  await page.goto('/');
  await expect(nodeByTitle(page, 'A').first()).toBeVisible();
  await settled(page);
  await selectCanvas(page, 'Collection 1');

  await recolorActiveGraph(page, 'Green');
  await expect(page.getByTestId('persistence-status')).toHaveAttribute('data-revision', '1');

  const graph = activeGraph(page);
  await graph.focus();
  await page.keyboard.press('Enter');
  await page.getByRole('menuitem', { name: 'Colour…' }).click();
  const palette = page.getByRole('group', { name: 'Graph colour' });
  await expect(palette.getByRole('menuitemradio', { name: 'Green', exact: true })).toHaveAttribute(
    'aria-checked',
    'true',
  );
});

/**
 * Delete reaching a Dock control leaves the selected Resource standing.
 *
 * React Flow subscribes its delete key on `document`, so a control beside the
 * canvas is inside that subscription and outside the canvas's own guard. Every
 * Dock control carries `nokey` for exactly this, and at phone width the strip is
 * the *only* chrome there is — so if the marker were ever dropped, this is where
 * a reader would lose a Resource to a keystroke meant for a menu.
 */

/**
 * Delete Resource's confirmation at phone width. Assertions
 * follow `editing.spec.ts` — `Delete Resource confirms before removing the Resource
 * from the whole Space` — so Confirm is `deleted-resource`, not canvas membership.
 */
test('Delete Resource confirms at phone width with the pointer', async ({ page }) => {
  await page.goto('/');
  await selectCanvas(page, 'Collection 1');
  await settled(page);

  const resource = nodeByTitle(page, 'B');
  await (
    await resourceActions(page, 'B')
  )
    .getByRole('menuitem', { name: 'Delete from Space' })
    .click();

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
  await expect(dock(page)).toBeVisible();
});

test('Delete Resource confirms at phone width from the keyboard', async ({ page }) => {
  await page.goto('/');
  await selectCanvas(page, 'Collection 1');
  await settled(page);

  const resource = nodeByTitle(page, 'B').first();
  await (
    await resourceControls(page, resource)
  )
    .getByRole('button', { name: 'Actions for Resource B' })
    .press('Enter');
  await expect(page.getByRole('menu')).toBeVisible();
  await page.getByRole('menuitem', { name: 'Delete from Space' }).press('Enter');

  const confirmation = page.getByRole('alertdialog', { name: 'Delete “B” from this Space?' });
  await expect(confirmation).toBeVisible();
  await confirmation.getByRole('button', { name: 'Cancel' }).press('Enter');
  await expect(resource).toBeVisible();

  await (
    await resourceControls(page, resource)
  )
    .getByRole('button', { name: 'Actions for Resource B' })
    .press('Enter');
  await page.getByRole('menuitem', { name: 'Delete from Space' }).press('Enter');
  await confirmation.getByRole('button', { name: 'Delete Resource' }).press('Enter');

  await expect(nodeByTitle(page, 'B')).toHaveCount(0);
  await page.getByRole('button', { name: 'Resources' }).click();
  await expect(page.getByRole('button', { name: 'Add B to Map' })).toHaveCount(0);
  await expect(page.getByTestId('persistence-status')).toHaveAttribute('data-revision', '1');
  await expect(dock(page)).toBeVisible();
});

test('Delete on a Dock control leaves the selected Resource on the canvas', async ({ page }) => {
  await page.goto('/');
  const resource = nodeByTitle(page, 'A').first();
  await expect(resource).toBeVisible();
  await resource.click();

  await selectedCanvas(page).focus();
  await page.keyboard.press('Delete');

  await expect(page.getByTestId('persistence-status')).toHaveAttribute('data-revision', '0');
  await expect(resource).toBeVisible();
});

/**
 * Presenting removes the strip entirely and hands the keyboard to the Stage.
 *
 * Nothing has to be dismissed before a presentation can be driven: the strip
 * is simply gone, and what is left is the Stage, whose `PresentingChrome` and
 * traversal the arrows reach.
 */
test('Present from the strip leaves the presentation reachable', async ({ page }) => {
  await page.goto('/');
  await expect(nodeByTitle(page, 'A').first()).toBeVisible();
  await settled(page);

  await presentControl(page).click();

  await expect(page.getByTestId('presenting-chrome')).toBeVisible();
  await expect(page.getByTestId('command-dock')).toHaveAttribute('data-presenting', 'true');
  await expect(dock(page)).toBeHidden();

  await page.keyboard.press('ArrowRight');
  await expect(presentedName(page)).toHaveText('B');
});

/**
 * The Graph menu at phone width, opened twice.
 *
 * At most one Dock disclosure is open at a time, and a press on a second trigger
 * while the first is up is an outside press Base UI spends on dismissing. That
 * is the one interaction rule the narrow strip makes easy to trip over, because
 * the triggers are close together — so it is asserted here rather than left to
 * the helper that works around it.
 */
test('one disclosure is open at a time', async ({ page }) => {
  await page.goto('/');
  await expect(nodeByTitle(page, 'A').first()).toBeVisible();
  await settled(page);

  await mapMenu(page);
  await expect(page.getByRole('menu')).toHaveCount(1);

  // **The second trigger is pressed directly.** `disclose` dismisses whatever is
  // open before it clicks, which is the very behaviour under test — routed
  // through the helper, this asserted a state the helper had arranged and could
  // not have seen both menus open.
  //
  // **The strip is scrolled to the trigger first, and given two frames.** Groups
  // do not shrink at phone width, so the Graph trigger starts past the end of
  // the strip. A click that scrolls it into view presses in the same frame as
  // the scroll, before the open menu has followed it, and on a slow runner that
  // press dismissed the Map menu without opening the Graph one. A person scrolls
  // the strip and then taps, which is what this does.
  const graphTrigger = dock(page).getByRole('button', { name: /^Active Graph: / });
  await graphTrigger.scrollIntoViewIfNeeded();
  await page.evaluate(
    () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
  );
  await expect(page.getByRole('menu')).toHaveCount(1);
  await graphTrigger.click({ delay: 120 });
  await expect(page.getByRole('menu')).toHaveCount(1);
  await expect(page.getByRole('menu').getByRole('menuitemradio', { name: 'Long' })).toBeVisible();
});

/**
 * The standing persistence notice at phone width, beside a side-edge Dock.
 *
 * **This is the one piece of Dock furniture that is not the strip itself**, and
 * it is the piece that does not shrink with it. The frame caps to its container
 * so the bar always fits (the first test above), but the notice is absolutely
 * positioned *out* of that frame and hangs off the dock's inner side — so its
 * own width is spent from wherever the dock ends rather than from the edge of
 * the screen, and the cap the frame took says nothing about it.
 *
 * A side edge is the case that bites, because that is the orientation the Dock
 * keeps every cluster's name in: the column is the widest the strip ever is, and
 * the notice starts after all of it. The obligation is ADR 0082's — a failure
 * stays visible with Retry reachable — and the shell is `overflow: hidden`, so
 * anything past the right edge is not scrolled to, it is gone.
 *
 * Asserted as geometry rather than as a CSS value: what the reader is owed is a
 * notice inside the viewport with a Retry they can press, and any number of
 * sizing rules could honour or break that.
 */
test('a persistence failure stays inside the viewport beside a side-edge Dock', async ({
  page,
}) => {
  await page.goto('/');
  await expect(nodeByTitle(page, 'A').first()).toBeVisible();
  await settled(page);

  // Left edge, middle — the slot menu orders its four labelled edge groups
  // clockwise, so the second `Middle` is the left edge's midpoint.
  await dock(page)
    .getByRole('button', { name: /^Move Command Dock/ })
    .click();
  await page.getByRole('menuitemradio', { name: 'Middle', exact: true }).nth(1).click();
  await expect(dock(page)).toHaveAttribute('data-orientation', 'vertical');

  const failCommit = async (route: Route) => {
    const request = route.request();
    if (request.method() === 'POST' && new URL(request.url()).pathname === '/api/spaces') {
      return route.abort('failed');
    }
    return route.continue();
  };
  await page.route('**/api/spaces', failCommit);

  // Any Edit will do; this one is reachable from the strip itself at this width.
  await createResource(page, 'Markdown Resource');

  const failure = page.getByTestId('persistence-failure');
  await expect(failure).toBeVisible();
  const box = await boxOf(failure, 'the persistence notice');
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(390);
  await expect(failure).toBeInViewport({ ratio: 1 });

  // And the recovery, which is the half the clipped edge takes first: Retry sits
  // at the notice's trailing end.
  const retry = failure.getByRole('button', { name: 'Retry', exact: true });
  await expect(retry).toBeVisible();
  await expect(retry).toBeInViewport({ ratio: 1 });

  await page.unroute('**/api/spaces', failCommit);
  await retry.click();
  await expect(failure).toBeHidden();
});

/**
 * **The other narrow direction: a short viewport with the Dock on a side edge.**
 *
 * The phone above is narrow and tall, which the horizontal strip answers by
 * scrolling along the axis it already runs on — and a block-level child fills
 * its parent's content *width* without being asked, so capping the frame was
 * enough for it. Height does not work that way. A vertical column whose clusters
 * are taller than the room the frame is capped to keeps its content height, and
 * a scroll property on a box with no viewport to scroll inside does nothing at
 * all: the column would hang out of the bottom of the screen, with the last
 * cluster past the edge of a shell that is `overflow: hidden` and so cannot be
 * scrolled to.
 *
 * 844x220 is a phone turned on its side with the browser chrome in place — the
 * shortest box the app is asked to draw a column in. What ADR 0082 owes here is
 * the same guarantee it owes at 390px: every cluster keeps its name and its place,
 * and *"everything it offers is reachable and operable from the keyboard
 * alone."*
 *
 * Asserted as the obligation rather than as a CSS value: the strip is inside the
 * viewport, its content scrolls inside it, and the cluster furthest from the
 * grip can be reached and pressed.
 */
test.describe('a short viewport', () => {
  test.use({ viewport: { width: 844, height: 220 } });

  test('a side-edge Dock scrolls its clusters rather than overflowing the screen', async ({
    page,
  }) => {
    await page.goto('/');
    await expect(nodeByTitle(page, 'A').first()).toBeVisible();
    await settled(page);

    // Left edge, middle — the same slot the notice test below uses, and the one
    // that gives the column the least room above and below it.
    await dock(page)
      .getByRole('button', { name: /^Move Command Dock/ })
      .click();
    await page.getByRole('menuitemradio', { name: 'Middle', exact: true }).nth(1).click();
    await expect(dock(page)).toHaveAttribute('data-orientation', 'vertical');
    // The slot transition is 160ms of `top`, and every measurement below is of
    // where the column came to rest rather than where it was passing through.
    await page.waitForTimeout(400);

    const surface = dock(page);
    const box = await boxOf(surface, 'the Dock');
    expect(box.y).toBeGreaterThanOrEqual(0);
    expect(box.y + box.height).toBeLessThanOrEqual(220);

    // The strip is the scroll viewport for its own content: a cap on the frame
    // around it alone would leave the column measuring the same height
    // scrolled as unscrolled.
    const scroll = await surface.evaluate((element) => ({
      client: element.clientHeight,
      content: element.scrollHeight,
    }));
    expect(scroll.content).toBeGreaterThan(scroll.client);

    // And the far cluster is reachable, which is what the scrolling is for.
    //
    // **Pressing it completes an Edit rather than opening a menu.** Create
    // Markdown Resource completes on activation, so the proof that the far
    // cluster could be *pressed* is the Resource it makes — and the assertion is the one
    // `Create Resource from the strip names the new Resource on the canvas` already
    // uses, rather than a second way of saying a Resource arrived.
    const create = createResourceControl(page);
    await create.scrollIntoViewIfNeeded();
    await expect(create).toBeInViewport({ ratio: 1 });
    await create.click();
    await expect(page.getByRole('textbox', { name: 'Resource title' })).toBeFocused();
  });
});

test('recolouring the Active Graph works at phone width through the swatch picker', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await expect(nodeByTitle(page, 'A').first()).toBeVisible();
  await settled(page);

  const handle = nodeByTitle(page, 'A').first().locator('[data-handleid="authoring-source-right"]');
  const before = await handle.evaluate((element) => getComputedStyle(element).backgroundColor);

  await recolorActiveGraph(page, 'Orange');

  const after = await handle.evaluate((element) => getComputedStyle(element).backgroundColor);
  expect(after).not.toBe(before);
});
