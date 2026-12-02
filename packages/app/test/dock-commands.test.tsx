import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { ReactElement } from 'react';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { Application } from '../src/components/Application';
import { MemorySpaceBackendTestControl } from '@project/persistence';
import { graphPaint } from '@project/ui';
import { storyOpening, storySpaces } from '../stories/support/application';
import type { OpenSpace } from '../src/open-spaces';
import {
  metaSnapshot,
  commandDockSnapshot,
  platformSnapshot,
  designSystemSnapshot,
  traversalSnapshot,
  authoredSnapshot,
  deepDiveSnapshot,
} from '../stories/support/spaces';
import { Default, Replacing, SaveFailedElsewhere } from '../stories/space/command-dock.stories';
import { stubResizeObserver } from './resize-observer';

// The shared reading of "unavailable": ADR 0073 keeps a toolbar item focusable
// while it is withdrawn, so `aria-disabled` is the attribute and `toBeDisabled`
// would call every one of them available.
import { confirmDeletion, unavailable } from './command-dock';
import { CANVAS } from '../src/space-authoring';

/**
 * What the Command Dock owes an author, held over the application the catalogue mounts.
 *
 * Three of ADR 0082's obligations and one of ADR 0073's are assertable without
 * a browser: a Resource can be placed without dragging it, the Open Spaces
 * menu's accessible name contains the word on its face, and the bar is one
 * toolbar.
 *
 * The story is mounted whole rather than through a harness of its own. It is
 * the resource under review — `Default` composes the real Space, the production
 * canvas and the Dock over it — and a second assembly beside it would be a
 * surface this file could get right while the catalogue's stayed wrong.
 */

async function renderDock(view: ReactElement): Promise<void> {
  await act(() => {
    render(view);
    return Promise.resolve();
  });
  await waitFor(() =>
    expect(within(dock()).getByRole('button', { name: /^Map:/ })).toBeInTheDocument(),
  );
}

/** jsdom ships none, and React Flow observes its own container. */
beforeAll(() => {
  stubResizeObserver();
});

/**
 * jsdom implements no pointer capture, and the grip claims it on every press.
 * Installed rather than stubbed per test, because it is a gap in the
 * environment like `ResizeObserver` above rather than a collaborator any test
 * here has an opinion about.
 */
beforeAll(() => {
  Element.prototype.setPointerCapture = function setPointerCapture(): void {
    return undefined;
  };
  Element.prototype.releasePointerCapture = function releasePointerCapture(): void {
    return undefined;
  };
});

/**
 * The other half of the same gap: jsdom ships no `PointerEvent` **class**, so
 * Testing Library falls back to a `MouseEvent` and every field that only a
 * pointer event carries — `pointerId`, `isPrimary` — is dropped by the
 * constructor without a word. The grip reads both to decide whether a press is
 * its own, so an environment that cannot carry them is an environment in which
 * every gesture here reads as the same anonymous press.
 *
 * A subclass of the environment's own `MouseEvent` rather than an event written
 * from scratch: the mouse half is jsdom's and correct, and the three fields
 * below are the whole of what is missing.
 */
class PointerEventPolyfill extends MouseEvent {
  readonly pointerId: number;
  readonly isPrimary: boolean;
  readonly pointerType: string;

  constructor(type: string, init: PointerEventInit = {}) {
    super(type, init);
    this.pointerId = init.pointerId ?? 0;
    this.isPrimary = init.isPrimary ?? false;
    this.pointerType = init.pointerType ?? 'mouse';
  }
}

beforeAll(() => vi.stubGlobal('PointerEvent', PointerEventPolyfill));

afterAll(() => vi.unstubAllGlobals());

/** The bar, named as its own toolbar — everything below is scoped to it. */
const dock = (): HTMLElement => screen.getByRole('toolbar', { name: 'Command Dock' });

/**
 * What a sighted reader sees on a control, which is what its name has to
 * contain.
 *
 * `textContent` and not the accessibility tree: the glyphs beside a name are
 * `aria-hidden` or carry their own `role="img"` label, so neither contributes a
 * word to the label a reader would speak. What is left is the visible text.
 */
