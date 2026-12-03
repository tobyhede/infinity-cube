import { expect, test, type Locator, type Page } from '@playwright/test';
import { productDestinationPath } from '@project/http';
import {
  boxOf,
  expectArrowOrder,
  expectMenuGroups,
  graphLegendMarkLine,
  resourceActions,
} from '../e2e/graph';
import { commandDockSnapshot } from '../stories/support/spaces';

/**
 * The Command Dock's behaviour half (ADR 0082, ADR 0052).
 *
 * Each test below presses one Dock obligation, and the claims it proves are in
 * `stories/parity-claims.ts` under their own names.
 *
 * Every story is `iframed`, so each test drives the preview directly at
 * `?story=<id>&mode=preview` — `space--command-dock--<export-kebab>`.
 */

const story = (name: string): string => `/?story=space--command-dock--${name}&mode=preview`;

/** The docked frame, which is the element the twelve slots place. */
const dock = (page: Page) => page.getByTestId('command-dock').filter({ visible: true });

/** The command surface inside it: one `Toolbar`, one tab stop, one roving order. */
const surface = (page: Page) => page.getByRole('toolbar', { name: 'Command Dock' });

/**
 * Press a Dock disclosure and wait for what it discloses.
 *
 * `delay` is not decoration. A default Playwright click puts mousedown and
 * mouseup in one tick, and Base UI's dismissal never gets a turn between them —
 * a trigger whose ref was dropped then opens and closes on its own press, which
 * this suite cannot see without it. The reason is written out at
 * `link-actions.spec.ts`.
 */
const disclose = async (page: Page, name: string) => {
  // `exact`, because an accessible name matches as a substring by default and
  // a shorter `Map:` would also hit `Active Graph` is not the issue — a
  // title that is a prefix of another identity's title would be.
  await surface(page).getByRole('button', { name, exact: true }).click({ delay: 120 });
  const menu = page.getByRole('menu').last();
  await expect(menu).toBeVisible();
  return menu;
};

/**
 * The canvas takes one exclusive choice over authored Maps, with no second
 * control and no empty value (ADR 0082).
 *
 * The list is a `DropdownMenuRadioGroup` rather than a column of pressed rows,
 * so what carries the choice is `aria-checked` on one item — and the cluster
 * outside the menu names the same Map, which is the "no second control" half
 * read from the other side.
 */
test(
  'the Map cluster is one exclusive list over the authored Maps',
  { tag: '@parity:command-dock-marks-one-current-map' },
  async ({ page }) => {
    await page.goto(story('default'));

    await expect(page.getByTestId('selected-canvas').filter({ visible: true })).toContainText(
      'Collection 1',
    );

    const menu = await disclose(page, 'Map: Collection 1');
    const chosen = menu.getByRole('menuitemradio', { name: 'Collection 1' });
    const other = menu.getByRole('menuitemradio', { name: 'Collection 2' });
    await expect(chosen).toHaveAttribute('aria-checked', 'true');
    await expect(other).toHaveAttribute('aria-checked', 'false');
    await expect(menu.getByRole('menuitemradio')).toHaveCount(2);

    await other.click();

    await expect(page.getByTestId('selected-canvas').filter({ visible: true })).toContainText(
      'Collection 2',
    );
    // And the Graphs follow the Map that owns them (ADR 0040): `Echo` is
    // `Collection 2`'s only Graph, and `Long` belongs to the Map just left.
    await expect(page.getByTestId('active-graph').filter({ visible: true })).toContainText('Echo');
    await expect(
      surface(page).getByRole('button', { name: 'Map: Collection 2', exact: true }),
    ).toBeVisible();
  },
);

/**
 * The theme is one exclusive list of three, and choosing turns the page over
 * at once: `data-theme` on the root is what every theme rule keys off. A
 * reload keeps the choice, because it is kept in the browser.
 */
test(
  'the theme cluster chooses Light, Dark or System and keeps the choice',
  { tag: '@parity:command-dock-chooses-theme' },
  async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'light' });
    await page.goto(story('themed'));
    const root = page.locator('html');
    await expect(root).toHaveAttribute('data-theme', 'light');

    const menu = await disclose(page, 'Theme: System');
    await expect(menu.getByRole('menuitemradio')).toHaveText(['Light', 'Dark', 'System']);
    await expect(menu.getByRole('menuitemradio', { name: 'System' })).toHaveAttribute(
      'aria-checked',
      'true',
    );

    await menu.getByRole('menuitemradio', { name: 'Dark' }).click();
    await expect(root).toHaveAttribute('data-theme', 'dark');
    await expect(
      surface(page).getByRole('button', { name: 'Theme: Dark', exact: true }),
    ).toBeVisible();

    await page.reload();
    await expect(root).toHaveAttribute('data-theme', 'dark');
    await expect(
      surface(page).getByRole('button', { name: 'Theme: Dark', exact: true }),
    ).toBeVisible();
  },
);

/**
 * New Map is in the Map menu, beside the list it adds to, and it adds an
 * *empty* one (ADR 0079, ADR 0080).
 *
 * The Dock finds room for the command by disclosure. It creates and selects a
 * Map with no Resources placed in it through production Space Authoring.
 */
test(
  'New Map creates and selects an empty Map from the Map menu',
  { tag: '@parity:command-dock-adds-an-empty-map' },
  async ({ page }) => {
    await page.goto(story('default'));

    const nodes = page.locator('.react-flow__node:visible');
    await expect(nodes.first()).toBeVisible();

    const menu = await disclose(page, 'Map: Collection 1');
    await menu.getByRole('menuitem', { name: 'New Map' }).click();

    // The command opens nothing and continues in the new Map's name, so the Dock is drawing that name's
    // editor rather than the name — and the caret is the outcome worth holding.
    // Escape cancels an untouched draft, which leaves the title the Edit stored.
    //
    // `Map 1` is what `nextMapTitle` mints over `Collection 1` and
    // `Collection 2` — the application's own numbering, not a word this test
    // chose.
    const name = page.getByRole('textbox', { name: 'Map name' });
    await expect(name).toBeFocused();
    await expect(name).toHaveValue('Map 1');
    await page.keyboard.press('Escape');
    await expect(name).toHaveCount(0);

    await expect(page.getByTestId('selected-canvas').filter({ visible: true })).toContainText(
      'Map 1',
    );
    await expect(page.getByTestId('active-graph').filter({ visible: true })).toContainText(
      'Graph 1',
    );
    await expect(nodes).toHaveCount(0);

    const reopened = await disclose(page, 'Map: Map 1');
    await expect(reopened.getByRole('menuitemradio')).toHaveCount(3);
  },
);

/**
 * The Map menu's one grouping grammar: the Map list, New
 * Map on its own, Rename beside Copy link to Map, then Delete — one
 * separator between each group.
 */
test('the Map menu groups New Map, Rename with Copy link, then Delete', async ({ page }) => {
  await page.goto(story('default'));

  const menu = await disclose(page, 'Map: Collection 1');
  await expectMenuGroups(menu, [
    ['Collection 1', 'Collection 2'],
    ['New Map'],
    ['Rename', 'Copy link to Map'],
    ['Delete Collection 1'],
  ]);
});

/**
 * New Graph is in the Graph menu, beside the list it adds to, and it appends,
 * colours and activates one empty Graph in one Edit (ADR 0040).
 */
test(
  'New Graph creates and selects an empty Graph from the Graph menu',
  { tag: '@parity:command-dock-adds-graph' },
  async ({ page }) => {
    await page.goto(story('default'));

    const menu = await disclose(page, 'Active Graph: Long');
    await menu.getByRole('menuitem', { name: 'New Graph' }).click();

    await expect(page.getByTestId('active-graph').filter({ visible: true })).toContainText(
      'Graph 1',
    );

    const reopened = await disclose(page, 'Active Graph: Graph 1');
    await expect(reopened.getByRole('menuitemradio')).toHaveCount(4);
  },
);

/**
 * Recolour is a submenu on the Graph the cluster is naming, not a second
 * permanent control — the same frequency rule that keeps New Graph in the menu.
 */
