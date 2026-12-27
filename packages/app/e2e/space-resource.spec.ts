import {
  confirmDeletion,
  resourceControls,
  resourceShapeChoice,
  resourceToolbar,
  selectResource,
} from './graph';
import {
  beginPortalEdit,
  endPortalEdit,
  openFromRail,
  embeddedGraphEdgeCount,
  exercisePortalEditHostCanvas,
  exerciseSpaceResourcePadding,
  exerciseSpaceResourceFooter,
  exerciseResourceToolbarFloats,
  hostGraphEdgeCount,
} from './space-resource-frame';
import {
  exerciseSpaceResourceContextMenus,
  exerciseSpaceResourceEntityMenu,
} from './space-resource-context-menu';
import { encodeCompactUuid, uuidSchema } from '@project/core';
import { decodeLoadedSpace } from '@project/persistence';
import { closeEdit, editorPaneSave, editorPane } from './editor-pane';
import { seedPositionedMap } from './seed';
import { expect, test, type Locator, type Page } from './fixtures';
import { expectEmbeddedResourceToFollowDrag } from './support/embedded-drag';
import {
  activateGraph,
  authoringHandle,
  boxOf,
  connectHandles,
  createResource,
  dragBy,
  expectResourceFillsNode,
  FIXTURE_ORDINARY_SPACE_COUNT,
  graphLegendLineStroke,
  graphLegendMarkLine,
  nodeByTitle,
  selectCanvas,
  settled,
  viewportTransform,
} from './graph';

/**
 * Authoring a Space Resource through the application, over HTTP and a real
 * repository.
 *
 * Creating one is not an ordinary completed Edit: the create path brings a
 * second Space into existence and the reference path writes a Resource naming one,
 * and both are one atomic Edit over coordinated per-Space sessions (ADR 0076).
 * So what these tests are really proving is that the coordinated Edit lands
 * through the same boundary every other Edit does — one revision on the
 * containing Space, no partial state on the canvas.
 */

/**
 * Enter the Space a Space Resource draws, through its own Enter command. A
 * Space that is only drawn is held without being listed in Open Spaces
 * (ADR 0112), so the Open Spaces menu does not reach it.
 */
const enterThrough = async (page: Page, resource: Locator, title: string): Promise<void> => {
  // By keyboard, because a Resource the Space Resource draws may float its own
  // toolbar over this one's.
  const actions = (await resourceControls(page, resource)).getByRole('button', {
    name: /^Actions for Resource /,
  });
  await actions.focus();
  await actions.press('Enter');
  await page.getByRole('menuitem', { name: 'Enter', exact: true }).click();
  await expect(showingSpace(page)).toContainText(title);
};

/**
 * The name of the Space on screen.
 *
 * `:visible`, because every open Space stays mounted and only one is shown
 * (`OpenSpacesApplication`). A role query already skips the hidden ones — they
 * are out of the accessibility tree — but a test id does not.
 */
const showingSpace = (page: Page): Locator => page.locator('[data-testid="space-title"]:visible');

/** Pan the portal camera from the containing Resource's left inset, not from an embedded child. */
const panPortal = async (page: Page, resource: Locator): Promise<void> => {
  const outer = await boxOf(resource, 'Open Space Resource');
  await page.mouse.move(outer.x + 8, outer.y + outer.height / 2);
  await page.mouse.down();
  await page.mouse.move(outer.x + 8 + 90, outer.y + outer.height / 2 + 50, { steps: 10 });
  await page.mouse.up();
  await settled(page);
};

/** Leave the Space you are in, which is the Space cluster's own command. */
const exitSpace = async (page: Page): Promise<void> => {
  await page.getByRole('button', { name: /^Space: / }).click({ delay: 120 });
  await page.getByRole('menuitem', { name: 'Exit Space' }).click();
};

/**
 * Create a Space Resource and give it a name — one press, then the inline editor.
 *
 * The press mints the Space and the Resource that names it from one `Space N`
 * and continues in the Resource's own Title editor (ADR 0089), so naming it
 * anything else is an ordinary rename afterwards. **Which means the Space keeps
 * `Space N`** — a
 * Resource's Title and the title of the Space it references agree only at creation
 * (`CONTEXT.md`), and a rename here is what makes that divergence visible.
 */
const createSpaceResourceNamed = async (page: Page, title: string): Promise<void> => {
  await createResource(page, 'Space Resource');
  const editor = page.getByRole('textbox', { name: 'Resource title' });
  await expect(editor).toBeFocused();
  await editor.fill(title);
  await editor.press('Enter');
  await expect(nodeByTitle(page, title)).toHaveCount(1);
};

/**
 * Reference a Space that already exists, from the Resources list's add-Space row.
 *
 * A different act from creating one (ADR 0089): this one
 * points at a Space rather than making one, so the Resource it authors is named
 * after the Space it found.
 */
const addExistingSpace = async (page: Page, title: string): Promise<void> => {
  await page.getByRole('button', { name: 'Resources' }).click();
  const list = page.getByRole('dialog', { name: 'Resources' });
  await expect(list).toBeVisible();
  await list.getByRole('button', { name: `Add ${title} as a new Space Resource to Map` }).click();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog', { name: 'Resources' })).toHaveCount(0);
};

/**
 * The whole creation gesture, which is one press (ADR 0089).
 *
 * **Optimistic, and this is where that is visible.** The Resource is placed and its
 * Title editor takes the caret while the two-snapshot lifecycle is still
 * committing, so the editor is asserted before `settled` rather than after it —
 * exactly as Create Markdown Resource behaves.
 * The `Space N` the editor is seeded with is the one string handed to both the
 * Space and the Resource, so the two agree at creation.
 */
test('creating a Space Resource mints its Space and places the Resource that names it', async ({
  page,
}) => {
  await page.goto('/');
  await selectCanvas(page, 'Collection 1');
  await expect(nodeByTitle(page, 'A').first()).toBeVisible();
  await settled(page);
  const nodes = await page.locator('.react-flow__node').count();

  await createResource(page, 'Space Resource');

  const editor = page.getByRole('textbox', { name: 'Resource title' });
  await expect(editor).toBeFocused();
  await expect(editor).toHaveValue('Space 1');
  await editor.press('Escape');

  await settled(page);
  await expect(page.locator('.react-flow__node')).toHaveCount(nodes + 1);
  await expect(nodeByTitle(page, 'Space 1')).toHaveCount(1);
  await expect(page.getByTestId('persistence-status')).toHaveAttribute('data-revision', '1');
});

/**
 * The Resources list offers the Meta Space's Spaces beside this Space's Resources.
 *
 * A Space Resource and its target Space share the cube glyph. The two filters
 * name the different sets: Resources authored here and Spaces available to place.
 * Creating a Space Resource makes both its canvas glyph and its target's list row.
 */
test(
  'the Resources list offers a newly created Space as a Space of the Meta Space',
  { tag: '@parity:resources-popover-offers-the-meta-spaces-beside-the-resources' },
  async ({ page }) => {
    await page.goto('/');
    await selectCanvas(page, 'Collection 1');
    await settled(page);

    await createSpaceResourceNamed(page, 'Architecture');

    await page.getByRole('button', { name: 'Resources' }).click();
    const list = page.getByRole('dialog', { name: 'Resources' });
    await expect(list).toBeVisible();

    // The Space is offered although the Resource that references it is already on
    // this Map — they are two different resources to place, which is why the
    // filter draws them as two toggles rather than one.
    // `Space 1`, not `Architecture`: the rename above was the Resource's, and a
    // Resource's Title and the title of the Space it references agree only at
    // creation (`CONTEXT.md`). This row names the Space.
    const row = list.getByRole('button', { name: 'Add Space 1 as a new Space Resource to Map' });
    await expect(row).toHaveCount(1);
    await expect(row).toHaveAttribute('data-space-id', /.+/);
    await expect(row.locator('[data-icon="space"]')).toBeVisible();
    // A closed Resource draws its kind glyph on itself, selected or not.
    await expect(
      nodeByTitle(page, 'Architecture').getByRole('img', { name: 'Space Resource' }),
    ).toBeVisible();
    await expect(list).toBeVisible();

    await expect(
      list
        .getByRole('button', { name: /^Spaces in this Meta Space, \d+$/ })
        .locator('[data-icon="parent"]'),
    ).toBeVisible();
    await expect(
      list
        .getByRole('button', { name: /^Space Resources in this Space, \d+$/ })
        .locator('[data-icon="space"]'),
    ).toBeVisible();

    // And pressing its toggle off takes it away, leaving this Space's Resources.
    await page.getByRole('button', { name: /^Spaces in this Meta Space, \d+$/ }).click();
    await expect(
      list.getByRole('button', { name: 'Add Space 1 as a new Space Resource to Map' }),
    ).toHaveCount(0);
  },
);

/**
 * A Space row drags onto the canvas as a Resource row does.
 *
 * The drop authors the Space Resource that frames the Space, titled with the
 * Space's own title, where the pointer let go — and the list the drag left
 * stays open, which is where a refusal would be drawn.
 */
/**
 * The fixture's `Deep dive` Space Resource sits on `Linked Spaces`, so from
 * `Collection 1` the list offers it beside the `Deep dive` Space itself: one
 * name on two rows, told apart by what each adds.
 */
test(
  'the Resources list names the Map and Graph a Space Resource selects beside the Space row’s new Space Resource',
  { tag: '@parity:resources-popover-names-each-space-selection' },
  async ({ page }) => {
    await page.goto('/');
    await selectCanvas(page, 'Collection 1');
    await settled(page);

    await page.getByRole('button', { name: 'Resources' }).click();
    const list = page.getByRole('dialog', { name: 'Resources' });
    const spaceResource = list.getByRole('button', { name: 'Add Deep dive to Map' });
    // The selections are titled from the target Space.
    await expect(spaceResource).toContainText('Deep dive · Deep dive');
    await expect(spaceResource).toHaveAccessibleDescription(/Shows Deep dive · Deep dive/);
    const space = list.getByRole('button', {
      name: 'Add Deep dive as a new Space Resource to Map',
    });
    await expect(space).toContainText('New Space Resource');
  },
);

test(
  'dragging a Space from the Resources list places its Space Resource at the drop point',
  { tag: '@parity:resources-popover-drags-a-space-onto-the-canvas' },
  async ({ page }) => {
    await page.goto('/');
    await selectCanvas(page, 'Collection 1');
    await settled(page);
    const before = await nodeByTitle(page, 'Deep dive').count();
    const nodes = await page.locator('.react-flow__node').count();

    await page.getByRole('button', { name: 'Resources' }).click();
    const list = page.getByRole('dialog', { name: 'Resources' });
    // The Space's row, which offers a new Space Resource, not the Space Resource beside
    // it that shares its title.
    const source = list.getByRole('button', {
      name: 'Add Deep dive as a new Space Resource to Map',
    });
    await expect(source).toHaveAttribute('data-space-id', /.+/);
    await expect(source).toHaveAttribute('draggable', 'true');
    await source.hover();
    await expect(page.locator('[data-slot="tooltip-content"]')).toContainText('drag to place');

    const pane = page.locator('.react-flow__pane');
    const paneBox = await boxOf(pane, 'the React Flow pane');
    const targetPosition = { x: paneBox.width * 0.5, y: paneBox.height * 0.8 };
    const dropPoint = { x: paneBox.x + targetPosition.x, y: paneBox.y + targetPosition.y };
    await source.dragTo(pane, { targetPosition });

    await expect(page.locator('.react-flow__node')).toHaveCount(nodes + 1);
    const added = nodeByTitle(page, 'Deep dive').nth(before);
    const addedBox = await boxOf(added, 'the placed Space Resource');
    expect(addedBox.x + addedBox.width / 2).toBeCloseTo(dropPoint.x, -1);
    expect(addedBox.y + addedBox.height / 2).toBeCloseTo(dropPoint.y, -1);

    await expect(list).toBeVisible();
    await expect(list.getByRole('alert')).toHaveCount(0);
    await settled(page);
    await expect(page.getByTestId('persistence-status')).toHaveAttribute('data-revision', '1');
    // A Space Resource, by the kind glyph a closed Resource draws on itself.
    await expect(added.getByRole('img', { name: 'Space Resource' })).toBeVisible();
  },
);