const visibleLabel = (control: HTMLElement): string => control.textContent.trim();

/** What assistive technology announces, which `aria-label` decides where it is set. */
const accessibleName = (control: HTMLElement): string =>
  control.getAttribute('aria-label') ?? visibleLabel(control);

describe('placing a Resource into a Map without a pointer (ADR 0082)', () => {
  /**
   * Each row has a role, a tab stop and an activation, so an HTML5 drag is not
   * the only way to add a Resource to the Map. ADR 0082 says a drag may be *a*
   * way and never the only one.
   */
  it('offers each Resource in the list as a focusable button', async () => {
    await renderDock(<Default />);
    fireEvent.click(within(dock()).getByRole('button', { name: 'Resources' }));

    const row = screen.getByRole('button', { name: 'Add Constraints to Map' });

    // A native button rather than a `div` wearing a role: Enter and Space
    // activating one is the platform's, and jsdom does not synthesise that
    // activation, so what a node test can hold is that the control is the kind
    // the browser activates.
    expect(row.tagName).toBe('BUTTON');
    act(() => {
      row.focus();
    });
    expect(document.activeElement).toBe(row);
  });

  /**
   * **The same completion, not a parallel one.** Activating a row spends the
   * `onPlace` the canvas's own `onDrop` spends, so the Resource lands on the
   * selected Map and the canvas draws it — which is the observable a drop
   * would have produced.
   */
  it('adds the Resource to the drawing Map, as the drop does', async () => {
    await renderDock(<Default />);
    fireEvent.click(within(dock()).getByRole('button', { name: 'Resources' }));

    // `Collection 1` places five of the fixture's Resources and `Constraints` is
    // not one of them. The canvas resolves its placement asynchronously, so the
    // count is waited for rather than read on the spot.
    const placed = (): number =>
      [...document.querySelectorAll('[data-testid^="rf__node-"]')].filter(
        (node) => node.closest('[hidden]') === null,
      ).length;
    await waitFor(() => expect(placed()).toBe(5));

    fireEvent.click(screen.getByRole('button', { name: 'Add Constraints to Map' }));

    await waitFor(() => expect(placed()).toBe(6));
    // The list is not dismissed by the placement: adding several Resources costs
    // one disclosure, exactly as the drag out of it does.
    expect(screen.getByRole('button', { name: 'Add Prior art to Map' })).toBeInTheDocument();
  });
});

describe("every control's accessible name contains its visible label (WCAG 2.5.3)", () => {
  /**
   * The Open Spaces menu's visible word and its accessible name are one token,
   * spent in both places, so speech input can reach the word on its face.
   */
  it('names the root Open Spaces menu with the word it shows', async () => {
    await renderDock(<Default />);
    // Three crossings in, the Open Spaces menu is a bare chevron; the word is what the
    // root draws. Return to it, which is what the Opener control is for.
    await act(() => {
      fireEvent.click(within(dock()).getByRole('button', { name: 'Go to Design system' }));
      return Promise.resolve();
    });
    await act(() => {
      fireEvent.click(within(dock()).getByRole('button', { name: 'Go to Platform' }));
      return Promise.resolve();
    });
    await act(() => {
      fireEvent.click(within(dock()).getByRole('button', { name: 'Go to Meta Space' }));
      return Promise.resolve();
    });

    const openSpacesMenu = within(dock()).getByRole('button', { name: /^Spaces\./ });

    expect(visibleLabel(openSpacesMenu)).toBe('Spaces');
    expect(accessibleName(openSpacesMenu)).toContain(visibleLabel(openSpacesMenu));
  }, 15_000);

  /**
   * And the rule over the whole bar rather than the one control that broke it.
   * A control with no words on it owes nothing here; every one that carries
   * them owes its name.
   */
  it('holds every named control in the bar to it', async () => {
    await renderDock(<Default />);

    const labelled = within(dock())
      .getAllByRole('button')
      .filter((control) => visibleLabel(control) !== '');

    expect(labelled.length).toBeGreaterThan(0);
    for (const control of labelled) {
      expect(accessibleName(control).toLowerCase()).toContain(visibleLabel(control).toLowerCase());
    }
  });
});