test(
  'the Graph menu stores a palette colour on the active Graph',
  { tag: '@parity:command-dock-recolors-graph' },
  async ({ page }) => {
    await page.goto(story('default'));

    const menu = await disclose(page, 'Active Graph: Long');
    await menu.getByRole('menuitem', { name: 'Colour…' }).click();
    const submenu = page.getByRole('group', { name: 'Graph colour' });
    await submenu.getByRole('menuitemradio', { name: 'Green', exact: true }).click();

    const reopened = await disclose(page, 'Active Graph: Long');
    await reopened.getByRole('menuitem', { name: 'Colour…' }).click();
    const palette = page.getByRole('group', { name: 'Graph colour' });
    await expect(
      palette.getByRole('menuitemradio', { name: 'Green', exact: true }),
    ).toHaveAttribute('aria-checked', 'true');
  },
);

/**
 * Delete Graph is present and unavailable on the last Graph a Map keeps,
 * and removes the active Graph when more than one survive (ADR 0040).
 */
test(
  'Delete Graph removes a Graph and withholds the last one',
  { tag: '@parity:command-dock-deletes-graph' },
  async ({ page }) => {
    await page.goto(story('default'));

    const maps = await disclose(page, 'Map: Collection 1');
    await maps.getByRole('menuitemradio', { name: 'Collection 2', exact: true }).click();
    const lone = await disclose(page, 'Active Graph: Echo');
    await expect(lone.getByRole('menuitem', { name: 'Delete Echo' })).toHaveAttribute(
      'aria-disabled',
      'true',
    );
    await page.keyboard.press('Escape');

    const menu = await disclose(page, 'Active Graph: Echo');
    await menu.getByRole('menuitem', { name: 'New Graph' }).click();
    const created = await disclose(page, 'Active Graph: Graph 1');
    await created.getByRole('menuitem', { name: 'Delete Graph 1' }).click();
    await page
      .getByRole('alertdialog', { name: 'Delete “Graph 1” from “Collection 2”?' })
      .getByRole('button', { name: 'Delete Graph' })
      .click();
    await expect(page.getByTestId('active-graph').filter({ visible: true })).toContainText('Echo');
  },
);

/**
 * The Graph menu's one grouping grammar and its one address: the Graph list,
 * New Graph, Colour…
 * beside Rename and Copy link to Graph, then Delete — one separator
 * between each group. The application writes the real within-Map product
 * URL to the clipboard, and offers no permanent address of the Graph's own.
 */
test(
  'the Graph menu groups its commands and copies only its within-Map address',
  { tag: '@parity:command-dock-copies-graph-destinations' },
  async ({ page }) => {
    await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
    await page.goto(story('default'));
    const firstMap = commandDockSnapshot.document.maps?.[0];
    const graph = firstMap?.graphs[0];
    if (firstMap === undefined || graph === undefined) throw new Error('Missing fixture Graph');

    const menu = await disclose(page, 'Active Graph: Long');
    await expect(menu.getByRole('menuitem', { name: /^Copy permanent link/ })).toHaveCount(0);
    await expectMenuGroups(menu, [
      ['Long', 'Mid', 'Short'],
      ['New Graph'],
      ['Colour…', 'Shape…', 'Rename', 'Copy link to Graph'],
      ['Delete Long'],
    ]);

    await menu.getByRole('menuitem', { name: 'Copy link to Graph', exact: true }).click();
    await expect
      .poll(() => page.evaluate(() => navigator.clipboard.readText()))
      .toBe(
        `https://example.test${productDestinationPath({ kind: 'map-graph', spaceId: commandDockSnapshot.id, mapId: firstMap.id, graphId: graph.id })}`,
      );
  },
);

/**
 * The Space menu's own grouping grammar: Rename beside Copy link to
 * Space, then Exit Space — one separator between the two groups. The copied
 * address is the Space's own, and Exit stays trailing and
 * disabled on Meta (`command-dock-edits-identity-names`,
 * `space-resource.spec.ts`'s Exit coverage).
 */
test('the Space menu groups Rename with Copy link to Space, then Exit Space', async ({ page }) => {
  await page.goto(story('default'));

  const menu = await disclose(page, 'Space: Rendering');
  await expectMenuGroups(menu, [['Rename', 'Copy link to Space'], ['Exit Space']]);
});

/**
 * The Space's own copied destination, exercised the way the Graph's is above:
 * the application writes the real product URL to the clipboard, and it is the
 * Space's own address rather than the drawing Map's
 * (`link-actions.spec.ts` holds the reason no second address is offered).
 */
test('Copy link to Space copies the Space’s own durable address', async ({ page }) => {
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.goto(story('default'));

  const menu = await disclose(page, 'Space: Rendering');
  await menu.getByRole('menuitem', { name: 'Copy link to Space', exact: true }).click();
  await expect
    .poll(() => page.evaluate(() => navigator.clipboard.readText()))
    .toBe(
      `https://example.test${productDestinationPath({ kind: 'space', spaceId: commandDockSnapshot.id })}`,
    );
});

/**
 * The Resource rail's own grouping grammar, reached through the real
 * production host: Create Reference on its own, Connect to Resource on its own,
 * Read in Full View and Present from here together,
 * both copy links beside each other, then Remove from Map and Delete from Space
 * sharing the trailing destructive group — one separator between each. The
 * Command Dock draws no Resource commands of its own (ADR 0073); this is the
 * rail's own menu.
 */
test('a Markdown Resource’s actions menu groups Create Reference, Connect, Full View and Present from here, both copy links, then Remove and Delete', async ({
  page,
}) => {
  await page.goto(story('default'));

  const menu = await resourceActions(page, 'Opening');
  // A Markdown Resource is drawn by its plugin, which offers no Open and
  // Expand (issue 05): Opening is its rail's.
  await expectMenuGroups(menu, [
    ['Create Reference'],
    ['Connect to Resource'],
    ['Read in Full View', /^Present from here/],
    ['Copy link to Resource in Map', 'Copy link to Resource'],
    ['Remove from Map', 'Delete from Space'],
  ]);
});

/**
 * Present and unavailable on a Reference Resource (ADR 0070): the same grouping, with
 * Create Reference leading the menu greyed rather than absent — the row is where
 * the product says that referencing terminates.
 */
test('a Reference Resource’s actions menu keeps Create Reference leading, drawn unavailable', async ({
  page,
}) => {
  await page.goto(story('default'));

  const menu = await resourceActions(page, 'Strategy overview');
  await expect(menu.getByRole('menuitem', { name: /^Create Reference/ })).toHaveAttribute(
    'aria-disabled',
    'true',
  );
  await expectMenuGroups(menu, [
    [/^Create Reference/],
    ['Connect to Resource'],
    // Its Target is a Markdown Resource, so its Open is its plugin's Map
    // content and it offers no Open and Expand (ADR 0142).
    ['Read in Full View', /^Present from here/],
    ['Copy link to Resource in Map', 'Copy link to Resource', 'Copy link to Target'],
    ['Remove from Map', 'Delete from Space'],
  ]);
});

/**
 * A Space Resource's own grouping grammar, reached through the real
 * production host: Create Reference; Connect to Resource; Read in Full View and Present from here; Enter and Open in New
 * Tab; the three copy links; then Remove from Map and Delete from Space sharing
 * the trailing destructive group — one separator between each. Rename is
 * absent — the Title edits on the drawn Resource.
 */
test('a Space Resource’s actions menu groups Create Reference, Connect, Full View and Present from here, Enter, links, then Remove and Delete', async ({
  page,
}) => {
  await page.goto(story('default'));

  const menu = await resourceActions(page, 'Design system');
  await expectMenuGroups(menu, [
    ['Create Reference'],
    ['Connect to Resource'],
    ['Read in Full View', /^Present from here/],
    ['Enter', 'Open in new tab'],
    ['Copy link to Resource in Map', 'Copy link to Resource', 'Copy link to Space'],
    ['Remove from Map', 'Delete from Space'],
  ]);
});

/**
 * The name is the rename control, and there is no second surface to return the
 * caret to.
 *
 * The Dock draws
 * each name once, so the editor replaces the control it began from and hands
 * focus back to itself.
 */
