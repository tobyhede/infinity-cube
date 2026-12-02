import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import type { ResourceKindName } from '../e2e/graph';

/**
 * How a test reaches the application's command surface.
 *
 * The Command Dock is a strip over the canvas that finds room by disclosure
 * (ADR 0082), so reaching one of these commands means opening a menu and
 * pressing a row.
 *
 * They live here rather than in each suite because the suites assert what
 * happens after a command, and none of them is about how the command is
 * reached. One module is what stops a change to the Dock being a change to
 * every suite — and what stops the suites settling on different ways to press
 * it.
 *
 * None of this is a harness. Every control below is the production one the
 * application draws, addressed the way a reader reaches it.
 */

/**
 * Whether a Dock control is unavailable.
 *
 * `aria-disabled`, not the `disabled` attribute: ADR 0073 keeps a toolbar item
 * focusable while it is unavailable, so it announces itself rather than being
 * drawn and unreachable — and Base UI's menu items do the same. `toBeDisabled()`
 * reads the attribute and would call every one of these available.
 */
export const unavailable = (control: HTMLElement): boolean =>
  control.getAttribute('aria-disabled') === 'true';

/**
 * Begin the inline rename of a Dock identity, once it may begin.
 *
 * All three names are renameable — `renamed-space`, `renamed-map` and
 * `renamed-graph` — and all three are withdrawn together, by the one
 * `chromeTitleEdit` guard. The name itself is the identity's disclosure, so a
 * test opens that list and chooses Rename.
 *
 * The wait is on the Rename row rather than the trigger: switching stays
 * reachable while a chrome title edit is withdrawn, and only the command that
 * would begin one is unavailable.
 */
export const beginRename = async (
  testId: 'space-title' | 'selected-canvas' | 'active-graph',
): Promise<void> => {
  if (screen.queryByRole('textbox', { name: IDENTITY_EDITOR[testId] }) !== null) return;
  const title = await waitFor(() => {
    const name = screen.getByTestId(testId).textContent;
    expect(name).toBeTruthy();
    return name;
  });
  IDENTITY_MENU[testId](title);
  const rename = await waitFor(() => {
    const item = screen.getByRole('menuitem', { name: 'Rename' });
    expect(unavailable(item)).toBe(false);
    return item;
  });
  fireEvent.click(rename);
};

const IDENTITY_EDITOR = {
  'space-title': 'Space name',
  'selected-canvas': 'Map name',
  'active-graph': 'Graph name',
} as const;

const IDENTITY_MENU = {
  'space-title': (title: string) => {
    openSpaceMenu(title);
  },
  'selected-canvas': (title: string) => {
    openMapMenu(title);
  },
  'active-graph': (title: string) => {
    openGraphMenu(title);
  },
} as const;

/** The Rename command on one identity, after opening that identity's list. */
export const identityRenameItem = (
  testId: 'space-title' | 'selected-canvas' | 'active-graph',
): HTMLElement => {
  IDENTITY_MENU[testId](screen.getByTestId(testId).textContent);
  return screen.getByRole('menuitem', { name: 'Rename' });
};

/**
 * When New Map may continue in the new name.
 *
 * Waited on the continuation address rather than by opening the Map list:
 * a Base UI menu returns focus to its trigger in a microtask after it closes,
 * and a poll that opened and dismissed this one would steal the caret from
 * the editor the continuation opens.
 */
export const waitUntilMapContinuationReady = async (): Promise<void> => {
  await waitFor(() => {
    const control = document.querySelector<HTMLButtonElement>(
      '[data-continuation-control="map-name"]',
    );
    expect(control).not.toBeNull();
    expect(control?.disabled).toBe(false);
  });
};

/** The bar itself, named as its own toolbar. */
export const dock = (): HTMLElement => screen.getByRole('toolbar', { name: 'Command Dock' });

/**
 * Create a Resource of one kind.
 *
 * The kinds are peer controls in the Resources cluster — the kind is chosen at
 * creation, so none is a default, and no disclosure stands in front of them.
 * One press per creation, whichever kind, and the Edit completes on that press
 * (ADR 0089). A Reference Resource is not among them: it is created from the Resource it points
 * at, through that Resource's own command menu.
 */
export const createResource = (kind: ResourceKindName): void => {
  fireEvent.click(createResourceControl(kind));
};

/**
 * The kinds the Dock offers, declared once beside the end-to-end helpers. A
 * type-only import is erased, so the unit suite takes no runtime dependency on
 * Playwright.
 */
export type { ResourceKindName } from '../e2e/graph';

/**
 * One kind's Create control.
 *
 * Each peer withdraws on its own answer — Add Markdown Resource on `addResource`,
 * Create Space Resource also while its coordinated Edit is in flight — so name the
 * kind when asserting availability.
 */
export const createResourceControl = (kind: ResourceKindName = 'Markdown Resource'): HTMLElement =>
  within(dock()).getByRole('button', { name: `Create ${kind}` });