describe('the bar is one toolbar with named groups (ADR 0073)', () => {
  /**
   * Four `Toolbar` roots is four tab stops, where the ADR draws one root whose
   * arrows move between every command in it. The groups are what assistive
   * technology announces on the way past instead.
   *
   * **The fifth group is nested inside Resources, and is load-bearing rather than
   * decorative.** The Create commands are one `role="group"` so the
   * vertical column has a single element to place: left as siblings the
   * cluster's grid auto-places them onto a row each and Resources stands at 102px
   * beside a 44px Map. Base UI's group carries no positional logic and does
   * not divide the keyboard, so the roving tabindex stays on the one root —
   * which the arrow-order test below is what actually proves.
   */
  it('draws one root and its named groups, with Create nested inside Resources', async () => {
    await renderDock(<Default />);

    const groups = within(dock()).getAllByRole('group');

    expect(groups.map((group) => group.getAttribute('aria-label'))).toEqual([
      'Space',
      'Map',
      'Graph',
      'Resources',
      'Create a Resource',
    ]);
    // No toolbar inside the toolbar: the clusters are groups.
    expect(within(dock()).queryAllByRole('toolbar')).toHaveLength(0);
  });

  /**
   * One tooltip per Create control, and it names the command.
   *
   * The glyph fills the button, so it is what the pointer is over — a `title`
   * on the glyph is the tooltip the author actually sees, and the button's own
   * never shows. `Markdown Resource` where the button says `Create Markdown Resource`
   * names the noun in a slot that performs a verb, which a silent visual reading
   * could take for a filter.
   */
  it('gives each Create control one tooltip, and it is the command', async () => {
    await renderDock(<Default />);

    const create = within(dock()).getByRole('group', { name: 'Create a Resource' });

    for (const name of [
      'Create Markdown Resource',
      'Create Space Resource',
      'Create Image Resource',
      'Create Ur Resource',
    ]) {
      const control = within(create).getByRole('button', { name });
      // The default kind is the one the canvas's C creates, so its tooltip
      // teaches the key and the control announces it.
      if (name === 'Create Markdown Resource') {
        expect(control).toHaveAttribute('title', `${name} (C)`);
        expect(control).toHaveAttribute('aria-keyshortcuts', 'C');
      } else {
        expect(control).toHaveAttribute('title', name);
        expect(control).not.toHaveAttribute('aria-keyshortcuts');
      }
      expect(control.querySelectorAll('[title]')).toHaveLength(0);
    }
  });

  /**
   * The breadcrumb's two controls are toolbar items rather than plain Buttons
   * each taking a tab stop, which is what makes the bar one.
   */
  it('keeps the way back inside the same roving order', async () => {
    await renderDock(<Default />);

    const opener = within(dock()).getByRole('button', { name: 'Go to Design system' });

    expect(opener.closest('[role="toolbar"]')).toBe(dock());
  });

  /**
   * The Opener and the Open Spaces menu sit in the one landmark the Dock draws,
   * and it is named for the surface CONTEXT.md defines rather than for the
   * registry primitive's default, which is a word that entry retires.
   */
  it('names its one landmark Open Spaces', async () => {
    await renderDock(<Default />);

    const landmark = within(dock()).getByRole('navigation', { name: 'Open Spaces' });

    expect(
      within(landmark).getByRole('button', { name: 'Go to Design system' }),
    ).toBeInTheDocument();
  });
});

/**
 * The press the grip answers: the primary button of the primary pointer.
 *
 * Written out rather than left to the event's own defaults because the grip
 * reads all three fields, and a gesture that does not say which pointer
 * pressed it is a gesture no reader of this file can check against the guard.
 */
const PRIMARY = { pointerId: 1, button: 0, isPrimary: true } as const;

/** The frame the slot decides and the drag moves, which is what a gesture shows on. */
const frame = (): HTMLElement => {
  const value = dock().closest('[data-testid="command-dock"]');
  if (!(value instanceof HTMLElement)) throw new Error('The Dock has no frame');
  return value;
};

