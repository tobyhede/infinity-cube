import '@testing-library/jest-dom/vitest';
import { type ReactNode } from 'react';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import {
  SpaceResourceSelectors,
  ResourceRailActions,
  type SpaceResourceSelectorsProps,
} from '../src';

/**
 * Base UI's menu positions itself by measuring, and jsdom ships no pointer
 * capture. Both are reached before a Space Resource's selector can open at all.
 * The clusters are toolbar groups; production mounts them inside ResourceRailActions.
 */
beforeAll(() => {
  HTMLElement.prototype.hasPointerCapture = () => false;
  HTMLElement.prototype.setPointerCapture = () => undefined;
  HTMLElement.prototype.releasePointerCapture = () => undefined;
});

/**
 * A menu item's own label, past a Map/Graph list item's checked-radio
 * indicator.
 *
 * `DropdownMenuRadioItem`'s checked indicator is an un-hidden `span` wrapping
 * Base UI's own `aria-hidden` checkmark `span`, mounted only on the chosen
 * item — so a selector that allowed any nested `span` would read the
 * checkmark's empty label on that one item and nothing on the rest. Excluding
 * `aria-hidden` at both levels makes the whole indicator invisible to this
 * selector, checked or not, and falls back to the item's own `textContent`
 * where neither level matches (`MapMenuActions` and `GraphMenuActions`
 * draw their icon as a bare child with no wrapping `span` at all).
 */
const menuItemLabels = (menu: HTMLElement): readonly string[] =>
  Array.from(menu.querySelectorAll('[role="menuitemradio"], [role="menuitem"]')).map((item) =>
    (
      item.querySelector(':scope > span:not([aria-hidden]) > span:not([aria-hidden])')
        ?.textContent ?? item.textContent
    ).trim(),
  );

const mount = (props: SpaceResourceSelectorsProps, extra?: ReactNode) =>
  render(
    <>
      <ResourceRailActions aria-label="Resource rail">
        <SpaceResourceSelectors {...props} />
      </ResourceRailActions>
      {extra}
    </>,
  );

const clusters = (
  over: Partial<SpaceResourceSelectorsProps> = {},
): SpaceResourceSelectorsProps => ({
  maps: [
    { id: 'l1', title: 'Collection 1' },
    { id: 'l2', title: 'Collection 2' },
  ],
  graphs: [{ id: 'g1', title: 'Long', color: '#1f77b4', headShape: 'arrow' }],
  mapId: 'l1',
  graphId: 'g1',
  onMapChange: vi.fn(),
  onGraphChange: vi.fn(),
  onReport: vi.fn(),
  ...over,
});