test(
  'the Space, Map and Graph names each edit in place and keep a refusal on the field',
  { tag: '@parity:command-dock-edits-identity-names' },
  async ({ page }) => {
    await page.goto(story('default'));

    // **The Space first.** It is one
    // Edit on this Space's own session, writing `document.title` and nothing
    // else: the four other Spaces this story has open are untouched, and the
    // Space Resource in the Opener that points here keeps its own Title (ADR 0083).
    // Visible-filtered for the reason every `getByTestId` here is — an inactive
    // open Space stays mounted and draws a Dock of its own.
    const spaceTitle = () => page.getByTestId('space-title').filter({ visible: true });
    await spaceTitle().click({ delay: 120 });
    await page.getByRole('menuitem', { name: 'Rename' }).click();
    const spaceName = page.getByRole('textbox', { name: 'Space name' });
    await expect(spaceName).toBeFocused();
    // Whitespace, not nothing: `spaceFileSchema` spells the title
    // `z.string().min(1)`, which counts characters, so this is the blank the
    // schema cannot see and the surface refuses on the trim.
    await spaceName.fill('   ');
    await spaceName.press('Enter');
    await expect(page.getByText('A Space needs a name.')).toBeVisible();
    await expect(spaceName).toBeVisible();
    await spaceName.fill('Atlas');
    await spaceName.press('Enter');
    await expect(spaceTitle()).toContainText('Atlas');
    // And the menu beside it names the Space the Edit wrote, from the same value.
    await expect(
      surface(page).getByRole('button', { name: 'Space: Atlas', exact: true }),
    ).toBeVisible();

    // Escape cancels the Space draft and hands the caret back to the name it was
    // begun from, which is the whole of the "no second surface" claim above.
    await spaceTitle().click({ delay: 120 });
    await page.getByRole('menuitem', { name: 'Rename' }).click();
    const cancelledSpace = page.getByRole('textbox', { name: 'Space name' });
    await cancelledSpace.fill('Ledger');
    await cancelledSpace.press('Escape');
    await expect(spaceTitle()).toContainText('Atlas');
    await expect(spaceTitle()).toBeFocused();

    await page.getByTestId('selected-canvas').filter({ visible: true }).click({ delay: 120 });
    await page.getByRole('menuitem', { name: 'Rename' }).click();
    const mapName = page.getByRole('textbox', { name: 'Map name' });
    await expect(mapName).toBeFocused();
    await mapName.fill('');
    await mapName.press('Enter');
    await expect(page.getByText('A Map needs a name.')).toBeVisible();
    // Refused and still open: the words the author typed are still theirs.
    await expect(mapName).toBeVisible();
    await mapName.fill('Workshop');
    await mapName.press('Enter');
    await expect(page.getByTestId('selected-canvas').filter({ visible: true })).toContainText(
      'Workshop',
    );
    await expect(
      surface(page).getByRole('button', { name: 'Map: Workshop', exact: true }),
    ).toBeVisible();

    await page.getByTestId('active-graph').filter({ visible: true }).click({ delay: 120 });
    await page.getByRole('menuitem', { name: 'Rename' }).click();
    const graphName = page.getByRole('textbox', { name: 'Graph name' });
    await graphName.fill('Journey');
    await graphName.press('Escape');
    // Escape cancels the draft rather than committing it.
    await expect(page.getByTestId('active-graph').filter({ visible: true })).toContainText('Long');

    await page.getByTestId('active-graph').filter({ visible: true }).click({ delay: 120 });
    await page.getByRole('menuitem', { name: 'Rename' }).click();
    const again = page.getByRole('textbox', { name: 'Graph name' });
    await again.fill('Journey');
    await again.press('Enter');
    await expect(page.getByTestId('active-graph').filter({ visible: true })).toContainText(
      'Journey',
    );
  },
);

/**
 * Where the reader came from, and where the rest of the open set is.
 *
 * The bar names **one** step up rather than the full Traversal history — that
 * is the Dock's answer to width, and the Open Spaces menu is what makes it an
 * answer rather than an omission. Opener/Meta carries the approved OPEN mark;
 * ordinary Spaces carry cubes.
 */
test(
  'the bar names one Space back and discloses the rest of the open set',
  { tag: '@parity:command-dock-marks-the-space-one-crossing-up' },
  async ({ page }) => {
    await page.goto(story('default'));

    await expect(page.getByTestId('space-title').filter({ visible: true })).toContainText(
      'Rendering',
    );
    const opener = surface(page).getByRole('button', { name: 'Go to Design system' });
    await expect(opener).toBeVisible();
    // The mark contributes nothing to the name: the OPEN mark is `aria-hidden`, so
    // the control is named for the Space alone and the glyph carries the
    // relation to it.
    await expect(opener).toHaveAccessibleName('Go to Design system');
    await expect(opener).toContainText('Design system');
    await expect(opener.locator('[data-icon="parent"]')).toHaveAttribute('viewBox', '0 0 16 16');
    await expect(
      page.getByTestId('space-title').filter({ visible: true }).locator('[data-icon="space"]'),
    ).toBeVisible();

    const spaceName = page.getByTestId('space-title').filter({ visible: true });
    await expect(spaceName.getByRole('img')).toHaveCount(0);
    await expect(spaceName.locator('[title]')).toHaveCount(0);

    const menu = await disclose(page, 'Spaces. 5 open.');
    for (const title of ['Meta Space', 'Platform', 'Design system', 'Rendering', 'Traversal'])
      await expect(
        menu.getByRole('menuitemradio', { name: new RegExp(`^${title}`) }),
      ).toBeVisible();
    // Meta first, with the OPEN mark, and the tree the crossings make below it:
    // one drawn guide per crossing.
    await expect(menu.getByRole('menuitemradio').first()).toHaveAccessibleName('Meta Space');
    await expect(
      menu.getByRole('menuitemradio').first().locator('[data-icon="parent"]'),
    ).toBeVisible();
    for (const title of ['Platform', 'Design system', 'Rendering', 'Traversal'])
      await expect(
        menu
          .getByRole('menuitemradio', { name: new RegExp(`^${title}`) })
          .locator('[data-icon="space"]'),
      ).toBeVisible();
    for (const [title, depth] of [
      ['Meta Space', 0],
      ['Platform', 1],
      ['Design system', 2],
      ['Rendering', 3],
      ['Traversal', 1],
    ] as const)
      await expect(
        menu
          .getByRole('menuitemradio', { name: new RegExp(`^${title}`) })
          .locator('.command-dock__guide'),
      ).toHaveCount(depth);

    await menu.getByRole('menuitemradio', { name: /^Traversal/ }).click();
    await expect(page.getByTestId('space-title').filter({ visible: true })).toContainText(
      'Traversal',
    );
    const openSpaces = await disclose(page, 'Spaces. 5 open.');
    await openSpaces.getByRole('menuitemradio', { name: /^Meta Space/ }).click();
    const metaTitle = page.getByTestId('space-title').filter({ visible: true });
    await expect(metaTitle).toContainText('Meta Space');
    // The Space you are in draws the cube, Meta included; the OPEN mark is the
    // Spaces trigger's.
    await expect(metaTitle.locator('[data-icon="space"]')).toBeVisible();
    await expect(metaTitle.locator('[data-icon="parent"]')).toHaveCount(0);
    await expect(
      surface(page)
        .getByRole('button', { name: 'Spaces. 5 open.' })
        .locator('[data-icon="parent"]'),
    ).toBeVisible();
  },
);

/**
 * A vertical dock is a column of named rows, not a rail of glyphs.
 *
 * That is the whole reason `DockedLeft` is a second story rather than a second
 * component: the JSX is the same and the edge is the only difference, so what
 * has to hold is that nothing is withdrawn to fit the narrower box, and that the
 * disclosures open into the canvas rather than off the edge the dock is against.
 */