describe('the grip discloses the twelve slots (ADR 0082)', () => {
  /**
   * The grip is not a `Menu.Trigger`: Base UI opens one on `mousedown`, which
   * is the first pixel of the drag. It is a plain toolbar button with one
   * `onClick`, and the menu positions against it through `anchor`.
   */
  it('opens the slot menu from one activation', async () => {
    await renderDock(<Default />);
    const grip = within(dock()).getByRole('button', { name: /^Move Command Dock\./ });

    expect(grip).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(grip);

    const menu = screen.getByRole('menu');
    // Four edges, three stops each — the set `dock-slots.test.ts` holds to a
    // round trip, offered here as radio items marked at the one it is in.
    expect(within(menu).getAllByRole('menuitemradio')).toHaveLength(12);
    expect(grip).toHaveAttribute('aria-expanded', 'true');
  });

  /** Choosing a slot is what the drag chooses, and the edge decides the shape. */
  it('redocks the surface to a chosen slot', async () => {
    await renderDock(<Default />);
    fireEvent.click(within(dock()).getByRole('button', { name: /^Move Command Dock\./ }));

    // `Middle` is the vertical edges' centre stop, and both of them offer one,
    // so the first is the right edge's — either redocks the bar to a column.
    const [middle] = within(screen.getByRole('menu')).getAllByRole('menuitemradio', {
      name: 'Middle',
    });
    if (middle === undefined) throw new Error('The slot menu offers no Middle stop.');
    fireEvent.click(middle);

    expect(dock()).toHaveAttribute('data-orientation', 'vertical');
  });

  /**
   * With no trigger there is nothing for the popup to hand focus back to, so
   * the grip is named as the popup's `finalFocus` — otherwise dismissing the
   * list drops the reader on the document body.
   */
  it('returns focus to the grip when the list is dismissed', async () => {
    await renderDock(<Default />);
    const grip = within(dock()).getByRole('button', { name: /^Move Command Dock\./ });
    // The focus a keyboard activation would already have put on the control;
    // jsdom's synthetic click does not move it.
    grip.focus();
    fireEvent.click(grip);

    fireEvent.keyDown(screen.getByRole('menu'), { key: 'Escape' });

    expect(document.activeElement).toBe(grip);
  });
  /**
   * **A drag ends the gesture; it does not also ask for the list.**
   *
   * `click` fires after `pointerup`, so whatever the pointer sequence recorded
   * has to survive the release to be spent by the `click` behind it. It did
   * not: the release shared its handler with `pointercancel`, whose whole
   * reason for clearing the flag is that no `click` is coming. So every
   * completed drag redocked the bar and then opened the twelve-slot menu over
   * the slot it had just landed in.
   */
  it('does not open the slot list when the press was a drag', async () => {
    await renderDock(<Default />);
    const grip = within(dock()).getByRole('button', { name: /^Move Command Dock\./ });

    fireEvent.pointerDown(grip, { ...PRIMARY, clientX: 100, clientY: 100 });
    // Past `DRAG_THRESHOLD` on both axes, which is what makes this a drag
    // rather than a press that wobbled.
    fireEvent.pointerMove(grip, { ...PRIMARY, clientX: 220, clientY: 140 });
    fireEvent.pointerUp(grip, { ...PRIMARY, clientX: 220, clientY: 140 });
    fireEvent.click(grip);

    expect(screen.queryByRole('menu')).toBeNull();
  });

  /**
   * The other half of the same flag. Base UI dismisses the popup on the outside
   * press, so the `click` behind that press must not ask for it again — a grip
   * that reopens what it just closed is a control with no off.
   */
  it('does not reopen the slot list when the press dismissed it', async () => {
    await renderDock(<Default />);
    const grip = within(dock()).getByRole('button', { name: /^Move Command Dock\./ });
    fireEvent.click(grip);
    expect(screen.getByRole('menu')).toBeInTheDocument();

    // The press that dismisses, and the `click` it carries. No movement, so
    // this is a press rather than a drag.
    fireEvent.pointerDown(grip, { ...PRIMARY, clientX: 100, clientY: 100 });
    fireEvent.pointerUp(grip, { ...PRIMARY, clientX: 100, clientY: 100 });
    fireEvent.click(grip);

    expect(screen.queryByRole('menu')).toBeNull();
  });

  /**
   * **A secondary button asks for a context menu, not for the bar to move.**
   *
   * There is no `Menu.Trigger` here, so every semantic a trigger would have
   * arrived with is this control's to state, and which button it answers is one
   * of them: `pointerdown` fires for all of them, so the right button took hold
   * of the dock and its release docked the whole command surface wherever the
   * pointer had wandered.
   */
  it('refuses a press from a secondary button', async () => {
    await renderDock(<Default />);
    const grip = within(dock()).getByRole('button', { name: /^Move Command Dock\./ });

    fireEvent.pointerDown(grip, { ...PRIMARY, button: 2, clientX: 100, clientY: 100 });
    fireEvent.pointerMove(grip, { ...PRIMARY, button: 2, clientX: 220, clientY: 140 });

    expect(frame()).toHaveAttribute('data-dragging', 'false');
  });

  /**
   * **One pointer owns the gesture it began.**
   *
   * A drag held by a captured pointer still sees every other pointer's moves —
   * a second finger, a pen beside a touch. Read as the held gesture's own, they
   * would jump the dock to whichever pointer moved last and let a stray release
   * dock it there, so the initiating pointer is retained and every other one is
   * ignored for the life of the press.
   */
  it('ignores a second pointer while a gesture is in flight', async () => {
    await renderDock(<Default />);
    const grip = within(dock()).getByRole('button', { name: /^Move Command Dock\./ });

    fireEvent.pointerDown(grip, { ...PRIMARY, clientX: 100, clientY: 100 });
    // Past the threshold, and from a pointer that never took hold of anything.
    fireEvent.pointerMove(grip, {
      pointerId: 2,
      button: 0,
      isPrimary: false,
      clientX: 220,
      clientY: 140,
    });

    expect(frame()).toHaveAttribute('data-dragging', 'false');
  });
});