describe('SpaceResourceSelectors', () => {
  it('keeps focus on the destination when a context rename completes on blur', async () => {
    const onRename = vi.fn(() => null);
    mount(
      clusters({
        mapCommands: {
          onRename,
          onCreate: () => Promise.resolve(false),
          onDelete: () => undefined,
          onCopyLink: () => Promise.resolve(null),
        },
      }),
      <button>Destination</button>,
    );
    fireEvent.click(screen.getByTestId('space-resource-map'));
    await act(async () => {
      fireEvent.click(screen.getByRole('menuitem', { name: 'Rename' }));
      await Promise.resolve();
    });
    const editor = screen.getByRole('textbox', { name: 'Map name' });
    expect(editor).toHaveFocus();
    fireEvent.change(editor, { target: { value: 'New title' } });
    const destination = screen.getByRole('button', { name: 'Destination' });
    act(() => destination.focus());
    expect(onRename).toHaveBeenCalledWith('New title');
    expect(screen.queryByRole('textbox', { name: 'Map name' })).not.toBeInTheDocument();
    expect(destination).toHaveFocus();
  });

  it('offers both selectors seeded with the Resource’s own selections', () => {
    mount(clusters());

    expect(screen.getByRole('button', { name: 'Map: Collection 1' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Graph: Long' })).toBeEnabled();
    expect(screen.getByTestId('space-resource-map')).toHaveTextContent('Collection 1');
    expect(screen.getByTestId('space-resource-graph')).toHaveTextContent('Long');
  });

  it('explains why another Map and Delete are unavailable while Rename remains available', () => {
    const mapReason = 'Finish editing first';
    const onDelete = vi.fn();
    const onMapChange = vi.fn();
    mount(
      clusters({
        mapReason,
        onMapChange,
        mapCommands: {
          onRename: () => null,
          onCreate: () => Promise.resolve(false),
          onDelete,
          onCopyLink: () => Promise.resolve(null),
        },
      }),
    );
    fireEvent.click(screen.getByTestId('space-resource-map'));
    const other = screen.getByRole('menuitemradio', { name: 'Collection 2' });
    expect(other).toHaveAccessibleDescription(mapReason);
    const deletion = screen.getByRole('menuitem', { name: /Delete Collection 1/ });
    expect(deletion).toHaveTextContent(mapReason);
    for (const item of [other, deletion]) {
      expect(item).toHaveAttribute('aria-disabled', 'true');
      fireEvent.click(item);
    }
    expect(onMapChange).not.toHaveBeenCalled();
    expect(onDelete).not.toHaveBeenCalled();
    expect(screen.getByRole('menuitem', { name: 'Rename' })).not.toHaveAttribute(
      'aria-disabled',
      'true',
    );
  });

  it('publishes a chosen Map without selecting it itself', () => {
    const onMapChange = vi.fn();
    mount(clusters({ onMapChange }));

    fireEvent.click(screen.getByTestId('space-resource-map'));
    fireEvent.click(screen.getByRole('menuitemradio', { name: 'Collection 2' }));

    expect(onMapChange).toHaveBeenCalledWith('l2');
    expect(screen.getByTestId('space-resource-map')).toHaveTextContent('Collection 1');
  });

  it('releases busy when creating a Map rejects', async () => {
    let rejectCreate: () => void = () => undefined;
    mount(
      clusters({
        mapCommands: {
          onRename: () => null,
          onCreate: () =>
            new Promise<boolean>((_, reject) => {
              rejectCreate = () => {
                reject(new Error('persist failed'));
              };
            }),
          onDelete: () => undefined,
          onCopyLink: () => Promise.resolve(null),
        },
      }),
    );
    fireEvent.click(screen.getByTestId('space-resource-map'));
    fireEvent.click(screen.getByRole('menuitem', { name: 'New Map' }));
    expect(screen.getByRole('button', { name: 'Map: Collection 1' })).toHaveAttribute(
      'aria-disabled',
      'true',
    );
    await act(async () => {
      rejectCreate();
      await Promise.resolve();
    });
    expect(screen.getByRole('button', { name: 'Map: Collection 1' })).toBeEnabled();
  });

  /**
   * Delete asks rather than runs: the press hands the application the Map
   * trigger as the caret's fallback, and the rail does not wait on a deletion
   * the question has not yet been answered for.
   */
  it('asks the application to delete a Map, offering its trigger as the caret fallback', () => {
    const onDelete = vi.fn<(focusFallback: () => HTMLElement | null) => void>();
    mount(
      clusters({
        mapCommands: {
          onRename: () => null,
          onCreate: () => Promise.resolve(false),
          onDelete,
          onCopyLink: () => Promise.resolve(null),
        },
      }),
    );
    fireEvent.click(screen.getByTestId('space-resource-map'));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Delete Collection 1' }));
    expect(onDelete).toHaveBeenCalledTimes(1);
    expect(onDelete.mock.calls[0]?.[0]()).toBe(screen.getByTestId('space-resource-map'));
    expect(screen.getByTestId('space-resource-map')).toBeEnabled();
  });

  /**
   * A Map command is one field, its press or `null`, so the row is drawn
   * unavailable from the same answer that would invoke it.
   */
  it('draws each Map command the application withholds as unavailable', () => {
    mount(
      clusters({
        mapCommands: {
          onRename: null,
          onCreate: null,
          onDelete: null,
          onCopyLink: () => Promise.resolve(null),
        },
      }),
    );
    fireEvent.click(screen.getByTestId('space-resource-map'));

    for (const name of ['New Map', 'Rename', 'Delete Collection 1']) {
      expect(screen.getByRole('menuitem', { name })).toHaveAttribute('aria-disabled', 'true');
    }
    expect(screen.getByRole('menuitem', { name: 'Copy link to Map' })).not.toHaveAttribute(
      'aria-disabled',
    );
  });

  /**
   * A Map or Graph creation's refusal is the containing canvas's notice, so
   * the rail reports no sentence of its own for either; each creation
   * answers only whether the caret went on.
   */
  it('reports no sentence of its own for a Map or a Graph creation', async () => {
    const onReport = vi.fn();
    mount(
      clusters({
        onReport,
        mapCommands: {
          onRename: () => null,
          onCreate: () => Promise.resolve(false),
          onDelete: () => undefined,
          onCopyLink: () => Promise.resolve(null),
        },
        graphCommands: {
          onRename: () => null,
          onCreate: () => Promise.resolve(false),
          onDelete: () => undefined,
          onCopyLink: () => Promise.resolve(null),
          color: '#1f77b4',
          colors: [{ color: '#1f77b4', label: 'Blue' }],
          onRecolor: () => null,
          headShape: 'arrow',
          onChangeHeadShape: () => null,
        },
      }),
    );
    fireEvent.click(screen.getByTestId('space-resource-map'));
    await act(async () => {
      fireEvent.click(screen.getByRole('menuitem', { name: 'New Map' }));
      await Promise.resolve();
    });
    await waitFor(() => expect(screen.getByTestId('space-resource-graph')).toBeEnabled());
    expect(onReport).toHaveBeenLastCalledWith(null);

    fireEvent.click(screen.getByTestId('space-resource-graph'));
    await act(async () => {
      fireEvent.click(screen.getByRole('menuitem', { name: 'New Graph' }));
      await Promise.resolve();
    });
    await waitFor(() => expect(screen.getByTestId('space-resource-graph')).toBeEnabled());
    expect(onReport).toHaveBeenLastCalledWith(null);
    expect(onReport).not.toHaveBeenCalledWith(expect.any(String));
  });

  /**
   * A Graph deletion's refusal is the containing canvas's notice too, and a
   * Graph Delete the application withholds is drawn unavailable from the same
   * field that would press it.
   */
  it('reports no sentence of its own for a Graph deletion, and draws a withheld one unavailable', async () => {
    const onReport = vi.fn();
    const graphCommands = {
      onRename: () => null,
      onCreate: () => Promise.resolve(false),
      onDelete: () => undefined,
      onCopyLink: () => Promise.resolve(null),
      color: '#1f77b4',
      colors: [{ color: '#1f77b4', label: 'Blue' }],
      onRecolor: () => null,
      headShape: 'arrow' as const,
      onChangeHeadShape: () => null,
    };
    const { unmount } = mount(clusters({ onReport, graphCommands }));
    fireEvent.click(screen.getByTestId('space-resource-graph'));
    await act(async () => {
      fireEvent.click(screen.getByRole('menuitem', { name: 'Delete Long' }));
      await Promise.resolve();
    });
    await waitFor(() => expect(screen.getByTestId('space-resource-graph')).toBeEnabled());
    expect(onReport).not.toHaveBeenCalledWith(expect.any(String));
    unmount();

    mount(clusters({ graphCommands: { ...graphCommands, onDelete: null } }));
    fireEvent.click(screen.getByTestId('space-resource-graph'));
    expect(screen.getByRole('menuitem', { name: 'Delete Long' })).toHaveAttribute(
      'aria-disabled',
      'true',
    );
  });

  it('draws a selection the target no longer holds as unavailable', () => {
    mount(clusters({ mapId: null, graphs: [], graphId: null }));

    const mapSelector = screen.getByTestId('space-resource-map');
    expect(mapSelector).toBeEnabled();
    expect(mapSelector).toHaveTextContent('No Map');
    const graph = screen.getByTestId('space-resource-graph');
    expect(graph).toHaveAttribute('aria-disabled', 'true');
    expect(graph).toHaveTextContent('No Graph');
  });

  /**
   * This Resource's Map and Graph menus match the Dock's own grouping
   * grammar: the direct
   * children of the popup alternate group/separator, one separator between
   * each group, and the items inside read in the documented order.
   */
  const topLevelRoles = (menu: HTMLElement): readonly (string | null)[] =>
    Array.from(menu.children).map((child) => child.getAttribute('role'));

  it('groups the Map menu into New Map, Rename with Copy link, then Delete', () => {
    mount(
      clusters({
        mapCommands: {
          onRename: () => null,
          onCreate: () => Promise.resolve(false),
          onDelete: () => undefined,
          onCopyLink: () => Promise.resolve(null),
        },
      }),
    );
    fireEvent.click(screen.getByTestId('space-resource-map'));
    const menu = screen.getByRole('menu');

    expect(topLevelRoles(menu)).toEqual([
      'group',
      'separator',
      'group',
      'separator',
      'group',
      'separator',
      'group',
    ]);
    expect(menuItemLabels(menu)).toEqual([
      'Collection 1',
      'Collection 2',
      'New Map',
      'Rename',
      'Copy link to Map',
      'Delete Collection 1',
    ]);
    expect(screen.queryByText(/Copy permanent link/)).not.toBeInTheDocument();
  });

  it('groups the Graph menu into New Graph, Colour… and Shape… with Rename and Copy link, then Delete', () => {
    mount(
      clusters({
        graphCommands: {
          onRename: () => null,
          onCreate: () => Promise.resolve(false),
          onDelete: () => undefined,
          onCopyLink: () => Promise.resolve(null),
          color: '#1f77b4',
          colors: [{ color: '#1f77b4', label: 'Blue' }],
          onRecolor: () => null,
          headShape: 'arrow',
          onChangeHeadShape: () => null,
        },
      }),
    );
    fireEvent.click(screen.getByTestId('space-resource-graph'));
    const menu = screen.getByRole('menu');

    expect(topLevelRoles(menu)).toEqual([
      'group',
      'separator',
      'group',
      'separator',
      'group',
      'separator',
      'group',
    ]);
    expect(menuItemLabels(menu)).toEqual([
      'Long',
      'New Graph',
      'Colour…',
      'Shape…',
      'Rename',
      'Copy link to Graph',
      'Delete Long',
    ]);
    expect(screen.queryByText(/Copy permanent link/)).not.toBeInTheDocument();
  });

  /**
   * Shape… hands the choice to the application, which holds any refusal, as
   * Colour… does, and the menu closes behind the choice.
   */
  it('changes the Graph head shape from Shape…, closing the menu', async () => {
    const onChangeHeadShape = vi.fn();
    mount(
      clusters({
        graphCommands: {
          onRename: () => null,
          onCreate: () => Promise.resolve(false),
          onDelete: () => undefined,
          onCopyLink: () => Promise.resolve(null),
          color: '#1f77b4',
          colors: [{ color: '#1f77b4', label: 'Blue' }],
          onRecolor: () => null,
          headShape: 'dot',
          onChangeHeadShape,
        },
      }),
    );
    fireEvent.click(screen.getByTestId('space-resource-graph'));
    const trigger = screen.getByRole('menuitem', { name: 'Shape…' });
    expect(trigger.querySelector('[data-head-shape]')).toHaveAttribute('data-head-shape', 'dot');
    fireEvent.click(trigger);
    const grid = await screen.findByRole('group', { name: 'Graph head shape' });
    expect(within(grid).getByRole('menuitemradio', { name: 'Dot' })).toHaveAttribute(
      'aria-checked',
      'true',
    );

    fireEvent.click(within(grid).getByRole('menuitemradio', { name: 'Diamond' }));

    expect(onChangeHeadShape).toHaveBeenCalledWith('diamond');
    await waitFor(() => expect(screen.queryByRole('menu')).not.toBeInTheDocument());
  });

  /**
   * A Graph row says how its Edges are drawn with the same mark the canvas
   * HUD's key draws — a line in the Graph's colour ending in its head shape —
   * and no Graph glyph: the list is already a list of Graphs, so a glyph on
   * every row said nothing the caption does not.
   */
  it('marks each Graph row with its colour and head shape and no glyph', () => {
    mount(
      clusters({
        graphs: [
          { id: 'g1', title: 'Long', color: '#1f77b4', headShape: 'arrow' },
          { id: 'g2', title: 'Short', color: '#ff7f0e', headShape: 'vee' },
        ],
      }),
    );
    fireEvent.click(screen.getByTestId('space-resource-graph'));
    const rows = screen.getAllByRole('menuitemradio');

    expect(rows).toHaveLength(2);
    const marks = rows.map((row) => row.querySelector('[data-slot="graph-legend-mark"]'));
    expect(marks[0]?.querySelector('[data-slot="graph-legend-mark-line"]')).toHaveAttribute(
      'stroke',
      '#1f77b4',
    );
    expect(marks[0]).toHaveAttribute('data-head-shape', 'arrow');
    expect(marks[1]?.querySelector('[data-slot="graph-legend-mark-line"]')).toHaveAttribute(
      'stroke',
      '#ff7f0e',
    );
    expect(marks[1]).toHaveAttribute('data-head-shape', 'vee');
    // The unchosen row draws nothing but its mark; the chosen one adds only
    // the radio indicator the menu marks the chosen member with.
    expect(rows[1]?.querySelectorAll('svg:not([data-slot="graph-legend-mark"] svg)')).toHaveLength(
      0,
    );
  });

  it('leaves the Map rows unmarked', () => {
    mount(clusters());
    fireEvent.click(screen.getByTestId('space-resource-map'));

    for (const row of screen.getAllByRole('menuitemradio'))
      expect(row.querySelector('[data-slot="graph-legend-mark"]')).toBeNull();
  });
});