test(
  'a side-edge dock keeps every name and opens its menus into the canvas',
  { tag: '@parity:command-dock-keeps-its-names-on-a-side-edge' },
  async ({ page }) => {
    await page.goto(story('docked-left'));

    // The edge and not just the orientation: `right` is vertical too, and the
    // story reaches this slot by pressing the position menu, so an assertion
    // that cannot tell the two vertical edges apart would pass on either.
    await expect(dock(page)).toHaveAttribute('data-edge', 'left');
    await expect(surface(page)).toHaveAttribute('data-orientation', 'vertical');
    // The position menu the story pressed is gone, not just closing: a press on
    // the Map disclosure while it still runs its exit is lost under load.
    await expect(page.getByRole('menu')).toHaveCount(0);
    await expect(page.getByTestId('space-title').filter({ visible: true })).toContainText(
      'Rendering',
    );
    await expect(page.getByTestId('selected-canvas').filter({ visible: true })).toContainText(
      'Collection 1',
    );
    await expect(page.getByTestId('active-graph').filter({ visible: true })).toContainText('Long');
    await expect(surface(page).getByRole('button', { name: 'Resources' })).toBeVisible();

    const menu = await disclose(page, 'Map: Collection 1');
    const frame = await dock(page).boundingBox();
    const popup = await menu.boundingBox();
    expect(frame).not.toBeNull();
    expect(popup).not.toBeNull();
    // **Away from the edge it is against, and measured as two facts.** The
    // menu's left edge does not clear the dock's right edge: Base UI aligns the
    // popup to the trigger inside the bar, so it starts a little inside the
    // dock's outer edge.
    //
    // What "opens into the canvas" actually means is that it never runs off the
    // edge the dock is against, and that it extends past the dock rather than
    // staying within it. Both are asserted; either alone is satisfiable by a
    // placement the claim rules out.
    if (frame !== null && popup !== null) {
      expect(popup.x).toBeGreaterThanOrEqual(frame.x);
      expect(popup.x + popup.width).toBeGreaterThan(frame.x + frame.width);
    }
  },
);

/**
 * A newly created Space opens complete: one authored Map, selected, owning
 * one empty Active Graph (ADR 0018, ADR 0079, ADR 0080).
 *
 * `Map 1`, `Graph 1` and `New space` are the titles `newSpace()` mints, read
 * rather than supplied — which is the evidence that this is really that Space
 * and not a stand-in wearing the catalogue's label. The Dock names both rather
 * than leaving a cluster blank, and Present is unavailable because an empty
 * Graph has nothing to traverse.
 */
test(
  'Colour… recolours the Active Graph through the swatch picker',
  { tag: '@parity:command-dock-recolors-graph-through-swatch-picker' },
  async ({ page }) => {
    await page.goto(story('default'));

    const graphTitle = (
      await page.getByTestId('active-graph').filter({ visible: true }).innerText()
    ).trim();
    const present = surface(page).getByRole('button', { name: 'Present Long' });
    const presentSvg = present.locator('svg');
    const initialStroke = await presentSvg.evaluate((element) => getComputedStyle(element).stroke);

    const menu = await disclose(page, `Active Graph: ${graphTitle}`);
    await menu.getByRole('menuitem', { name: 'Colour…' }).click({ delay: 120 });
    const group = page.getByRole('group', { name: 'Graph colour' });
    await expect(group.getByRole('menuitemradio')).toHaveCount(20);
    await group.getByRole('menuitemradio', { name: 'Orange', exact: true }).click();
    await expect(group).toHaveCount(0);
    await expect(page.getByRole('menu')).toHaveCount(0);

    const finalStroke = await presentSvg.evaluate((element) => getComputedStyle(element).stroke);
    expect(finalStroke).not.toBe(initialStroke);
    expect(finalStroke).toBe('rgb(255, 127, 14)');
  },
);

/**
 * Shape… sits under Colour… and opens the four head shapes, drawn in the
 * Graph's colour, with the one its Edges end in marked (ADR 0105). Long stores
 * none, so the arrow is current.
 */
test(
  'Shape… changes the Active Graph head shape and closes the menu',
  { tag: '@parity:command-dock-changes-graph-head-shape' },
  async ({ page }) => {
    await page.goto(story('default'));

    const menu = await disclose(page, 'Active Graph: Long');
    const items = await menu.getByRole('menuitem').allInnerTexts();
    expect(items.indexOf('Shape…')).toBe(items.indexOf('Colour…') + 1);
    const trigger = menu.getByRole('menuitem', { name: 'Shape…' });
    await expect(trigger.locator('[data-slot="graph-head-shape"]')).toHaveAttribute(
      'data-head-shape',
      'arrow',
    );
    const colour = await menu
      .getByRole('menuitem', { name: 'Colour…' })
      .locator('svg')
      .first()
      .evaluate((element) => getComputedStyle(element).stroke);

    await trigger.click({ delay: 120 });
    const group = page.getByRole('group', { name: 'Graph head shape' });
    await expect(group.getByRole('menuitemradio')).toHaveCount(4);
    expect(
      await group
        .getByRole('menuitemradio')
        .evaluateAll((radios) => radios.map((radio) => radio.getAttribute('aria-label'))),
    ).toEqual(['Arrow', 'Vee', 'Dot', 'Diamond']);
    await expect(group.getByRole('menuitemradio', { name: 'Arrow', exact: true })).toHaveAttribute(
      'aria-checked',
      'true',
    );
    for (const glyph of await group.locator('[data-slot="graph-head-shape"]').all())
      await expect(glyph).toHaveCSS('fill', colour);
    // The check marking the current head shape leaves its glyph clear to read.
    const current = group.getByRole('menuitemradio', { name: 'Arrow', exact: true });
    const glyphBox = await boxOf(current.locator('[data-slot="graph-head-shape"]'), 'Arrow glyph');
    const checkBox = await boxOf(current.locator('.lucide-check'), 'current head shape check');
    const overlap = (a: number, aSize: number, b: number, bSize: number) =>
      Math.max(0, Math.min(a + aSize, b + bSize) - Math.max(a, b));
    expect(
      overlap(glyphBox.x, glyphBox.width, checkBox.x, checkBox.width) *
        overlap(glyphBox.y, glyphBox.height, checkBox.y, checkBox.height),
    ).toBe(0);

    await group.getByRole('menuitemradio', { name: 'Diamond', exact: true }).click();
    await expect(group).toHaveCount(0);
    await expect(page.getByRole('menu')).toHaveCount(0);

    const reopened = await disclose(page, 'Active Graph: Long');
    await expect(
      reopened.getByRole('menuitem', { name: 'Shape…' }).locator('[data-slot="graph-head-shape"]'),
    ).toHaveAttribute('data-head-shape', 'diamond');
  },
);

/**
 * Colour… and Shape… are the menu's own radio items, so the arrows move the
 * highlight without choosing and ArrowLeft closes the submenu onto the item
 * that opened it, from any swatch.
 */
test('the arrows move through Colour… and Shape… without choosing, and ArrowLeft closes them', async ({
  page,
}) => {
  await page.goto(story('default'));

  for (const [item, choices] of [
    ['Colour…', 'Graph colour'],
    ['Shape…', 'Graph head shape'],
  ] as const) {
    const menu = await disclose(page, 'Active Graph: Long');
    const trigger = menu.getByRole('menuitem', { name: item });
    await trigger.click({ delay: 120 });
    const items = page.getByRole('group', { name: choices }).getByRole('menuitemradio');
    const checked = await items.evaluateAll((all) =>
      all.map((each) => each.getAttribute('aria-checked')),
    );
    await items.nth(1).focus();
    await page.keyboard.press('ArrowDown');
    await expect(items.nth(2)).toBeFocused();
    expect(
      await items.evaluateAll((all) => all.map((each) => each.getAttribute('aria-checked'))),
    ).toEqual(checked);

    await page.keyboard.press('ArrowLeft');
    await expect(page.getByRole('group', { name: choices })).toHaveCount(0);
    await expect(trigger).toBeFocused();

    await page.keyboard.press('Escape');
    await expect(page.getByRole('menu')).toHaveCount(0);
  }
});