/**
 * The Dock's menu buttons can be drawn unavailable (ADR 0073), and a held
 * replacement is what draws them so: the Space, Map and Graph names and Open
 * Spaces each report `aria-disabled` and open nothing when pressed.
 */
describe('a held replacement draws the Dock menu buttons unavailable', () => {
  const menuButtons = (): HTMLElement[] => [
    within(dock()).getByRole('button', { name: /^Spaces\./ }),
    within(dock()).getByRole('button', { name: /^Space: / }),
    within(dock()).getByRole('button', { name: /^Map: / }),
    within(dock()).getByRole('button', { name: /^Active Graph: / }),
  ];

  /**
   * Click a control inside one act, which flushes the open state before it
   * returns, so the assertions after it need no wait. `finds each one open
   * straight after the same press when nothing is held` holds that.
   */
  const press = async (control: HTMLElement): Promise<void> => {
    await act(() => {
      fireEvent.click(control);
      return Promise.resolve();
    });
  };

  it('reports each one unavailable through aria-disabled', async () => {
    await renderDock(<Replacing />);

    await waitFor(() => {
      for (const control of menuButtons()) expect(unavailable(control)).toBe(true);
    });
  });

  it('teaches no C on a Create button it draws unavailable', async () => {
    await renderDock(<Replacing />);
    const create = within(dock()).getByRole('button', { name: 'Create Markdown Resource' });

    await waitFor(() => expect(unavailable(create)).toBe(true));
    expect(create).not.toHaveAttribute('aria-keyshortcuts');
    expect(create).toHaveAttribute('title', 'Create Markdown Resource');
  });

  it('opens no menu when one is pressed', async () => {
    await renderDock(<Replacing />);
    await waitFor(() => expect(unavailable(menuButtons()[0] ?? dock())).toBe(true));

    for (const control of menuButtons()) {
      await press(control);
      expect(screen.queryByRole('menu')).toBeNull();
      expect(control).toHaveAttribute('aria-expanded', 'false');
    }
  });

  it('finds each one open straight after the same press when nothing is held', async () => {
    await renderDock(<Default />);

    for (const control of menuButtons()) {
      await press(control);
      expect(control).toHaveAttribute('aria-expanded', 'true');
      fireEvent.keyDown(screen.getByRole('menu'), { key: 'Escape' });
      await waitFor(() => expect(screen.queryByRole('menu')).toBeNull());
    }
  });

  it('draws the same buttons available when nothing is held', async () => {
    await renderDock(<Default />);

    for (const control of menuButtons()) expect(unavailable(control)).toBe(false);
  });
});