/**
 * The Map cluster's disclosure: the authored Maps, then the commands on
 * the one that is drawing.
 *
 * Named for the Map it is showing, which is what the cluster announces.
 */
export const openMapMenu = (title: string): void => {
  // Dismissed first if something else in the bar is open. At most one Dock
  // disclosure is open at a time — one open id under the whole row — so a press
  // on this trigger while another is open is an *outside* press that Base UI
  // spends on dismissing, and the menu this asked for never appears.
  //
  // `hidden: true`, because a Resource title editor marks the rest of the tree
  // inert and a role query otherwise cannot see the menu it has to dismiss.
  dismissOpenMenu();
  fireEvent.click(within(dock()).getByRole('button', { name: `Map: ${title}` }));
};

const dismissOpenMenu = (): void => {
  const open = screen.queryByRole('menu', { hidden: true });
  if (open !== null) fireEvent.keyDown(open, { key: 'Escape' });
};

/** New Map, and whether it may run — its availability is its own (ADR 0065). */
export const newMapItem = (mapTitle: string): HTMLElement => {
  openMapMenu(mapTitle);
  return screen.getByRole('menuitem', { name: 'New Map' });
};

/** New Map, which creates and selects an empty Map owning one empty Graph. */
export const newMap = (title: string): void => {
  fireEvent.click(newMapItem(title));
};

/**
 * Present, which traverses the Active Graph.
 *
 * It is the one command on the Graph cluster with a control of its own, because
 * traversing is what a Graph is *for* — so it is named for the Graph it acts on
 * rather than sitting under a generic label.
 */
export const presentControl = (graphTitle: string): HTMLElement =>
  within(dock()).getByRole('button', { name: `Present ${graphTitle}` });

/** Present, where the Graph's own title is not what the test is about. */
export const anyPresentControl = (): HTMLElement =>
  within(dock()).getByRole('button', { name: /^Present / });

/**
 * The open Spaces, and the mark on the one that is unwell.
 *
 * The Dock discloses the set from the bar, as the tree the Opener makes
 * (ADR 0082 leaves which surface draws it as treatment). The row says *which*
 * Space needs a decision and says it in `openSpaceStatusLabel`'s words, so a
 * Space that went wrong while the reader was elsewhere is distinguishable from
 * one that is fine.
 */
export const openSpacesMenu = (): void => {
  fireEvent.click(within(dock()).getByRole('button', { name: /^Spaces\./ }));
};

export const openSpaceRow = (title: RegExp | string): HTMLElement =>
  screen.getByRole('menuitemradio', { name: title });

/**
 * Delete, on the Map the cluster is showing.
 *
 * Two rules meet on this one row and neither implies the other: the last Map
 * cannot be deleted (ADR 0079), and *no* entity Edit may run while a title
 * editor or a live content edit owns the caret. A row that reads only the first
 * is drawn available for a command the application has already withdrawn.
 */
export const deleteMapItem = (mapTitle: string): HTMLElement => {
  openMapMenu(mapTitle);
  return screen.getByRole('menuitem', { name: `Delete ${mapTitle}` });
};

/**
 * The Graph cluster's disclosure: the Graphs this Map owns, then its commands.
 *
 * Dismissed first for the reason {@link openMapMenu} is: one open id under
 * the whole row means a press on this trigger while another cluster is open is
 * an outside press Base UI spends on dismissing.
 */
export const openGraphMenu = (title: string): void => {
  dismissOpenMenu();
  fireEvent.click(within(dock()).getByRole('button', { name: `Active Graph: ${title}` }));
};

/** New Graph, and whether it may run — an entity Edit like every other. */
export const newGraphItem = (graphTitle: string): HTMLElement => {
  openGraphMenu(graphTitle);
  return screen.getByRole('menuitem', { name: 'New Graph' });
};

/** Delete, on the Graph the cluster is showing. */
export const deleteGraphItem = (graphTitle: string): HTMLElement => {
  openGraphMenu(graphTitle);
  return screen.getByRole('menuitem', { name: `Delete ${graphTitle}` });
};

/**
 * The Space cluster's disclosure: Rename, Copy link to Space, then Exit Space.
 *
 * Dismissed first for the reason {@link openMapMenu} is.
 */
export const openSpaceMenu = (title: string): void => {
  dismissOpenMenu();
  fireEvent.click(within(dock()).getByRole('button', { name: `Space: ${title}` }));
};

/** Exit Space, and whether it may run — which is a question about the meta Space. */
export const exitSpaceItem = (spaceTitle: string): HTMLElement => {
  openSpaceMenu(spaceTitle);
  return screen.getByRole('menuitem', { name: 'Exit Space' });
};

/** Answer the delete confirmation a Delete command asked, with Delete. */
export const confirmDeletion = (question: string): void => {
  const confirmation = screen.getByRole('alertdialog', { name: question });
  fireEvent.click(
    within(confirmation).getByRole('button', { name: /^Delete (Map|Graph|Resource|Edges?)$/ }),
  );
};