test(
  'a new Space names its initial Map and empty Graph and cannot present',
  { tag: '@parity:command-dock-names-a-new-spaces-initial-map-and-graph' },
  async ({ page }) => {
    await page.goto(story('new-space'));

    await expect(page.getByTestId('space-title').filter({ visible: true })).toContainText(
      'New space',
    );
    await expect(page.getByTestId('selected-canvas').filter({ visible: true })).toContainText(
      'Map 1',
    );
    await expect(page.getByTestId('active-graph').filter({ visible: true })).toContainText(
      'Graph 1',
    );
    // `aria-disabled`, not the attribute: ADR 0073 keeps a toolbar item focusable
    // while it is unavailable so it announces itself rather than being drawn and
    // unreachable, and Base UI's `focusableWhenDisabled` defaults to `true`
    // inside a `Toolbar`.
    await expect(surface(page).getByRole('button', { name: 'Present Graph 1' })).toHaveAttribute(
      'aria-disabled',
      'true',
    );
    // Opened directly, so there is no Opener.
    await expect(surface(page).getByRole('button', { name: /^Go to / })).toHaveCount(0);
  },
);

/**
 * Meta is always one choice away, from every Space.
 *
 * The new Space is opened by its own address and Meta is not open. The bar is
 * `[∞ Spaces ⌄] [⬡ New space ⌄]`, and the menu still lists Meta first, by its
 * own title; choosing it opens Meta.
 */
test(
  'the Open Spaces menu lists Meta first and opens it from a Space opened directly',
  { tag: '@parity:command-dock-always-reaches-meta' },
  async ({ page }) => {
    await page.goto(story('new-space'));
    const spaceName = page.getByTestId('space-title').filter({ visible: true });
    await expect(spaceName).toContainText('New space');
    await expect(spaceName.locator('[data-icon="space"]')).toBeVisible();
    await expect(
      surface(page)
        .getByRole('button', { name: 'Spaces. 1 open.' })
        .locator('[data-icon="parent"]'),
    ).toBeVisible();

    const menu = await disclose(page, 'Spaces. 1 open.');
    const rows = menu.getByRole('menuitemradio');
    await expect(rows).toHaveCount(2);
    await expect(rows.first()).toHaveAccessibleName('Meta Space');
    await expect(rows.first().locator('[data-icon="parent"]')).toBeVisible();
    await expect(rows.nth(1)).toHaveAccessibleName('New space');
    await expect(rows.nth(1).locator('[data-icon="space"]')).toBeVisible();

    await rows.first().click();
    await expect(spaceName).toContainText('Meta Space');
    await expect(spaceName.locator('[data-icon="space"]')).toBeVisible();
    await expect(surface(page).getByRole('button', { name: 'Spaces. 2 open.' })).toBeVisible();
  },
);

/**
 * Presenting removes the furniture rather than emptying it.
 *
 * There is no menu left to withdraw anything from: the audience is left with
 * the canvas and `PresentingChrome`.
 */
test(
  'presenting removes the whole command surface',
  { tag: '@parity:command-dock-withdraws-entirely-while-presenting' },
  async ({ page }) => {
    await page.goto(story('presenting'));

    await expect(page.locator('.react-flow__node:visible').first()).toBeVisible();
    await expect(dock(page)).toHaveAttribute('data-presenting', 'true');
    await expect(surface(page)).toBeHidden();
    await expect(page.getByTestId('space-title').filter({ visible: true })).toBeHidden();
    await expect(page.getByTestId('selected-canvas').filter({ visible: true })).toBeHidden();
  },
);

// The dark theme's hollow shadow hangs off the Dock's frame, which stays laid
// out while presenting, so it is withdrawn with the strip it outlines.
test('presenting in the dark theme removes the Dock’s shadow with it', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto(story('presenting'));

  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await expect(dock(page)).toHaveAttribute('data-presenting', 'true');
  await expect(surface(page)).toBeHidden();
  expect(await dock(page).evaluate((frame) => getComputedStyle(frame, '::after').content)).toBe(
    'none',
  );
});

/**
 * The responsive story, which is this surface's own (ADR 0082).
 *
 * This surface never takes the canvas away, so there is nothing to
 * dismiss and no dismissal to get right. What it owes is to fit — every cluster
 * keeps its name, its disclosure and its place in the roving order, reached by
 * scrolling the strip along the axis it already runs on.
 */
test(
  'at phone width every cluster stays named and reachable with nothing to dismiss',
  { tag: '@parity:command-dock-fits-a-narrow-container' },
  async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(story('narrow'));

    // Capped to the container rather than to a breakpoint, so the dock never
    // exceeds the 390px box the story gives it.
    const frame = await dock(page).boundingBox();
    expect(frame).not.toBeNull();
    if (frame !== null) expect(frame.width).toBeLessThanOrEqual(390);

    const strip = surface(page);
    await expect(strip).toHaveAttribute('data-orientation', 'horizontal');

    // Nothing is withdrawn at a width: all four names are in the strip, and the
    // last of them is reached by scrolling it rather than by opening anything.
    await strip.getByRole('button', { name: 'Resources' }).scrollIntoViewIfNeeded();
    for (const testId of ['space-title', 'selected-canvas', 'active-graph'])
      await expect(strip.getByTestId(testId)).toBeAttached();
    await expect(strip.getByRole('button', { name: 'Resources' })).toBeVisible();
    await expect(strip.getByRole('button', { name: 'Create Markdown Resource' })).toBeVisible();

    // And a command runs from the strip with nothing dismissed first: the menu
    // opens over the canvas, the choice lands, and the strip is still there.
    const menu = await disclose(page, 'Map: Collection 1');
    await menu.getByRole('menuitemradio', { name: 'Collection 2' }).click();
    await expect(page.getByTestId('selected-canvas').filter({ visible: true })).toContainText(
      'Collection 2',
    );
    await expect(strip).toBeVisible();
  },
);

/**
 * Create Resource, as peers rather than a disclosure.
 *
 * **The obligation is the press count.** The kind is chosen at creation, so
 * no kind is a default and none is disclosed behind another — which means one
 * activation reaches any kind, and each completes its Edit on activation
 * without being charged for a choice it never makes. A menu would read as one
 * command and be several; one control per kind reads as what it is.
 *
 * Each is named for the kind it makes rather than for the set. The glyphs are
 * the same silhouettes the Resources list and the canvas use for *what a Resource
 * is*, so the accessible name is what separates "make one of these" from "one
 * of these" — and it is asserted rather than assumed.
 *
 * They withdraw together while Add Resource is withdrawn, because that is one
 * fact about the set; a kind narrows it only for a window of its own, as
 * Create Space Resource does while its Edit is in flight.
 */
test(
  'Create offers the four kinds as peers, each named for what it makes',
  { tag: '@parity:command-dock-creates-each-kind-in-one-press' },
  async ({ page }) => {
    await page.goto(story('default'));

    const strip = surface(page);
    for (const kind of ['Markdown Resource', 'Space Resource', 'Image Resource', 'Ur Resource']) {
      const control = strip.getByRole('button', { name: `Create ${kind}` });
      await expect(control).toBeVisible();
      // Available, and reached without opening anything first — which is the
      // whole claim. A disclosed command would not be here to assert on.
      await expect(control).toHaveAttribute('aria-disabled', 'false');
    }

    // No disclosure stands in front of them: nothing in the cluster is a menu
    // trigger but the Resources list itself.
    await expect(strip.getByRole('button', { name: 'Create Resource' })).toHaveCount(0);
    await expect(page.getByRole('menu')).toHaveCount(0);

    // One group, so assistive technology announces the run once rather than two
    // unrelated commands after the Resources trigger.
    await expect(strip.getByRole('group', { name: 'Create a Resource' })).toBeAttached();
    const createSpace = strip.getByRole('button', { name: 'Create Space Resource', exact: true });
    await expect(createSpace.locator('[data-icon="space"]')).toBeVisible();
    // What the press made is read off the Resource's own kind.
    const spaceResources = page.locator(
      '.react-flow__node:visible .canvas-resource[data-kind="space"]',
    );
    const before = await spaceResources.count();
    await createSpace.click();
    const title = page.getByRole('textbox', { name: 'Resource title' });
    await expect(title).toBeFocused();
    await title.press('Enter');
    await expect(spaceResources).toHaveCount(before + 1);

    // The Ur Resource's one press completes the same way, continuing in its
    // Title.
    const urResources = page.locator('.react-flow__node:visible .canvas-resource[data-kind="ur"]');
    const urBefore = await urResources.count();
    const createUr = strip.getByRole('button', { name: 'Create Ur Resource', exact: true });
    await createUr.click();
    await expect(title).toBeFocused();
    await title.press('Enter');
    await expect(urResources).toHaveCount(urBefore + 1);

    // The Image Resource's one press opens the file picker, and a picker
    // closed with nothing chosen creates nothing.
    const images = page.locator('.react-flow__node:visible .canvas-resource[data-kind="image"]');
    const imagesBefore = await images.count();
    const chooser = page.waitForEvent('filechooser');
    await strip.getByRole('button', { name: 'Create Image Resource', exact: true }).click();
    await (await chooser).setFiles([]);
    await expect(page.getByRole('menu')).toHaveCount(0);
    await expect(page.getByRole('textbox', { name: 'Resource title' })).toHaveCount(0);
    await expect(images).toHaveCount(imagesBefore);
  },
);