/**
 * **A standing failure announces itself rather than waiting to be opened.**
 *
 * ADR 0082 binds the Dock to name which open Space is unwell, and adds the
 * clause that decides where: "a report you have to go and find is not a
 * report". The row inside the Open Spaces menu says *which* — that stays, and
 * it is the whole of the detail — but a mark only reachable by disclosing the
 * menu tells a reader who has no reason to open it nothing at all, so the
 * trigger carries the mark.
 */
describe('an unwell Space the reader is not in', () => {
  it('marks the Spaces trigger before anything is disclosed', async () => {
    await renderDock(<SaveFailedElsewhere />);

    expect(screen.queryByRole('menu')).toBeNull();
    const trigger = within(dock()).getByRole('button', { name: /^Spaces\./ });
    expect(trigger).toHaveAccessibleName(/needs attention/i);
    expect(trigger.querySelector('[data-unwell]')).not.toBeNull();
  });

  /** Nothing to say while every open Space is fine, which is most of the time. */
  it('leaves the trigger unmarked while every open Space is well', async () => {
    await renderDock(<Default />);

    const trigger = within(dock()).getByRole('button', { name: /^Spaces\./ });
    expect(trigger).not.toHaveAccessibleName(/needs attention/i);
    expect(trigger.querySelector('[data-unwell]')).toBeNull();
  });

  /**
   * **The shape where the Open Spaces menu is the only place to report**, and
   * the one the stories cannot stage: the catalogue's session is five Spaces
   * deep so the Open Spaces menu is drawn whatever the persistence says.
   *
   * Two Spaces open and the reader in the child. The bar names the Opener, and
   * the Opener control draws a name and never a state. The Open Spaces menu is
   * drawn here too, not withheld as redundant: without it an Opener whose
   * commit failed would be reported nowhere, so its trigger reports it.
   *
   * Assembled here rather than added to the stable sheet: it is the same
   * production `CommandDock` over the same fixture, with the one input the
   * session shape decides — the open set and the Opener — replaced. A story
   * export owes a parity claim and two suites (ADR 0052), and what is under
   * test is a derivation, not a treatment.
   */
  it('reports the unwell Opener when it is the only other open Space', async () => {
    await renderDock(<TwoSpacesWithAnUnwellOpener />);

    const trigger = within(dock()).getByRole('button', { name: /^Spaces\./ });
    expect(trigger).toHaveAccessibleName(/needs attention/i);
    expect(trigger.querySelector('[data-unwell]')).not.toBeNull();

    // And the disclosure still names *which* Space, which is the other half of
    // what ADR 0082 binds.
    fireEvent.click(trigger);
    expect(screen.getByRole('menuitemradio', { name: /Design system/ })).toHaveTextContent(
      /could not be saved|not saved|failed/i,
    );
  });
});

/**
 * The Opener's commit, waited for on the session itself.
 *
 * **Not testing-library's `waitFor`.** This runs inside `Application`'s startup
 * resolver, which `renderDock`'s `act` scope has already returned from — so a
 * `waitFor` here opens a nested act scope of its own, and the `setView` that
 * follows it lands under neither. React reports that as "An update to
 * Application inside a test was not wrapped in act(...)". A plain subscription
 * schedules nothing of its own, leaving the flush to the act-wrapped `waitFor`
 * in `renderDock`.
 *
 * The wait is for the state it wants rather than for "no longer pending":
 * `submit` publishes no `pending` at all when the session is coordinating or
 * paused, so "not pending" can be true before the commit has begun.
 */