/**
 * Destroying a Space takes it out of the list that offers it.
 *
 * The Spaces source is read once and re-read on an epoch, and creating a Space
 * Resource is not the only Edit that changes the set: deleting the last Space Resource
 * that references a Space destroys that Space and every Space below it that
 * nothing else references (ADR 0074, ADR 0076). A list still offering it would
 * spend `link` against a Space that is gone, on a row the reader had no way to
 * know was stale.
 */
test('stops offering a Space the moment the last Space Resource referencing it is deleted', async ({
  page,
}) => {
  await page.goto('/');
  await selectCanvas(page, 'Collection 1');
  await settled(page);

  await createSpaceResourceNamed(page, 'Architecture');

  const openList = async () => {
    await page.getByRole('button', { name: 'Resources' }).click();
    const list = page.getByRole('dialog', { name: 'Resources' });
    await expect(list).toBeVisible();
    return list;
  };

  const offered = await openList();
  await expect(
    offered.getByRole('button', { name: 'Add Space 1 as a new Space Resource to Map' }),
  ).toHaveCount(1);
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog', { name: 'Resources' })).toHaveCount(0);

  const resource = nodeByTitle(page, 'Architecture').first();
  await resource.click();
  await resource.hover();
  await (
    await resourceControls(page, resource)
  )
    .getByRole('button', { name: 'Actions for Resource Architecture' })
    .click({ delay: 120 });
  await page.getByRole('menuitem', { name: 'Delete from Space' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Delete Resource' }).click();
  await expect(nodeByTitle(page, 'Architecture')).toHaveCount(0);

  // The Space went with its last reference, so the cube goes with it — and the
  // count on the toggle agrees, which is the claim the count exists to make.
  // The fixture already holds ordinary Spaces; deleting Architecture lands
  // back on those, not on an empty Meta Space.
  const after = await openList();
  await expect(
    after.getByRole('button', { name: 'Add Space 1 as a new Space Resource to Map' }),
  ).toHaveCount(0);
  await expect(
    page.getByRole('button', {
      name: `Spaces in this Meta Space, ${String(FIXTURE_ORDINARY_SPACE_COUNT)}`,
    }),
  ).toBeVisible();
});

/**
 * The second Space Resource is offered the first's Space, and referencing it is not
 * a copy.
 *
 * Two Resources showing one Space is the convergence ADR 0074 permits, and it is
 * what makes the reference count — rather than a single owner — the fact that
 * decides when a Space is deleted.
 */
test('a second Space Resource may reference the Space the first one created', async ({ page }) => {
  await page.goto('/');
  await selectCanvas(page, 'Collection 1');
  await expect(nodeByTitle(page, 'A').first()).toBeVisible();
  await settled(page);

  await createSpaceResourceNamed(page, 'Architecture');
  await settled(page);

  // The Space itself is still `Space 1` — the rename above was the Resource's — so
  // that is the row the list offers, and the Resource this authors is named after
  // the Space it found.
  await addExistingSpace(page, 'Space 1');

  await settled(page);
  // The second Resource was authored against the Space the first one created — the
  // Resources list offered it as a row — so this is a second way to reach that
  // Space rather than a second copy of it.
  await expect(nodeByTitle(page, 'Space 1')).toHaveCount(1);
  // Three Edits, not two: the creation completes on activation and the Title is
  // typed into the Resource afterwards (ADR 0089), so `createSpaceResourceNamed` spends
  // a creation *and* a rename. The third is this Resource, authored against the Space that
  // creation made.
  await expect(page.getByTestId('persistence-status')).toHaveAttribute('data-revision', '3');

  // Referencing an existing Space selects in it too (ADR 0079). The first Resource
  // stored what its target initializer minted; this one had to read the same
  // pair back off a Space that already had it, which is the other half of the
  // rule and the half a created target cannot exercise.
  const again = nodeByTitle(page, 'Space 1');
  // It lands under the selected first Resource, so it is selected by the
  // keyboard, as React Flow selects a focused node on Enter.
  await again.focus();
  await again.press('Enter');
  await expect(again).toHaveClass(/\bselected\b/);
  await openFromRail(page, again);
  await expect((await resourceControls(page, again)).getByTestId('space-resource-map')).toHaveText(
    'Map 1',
  );
  await expect(
    (await resourceControls(page, again)).getByTestId('space-resource-graph'),
  ).toHaveText('Graph 1');
});

/**
 * Opening a Space Resource shows the selections it already carries — and nothing
 * that would change the Space it points at.
 *
 * A created target Space is complete (ADR 0080): the one Space initializer gives
 * it an authored default Map and one empty Active Graph. The Resource stores
 * that pair from the moment it exists (ADR 0079), so what an author opens onto
 * is a Map and a Graph already named rather than two empty selectors, and
 * the selectors are there to *change* the choice rather than to make it.
 *
 * Read before either is clicked, which is what distinguishes a stored selection
 * from one this test made: a selector that had to be opened to show `Map 1`
 * would prove only that the target offers it.
 */
test(
  'an Open Space Resource shows the selections it was created with',
  {
    tag: [
      '@parity:open-space-resource-chooses-its-context-on-the-shared-controls',
      '@parity:open-space-resource-graph-rows-draw-the-graph-legend-mark',
    ],
  },
  async ({ page }) => {
    await page.goto('/');
    await selectCanvas(page, 'Collection 1');
    await expect(nodeByTitle(page, 'A').first()).toBeVisible();
    await settled(page);

    await createSpaceResourceNamed(page, 'Architecture');
    await settled(page);

    // Opened by pressing its rail's Open from the keyboard rather than clicking
    // it: the created Resource is placed at the visible centre and the fixture
    // already has a Resource there — a deliberate partial overlap (`freeAnchor`
    // steps only on an exact collision), which can leave the rail under another
    // node's box.
    const resource = nodeByTitle(page, 'Architecture');
    await openFromRail(page, resource);

    // Enabled rather than merely present: a selector over a target with nothing
    // to choose is disabled, so this is what says the created Space arrived
    // complete rather than blank.
    const mapSelector = (await resourceControls(page, resource)).getByTestId('space-resource-map');
    await expect(mapSelector).toBeEnabled();
    await expect(mapSelector).toHaveText('Map 1');
    await expect(
      (await resourceControls(page, resource)).getByTestId('space-resource-graph'),
    ).toHaveText('Graph 1');
    // And the Map it names is the one it draws, which is what says the
    // stored pair reached the canvas rather than only the two controls.
    await expect(page.locator('.react-flow__node[data-id^="embedded:"]')).toHaveCount(1);

    // **The Dock's surface and controls, and not the Dock's operations.**
    // The panel the two choices sit on is
    // compared against the Dock that is on screen beside it, property by property,
    // so a change to one that the other did not follow fails here; and the Resource
    // drawing its own stored context left the canvas the Resource stands on where
    // it was.
    const rail = (await resourceControls(page, resource)).getByTestId('canvas-resource-actions');
    await expect((await resourceControls(page, resource)).getByRole('toolbar')).toHaveCount(1);
    await expect(rail.getByTestId('space-resource-map')).toHaveCount(1);
    await expect(rail.getByTestId('space-resource-graph')).toHaveCount(1);
    await expect(
      resource.getByTestId('space-resource-footer').getByRole('button', { name: /^(Map|Graph):/ }),
    ).toHaveCount(0);
    const mapControl = rail.getByTestId('space-resource-map');
    const actionsControl = rail.getByRole('button', { name: /^Actions for Resource/ });
    await actionsControl.focus();
    await actionsControl.press('ArrowRight');
    await expect(rail.getByRole('button', { name: /^Border of Resource .+/u })).toBeFocused();
    await page.keyboard.press('ArrowRight');
    await expect(mapControl).toBeFocused();
    await page.keyboard.press('ArrowRight');
    await expect(rail.getByTestId('space-resource-graph')).toBeFocused();
    await page.keyboard.press('ArrowRight');
    await expect(rail.getByRole('button', { name: /^Edit Resource/ })).toBeFocused();
    await page.keyboard.press('ArrowRight');
    await expect(rail.getByRole('button', { name: /^Close Resource/ })).toBeFocused();
    await expect(rail.getByRole('button', { name: /^Enter Space/ })).toHaveCount(0);
    await page.keyboard.press('Tab');
    await expect(rail.locator(':focus')).toHaveCount(0);
    await mapControl.focus();

    const treatment = (locator: Locator) =>
      locator.evaluate((element) => {
        const style = getComputedStyle(element);
        return {
          background: style.backgroundColor,
          borderRadius: style.borderTopLeftRadius,
          borderColor: style.borderTopColor,
          borderWidth: style.borderTopWidth,
          padding: style.paddingTop,
        };
      });
    expect(
      await treatment(
        (await resourceControls(page, resource)).getByTestId('canvas-resource-actions'),
      ),
    ).toEqual(await treatment(page.locator('.command-dock__surface:visible')));
    // `:visible`, because creating the target Space opened it too and every open
    // Space stays mounted with one shown (`OpenSpacesApplication`).
    await expect(page.locator('[data-testid="selected-canvas"]:visible')).toContainText(
      'Collection 1',
    );

    // The containing Resource offers Close, portal Edit and its own title editing.
    // Embedded target Resources carry their own content-editing controls only
    // after portal Edit. Enter lives in the entity menu, not on the rail.
    await expect(
      (await resourceControls(page, resource)).getByRole('button', {
        name: 'Close Resource Architecture',
      }),
    ).toBeVisible();
    await expect(
      (await resourceControls(page, resource)).getByRole('button', {
        name: 'Edit Resource Architecture',
      }),
    ).toBeVisible();

    // The Graph list marks its one row with the target Graph's legend mark —
    // the created Space's first Graph takes the palette's first slot and the
    // arrow every new Graph starts as — and the Map list beside it carries no
    // mark.
    await (await resourceControls(page, resource)).getByTestId('space-resource-graph').click();
    const graphRow = page.getByRole('menuitemradio', { name: 'Graph 1' });
    await expect(graphLegendMarkLine(graphRow)).toHaveCSS('stroke', 'rgb(31, 119, 180)');
    await expect(graphRow.locator('[data-slot="graph-legend-mark"]')).toHaveAttribute(
      'data-head-shape',
      'arrow',
    );
    await page.keyboard.press('Escape');
    await (await resourceControls(page, resource)).getByTestId('space-resource-map').click();
    await expect(page.getByRole('menuitemradio', { name: 'Map 1' })).toBeVisible();
    await expect(page.getByRole('menu').locator('[data-slot="graph-legend-mark"]')).toHaveCount(0);
    await page.keyboard.press('Escape');
  },
);

/**
 * Deleting a Space Resource says what it destroys before it is confirmed.
 *
 * V1 has no undo and the cascade can reach Spaces that are not on screen, so
 * the confirmation naming that is the resource standing in place of a refusal
 * (ADR 0074). Deleting the only reference takes its Space with it, which is
 * what leaves the Space count where it started.
 */
test(
  'deleting the last Space Resource deletes the Space it referenced',
  { tag: '@parity:delete-confirmation-warns-a-space-resource-reaches-its-space' },
  async ({ page }) => {
    await page.goto('/');
    await selectCanvas(page, 'Collection 1');
    await expect(nodeByTitle(page, 'A').first()).toBeVisible();
    await settled(page);
    const nodes = await page.locator('.react-flow__node').count();

    await createSpaceResourceNamed(page, 'Architecture');
    await settled(page);

    // Deleting a Resource is the Resource's own rail (ADR 0073), reached by hovering it —
    // the Space's command surface draws no Resource commands at all (ADR 0082).
    const created = nodeByTitle(page, 'Architecture');
    await created.hover();
    await (
      await resourceControls(page, created)
    )
      .getByRole('button', { name: 'Actions for Resource Architecture', exact: true })
      .click({ delay: 120 });
    await page.getByRole('menuitem', { name: 'Delete from Space' }).click();
    await expect(
      page.getByText(
        'If it is the last reference to its Space, that Space is deleted with it, along with every Space below it that nothing else references.',
      ),
    ).toBeVisible();
    await page.getByRole('alertdialog').getByRole('button', { name: 'Delete Resource' }).click();

    await settled(page);
    await expect(nodeByTitle(page, 'Architecture')).toHaveCount(0);
    await expect(page.locator('.react-flow__node')).toHaveCount(nodes);

    // The Space went with it, so the Resources list no longer offers Space 1 —
    // which is the only way this surface can see the cascade. The fixture's
    // ordinary Spaces remain; the count lands back where this Space started.
    await page.getByRole('button', { name: 'Resources' }).click();
    const list = page.getByRole('dialog', { name: 'Resources' });
    await expect(list).toBeVisible();
    await expect(
      list.getByRole('button', { name: 'Add Space 1 as a new Space Resource to Map' }),
    ).toHaveCount(0);
    await expect(
      page.getByRole('button', {
        name: `Spaces in this Meta Space, ${String(FIXTURE_ORDINARY_SPACE_COUNT)}`,
      }),
    ).toBeVisible();
  },
);

/** No Edge would go, so nothing asks, and no question returns the caret (UI-85). */
test('Delete on a Resource with no Edge removes it at once and returns focus to the canvas', async ({
  page,
}) => {
  await page.goto('/');
  await selectCanvas(page, 'Collection 1');
  await expect(nodeByTitle(page, 'A').first()).toBeVisible();
  await settled(page);
  await createSpaceResourceNamed(page, 'Architecture');
  await settled(page);

  const created = nodeByTitle(page, 'Architecture');
  await created.focus();
  await page.keyboard.press('Delete');

  await expect(created).toHaveCount(0);
  await expect(page.getByRole('alertdialog')).toHaveCount(0);
  await expect(page.locator('.react-flow')).toBeFocused();
  await settled(page);
});

/**
 * Remove from Map takes only the placement — the opposite of Delete from
 * Space above, which takes the Resource and, on a last reference, its Space too.
 */
test('removing a Space Resource from the Map leaves the Resource and its target Space intact', async ({
  page,
}) => {
  await page.goto('/');
  await selectCanvas(page, 'Collection 1');
  await expect(nodeByTitle(page, 'A').first()).toBeVisible();
  await settled(page);
  const nodes = await page.locator('.react-flow__node').count();

  await createSpaceResourceNamed(page, 'Architecture');
  await settled(page);

  const created = nodeByTitle(page, 'Architecture');
  await created.hover();
  await (
    await resourceControls(page, created)
  )
    .getByRole('button', { name: 'Actions for Resource Architecture', exact: true })
    .click({ delay: 120 });
  await page.getByRole('menuitem', { name: 'Remove from Map' }).click();

  // Unlike Delete from Space, Remove asks nothing before it runs.
  await expect(page.getByRole('alertdialog')).toHaveCount(0);
  await settled(page);
  await expect(nodeByTitle(page, 'Architecture')).toHaveCount(0);
  await expect(page.locator('.react-flow__node')).toHaveCount(nodes);
  await expect(page.locator('.react-flow')).toBeFocused();

  await page.getByRole('button', { name: 'Resources' }).click();
  const list = page.getByRole('dialog', { name: 'Resources' });
  await expect(list).toBeVisible();
  // The Resource survives, unplaced rather than gone — the opposite of what the
  // test above leaves in this same list.
  await expect(list.getByRole('button', { name: 'Add Architecture to Map' })).toBeVisible();
  // While it frames Space 1 from no Map, Space 1 is offered only as this
  // Resource: a Space row press would author a second Space Resource and leave
  // this one in the Space, placed nowhere.
  await expect(
    list.getByRole('button', { name: 'Add Space 1 as a new Space Resource to Map' }),
  ).toHaveCount(0);

  // Placing it again is the same Resource, stored context and all, not a fresh
  // Space Resource minted from scratch.
  await list.getByRole('button', { name: 'Add Architecture to Map' }).click();
  // And the Space it names still exists: deleting the last reference to a
  // Space takes this row away for good (the test above), and Remove is not
  // that Edit, so placing the Resource brings the Space row back.
  await expect(
    list.getByRole('button', { name: 'Add Space 1 as a new Space Resource to Map' }),
  ).toBeVisible();
  await page.keyboard.press('Escape');
  await settled(page);
  const restored = nodeByTitle(page, 'Architecture');
  await expect(restored).toHaveCount(1);
  await openFromRail(page, restored);
  await expect(
    (await resourceControls(page, restored)).getByTestId('space-resource-map'),
  ).toHaveText('Map 1');
});

/* -------------------------------------------------------------------------- */
/* The Map an Open Space Resource draws                                        */
/* -------------------------------------------------------------------------- */

/**
 * The embedded Resources, by the id shape the projection gives them.
 *
 * `embedded:<spaceResourceId>:<targetResourceId>` is a placement id and not a Resource id
 * on purpose — two Space Resources may show one target Space on one canvas — so the
 * prefix is the only stable resource about it from out here, and it is exactly
 * what says "this node belongs to another Space".
 */
const embeddedNodes = (page: Page): Locator =>
  page.locator('.react-flow__node[data-id^="embedded:"]');

/**
 * Create a Space Resource and Open it on the Map it already selects.
 *
 * Spelled out once rather than three times because every claim about what an
 * Open Space Resource *shows* starts from the same place, and none of the steps is
 * the behaviour being proved: the creation gesture is
 * `adding a Space Resource creates its Space...` above and the selectors are the
 * test before this one. The keyboard Open is that test's reasoning too — the
 * created Resource lands at the visible centre, partly under a fixture Resource, so its
 * rail is not reliably clickable until it is Open and drawn over its neighbour.
 *
 * Nothing here points the Resource anywhere. It arrives pointed: creating a Space
 * Resource stores the Map its target opens on and that Map's Active Graph
 * (ADR 0079), so the Open gesture is the whole of what these tests need to set
 * up, and the selector is read rather than clicked.
 */
async function openSpaceResourceOnItsMap(page: Page): Promise<Locator> {
  await page.goto('/');
  await selectCanvas(page, 'Collection 1');
  await expect(nodeByTitle(page, 'A').first()).toBeVisible();
  await settled(page);

  await createSpaceResourceNamed(page, 'Architecture');
  await settled(page);

  const resource = nodeByTitle(page, 'Architecture');
  await openFromRail(page, resource);

  await expect(
    (await resourceControls(page, resource)).getByTestId('space-resource-map'),
  ).toHaveText('Map 1');
  await settled(page);
  // Opening changes no size, so the Map it draws gets room the way an author
  // gives it: one Resize through the real control.
  await resizeTo(page, resource, SPACE_RESOURCE_WORKING_SIZE);
  await settled(page);
  return resource;
}

/** The size the tests below give an Open Space Resource, with room for its drawn Map. */
const SPACE_RESOURCE_WORKING_SIZE = { width: 960, height: 720 } as const;

/** Resize a selected Resource to a size, through its bottom-right control, and settle. */
async function resizeTo(
  page: Page,
  resource: Locator,
  size: { readonly width: number; readonly height: number },
): Promise<void> {
  await resource.evaluate(async (element) => {
    await Promise.all(element.getAnimations().map((animation) => animation.finished));
  });
  const current = await resource.evaluate((element) => ({
    width: Number.parseFloat(getComputedStyle(element).width),
    height: Number.parseFloat(getComputedStyle(element).height),
  }));
  const zoom = Number(/scale\(([\d.]+)\)/.exec(await viewportTransform(page))?.[1] ?? 1);
  await resource.hover();
  const control = await boxOf(
    resource.locator('.react-flow__resize-control.handle.bottom.right'),
    'the resize control',
  );
  const from = { x: control.x + control.width / 2, y: control.y + control.height / 2 };
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(
    from.x + (size.width - current.width) * zoom,
    from.y + (size.height - current.height) * zoom,
    { steps: 10 },
  );
  await page.mouse.up();
  await expect(page.getByTestId('persistence-status')).toHaveText('Persisted');
  await resource.evaluate(async (element) => {
    await Promise.all(element.getAnimations().map((animation) => animation.finished));
  });
}

/**
 * Selecting a Map draws it: the target Space's own Resources arrive inside the
 * Space Resource, in the containing canvas, as sub-flow children (ADR 0068).
 *
 * The unit and application tests hold the projection to the Resource's selection;
 * what only a browser can say is that React Flow actually mounted the children
 * the projection asked for. `Resource 1` is the Resource the one Space initializer puts
 * in every new Space (ADR 0080), and no Resource in the tracked fixture carries
 * that title — so a node drawing it is a node from the other Space and could
 * not have come from anywhere else.
 *
 * The count is asserted beside the title because an embedding that drew the
 * target twice, or drew it and left a stale copy behind, would still satisfy a
 * visibility check on one of them.
 */
test(
  'selecting a Map draws the target Space inside the Open Space Resource',
  { tag: '@parity:open-space-resource-draws-its-selected-map' },
  async ({ page }) => {
    const resource = await openSpaceResourceOnItsMap(page);

    await expect(embeddedNodes(page)).toHaveCount(1);
    await expect(embeddedNodes(page).getByRole('heading', { name: 'Resource 1' })).toBeVisible();
    // Drawn *inside* the Space Resource's own box, which is what makes it a view of
    // the Space rather than a second row of Resources beside it. React Flow renders a
    // child as a sibling of its parent, so containment is a fact about the boxes
    // and not about the DOM tree.
    const inner = await boxOf(embeddedNodes(page), 'the embedded Resource');
    const outer = await boxOf(resource, 'the Open Space Resource');
    expect(inner.x).toBeGreaterThanOrEqual(outer.x);
    expect(inner.y).toBeGreaterThanOrEqual(outer.y);
    expect(inner.x + inner.width).toBeLessThanOrEqual(outer.x + outer.width);
    expect(inner.y + inner.height).toBeLessThanOrEqual(outer.y + outer.height);
    const mapSelector = await boxOf(
      (await resourceControls(page, resource)).getByTestId('space-resource-map'),
      'Map selector',
    );
    const graph = await boxOf(
      (await resourceControls(page, resource)).getByTestId('space-resource-graph'),
      'Graph selector',
    );
    // Both named choices share the toolbar floating above the Resource (ADR 0102).
    expect(mapSelector.y + mapSelector.height).toBeLessThanOrEqual(outer.y);
    expect(graph.y).toBeCloseTo(mapSelector.y, 1);
    expect(graph.x).toBeGreaterThanOrEqual(mapSelector.x + mapSelector.width);
    expect(graph.x + graph.width).toBeLessThan(outer.x + outer.width);
  },
);

test(
  'dragging an Open Space Resource keeps its embedded Map aligned',
  { tag: '@parity:open-space-resource-drag-keeps-embedded-map-aligned' },
  async ({ page }) => {
    const resource = await openSpaceResourceOnItsMap(page);
    await expect(embeddedNodes(page)).toHaveCount(1);
    await expectEmbeddedResourceToFollowDrag(page, resource, embeddedNodes(page));
  },
);

test(
  'the camera reveals the edited Resource and toolbar inside an Open Space Resource',
  { tag: '@parity:embedded-source-edit-camera-reveal' },
  async ({ page }) => {
    await page.addInitScript(() => {
      localStorage.setItem('infinity-cube.editor-pane.width', String(window.innerWidth - 420));
    });
    const parent = await openSpaceResourceOnItsMap(page);
    await beginPortalEdit(page, parent);
    const child = embeddedNodes(page);
    const edit = (await resourceControls(page, child)).getByRole('button', {
      name: 'Edit Resource Resource 1',
    });
    const toolbar = await resourceToolbar(page, child);
    const rightEdge = async () => {
      const boxes = await Promise.all([
        boxOf(child, 'embedded Resource'),
        boxOf(toolbar, 'toolbar'),
      ]);
      return Math.max(...boxes.map(({ x, width }) => x + width));
    };
    const before = await rightEdge();
    const childBefore = await boxOf(child, 'embedded Resource');
    const parentBefore = await boxOf(parent, 'Space Resource');
    await edit.click();
    const region = editorPane(page, 'Resource 1');
    await expect(region.getByRole('textbox')).toBeFocused();
    await expect.poll(async () => (await boxOf(region, 'Editor Pane')).x).toBeLessThan(before - 1);
    await expect
      .poll(async () => (await rightEdge()) - (await boxOf(region, 'Editor Pane')).x)
      .toBeLessThanOrEqual(1);
    const childAfter = await boxOf(child, 'embedded Resource');
    const parentAfter = await boxOf(parent, 'Space Resource');
    expect(childAfter.x - parentAfter.x).toBeCloseTo(childBefore.x - parentBefore.x, 0);
    expect(childAfter.width).toBeCloseTo(childBefore.width, 0);
  },
);

test(
  'editing inside an Open Space Resource saves the target and refuses cross-Space connections',
  { tag: '@parity:embedded-map-resources-author-target' },
  async ({ page }) => {
    await openSpaceResourceOnItsMap(page);
    const parent = nodeByTitle(page, 'Architecture');
    await beginPortalEdit(page, parent);
    const embedded = embeddedNodes(page);
    await expect(embedded).toHaveCount(1);
    await embedded.hover();
    // Edit offers the same hover handles as the host canvas. They author the
    // Graph this Space Resource is showing and refuse a cross-Space Edge (ADR 0040).
    await expect(embedded.locator('.rf-resource-node__authoring-handle')).toHaveCount(8);
    await expect(embedded.getByLabel(/^Connect (from|to) /)).toHaveCount(8);
    await expect(embedded.locator('.rf-resource-node__authoring-handle--source').first()).toHaveCSS(
      'opacity',
      '1',
    );
    // A Markdown Resource is edited Open (ADR 0064), and its Open is the
    // target Map's, authored under the Claim.
    await (
      await resourceControls(page, embedded)
    )
      .getByRole('button', { name: 'Open Resource Resource 1' })
      .click();
    await (
      await resourceControls(page, embedded)
    )
      .getByRole('button', { name: 'Edit Resource Resource 1' })
      .click();
    const editor = page.getByRole('textbox', { name: 'Markdown source of Resource 1' });
    await expect(editor).toBeVisible();
    await editor.fill('Written inside the Space Resource');
    await editorPaneSave(page, 'Resource 1').click();
    await expect(embedded).toContainText('Written inside the Space Resource');
    await enterThrough(page, nodeByTitle(page, 'Architecture'), 'Space 1');
    await expect(
      page.locator('.react-flow__node:visible').getByRole('heading', { name: 'Resource 1' }),
    ).toBeVisible();
    await expect(page.locator('.react-flow__node:visible')).toContainText(
      'Written inside the Space Resource',
    );
    await page.reload();
    await expect(page.locator('.react-flow__node:visible')).toContainText(
      'Written inside the Space Resource',
    );
  },
);

/**
 * A drawn Map draws its Ur Resources' Shapes and, while it may be authored, offers the Shape choice on their rails alone (ADR 0121,
 * ADR 0112). The choice writes the target Space's Map, so the target draws it
 * when entered; a Reference Resource to the Space Resource draws the same Map
 * read-only, with the Shape and no commands.
 */
test('a Shape chosen inside an Open Space Resource is the target Map’s, drawn wherever it is', async ({
  page,
}) => {
  const parent = await openSpaceResourceOnItsMap(page);
  // The target's first Resource is a Markdown Resource, which takes no Shape.
  await beginPortalEdit(page, parent);
  const markdown = embeddedNodes(page);
  await expect(markdown).toHaveCount(1);
  await (
    await resourceControls(page, markdown)
  )
    .getByRole('button', { name: 'Actions for Resource Resource 1' })
    .click({ delay: 120 });
  await expect(
    page.getByRole('menu').last().getByRole('menuitem', { name: 'Remove from Map' }),
  ).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(
    (await resourceControls(page, markdown)).getByRole('button', { name: /^Shape: / }),
  ).toHaveCount(0);
  await (
    await resourceToolbar(page, parent)
  )
    .getByRole('button', { name: 'Done editing Resource Architecture' })
    .click();
  await settled(page);

  // An Ur Resource made in the target Space, which the drawn Map then draws.
  await enterThrough(page, parent, 'Space 1');
  await createResource(page, 'Ur Resource');
  const urTitle = page.getByRole('textbox', { name: 'Resource title' });
  await expect(urTitle).toBeFocused();
  await urTitle.fill('Step');
  await urTitle.press('Enter');
  await expect(urTitle).toHaveCount(0);
  await settled(page);
  await page.goBack();
  await expect(showingSpace(page)).not.toContainText('Space 1');
  await expect(embeddedNodes(page)).toHaveCount(2);
  await settled(page);

  await beginPortalEdit(page, parent);
  const embedded = embeddedNodes(page).filter({
    has: page.getByRole('heading', { name: 'Step', exact: true }),
  });
  await expect(embedded).toHaveCount(1);
  await (
    await resourceShapeChoice(page, embedded)
  )
    .getByRole('menuitemradio', { name: 'Diamond' })
    .click();
  await expect(embedded.locator('.canvas-resource')).toHaveAttribute(
    'data-resource-shape',
    'diamond',
  );
  await expect(
    nodeByTitle(page, 'Architecture').locator('.canvas-resource').first(),
  ).toHaveAttribute('data-resource-shape', 'rectangle');
  // An Ur Resource has no content, so the drawn Map offers it no Open either.
  await expect(
    (await resourceControls(page, embedded)).getByRole('button', { name: 'Open Resource Step' }),
  ).toHaveCount(0);
  await expect(embedded.locator('.canvas-resource__outline')).toHaveCount(1);
  await (
    await resourceToolbar(page, parent)
  )
    .getByRole('button', { name: 'Done editing Resource Architecture' })
    .click();
  await settled(page);

  // Through a Reference Resource the drawn Map is read-only: the Shape is
  // drawn, and the Resource drawn there offers no commands.
  await (
    await resourceControls(page, parent)
  )
    .getByRole('button', { name: 'Actions for Resource Architecture' })
    .click({ delay: 120 });
  await page.getByRole('menuitem', { name: 'Create Reference', exact: true }).click();
  const title = page.getByRole('textbox', { name: 'Resource title' });
  await expect(title).toBeFocused();
  await title.fill('Architecture, again');
  await title.press('Enter');
  await expect(title).toHaveCount(0);
  await settled(page);
  const reference = nodeByTitle(page, 'Architecture, again');
  await openFromRail(page, reference);
  const referenceId = await reference.getAttribute('data-id');
  if (referenceId === null) throw new Error('The Reference Resource has no id.');
  const throughReference = page
    .locator(`.react-flow__node[data-id^="embedded:${referenceId}:"]`)
    .filter({ has: page.getByRole('heading', { name: 'Step', exact: true }) });
  await expect(throughReference).toHaveCount(1);
  await expect(throughReference.locator('.canvas-resource')).toHaveAttribute(
    'data-resource-shape',
    'diamond',
  );
  await expect(throughReference).toHaveCSS('pointer-events', 'none');
  await expect(
    page.locator(`[data-resource-rail-for="${await throughReference.getAttribute('data-id')}"]`),
  ).toHaveCount(0);

  await enterThrough(page, nodeByTitle(page, 'Architecture'), 'Space 1');
  // Entered, the target Space draws the Shape on its own Map, and keeps it on reload.
  const entered = page
    .locator('.react-flow__node:visible')
    .filter({ has: page.getByRole('heading', { name: 'Step', exact: true }) })
    .locator('.canvas-resource');
  await expect(entered).toHaveAttribute('data-resource-shape', 'diamond');
  await page.reload();
  await expect(
    page
      .locator('.react-flow__node:visible')
      .filter({ has: page.getByRole('heading', { name: 'Step', exact: true }) })
      .locator('.canvas-resource'),
  ).toHaveAttribute('data-resource-shape', 'diamond');
});

/**
 * Handles author the Graph the Space Resource is showing
 * and do not complete a cross-Space Edge on the containing canvas (ADR 0040).
 */
test('a connect between two embedded Resources authors the shown Graph, not the host Graph', async ({
  page,
}) => {
  const parent = await openSpaceResourceOnItsMap(page);
  // The host's Active Graph is made to differ from the shown one in both colour
  // and head shape — the fixture's `Short` stores `diamond`, the created target's
  // one Graph stores none — so a preview drawn from the host's Graph is caught.
  await activateGraph(page, 'Short');
  const hostColor = await graphLegendLineStroke(page, 'Short');
  await beginPortalEdit(page, parent);
  const embedded = embeddedNodes(page);
  await expect(embedded).toHaveCount(1);
  const hostBefore = await hostGraphEdgeCount(page, parent);
  const shownBefore = await embeddedGraphEdgeCount(page, parent);
  await embedded.hover();
  // A self-Edge is legal (ADR 0032) and the one in-view Resource is the pair the
  // host camera still frames. A second Resource authored on the target canvas sits
  // outside that window, and Playwright's box is the layout box, not the clip.
  const sourceHandle = authoringHandle(embedded, 'source', 'right');
  // The embedded handles are drawn in the shown Graph's colour, which is what
  // the preview must be drawn in too; that Graph stores no head shape.
  await expect(sourceHandle).toHaveCSS('opacity', '1');
  const shownColor = await sourceHandle.evaluate(
    (element) => getComputedStyle(element).backgroundColor,
  );
  expect(shownColor).not.toBe(hostColor);
  await connectHandles(
    page,
    sourceHandle,
    authoringHandle(embedded, 'target', 'left'),
    async () => {
      await expect(page.locator('.react-flow__connection-path')).toHaveCSS('stroke', shownColor);
      const head = page.locator(
        'marker#graph-authoring-connection-head [data-slot="graph-head-shape"]',
      );
      await expect(head).toHaveAttribute('data-head-shape', 'arrow');
      await expect(head).toHaveCSS('fill', shownColor);
    },
  );
  await settled(page);
  expect(await hostGraphEdgeCount(page, parent)).toBe(hostBefore);
  await expect.poll(() => embeddedGraphEdgeCount(page, parent)).toBe(shownBefore + 1);
});

/**
 * An Edge joins Resources in one Space (ADR 0112), so a drag from a Resource a
 * drawn Map shows to a Resource of the canvas is refused with wording and
 * authors nothing in either Space.
 */
test('a connection from a drawn Map to a canvas Resource is refused with wording', async ({
  page,
}) => {
  const parent = await openSpaceResourceOnItsMap(page);
  await beginPortalEdit(page, parent);
  const embedded = embeddedNodes(page);
  await expect(embedded).toHaveCount(1);
  const hostBefore = await hostGraphEdgeCount(page, parent);
  const shownBefore = await embeddedGraphEdgeCount(page, parent);
  await embedded.hover();
  const sourceHandle = authoringHandle(embedded, 'source', 'right');
  await expect(sourceHandle).toHaveCSS('opacity', '1');
  const from = await boxOf(sourceHandle, 'the drawn source handle');
  const to = await boxOf(nodeByTitle(page, 'A').first(), 'the canvas Resource');
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(from.x + from.width / 2 + 30, from.y + from.height / 2, { steps: 4 });
  await page.mouse.move(to.x + to.width / 2, to.y + to.height / 2, { steps: 8 });
  await page.mouse.up();

  await expect(page.getByTestId('canvas-command-refusal')).toHaveText(
    'An Edge can connect Resources only within the same drawn Map.',
  );
  await settled(page);
  expect(await hostGraphEdgeCount(page, parent)).toBe(hostBefore);
  expect(await embeddedGraphEdgeCount(page, parent)).toBe(shownBefore);
});

const DEEP_DIVE_SPACE_ID = uuidSchema.parse('00000000-0000-4000-8000-000000000070');
const DEEP_DIVE_RESOURCE_ID = uuidSchema.parse('00000000-0000-4000-8000-000000000011');
const DEEP_DIVE_MAP_ID = uuidSchema.parse('00000000-0000-4000-8000-000000000071');
const DEEP_DIVE_GRAPH_ID = uuidSchema.parse('00000000-0000-4000-8000-000000000072');
const DEEP_DIVE_FIRST_ID = uuidSchema.parse('00000000-0000-4000-8000-000000000073');
const DEEP_DIVE_SECOND_ID = uuidSchema.parse('00000000-0000-4000-8000-000000000074');
const SECOND_DRAWING_ID = uuidSchema.parse('00000000-0000-4000-8000-0000000000d1');

test('an embedded edit is drawn in the Editor Pane and keeps the authored framing', async ({
  page,
}) => {
  const response = await page.request.get(`/api/spaces/${DEEP_DIVE_SPACE_ID}`);
  expect(response.ok()).toBe(true);
  const loaded = decodeLoadedSpace(await response.json());
  // An Edit size stored before the Editor Pane is no longer drawn.
  const editSize = { width: 2000, height: 1500 };
  const updated = await page.request.post('/api/spaces', {
    data: {
      changes: [
        {
          kind: 'update',
          spaceId: DEEP_DIVE_SPACE_ID,
          expectedRevision: loaded.revision.toString(),
          snapshot: {
            ...loaded.snapshot,
            document: {
              ...loaded.snapshot.document,
              maps: loaded.snapshot.document.maps?.map((candidate) =>
                candidate.id === DEEP_DIVE_MAP_ID
                  ? {
                      ...candidate,
                      positions: {
                        ...candidate.positions,
                        [DEEP_DIVE_SECOND_ID]: { x: 432, y: 12, editSize, content: { open: true } },
                      },
                    }
                  : candidate,
              ),
            },
          },
        },
      ],
    },
  });
  expect(updated.ok()).toBe(true);

  const root = await seedPositionedMap(
    page,
    'Editor window',
    () => ({
      [SECOND_DRAWING_ID]: {
        x: 0,
        y: 0,
        size: { width: 640, height: 480 },
        content: { open: true },
      },
    }),
    [
      {
        id: SECOND_DRAWING_ID,
        document: {
          title: 'Framed window',
          kind: 'space',
          content: {
            spaceId: DEEP_DIVE_SPACE_ID,
            map: DEEP_DIVE_MAP_ID,
            graph: DEEP_DIVE_GRAPH_ID,
            framing: { centreX: 500, centreY: 70, zoom: 1.25 },
          },
        },
      },
    ],
  );
  await page.goto(`/spaces/${encodeCompactUuid(root.snapshot.id)}`);
  const parent = nodeByTitle(page, 'Framed window');
  const child = page.locator(
    `.react-flow__node[data-id="embedded:${SECOND_DRAWING_ID}:${DEEP_DIVE_SECOND_ID}"]`,
  );
  await beginPortalEdit(page, parent);
  await settled(page);
  const before = await boxOf(child, 'framed Markdown Resource');
  const parentBefore = await boxOf(parent, 'Space Resource');
  const edit = (await resourceControls(page, child)).getByRole('button', {
    name: 'Edit Resource Opening in place',
  });
  await edit.focus();
  await edit.press('Enter');
  const source = page.getByRole('textbox', { name: 'Markdown source of Opening in place' });
  await expect(source).toBeVisible();
  // The edit is drawn in the Editor Pane, so the Resource keeps its place
  // and size in the window, and nothing pans to fit an editor (ADR 0193).
  await expect(editorPane(page, 'Opening in place')).toBeVisible();
  const editing = await boxOf(child, 'embedded Resource while editing');
  const parentEditing = await boxOf(parent, 'Space Resource while editing');
  expect(editing.x - parentEditing.x).toBeCloseTo(before.x - parentBefore.x, 0);
  expect(editing.y - parentEditing.y).toBeCloseTo(before.y - parentBefore.y, 0);
  expect(editing.width).toBeCloseTo(before.width, 0);
  expect(editing.height).toBeCloseTo(before.height, 0);
  await closeEdit(page, 'Opening in place', false);
  await expect(source).toHaveCount(0);
  const restored = await boxOf(child, 'Markdown Resource after editing');
  const parentAfter = await boxOf(parent, 'Space Resource after editing');
  expect(restored.x - parentAfter.x).toBeCloseTo(before.x - parentBefore.x, 0);
  expect(restored.y - parentAfter.y).toBeCloseTo(before.y - parentBefore.y, 0);
  const storedHost = decodeLoadedSpace(
    await (await page.request.get(`/api/spaces/${root.snapshot.id}`)).json(),
  );
  expect(storedHost.revision.toString()).toEqual(root.revision);
  const storedTarget = decodeLoadedSpace(
    await (await page.request.get(`/api/spaces/${DEEP_DIVE_SPACE_ID}`)).json(),
  );
  expect(storedTarget.revision).toBe(loaded.revision + 1n);
});

/**
 * Two Space Resources drawing the same Map are two drawings (ADR 0112), so a
 * drag from a Resource in one authors nothing in the other. While one holds
 * its Claim the other is drawn without authoring (ADR 0142), so its Resources
 * take no pointer and the drag can only end on that drawing's own node: that
 * is the gesture driven here. Routing a connection between two drawings'
 * Resources is held by `canvasNodeConnection` in `embedded-map.test.ts`.
 */
test('a connection from one drawing dropped on another drawing is refused and lands no Edge', async ({
  page,
}) => {
  // The drawn Space keeps two Resources side by side and no Edges, so each
  // drawing frames both and any authored Edge is a new one.
  const response = await page.request.get(`/api/spaces/${DEEP_DIVE_SPACE_ID}`);
  expect(response.ok()).toBe(true);
  const loaded = decodeLoadedSpace(await response.json());
  const maps = loaded.snapshot.document.maps ?? [];
  const drawnMap = maps.find((candidate) => candidate.id === DEEP_DIVE_MAP_ID);
  if (drawnMap?.graphs.some((graph) => graph.id === DEEP_DIVE_GRAPH_ID) !== true) {
    throw new Error('Deep dive must have the Map and Graph its Space Resource selects');
  }
  const committed = await page.request.post('/api/spaces', {
    data: {
      changes: [
        {
          kind: 'update',
          spaceId: DEEP_DIVE_SPACE_ID,
          snapshot: {
            ...loaded.snapshot,
            document: {
              ...loaded.snapshot.document,
              maps: maps.map((candidate) =>
                candidate.id === DEEP_DIVE_MAP_ID
                  ? {
                      ...candidate,
                      positions: {
                        [DEEP_DIVE_FIRST_ID]: { x: 0, y: 0 },
                        [DEEP_DIVE_SECOND_ID]: { x: 300, y: 0 },
                      },
                      graphs: candidate.graphs.map((graph) => ({ ...graph, edges: [] })),
                    }
                  : candidate,
              ),
            },
          },
          expectedRevision: loaded.revision.toString(),
        },
      ],
    },
  });
  expect(committed.ok()).toBe(true);
  const root = await seedPositionedMap(
    page,
    'Two drawings',
    () => ({
      [DEEP_DIVE_RESOURCE_ID]: {
        x: 0,
        y: 0,
        content: { open: true },
        size: { width: 640, height: 420 },
      },
      [SECOND_DRAWING_ID]: {
        x: 720,
        y: 0,
        content: { open: true },
        size: { width: 640, height: 420 },
      },
    }),
    [
      {
        id: SECOND_DRAWING_ID,
        document: {
          title: 'Deep dive, again',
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
  const first = page.locator(`.react-flow__node[data-id="${DEEP_DIVE_RESOURCE_ID}"]`);
  const second = page.locator(`.react-flow__node[data-id="${SECOND_DRAWING_ID}"]`);
  const from = page.locator(
    `.react-flow__node[data-id="embedded:${DEEP_DIVE_RESOURCE_ID}:${DEEP_DIVE_FIRST_ID}"]`,
  );
  const to = page.locator(
    `.react-flow__node[data-id="embedded:${SECOND_DRAWING_ID}:${DEEP_DIVE_FIRST_ID}"]`,
  );
  await expect(from).toBeVisible();
  await expect(to).toBeVisible();
  await settled(page);
  // One Claim at a time (ADR 0142): the first drawing is authored, and the
  // second, its sibling, is drawn without authoring while that Claim holds.
  await beginPortalEdit(page, first);
  const firstBefore = await embeddedGraphEdgeCount(page, first);
  const secondBefore = await embeddedGraphEdgeCount(page, second);

  await from.hover();
  const sourceHandle = authoringHandle(from, 'source', 'right');
  await expect(sourceHandle).toHaveCSS('opacity', '1');
  const start = await boxOf(sourceHandle, 'the source handle in the first drawing');
  const end = await boxOf(to, 'the Resource in the second drawing');
  const drop = { x: end.x + end.width / 2, y: end.y + end.height / 2 };
  // The drop lands in the second drawing, not out on the canvas. While the
  // first holds the Claim the second's Map is drawn without authoring, so its
  // Resources take no pointer and the drop lands on the drawing around them.
  expect(
    await page.evaluate(
      ({ x, y }) =>
        document.elementFromPoint(x, y)?.closest<HTMLElement>('.react-flow__node[data-id]')
          ?.dataset['id'],
      drop,
    ),
  ).toBe(SECOND_DRAWING_ID);
  await page.mouse.move(start.x + start.width / 2, start.y + start.height / 2);
  await page.mouse.down();
  await page.mouse.move(start.x + start.width / 2 + 30, start.y + start.height / 2, { steps: 4 });
  await page.mouse.move(drop.x, drop.y, { steps: 8 });
  await page.mouse.up();

  // Refused in so many words, rather than dropped silently.
  await expect(page.getByTestId('canvas-command-refusal')).toHaveText(
    'An Edge can connect Resources only within the same drawn Map.',
  );
  await settled(page);
  expect(await embeddedGraphEdgeCount(page, first)).toBe(firstBefore);
  expect(await embeddedGraphEdgeCount(page, second)).toBe(secondBefore);
  const stored = await page.request.get(`/api/spaces/${DEEP_DIVE_SPACE_ID}`);
  expect(
    decodeLoadedSpace(await stored.json())
      .snapshot.document.maps?.find((candidate) => candidate.id === DEEP_DIVE_MAP_ID)
      ?.graphs.flatMap((graph) => graph.edges),
  ).toEqual([]);
  // Nor does the drop on the second drawing land an Edge on the canvas's own Map.
  const host = await page.request.get(`/api/spaces/${root.snapshot.id}`);
  expect(
    decodeLoadedSpace(await host.json()).snapshot.document.maps?.flatMap((candidate) =>
      candidate.graphs.flatMap((graph) => graph.edges),
    ),
  ).toEqual([]);
});

/**
 * Closing the Space Resource takes the view with it.
 *
 * The embedded Resources are nodes in the containing instance's own store, not
 * markup inside the Resource, so nothing removes them by unmounting the Resource's
 * body: the projection has to stop asking for them. A Closed Space Resource that
 * left its children behind would leave another Space's Resources loose on this
 * canvas, drawn over whatever the Map actually places there — so this is the
 * claim that the sub flow is owned by the Open state rather than merely started
 * by it.
 */
test('closing a Space Resource removes the embedded Map it was drawing', async ({ page }) => {
  const resource = await openSpaceResourceOnItsMap(page);
  await expect(embeddedNodes(page)).toHaveCount(1);

  await (
    await resourceControls(page, resource)
  )
    .getByRole('button', { name: 'Close Resource Architecture' })
    .click();
  await settled(page);

  await expect(embeddedNodes(page)).toHaveCount(0);
  // The Space Resource itself is untouched — Closing is a Map Edit about this
  // Resource's Open state and says nothing about the Space it references.
  await expect(nodeByTitle(page, 'Architecture')).toHaveCount(1);
});

test('an embedded Resource can move, open with the keyboard and resize in its target Map', async ({
  page,
}) => {
  const parent = await openSpaceResourceOnItsMap(page);
  await beginPortalEdit(page, parent);
  const embedded = embeddedNodes(page);
  await expect(embedded).toHaveCount(1);
  await expectResourceFillsNode(parent);
  await expectResourceFillsNode(embedded);
  const before = await boxOf(embedded, 'embedded Resource');
  const outerBefore = await boxOf(parent, 'containing Resource');
  const parentFace = parent.locator('.canvas-resource').first();
  const parentFaceBefore = await boxOf(parentFace, 'containing Resource face');
  await page.mouse.move(before.x + before.width / 2, before.y + before.height - 12);
  await page.mouse.down();
  await page.mouse.move(before.x + before.width / 2 + 50, before.y + before.height - 12 + 20, {
    steps: 8,
  });
  await page.mouse.up();
  const moved = await boxOf(embedded, 'moved embedded Resource');
  expect(moved.x).toBeGreaterThan(before.x + 30);
  await openFromRail(page, embedded);
  await expect(
    (await resourceControls(page, embedded)).getByRole('button', {
      name: 'Close Resource Resource 1',
    }),
  ).toBeVisible();
  await embedded.evaluate(async (element) => {
    await Promise.all(element.getAnimations().map((animation) => animation.finished));
  });
  await expectResourceFillsNode(embedded);
  await expectResourceFillsNode(parent);
  await embedded.hover();
  const control = embedded.locator('.react-flow__resize-control.handle.bottom.right');
  const resize = await boxOf(control, 'embedded resize control');
  const open = await boxOf(embedded, 'Open embedded Resource');
  await page.mouse.move(resize.x + resize.width / 2, resize.y + resize.height / 2);
  await page.mouse.down();
  await page.mouse.move(resize.x + resize.width / 2 + 25, resize.y + resize.height / 2 + 20, {
    steps: 8,
  });
  await expectResourceFillsNode(embedded);
  await expectResourceFillsNode(parent);
  expect(await boxOf(parentFace, 'containing Resource face during resize')).toEqual(
    parentFaceBefore,
  );
  await page.mouse.up();
  await expect
    .poll(async () => (await boxOf(embedded, 'resized embedded Resource')).width)
    .toBeGreaterThan(open.width + 15);
  await expectResourceFillsNode(embedded);
  await expectResourceFillsNode(parent);
  expect(await boxOf(parentFace, 'containing Resource face after target edits')).toEqual(
    parentFaceBefore,
  );
  const outerAfter = await boxOf(parent, 'containing Resource after target edits');
  expect(outerAfter.width).toBeCloseTo(outerBefore.width, 0);
  expect(outerAfter.height).toBeCloseTo(outerBefore.height, 0);
});

/**
 * Entering a Space names the one it was entered from, and Exit undoes it.
 *
 * **The bar names one step up rather than a whole path**, which is the
 * arrangement's answer to width rather than an omission: the step a reader
 * reaches for is the one above them, and everything further up is behind the
 * Open Spaces disclosure. The shared OPEN mark identifies Opener/Meta and the
 * cube identifies an ordinary Space, including when opened directly.
 */
test(
  'entering a Space names the Space it was entered from, and Exit returns',
  { tag: '@parity:command-dock-marks-the-space-one-crossing-up' },
  async ({ page }) => {
    await openSpaceResourceOnItsMap(page);

    // Two Spaces open and neither entered, so the bar carries the Open Spaces
    // menu and no Opener control: there is nothing above `Map fixture`.
    await expect(page.getByRole('button', { name: /^Go to / })).toHaveCount(0);
    await enterThrough(page, nodeByTitle(page, 'Architecture'), 'Space 1');

    // Entered, so the crossing is named — and named as the Space, with the
    // OPEN mark carrying the relation rather than a word.
    const opener = page.getByRole('button', { name: 'Go to Map fixture' });
    await expect(opener).toBeVisible();
    // The mark contributes nothing to the name: the OPEN mark is `aria-hidden`, so
    // the control is named for the Space alone and the glyph carries the
    // relation to it.
    await expect(opener).toHaveAccessibleName('Go to Map fixture');
    await expect(opener).toContainText('Map fixture');
    await expect(opener.locator('svg[data-icon="parent"][aria-hidden="true"]')).toBeVisible();
    await expect(opener.locator('svg[data-icon="parent"]')).toHaveAttribute('viewBox', '0 0 16 16');
    await expect(showingSpace(page).locator('[data-icon="space"]')).toBeVisible();
    await expect(showingSpace(page).getByRole('img')).toHaveCount(0);
    await expect(showingSpace(page).locator('[title]')).toHaveCount(0);

    const ordinarySpaceUrl = page.url();

    await exitSpace(page);

    await expect(showingSpace(page)).toContainText('Map fixture');
    await expect(page.getByRole('button', { name: /^Go to / })).toHaveCount(0);
    // Meta is the Space you are in, so it draws the cube; the OPEN mark is the
    // Spaces trigger's.
    await expect(showingSpace(page).locator('[data-icon="space"]')).toBeVisible();
    await expect(showingSpace(page).locator('[data-icon="parent"]')).toHaveCount(0);
    await expect(
      page.getByRole('button', { name: /^Spaces\. \d+ open\.$/ }).locator('[data-icon="parent"]'),
    ).toBeVisible();

    const embedded = embeddedNodes(page);
    await expect(embedded).toHaveCount(1);
    await expect(embedded.getByRole('button', { name: /Edit Resource/ })).toHaveCount(0);
    await expect(
      (await resourceControls(page, nodeByTitle(page, 'Architecture'))).getByRole('button', {
        name: 'Edit Resource Architecture',
      }),
    ).toBeVisible();

    await page.goto(ordinarySpaceUrl);
    await expect(showingSpace(page).locator('[data-icon="space"]')).toBeVisible();
    await expect(page.getByRole('button', { name: /^Go to / })).toHaveCount(0);
  },
);

/**
 * Meta is always one choice away, from every Space.
 *
 * A Space reached by its own address has no Opener, and after a reload
 * Meta is not open at all. The Open Spaces menu is drawn anyway, lists Meta
 * first by its own title, and choosing it opens Meta.
 */
test(
  'the Open Spaces menu lists Meta first and opens it from a Space opened by its own address',
  { tag: '@parity:command-dock-always-reaches-meta' },
  async ({ page }) => {
    await openSpaceResourceOnItsMap(page);
    await enterThrough(page, nodeByTitle(page, 'Architecture'), 'Space 1');
    await page.goto(page.url());
    await expect(showingSpace(page)).toContainText('Space 1');
    await expect(page.getByRole('button', { name: /^Go to / })).toHaveCount(0);

    await page.getByRole('button', { name: 'Spaces. 1 open.' }).click({ delay: 120 });
    const rows = page.getByRole('menu').getByRole('menuitemradio');
    await expect(rows).toHaveCount(2);
    await expect(rows.first()).toHaveAccessibleName('Map fixture');
    await expect(rows.first().locator('svg[data-icon="parent"]')).toBeVisible();
    await expect(rows.nth(1)).toHaveAccessibleName('Space 1');
    await expect(rows.nth(1).locator('svg[data-icon="space"]')).toBeVisible();

    await rows.first().click();
    await expect(showingSpace(page)).toContainText('Map fixture');
    await expect(showingSpace(page).locator('[data-icon="space"]')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Spaces. 2 open.' })).toBeVisible();
  },
);

/**
 * Enter is the Space Resource's kind command (ADR 0073). The test above
 * reaches the target through the Open Spaces menu after embed; this one is the
 * rail press.
 */
test(
  'Enter on a Space Resource shows the target and names the Space it was entered from',
  { tag: '@parity:space-resource-offers-enter' },
  async ({ page }) => {
    await page.goto('/');
    await selectCanvas(page, 'Collection 1');
    await expect(nodeByTitle(page, 'A').first()).toBeVisible();
    await settled(page);
    await createSpaceResourceNamed(page, 'Architecture');
    await settled(page);

    const resource = nodeByTitle(page, 'Architecture');
    // Open first, then Enter. Enter is offered Open or Closed; the press is the claim.
    await openFromRail(page, resource);
    await (
      await resourceControls(page, resource)
    )
      .getByRole('button', { name: 'Actions for Resource Architecture' })
      .click();
    await page.getByRole('menuitem', { name: 'Enter', exact: true }).click();

    await expect(showingSpace(page)).toContainText('Space 1');
    await expect(page.getByRole('button', { name: 'Go to Map fixture' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Enter Space Architecture' })).toHaveCount(0);
  },
);

/**
 * Entering a fixture Space Resource adds its target to Open Spaces.
 *
 * Presentation already sits on Linked Spaces, and its Space is not
 * in the open set. After the rail press the Dock draws Overview, the Map
 * that Resource stores — not Spare, the target's defaultMap. Returning without
 * Exit leaves two Spaces open.
 */
const PRESENTATION_SPACE_ID = uuidSchema.parse('00000000-0000-4000-8000-000000000060');

test('Enter on a fixture Space Resource adds its target to Open Spaces', async ({ page }) => {
  await page.goto('/');
  await selectCanvas(page, 'Linked Spaces');
  await expect(nodeByTitle(page, 'Presentation')).toBeVisible();
  await settled(page);

  const resource = nodeByTitle(page, 'Presentation');
  await (
    await resourceControls(page, resource)
  )
    .getByRole('button', { name: 'Actions for Resource Presentation' })
    .click();
  await page.getByRole('menuitem', { name: 'Enter', exact: true }).click();

  await expect(showingSpace(page)).toContainText('Presentation');
  await expect(page.locator('[data-testid="selected-canvas"]:visible')).toContainText('Overview');
  await expect(page.locator('[data-testid="selected-canvas"]:visible')).not.toContainText('Spare');
  await expect(nodeByTitle(page, 'Opening remarks')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Go to Map fixture' })).toBeVisible();

  await page.getByRole('button', { name: 'Go to Map fixture' }).click();
  await expect(showingSpace(page)).toContainText('Map fixture');
  await expect(page.getByRole('button', { name: /^Spaces\. 2 open\.$/ })).toBeVisible();
});

/**
 * Enter Presentation from the fixture's Meta Space, which stays mounted and
 * hidden ahead of it on the page, and return Presentation's canvas.
 */
const enterSecondSpace = async (page: Page): Promise<Locator> => {
  await page.goto('/');
  await selectCanvas(page, 'Linked Spaces');
  const resource = nodeByTitle(page, 'Presentation');
  await expect(resource).toBeVisible();
  await settled(page);
  await enterThrough(page, resource, 'Presentation');
  const canvases = page.locator('.react-flow');
  await expect(canvases).toHaveCount(2);
  await expect(canvases.first()).toBeHidden();
  const showing = page.locator('.react-flow:visible');
  await expect(showing.locator('.react-flow__edge[tabindex="0"]')).toHaveCount(2);
  return showing;
};

/**
 * In a browser a hidden canvas takes no focus, so asking it for some leaves the
 * caret on the document.
 */
test('Escape on an Edge in the second open Space leaves focus on that Space’s canvas', async ({
  page,
}) => {
  const canvas = await enterSecondSpace(page);
  const edge = canvas.locator('.react-flow__edge[tabindex="0"]').first();
  await edge.focus();
  await expect(edge).toHaveClass(/selected/);

  await page.keyboard.press('Escape');

  await expect(canvas.locator('.react-flow__edge.selected')).toHaveCount(0);
  await expect(canvas).toBeFocused();
});

test('a deletion in the second open Space returns focus to it, and it answers the next key', async ({
  page,
}) => {
  const canvas = await enterSecondSpace(page);
  const nodes = canvas.locator('.react-flow__node');
  const hiddenNodes = page
    .locator('.react-flow')
    .filter({ visible: false })
    .locator('.react-flow__node');
  const hiddenBefore = await hiddenNodes.count();
  await expect(nodes).toHaveCount(5);

  // Deleting an Edge returns the caret to its source, which Space then reads.
  await canvas.getByLabel('Edge from Opening remarks to The problem in Overview').focus();
  await page.keyboard.press('Delete');
  const question = page.getByRole('alertdialog');
  await expect(question.getByRole('button', { name: 'Delete Edge' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(question).toHaveCount(0);
  await expect(canvas.locator('.react-flow__edge')).toHaveCount(1);
  await expect(nodeByTitle(page, 'Opening remarks')).toBeFocused();
  await page.keyboard.press('Space');
  const fullView = page.getByRole('region', { name: 'Full View' });
  await expect(fullView.getByRole('heading', { level: 2 })).toHaveText('Opening remarks');
  await page.keyboard.press('Escape');
  await expect(fullView).toHaveCount(0);

  // Removing a Resource leaves no subject, so the caret goes to the canvas.
  await selectResource(nodeByTitle(page, 'The problem'));
  await page.keyboard.press('Delete');
  await expect(question.getByRole('button', { name: 'Remove from Map' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(question).toHaveCount(0);
  await expect(nodes).toHaveCount(4);
  await expect(canvas).toBeFocused();
  await page.keyboard.press('c');
  await expect(nodes).toHaveCount(5);
  await expect(hiddenNodes).toHaveCount(hiddenBefore);
});

/**
 * Independently opening the Space a Space Resource shows is a link to that
 * Space's own address (ADR 0068). It is not Enter: the containing Space stays
 * on this tab, and the new one carries no opener.
 */
test(
  'Open in new tab on a Space Resource opens the target Space at its own address',
  { tag: '@parity:space-resource-opens-independently' },
  async ({ page }) => {
    const targetPath = `/spaces/${encodeCompactUuid(PRESENTATION_SPACE_ID)}`;
    await page.addInitScript(() => {
      const original = window.open.bind(window);
      window.open = (url, target, features) => {
        sessionStorage.setItem('opened-independently', String(url ?? ''));
        return original(url, target, features);
      };
    });
    await page.goto('/');
    await selectCanvas(page, 'Linked Spaces');
    await expect(nodeByTitle(page, 'Presentation')).toBeVisible();
    await settled(page);

    const resource = nodeByTitle(page, 'Presentation');
    await (
      await resourceControls(page, resource)
    )
      .getByRole('button', { name: 'Actions for Resource Presentation' })
      .click({ delay: 120 });
    await expect(page.getByRole('menuitem', { name: /^Copy link to Space/ })).toBeVisible();

    const popup = page.waitForEvent('popup');
    await page.getByRole('menuitem', { name: /^Open in new tab/ }).click();
    const independent = await popup;

    await expect
      .poll(() => page.evaluate(() => sessionStorage.getItem('opened-independently')))
      .toMatch(new RegExp(`${targetPath}$`));
    await expect(showingSpace(page)).toContainText('Map fixture');
    await expect(independent).toHaveURL(new RegExp(`${targetPath}$`));
    await expect(showingSpace(independent)).toContainText('Presentation');
  },
);

test('a Space Resource keeps the size it is resized to through Close and reopening', async ({
  page,
}) => {
  const parent = await openSpaceResourceOnItsMap(page);
  await parent.evaluate(async (element) => {
    await Promise.all(element.getAnimations().map((animation) => animation.finished));
  });
  // Move the resize corner clear of the fixed Graph overview overlay.
  await dragBy(page, parent, -400, -150);
  await selectResource(parent);
  const opened = await boxOf(parent, 'Open Space Resource');
  await resizeTo(page, parent, { width: 760, height: 560 });
  await expect
    .poll(async () => (await boxOf(parent, 'resized Space Resource')).width)
    .toBeLessThan(opened.width - 50);
  const resized = await boxOf(parent, 'resized Space Resource');

  await (
    await resourceControls(page, parent)
  )
    .getByRole('button', { name: 'Close Resource Architecture' })
    .click();
  await expect(
    (await resourceControls(page, parent)).getByRole('button', {
      name: 'Open Resource Architecture',
    }),
  ).toBeVisible();
  await expect
    .poll(async () => (await boxOf(parent, 'Closed Space Resource')).width)
    .toBeCloseTo(resized.width, 0);

  await openFromRail(page, parent);
  await expect(
    (await resourceControls(page, parent)).getByRole('button', {
      name: 'Close Resource Architecture',
    }),
  ).toBeVisible();
  await expect
    .poll(async () => (await boxOf(parent, 'reopened Space Resource')).width)
    .toBeCloseTo(resized.width, 0);
  await expect
    .poll(async () => (await boxOf(parent, 'reopened Space Resource')).height)
    .toBeCloseTo(resized.height, 0);
});

test(
  'the Dock names another open Space whose commit failed',
  {
    tag: '@parity:command-dock-names-an-unwell-open-space',
  },
  async ({ page }) => {
    await openSpaceResourceOnItsMap(page);
    await enterThrough(page, nodeByTitle(page, 'Architecture'), 'Space 1');
    await settled(page);
    // Only the next Edit is failed, while `Space 1` is the working Space.
    await page.route('**/api/spaces', async (route) => {
      if (route.request().method() === 'POST') return route.abort('failed');
      return route.continue();
    });
    const resource = nodeByTitle(page, 'Resource 1');
    await openFromRail(page, resource);
    await expect(page.getByTestId('persistence-failure')).toBeVisible();
    await page.getByRole('button', { name: 'Go to Map fixture', exact: true }).click();
    const trigger = page.getByRole('button', { name: 'Spaces. 2 open, 1 needs attention.' });
    await expect(trigger.locator('[data-unwell]')).toBeVisible();
    await trigger.click({ delay: 120 });
    const unwell = page.getByRole('menuitemradio', { name: /^Space 1/ });
    await expect(unwell).toContainText('Save failed');
    await expect(page.getByRole('menu').getByRole('button', { name: 'Retry' })).toHaveCount(0);
    await unwell.click();
    await expect(page.getByTestId('persistence-failure')).toBeVisible();
    await page.unroute('**/api/spaces');
    await page.getByRole('button', { name: 'Retry', exact: true }).click();
    await expect(page.getByTestId('persistence-failure')).toBeHidden();
  },
);

test(
  'Space Resource context menus author the target with the Dock commands',
  { tag: '@parity:space-resource-context-menus-share-dock-actions' },
  async ({ page, browserName }) => {
    // An Edge drawn, every menu command run and a reload: on a CI runner
    // Playwright's WebKit needs more than the default time for them.
    test.slow(browserName === 'webkit', 'WebKit needs more than the default time on a CI runner');
    const resource = await openSpaceResourceOnItsMap(page);
    // A new target Space's Graph has no Edge, and Shape… is proved on the Edges
    // it redraws — so author one through the product first: a self-Edge on the
    // one embedded Resource, as the connect test above draws.
    await beginPortalEdit(page, resource);
    const embedded = embeddedNodes(page);
    await embedded.hover();
    await connectHandles(
      page,
      authoringHandle(embedded, 'source', 'right'),
      authoringHandle(embedded, 'target', 'left'),
    );
    await settled(page);
    await expect.poll(() => embeddedGraphEdgeCount(page, resource)).toBe(1);
    await (
      await resourceToolbar(page, resource)
    )
      .getByRole('button', { name: 'Done editing Resource Architecture' })
      .click();
    await exerciseSpaceResourceContextMenus(page, resource, 'Space 1');
    await page.reload();
    const reopened = nodeByTitle(page, 'Architecture');
    await expect(
      (await resourceControls(page, reopened)).getByTestId('space-resource-map'),
    ).toHaveText('Target context');
    await expect(
      (await resourceControls(page, reopened)).getByTestId('space-resource-graph'),
    ).toHaveText('Target path');
    await (await resourceControls(page, reopened)).getByTestId('space-resource-map').focus();
    await page.keyboard.press('Enter');
    await expect(
      page.getByRole('menuitemradio', { name: 'Created from rail', exact: true }),
    ).toHaveCount(0);
    await page.keyboard.press('Escape');
    await (await resourceControls(page, reopened)).getByTestId('space-resource-graph').focus();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('menuitemradio', { name: 'Graph 1', exact: true })).toHaveCount(0);
  },
);

test(
  'Space Resource entity menu groups commands and creates a Space Reference Resource',
  { tag: '@parity:space-resource-entity-menu' },
  async ({ page }) => {
    const resource = await openSpaceResourceOnItsMap(page);
    await exerciseSpaceResourceEntityMenu(page, resource);
    await settled(page);
    await page.reload();
    await expect(nodeByTitle(page, 'Space Resource reference')).toBeVisible();
  },
);

test(
  'Space Resource canvas has equal top and side padding',
  { tag: '@parity:space-resource-canvas-padding' },
  async ({ page }) => {
    const resource = await openSpaceResourceOnItsMap(page);
    await exerciseSpaceResourcePadding(page, resource, embeddedNodes(page).first());
  },
);

test(
  'Space Resource title footer follows its content',
  { tag: '@parity:space-resource-content-sized-footer' },
  async ({ page }) => {
    const resource = await openSpaceResourceOnItsMap(page);
    await exerciseSpaceResourceFooter(page, resource, embeddedNodes(page).first());
  },
);

test(
  'a selected Resource toolbar floats above its top-right corner at the Dock control size',
  { tag: '@parity:resource-toolbar-floats-above-its-corner' },
  async ({ page }) => {
    const resource = await openSpaceResourceOnItsMap(page);
    await exerciseResourceToolbarFloats(page, resource);
  },
);

test(
  'Edit, Done and keyboard toggle the portal without discarding target edits',
  { tag: '@parity:space-resource-portal-read-edit' },
  async ({ page }) => {
    const parent = await openSpaceResourceOnItsMap(page);
    const embedded = embeddedNodes(page);
    await expect(embedded).toHaveCount(1);
    await expect(embedded.getByRole('button', { name: /Edit Resource/ })).toHaveCount(0);
    const outerBefore = await boxOf(parent, 'containing Resource');
    const innerBefore = await boxOf(embedded, 'embedded Resource');
    await page.mouse.move(
      innerBefore.x + innerBefore.width / 2,
      innerBefore.y + innerBefore.height / 2,
    );
    await page.mouse.down();
    await page.mouse.move(
      innerBefore.x + innerBefore.width / 2 + 70,
      innerBefore.y + innerBefore.height / 2,
      { steps: 8 },
    );
    await page.mouse.up();
    await settled(page);
    const outerAfter = await boxOf(parent, 'moved containing Resource');
    expect(outerAfter.x).toBeGreaterThan(outerBefore.x + 30);
    const innerAfter = await boxOf(embedded, 'embedded Resource after outer drag');
    expect(innerAfter.x - outerAfter.x).toBeCloseTo(innerBefore.x - outerBefore.x, 0);

    const rail = (await resourceControls(page, parent)).getByTestId('canvas-resource-actions');
    await rail.getByRole('button', { name: 'Edit Resource Architecture' }).click();
    await expect(
      rail.getByRole('button', { name: 'Done editing Resource Architecture' }),
    ).toBeVisible();
    // Portal Edit makes the embedded Resource's own commands reachable: selecting
    // it draws its toolbar with Open (ADR 0102).
    await expect(
      (await resourceControls(page, embeddedNodes(page))).getByRole('button', {
        name: 'Open Resource Resource 1',
      }),
    ).toBeVisible();
    await rail.getByRole('button', { name: 'Done editing Resource Architecture' }).click();
    await expect(
      (await resourceToolbar(page, embeddedNodes(page))).getByRole('button', {
        name: /Open Resource/,
      }),
    ).toHaveCount(0);
    // Selecting the embedded Resource moved the selection off the containing one,
    // whose toolbar the ended portal Edit no longer keeps drawn.
    await selectResource(parent);
    await expect(rail.getByRole('button', { name: 'Edit Resource Architecture' })).toBeVisible();

    await rail.getByRole('button', { name: 'Edit Resource Architecture' }).focus();
    await page.keyboard.press('Enter');
    await expect(
      rail.getByRole('button', { name: 'Done editing Resource Architecture' }),
    ).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(rail.getByRole('button', { name: 'Edit Resource Architecture' })).toBeFocused();
  },
);

test(
  'portal framing survives Done, Close, reopen and reload, and Enter uses the canvas size',
  { tag: '@parity:space-resource-portal-framing' },
  async ({ page }) => {
    const parent = await openSpaceResourceOnItsMap(page);
    const embedded = embeddedNodes(page);
    await beginPortalEdit(page, parent);
    const before = await boxOf(embedded, 'embedded Resource');
    await panPortal(page, parent);
    const framed = await boxOf(embedded, 'framed embedded Resource');
    expect(framed.x).not.toBeCloseTo(before.x, 0);

    await (
      await resourceControls(page, parent)
    )
      .getByRole('button', { name: 'Done editing Resource Architecture' })
      .click();
    const inset = async (label: string) => {
      const outer = await boxOf(parent, 'containing Resource');
      const inner = await boxOf(embeddedNodes(page), label);
      const zoom = await parent.evaluate((node) =>
        node instanceof HTMLElement ? node.getBoundingClientRect().width / node.offsetWidth : 1,
      );
      return { x: (inner.x - outer.x) / zoom, y: (inner.y - outer.y) / zoom };
    };
    const framedInset = await inset('framed after Done');

    await (
      await resourceControls(page, parent)
    )
      .getByRole('button', { name: 'Close Resource Architecture' })
      .click();
    await settled(page);
    await openFromRail(page, parent);
    await settled(page);
    expect((await inset('framed after reopen')).x).toBeCloseTo(framedInset.x, 0);
    expect((await inset('framed after reopen')).y).toBeCloseTo(framedInset.y, 0);

    await expect(page.getByTestId('persistence-status').first()).toHaveText('Persisted');
    await page.reload();
    await expect(embeddedNodes(page)).toHaveCount(1);
    expect((await inset('framed after reload')).x).toBeCloseTo(framedInset.x, 0);
    expect((await inset('framed after reload')).y).toBeCloseTo(framedInset.y, 0);

    const portalBox = await boxOf(parent, 'portal before Enter');
    await (
      await resourceControls(page, parent)
    )
      .getByRole('button', { name: 'Actions for Resource Architecture' })
      .click({ delay: 120 });
    await page.getByRole('menuitem', { name: 'Enter', exact: true }).click();
    await expect(showingSpace(page)).toContainText('Space 1');
    const enteredCanvas = page.locator('.react-flow:visible').first();
    await expect(enteredCanvas).toBeVisible();
    const enteredPane = await enteredCanvas.boundingBox();
    if (enteredPane === null) throw new Error('entered canvas missing');
    expect(enteredPane.width).toBeGreaterThan(portalBox.width + 40);

    await page.getByRole('button', { name: 'Go to Map fixture' }).click();
    await expect(showingSpace(page)).toContainText('Map fixture');
    await expect(embeddedNodes(page)).toHaveCount(1);
    await settled(page);
    expect((await inset('framed after Return')).x).toBeCloseTo(framedInset.x, 0);
    expect((await inset('framed after Return')).y).toBeCloseTo(framedInset.y, 0);
  },
);

test(
  'portal zoom frames authored coordinates without stretching Resources or painting outside',
  { tag: '@parity:space-resource-portal-edit-is-the-host-canvas' },
  async ({ page }) => {
    const parent = await openSpaceResourceOnItsMap(page);
    await exercisePortalEditHostCanvas(page, parent, embeddedNodes(page));
  },
);

test('deleting the selected Map clears framing; deleting a Graph keeps it', async ({ page }) => {
  const parent = await openSpaceResourceOnItsMap(page);
  const embedded = embeddedNodes(page);
  await beginPortalEdit(page, parent);
  await panPortal(page, parent);
  const framed = await boxOf(embedded, 'framed embedded Resource');

  const openGraph = async () => {
    const trigger = (await resourceControls(page, parent)).getByTestId('space-resource-graph');
    await trigger.focus();
    await trigger.press('Enter');
  };
  await openGraph();
  await page.getByRole('menuitem', { name: 'New Graph', exact: true }).click();
  await settled(page);
  expect((await boxOf(embeddedNodes(page), 'framed after new Graph')).x).toBeCloseTo(framed.x, 0);
  expect((await boxOf(embeddedNodes(page), 'framed after new Graph')).y).toBeCloseTo(framed.y, 0);
  await openGraph();
  await page.getByRole('menuitem', { name: /^Delete Graph / }).click();
  await page
    .getByRole('alertdialog', { name: /^Delete “Graph .+” from “.+”\?$/ })
    .getByRole('button', { name: 'Delete Graph' })
    .click();
  await settled(page);
  expect((await boxOf(embeddedNodes(page), 'framed after Graph delete')).x).toBeCloseTo(
    framed.x,
    0,
  );
  expect((await boxOf(embeddedNodes(page), 'framed after Graph delete')).y).toBeCloseTo(
    framed.y,
    0,
  );

  const openMap = async () => {
    const trigger = (await resourceControls(page, parent)).getByTestId('space-resource-map');
    await trigger.focus();
    await trigger.press('Enter');
  };
  await openMap();
  await page.getByRole('menuitem', { name: 'New Map', exact: true }).click();
  await page.getByRole('textbox', { name: 'Map name', exact: true }).fill('Replacement');
  await page.getByRole('textbox', { name: 'Map name', exact: true }).press('Enter');
  await settled(page);
  await openMap();
  await page.getByRole('menuitem', { name: 'Delete Replacement', exact: true }).click();
  await confirmDeletion(page, 'Delete “Replacement” from this Space?');
  await settled(page);
  const reset = await boxOf(embeddedNodes(page), 'embedding after Map fallback');
  expect(reset.x).not.toBeCloseTo(framed.x, 0);
});

test('Alt empty drop creates and connects inside the drawn Map', async ({ page }) => {
  const parent = await openSpaceResourceOnItsMap(page);
  await beginPortalEdit(page, parent);
  const embedded = embeddedNodes(page);
  await expect(embedded).toHaveCount(1);
  const hostBefore = await hostGraphEdgeCount(page, parent);
  const shownBefore = await embeddedGraphEdgeCount(page, parent);
  await embedded.hover();
  const source = await boxOf(authoringHandle(embedded, 'source', 'right'), 'embedded source');
  const outer = await boxOf(parent, 'Space Resource');
  await page.mouse.move(source.x + source.width / 2, source.y + source.height / 2);
  await page.mouse.down();
  await page.mouse.move(source.x + source.width / 2 + 30, source.y + source.height / 2, {
    steps: 4,
  });
  await page.keyboard.down('Alt');
  await page.mouse.move(outer.x + outer.width * 0.7, outer.y + outer.height * 0.7, { steps: 12 });
  await expect(page.getByTestId('new-resource-preview')).toBeVisible();
  const preview = await boxOf(
    page.getByTestId('new-resource-preview'),
    'embedded Resource preview',
  );
  await page.mouse.up();
  await page.keyboard.up('Alt');
  await expect(embedded).toHaveCount(2);
  await expect.poll(() => embeddedGraphEdgeCount(page, parent)).toBe(shownBefore + 1);
  expect(await hostGraphEdgeCount(page, parent)).toBe(hostBefore);
  const created = embedded.filter({ hasText: 'Resource 2' });
  await expect(created.getByRole('textbox')).toBeFocused();
  const placed = await boxOf(created, 'created embedded Resource');
  expect(placed.x).toBeCloseTo(preview.x, 0);
  expect(placed.y).toBeCloseTo(preview.y, 0);
  expect(placed.width).toBeCloseTo(preview.width, 0);
});

test('a refused embedded Title keeps focus until corrected before editing the outer Resource', async ({
  page,
}) => {
  const parent = await openSpaceResourceOnItsMap(page);
  await beginPortalEdit(page, parent);
  const child = embeddedNodes(page);
  await child.getByRole('button', { name: 'Edit Title Resource 1' }).click();
  const title = child.getByRole('textbox', { name: 'Resource title' });
  await title.fill('  ');
  await title.press('Enter');
  await expect(title).toBeFocused();
  await expect(title).toHaveAttribute('aria-invalid', 'true');
  const outside = nodeByTitle(page, 'A').first();
  await selectResource(outside);
  const edit = page.getByRole('button', {
    name: 'Edit Resource A',
    exact: true,
  });
  await expect(edit).toHaveCount(0);
  await expect(title).toBeFocused();
  await title.fill('Revised intake');
  await title.press('Enter');
  await expect(title).toHaveCount(0);
  await endPortalEdit(page, parent);
  await selectResource(outside);
  await edit.click();
  await expect(editorPane(page, 'A').getByRole('textbox')).toBeFocused();
  await expect(child.getByRole('heading', { name: 'Revised intake' })).toBeVisible();
});