/**
 * The side-edge dock packs the Resources cluster onto one row.
 *
 * **Resources is the one cluster whose name is not a title**, so it is the one
 * that can give up the `1fr` track the others need: Space, Map and Graph
 * name entities the author renamed, and that track is what lets their names
 * take the slack and truncate instead of resizing the column. "Resources" is a
 * fixed word, so that track would hold nothing — and the Create commands are
 * what the row is spent on instead.
 *
 * Asserted as the obligation and not as a CSS value: the cluster is **one row**
 * (so it stands at its neighbours' height rather than several times it), and its
 * glyphs sit on **one pitch** (so the trigger's chevron reads as the first of
 * them rather than as punctuation after the word). A verb track apiece
 * would stand empty on the other rows.
 */
test(
  'a side-edge dock packs Resources onto one row at its neighbours’ height',
  { tag: '@parity:command-dock-packs-resources-onto-one-row' },
  async ({ page }) => {
    await page.goto(story('docked-left'));
    await expect(surface(page)).toHaveAttribute('data-orientation', 'vertical');

    const strip = surface(page);
    const resources = strip.getByRole('group', { name: 'Resources' });
    const graph = strip.getByRole('group', { name: 'Graph' });

    // One row: the cluster carrying the disclosure and the five Creates is no taller
    // than the one carrying a name, a disclosure and Present. Left as loose
    // siblings the vertical column auto-places them onto a row each and this is
    // what fails.
    const resourcesBox = await resources.boundingBox();
    const graphBox = await graph.boundingBox();
    expect(resourcesBox).not.toBeNull();
    expect(graphBox).not.toBeNull();
    if (resourcesBox !== null && graphBox !== null)
      expect(Math.abs(resourcesBox.height - graphBox.height)).toBeLessThanOrEqual(1);

    // One pitch: the chevron and the five Creates are evenly spaced, so the
    // disclosure reads as the first of six glyphs. Centres rather than edges,
    // because the chevron is a 14px glyph inside a padded trigger and the
    // Creates are 14px glyphs inside 28px buttons.
    const centres = await strip.evaluate((root) => {
      const cluster = root.querySelector('[aria-label="Resources"]');
      if (cluster === null) return [];
      const trigger = cluster.querySelector('[aria-label="Resources"][class*="resources-trigger"]');
      const glyphs = trigger === null ? [] : [...trigger.querySelectorAll('svg')];
      const chevron = glyphs.at(-1);
      // `button`, because the group wrapping the peers is itself labelled
      // "Create a Resource" and an attribute prefix match takes it as another.
      const creates = [...cluster.querySelectorAll('button[aria-label^="Create "]')];
      return [chevron, ...creates]
        .filter((element): element is Element => element !== undefined)
        .map((element) => {
          const rect = element.getBoundingClientRect();
          return rect.left + rect.width / 2;
        });
    });
    expect(centres).toHaveLength(6);
    const pitches = centres.slice(1).map((centre, index) => centre - (centres[index] ?? 0));
    for (const pitch of pitches) expect(Math.abs(pitch - (pitches[0] ?? 0))).toBeLessThanOrEqual(1);
  },
);

/**
 * A failed commit on the Space you are looking at.
 *
 * `PersistenceNotice` unchanged — production's own standing `Alert`, its own
 * sentence, its own Retry — hung off the dock as a **sibling** of the toolbar
 * rather than an item in it. Status is not a command (ADR 0082), and a standing
 * `Alert` inside `role="toolbar"` is exactly that, so the assertion is on the
 * containment and not only on the words.
 */
test(
  'a retryable failure reports beside the toolbar and offers Retry',
  { tag: '@parity:command-dock-recovers-retryable-failure' },
  async ({ page }) => {
    await page.goto(story('save-failed'));

    const failure = page.getByTestId('persistence-failure');
    await expect(failure).toBeVisible();
    // **The sentence is the application's, not the transport's** (ADR 0057).
    // The story's failure carries a code and no prose: `authoring-refusal.ts`
    // owns what the author reads, keyed by that stable code — here `network`.
    await expect(failure).toContainText('Your device could not reach the server.');
    // Beside, never inside.
    await expect(surface(page).getByTestId('persistence-failure')).toHaveCount(0);
    await expect(dock(page).getByTestId('persistence-failure')).toHaveCount(1);

    // The local work is still on the canvas behind it: a retryable failure
    // leaves it intact, so blocking the paper would overstate it.
    await expect(page.locator('.react-flow__node:visible').first()).toBeVisible();
    await expect(page.getByTestId('selected-canvas').filter({ visible: true })).toContainText(
      'Collection 1',
    );

    await surface(page)
      .getByRole('button', { name: /^Present / })
      .click();
    await expect(surface(page)).toBeHidden();
    await expect(failure).toBeVisible();
    await failure.getByRole('button', { name: 'Retry' }).click();
    await expect(failure).toBeHidden();

    // And there is no resting saving cue anywhere in the surface, in this story
    // or any other.
    await expect(page.getByRole('button', { name: 'Saving changes' })).toHaveCount(0);
  },
);

/**
 * A save over the request size limit: the standing
 * notice, not the rejection dialog, because the author reduces content and
 * retries. The story's backend answers the next attempt as stored.
 */
test(
  'a save over the size limit is explained beside Retry and saves on Retry',
  { tag: '@parity:command-dock-explains-an-oversized-save' },
  async ({ page }) => {
    await page.goto(story('save-too-large'));

    const failure = page.getByTestId('persistence-failure').filter({ visible: true });
    await expect(failure).toContainText(
      'This save is larger than the server accepts in one request, counting every Space it includes. Shorten or remove content, then retry.',
    );
    await expect(page.getByRole('alertdialog')).toHaveCount(0);

    await failure.getByRole('button', { name: 'Retry' }).click();
    await expect(failure).toBeHidden();
  },
);

/**
 * A save another Space blocks: the standing notice,
 * not the rejection dialog, because the author has to leave for the Space it
 * names and come back to Retry.
 */
test(
  'a save another Space blocks names that Space, reaches it, and saves on Retry',
  { tag: '@parity:command-dock-names-the-space-blocking-a-save' },
  async ({ page }) => {
    await page.goto(story('save-blocked'));

    const failure = page.getByTestId('persistence-failure').filter({ visible: true });
    await expect(failure).toContainText(
      'Blocking Space has a conflict to resolve before these changes can be saved.',
    );
    await expect(page.getByRole('alertdialog')).toHaveCount(0);

    await failure.getByRole('button', { name: 'Open Blocking Space' }).click();
    const conflict = page.getByRole('alertdialog', { name: 'Changes conflict' });
    await expect(conflict).toBeVisible();
    await conflict.getByRole('button', { name: 'Reload' }).click();
    await expect(conflict).toBeHidden();
    await expect(page.getByTestId('persistence-failure').filter({ visible: true })).toHaveCount(0);

    await surface(page)
      .getByRole('button', { name: /^Go to / })
      .click();
    await expect(failure).toBeVisible();
    await failure.getByRole('button', { name: 'Retry' }).click();
    await expect(failure).toBeHidden();
  },
);