const failedCommit = (session: OpenSpace['session']): Promise<void> =>
  new Promise((resolve) => {
    const failed = () => session.getState().persistence.kind === 'failed';
    const unsubscribe = session.subscribe(() => {
      if (failed()) {
        unsubscribe();
        resolve();
      }
    });
    if (failed()) {
      unsubscribe();
      resolve();
    }
  });

/** Two real open Spaces; the Opener's backend rejects its completed Edit. */
function TwoSpacesWithAnUnwellOpener() {
  return (
    <Application
      resolve={async () => {
        const control = new MemorySpaceBackendTestControl();
        const opener = {
          ...metaSnapshot,
          document: { ...metaSnapshot.document, title: 'Design system' },
        };
        const spaces = storySpaces(
          opener.id,
          [
            opener,
            commandDockSnapshot,
            platformSnapshot,
            designSystemSnapshot,
            traversalSnapshot,
            authoredSnapshot,
            deepDiveSnapshot,
          ],
          control,
        );
        const openedOpener = await spaces.open(opener.id);
        control.queueResult({ kind: 'retryable-failure', code: 'network' });
        const resource = opener.resources[0];
        if (resource === undefined) throw new Error('The Opener needs a Resource');
        const edit = openedOpener.app.authoring.complete(CANVAS, {
          kind: 'edited-resource',
          resourceId: resource.id,
          document: { ...resource.document, title: 'An edited Resource' },
        });
        // A refused Edit commits nothing, so the wait below would spend its
        // whole timeout and then report the persistence state rather than the
        // refusal that caused it. `openDockStory` checks the same outcome.
        if (edit.kind !== 'completed')
          throw new Error(`The Opener's Edit was ${edit.kind}, so no commit failed.`);
        await failedCommit(openedOpener.session);
        return storyOpening(spaces, await spaces.enter(commandDockSnapshot.id));
      }}
    />
  );
}

/**
 * **The last Map and the last Graph cannot be deleted, and the rule is not this file's.**
 *
 * There is no fixture flag to mistake for the floor: the catalogue mounts
 * production Authoring and the rule is wherever Authoring keeps it.
 *
 * Still written as a test rather than as a comment, because the next reader will
 * have the same doubt and a comment would only assert the answer.
 */
describe('the last Map and Graph', () => {
  /** Whichever the cluster is showing now, which each deletion changes. */
  const showing = (kind: 'Map' | 'Active Graph'): string => {
    const name = within(dock())
      .getByRole('button', { name: new RegExp(`^${kind}: `) })
      .getAttribute('aria-label');
    if (name === null) throw new Error(`The ${kind} cluster has no accessible name`);
    return name.slice(`${kind}: `.length);
  };

  const deleteItem = (kind: 'Map' | 'Active Graph'): HTMLElement => {
    if (screen.queryByRole('menu') !== null) fireEvent.keyDown(document.body, { key: 'Escape' });
    const title = showing(kind);
    fireEvent.click(within(dock()).getByRole('button', { name: `${kind}: ${title}` }));
    return screen.getByRole('menuitem', { name: `Delete ${title}` });
  };

  it('withhold Delete from a story, which cannot empty the Space', async () => {
    await renderDock(<Default />);

    for (const kind of ['Map', 'Active Graph'] as const) {
      // Down to one, however many the fixture starts with. The loop is bounded
      // by the collection rather than by a count this test would have to keep
      // in step with the fixture.
      for (let guard = 0; guard < 10; guard += 1) {
        const item = deleteItem(kind);
        if (unavailable(item)) break;
        const before = showing(kind);
        const from = kind === 'Map' ? 'this Space' : `“${showing('Map')}”`;
        fireEvent.click(item);
        confirmDeletion(`Delete “${before}” from ${from}?`);
        await waitFor(() => expect(showing(kind)).not.toBe(before));
      }
      expect(unavailable(deleteItem(kind))).toBe(true);
    }

    fireEvent.keyDown(document.body, { key: 'Escape' });
    // Still drawing: neither `loadSpaceSnapshot`'s refusal nor the fixture's own
    // guard was reached, which is what an emptied Space would have done.
    expect(within(dock()).getByRole('button', { name: /^Map: / })).toBeInTheDocument();
    const graph = within(dock()).getByRole('button', { name: /^Active Graph: / });
    expect(graph).toBeInTheDocument();
    // The dismissed menu hands the caret back to the name it opened from.
    await waitFor(() => expect(graph).toHaveFocus());
  }, 15_000);
});

/**
 * **A Graph row carries the Graph's legend mark, and the identity keeps the
 * glyph**. The rows of the Graph list draw the mark the canvas HUD's key
 * draws — a line in the Graph's colour ending in its head shape — so a Graph
 * looks the same in the list as beside its Edges; the cluster's own identity
 * and Colour… keep the coloured Graph glyph, where it says which kind of
 * entity the colour is.
 */
describe('the Graph list marks each row with its legend mark', () => {
  const graphIdentity = (): HTMLElement =>
    within(dock()).getByRole('button', { name: /^Active Graph: / });

  it('draws a mark per Graph row and no Graph glyph', async () => {
    await renderDock(<Default />);
    fireEvent.click(graphIdentity());

    const rows = within(screen.getByRole('menu')).getAllByRole('menuitemradio');
    expect(rows.length).toBeGreaterThan(1);
    const marks = rows.map((row) => {
      const mark = row.querySelector('[data-slot="graph-legend-mark"]');
      if (mark === null) throw new Error(`${row.textContent} draws no legend mark`);
      return {
        color: mark.querySelector('[data-slot="graph-legend-mark-line"]')?.getAttribute('stroke'),
        headShape: mark.getAttribute('data-head-shape'),
      };
    });
    // Each Graph in its own colour, and nothing drawn on an unchosen row but
    // the mark: the chosen row's radio indicator is the list's, not the Graph's.
    expect(new Set(marks.map(({ color }) => color)).size).toBe(rows.length);
    for (const row of rows.filter((each) => each.getAttribute('aria-checked') !== 'true'))
      expect(row.querySelectorAll('svg:not([data-slot="graph-legend-mark"] svg)')).toHaveLength(0);
  });

  /**
   * The fixture's Long stores no head shape, Mid `dot` and Short `diamond`:
   * each row reads its Graph's own from the Space, and the one with none
   * draws the default.
   */
  it('ends each row’s mark in that Graph’s head shape, `arrow` where none is stored', async () => {
    await renderDock(<Default />);
    fireEvent.click(graphIdentity());

    const rows = within(screen.getByRole('menu')).getAllByRole('menuitemradio');
    expect(
      rows.map((row) => [
        row.textContent,
        row
          .querySelector('[data-slot="graph-legend-mark"] [data-slot="graph-head-shape"]')
          ?.getAttribute('data-head-shape'),
      ]),
    ).toEqual([
      ['Long', 'arrow'],
      ['Mid', 'dot'],
      ['Short', 'diamond'],
    ]);
  });

  it('keeps the coloured Graph glyph on the identity and on Colour…', async () => {
    await renderDock(<Default />);
    const identityGlyph = graphIdentity().querySelector('svg');
    const activePaint = identityGlyph?.style.stroke;
    expect(activePaint).toMatch(/^var\(--graph-paint-[0-9a-f]{6}, #[0-9a-f]{6}\)$/u);

    fireEvent.click(graphIdentity());
    const menu = screen.getByRole('menu');
    const chosen = within(menu)
      .getAllByRole('menuitemradio')
      .find((row) => row.getAttribute('aria-checked') === 'true');
    expect(
      graphPaint(
        chosen?.querySelector('[data-slot="graph-legend-mark-line"]')?.getAttribute('stroke') ?? '',
      ),
    ).toBe(activePaint);
    const colour = within(menu).getByRole('menuitem', { name: 'Colour…' });
    expect(colour.querySelector('svg')?.style.stroke).toBe(activePaint);
  });

  it('leaves the Map list unmarked', async () => {
    await renderDock(<Default />);
    fireEvent.click(within(dock()).getByRole('button', { name: /^Map: / }));

    for (const row of within(screen.getByRole('menu')).getAllByRole('menuitemradio'))
      expect(row.querySelector('[data-slot="graph-legend-mark"]')).toBeNull();
  });
});