/**
 * A rejection and a conflict, both `PersistenceControl`'s own `AlertDialog`
 * mounted unchanged.
 *
 * Portalled and owning the viewport, so neither needs placement and where the
 * dock is sitting is not part of either decision.
 */
test(
  'a permanent rejection explains itself and can be acknowledged',
  { tag: '@parity:command-dock-reports-permanent-rejection' },
  async ({ page }) => {
    await page.goto(story('save-rejected'));

    await expect(
      page.getByRole('alertdialog', { name: 'Changes couldn’t be saved' }),
    ).toBeVisible();
    // `forbidden`'s application-owned sentence, for the reason above.
    await expect(page.getByText('You do not have permission to save this Space.')).toBeVisible();
    await page.getByRole('button', { name: 'Continue editing' }).click();
    await expect(page.getByRole('button', { name: 'Persistence rejected' })).toBeVisible();
  },
);

/**
 * A refused aggregate: a distinct persistence state from a permanent
 * rejection (`v1-release/17` criterion 2), drawn through the same one-sentence
 * dialog `PersistenceControl` gives every `Rejection`.
 */
test(
  'a refused aggregate explains itself as one sentence and can be acknowledged',
  { tag: '@parity:command-dock-reports-aggregate-refusal' },
  async ({ page }) => {
    await page.goto(story('save-refused'));

    await expect(
      page.getByRole('alertdialog', { name: 'Changes couldn’t be saved' }),
    ).toBeVisible();
    // The application's translation of `ordinary-space-unreferenced`
    // (`authoring-refusal.ts`), never the refusal's own kind or any id it
    // carries — the surface names neither (the 9 September 2026 decision).
    await expect(
      page.getByText('A Space would be left with nothing pointing at it.'),
    ).toBeVisible();
    await expect(page.getByText(/ordinary-space-unreferenced/)).toHaveCount(0);
    await page.getByRole('button', { name: 'Continue editing' }).click();
    await expect(page.getByRole('button', { name: 'Persistence rejected' })).toBeVisible();
  },
);

test(
  'a revision conflict blocks dismissal until local or stored work is chosen',
  { tag: '@parity:command-dock-resolves-conflict' },
  async ({ page }) => {
    await page.goto(story('save-conflict'));

    const conflict = page.getByRole('alertdialog', { name: 'Changes conflict' });
    await expect(conflict).toBeVisible();
    await expect(conflict).toContainText(/unsaved text/i);
    await expect(conflict).toContainText(/open Resource/);
    await expect(conflict).toContainText(/Keep local and retry preserves/);
    await expect(page.getByRole('button', { name: 'Reload' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Keep local and retry' })).toBeVisible();
    // Escape is withheld: a conflict has no safe dismissal, so the dialog owns
    // the viewport until one of the two answers is chosen.
    await page.keyboard.press('Escape');
    await expect(conflict).toBeVisible();

    // And choosing one ends it. Reload takes the stored work, which is the
    // answer that discards the local edits rather than the one that retries
    // them — either way the block is lifted by a choice and never by a
    // dismissal.
    await page.getByRole('button', { name: 'Reload' }).click();
    await expect(conflict).toBeHidden();
  },
);

/**
 * A Space that went wrong while the reader was somewhere else.
 *
 * A list that says nothing makes a Space whose commit failed look exactly like
 * one that is fine. The row says *which* and nothing else — the recovery
 * belongs to that Space's own Dock, one press away — and it says it in words
 * rather than colour alone, through `openSpaceStatusLabel` in
 * `packages/ui/src/open-space-status.ts`, which `unwellReport`
 * (`packages/app/src/dock-model.ts`) is what calls — this menu draws what that
 * answers.
 */
test(
  'the Open Spaces menu names which other open Space failed to commit',
  { tag: '@parity:command-dock-names-an-unwell-open-space' },
  async ({ page }) => {
    await page.goto(story('save-failed-elsewhere'));

    // The Space on the strip is well: the failure is one crossing up.
    await expect(page.getByTestId('space-title').filter({ visible: true })).toContainText(
      'Rendering',
    );
    await expect(page.getByTestId('persistence-failure').filter({ visible: true })).toHaveCount(0);

    // **Before anything is disclosed.** ADR 0082: a report you have to go and
    // find is not a report, so the bar carries the mark and says so in the
    // trigger's own name rather than in colour alone.
    const trigger = surface(page).getByRole('button', { name: /^Spaces\./ });
    await expect(trigger).toHaveAccessibleName(/needs attention/i);
    await expect(trigger.locator('[data-unwell]')).toBeVisible();

    // The name carries the count now, which is the announcement itself.
    const menu = await disclose(page, 'Spaces. 5 open, 1 needs attention.');
    const unwell = menu.getByRole('menuitemradio', { name: /^Design system/ });
    await expect(unwell).toContainText('Save failed');
    await expect(menu.getByRole('menuitemradio', { name: /^Rendering/ })).not.toContainText(
      'Save failed',
    );
    // No recovery here: the row is a way to a Space, not a place to repair one.
    await expect(menu.getByRole('menuitem', { name: 'Retry' })).toHaveCount(0);
  },
);

/**
 * The Dock's navigation drawn unavailable (ADR 0073).
 *
 * A replacement is held for as long as the story is mounted, so the opener's
 * crumb and the four menu buttons each report `aria-disabled`, stay in the
 * Dock's arrow order, and a press goes nowhere.
 */
test(
  "a held replacement draws the Dock's navigation unavailable and keeps it in the arrow order",
  { tag: '@parity:command-dock-draws-its-menu-buttons-unavailable' },
  async ({ page }) => {
    await page.goto(story('replacing'));

    const goTo = surface(page).getByRole('button', { name: /^Go to / });
    const menuButtons = [
      surface(page).getByRole('button', { name: /^Spaces\./ }),
      surface(page).getByTestId('space-title'),
      surface(page).getByTestId('selected-canvas'),
      surface(page).getByTestId('active-graph'),
    ];
    for (const control of [goTo, ...menuButtons]) {
      await expect(control).toHaveAttribute('aria-disabled', 'true');
      await expect(control).not.toHaveAttribute('disabled');
    }
    await expectArrowOrder(page, [goTo, ...menuButtons]);
    const title = await surface(page).getByTestId('space-title').textContent();
    await goTo.click({ force: true });
    await expect(surface(page).getByTestId('space-title')).toHaveText(title ?? '');
    for (const control of menuButtons) {
      await control.click({ force: true, delay: 120 });
      await expect(page.getByRole('menu')).toHaveCount(0);
      await control.press('Enter');
      await expect(page.getByRole('menu')).toHaveCount(0);
    }
    await expect(page.getByRole('alert')).toHaveCount(0);
  },
);

/**
 * A mounted session authors as any session does (ADR 0131): the Dock draws no
 * mark, and offers every Edit beside what reads.
 */
test(
  'a mounted session draws no mark in the Dock and offers every Edit the Dock offers',
  { tag: '@parity:command-dock-offers-a-mounted-session-every-edit' },
  async ({ page }) => {
    await page.goto(story('mounted'));

    await expect(surface(page).getByRole('button', { name: /^Present/ })).toBeVisible();
    await expect(surface(page).getByText(/reload|page only/i)).toHaveCount(0);
    await expect(page.getByRole('alert')).toHaveCount(0);

    for (const create of await surface(page)
      .getByRole('button', { name: /^Create / })
      .all()) {
      await expect(create).not.toHaveAttribute('aria-disabled', 'true');
    }
    await expect(surface(page).getByRole('button', { name: /^Present/ })).not.toHaveAttribute(
      'aria-disabled',
      'true',
    );

    const maps = await disclose(page, 'Map: Collection 1');
    for (const edit of ['New Map', 'Rename']) {
      await expect(maps.getByRole('menuitem', { name: edit, exact: true })).not.toHaveAttribute(
        'aria-disabled',
        'true',
      );
    }
    await expect(maps.getByRole('menuitemradio', { name: 'Collection 2' })).not.toHaveAttribute(
      'aria-disabled',
      'true',
    );
  },
);

/**
 * The Dock docks to its **container's** edges, and the container is the
 * viewport-sized canvas — so every story is framed, and Ladle's own toolbar
 * would otherwise land on top of the surface under test. Proven by driving real
 * catalogue navigation while the story owns its own viewport.
 */
test('Command Dock stories are isolated from the Ladle catalogue', async ({ page }) => {
  await page.goto('/?story=space--command-dock--save-conflict');

  const storyFrame = page.frameLocator('iframe');
  await expect(storyFrame.getByRole('alertdialog', { name: 'Changes conflict' })).toBeVisible();

  const storySearch = page.getByLabel('Search stories');
  await storySearch.fill('Zoom Control');
  await expect(storySearch).toHaveValue('Zoom Control');
  await page.getByRole('link', { name: 'Canvas' }).click();
  await expect(page).toHaveURL(/story=components--zoom-control--canvas/);

  await page.goto('/?story=space--command-dock--default');
  await expect(
    page.frameLocator('iframe').getByTestId('command-dock').filter({ visible: true }),
  ).toBeVisible();
  await expect(page.getByLabel('Search stories')).toBeVisible();
});

/**
 * One treatment across the three names, and all three disclose.
 *
 * The three are one
 * composition: the typography is shared *and* so is the disclosure, and Rename
 * is a command in each list.
 */
test(
  'Dock identities share typography and each name discloses its list',
  { tag: '@parity:command-dock-identity-presentation' },
  async ({ page }) => {
    await page.goto(story('default'));
    const space = page.getByTestId('space-title').filter({ visible: true });
    const mapControl = page.getByTestId('selected-canvas').filter({ visible: true });
    await expect(space).toBeVisible();
    await expect(mapControl).toBeVisible();
    await expect(page.getByTestId('active-graph').filter({ visible: true })).toBeVisible();
    /**
     * **The three read in one frame, and that is the assertion rather than a
     * precaution.**
     *
     * The names share the Button's `transition-[color,…] duration-200`, so a colour
     * read while that transition is in flight is a point on it rather than a settled
     * value. Sampled one locator after another, the three land at different points
     * of the same animation and the run fails on two intermediate values neither
     * name ever rests at — a difference in *time* reported as a difference in
     * treatment. Under `failOnFlakyTests` a retry that passes still fails the run,
     * so waiting it out is not an option; reading them together removes the race
     * instead. They mount together with one duration from one value, so a shared
     * transition is shared at every frame of it, and a genuinely different colour
     * still differs.
     */
    // The visibility filter is inside the page rather than on a locator for the
    // same reason it is on the ones above: an inactive open Space stays mounted
    // and draws a hidden Dock carrying these same ids.
    const [reference, ...others] = await page
      .locator(
        '[data-testid="space-title"], [data-testid="selected-canvas"], [data-testid="active-graph"]',
      )
      .evaluateAll((elements) =>
        elements
          .filter((element) => element.checkVisibility())
          .map((element) => {
            const style = getComputedStyle(element);
            return [
              style.fontFamily,
              style.fontSize,
              style.fontWeight,
              style.lineHeight,
              style.color,
            ];
          }),
      );
    expect(others).toHaveLength(2);
    for (const identity of others) expect(identity).toEqual(reference);
    // One control, named the way the other two are. A count rather than a
    // visibility check because the story keeps four other Spaces mounted, and
    // `getByRole` is what excludes theirs: an inactive Space's Dock is hidden
    // and so out of the accessibility tree, while `getByTestId` above still
    // finds it and needs the visible filter.
    await expect(page.getByRole('button', { name: /^Space:/ })).toHaveCount(1);
    await expect(page.getByRole('button', { name: /^Map:/ })).toHaveCount(1);
    await expect(page.getByRole('button', { name: /^Active Graph:/ })).toHaveCount(1);
    await mapControl.click({ delay: 120 });
    await expect(page.getByRole('menu')).toBeVisible();
    await page.getByRole('menuitem', { name: 'Rename' }).click();
    await expect(page.getByRole('textbox', { name: 'Map name', exact: true })).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(mapControl).toBeFocused();
    // And the Space's: the caret comes back to its name too.
    await space.click({ delay: 120 });
    await expect(page.getByRole('menu')).toBeVisible();
    await page.getByRole('menuitem', { name: 'Rename' }).click();
    await expect(page.getByRole('textbox', { name: 'Space name', exact: true })).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(space).toBeFocused();
    const graph = page.getByTestId('active-graph').filter({ visible: true });
    await graph.click({ delay: 120 });
    await expect(page.getByRole('menu')).toBeVisible();
    await page.getByRole('menuitem', { name: 'Rename' }).click();
    await expect(page.getByRole('textbox', { name: 'Graph name', exact: true })).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(graph).toBeFocused();
  },
);

/**
 * A Graph row is marked with the mark the canvas HUD's key draws — a line in
 * that Graph's colour ending in its head shape — and with no Graph glyph.
 * The list and the key are compared on screen in the same page — colour, head
 * shape and box — so the two cannot drift apart without this failing. The
 * fixture's Long stores no head shape and draws the arrow. The Graph identity
 * and Colour… keep the coloured glyph; the Map list is unmarked.
 */
test(
  'the Graph list marks each row with the legend mark the HUD key draws',
  { tag: '@parity:graph-choice-rows-draw-the-graph-legend-mark' },
  async ({ page }) => {
    await page.goto(story('default'));

    const mark = (row: Locator) =>
      row.locator('[data-slot="graph-legend-mark"]').evaluateAll((els) =>
        els.map((el) => {
          const style = getComputedStyle(el);
          const line = el.querySelector('[data-slot="graph-legend-mark-line"]');
          const head = el.querySelector('[data-slot="graph-head-shape"]');
          return {
            color: line === null ? null : getComputedStyle(line).stroke,
            headShape: head?.getAttribute('data-head-shape') ?? null,
            headColor: head === null ? null : getComputedStyle(head).fill,
            width: style.width,
            height: style.height,
          };
        }),
      );
    // The key draws once the canvas has projected the Space, which is after
    // the Dock names it — so wait on the key itself before reading it.
    const legendItems = page
      .getByTestId('graph-legend')
      .filter({ visible: true })
      .locator('.legend__item');
    await expect(legendItems.nth(1)).toBeVisible();
    const key = await mark(legendItems);

    const identity = surface(page).getByRole('button', { name: /^Active Graph: / });
    const identityStroke = await identity
      .locator('svg')
      .first()
      .evaluate((el) => getComputedStyle(el).stroke);
    const name = await identity.getAttribute('aria-label');
    if (name === null) throw new Error('The Graph identity has no accessible name.');
    const menu = await disclose(page, name);
    const rows = menu.getByRole('menuitemradio');
    await expect(rows).toHaveCount(key.length);
    expect(await mark(rows)).toEqual(key);
    expect(new Set(key.map((line) => line.color)).size).toBe(key.length);
    expect(key.every((line) => line.headColor === line.color)).toBe(true);
    expect(key.map((line) => line.headShape)).toEqual(['arrow', 'dot', 'diamond']);
    // No Graph glyph: an unchosen row draws its mark and its title, and the
    // chosen row adds only the list's own radio indicator.
    await expect(
      rows
        .and(page.locator('[aria-checked="false"]'))
        .locator('svg:not([data-slot="graph-legend-mark"] svg)'),
    ).toHaveCount(0);

    // The identity and Colour… keep the glyph, in the Active Graph's colour.
    const colour = menu.getByRole('menuitem', { name: 'Colour…' });
    // The first glyph is the Graph's; the second is the submenu's own chevron.
    await expect(colour.locator('svg').first()).toHaveCSS('stroke', identityStroke);
    await expect(graphLegendMarkLine(rows.and(page.locator('[aria-checked="true"]')))).toHaveCSS(
      'stroke',
      identityStroke,
    );

    // The Map list, drawn by the same component, is unchanged.
    await page.keyboard.press('Escape');
    const maps = await disclose(page, 'Map: Collection 1');
    await expect(maps.locator('[data-slot="graph-legend-mark"]')).toHaveCount(0);
  },
);
