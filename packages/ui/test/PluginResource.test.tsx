import '@testing-library/jest-dom/vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { useEffect, useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { isMissingKindId, uuidSchema, type JsonValue, type ResourceShape } from '@project/core';
import { definePlugin, type Answer, type Outline } from '@project/resource-api/domain';
import { definePluginView, Title, type Assets, type Surface } from '@project/resource-api/view';
import {
  PluginAssetsProvider,
  PluginResource,
  PresentedPluginResource,
  type ResourceBorder,
  type PluginHostClaim,
  type PluginResourceProps,
} from '../src';
import { pluginEntry } from '../src/plugin-catalog';
import { PluginSurface } from '../src/PluginResource';
import { PresentedPluginSurface } from '../src/PresentedPluginResource';

const REF = `/assets/${'A'.repeat(43)}` as const;

/** The application's asset store as a surface reaches it, every part distinguishable. */
const APPLICATION_ASSETS: Assets = {
  url: (ref) => `blob:${ref}`,
  read: () => Promise.resolve({ refused: 'asset-absent' }),
  pick: () => Promise.resolve([]),
  store: () => Promise.resolve({ refused: 'asset-too-large' }),
};

/**
 * A plugin of the test's own, drawn through the same host: it keeps every
 * surface it is handed, takes a Claim when told to, and throws when its
 * content says so, so what the host offers and withdraws can be read.
 */
const probeContent = z.object({ fails: z.boolean() }).strict();
const probeMap = z.object({ n: z.number() }).strict();
const probePlugin = definePlugin({
  apiVersion: 1,
  kind: 'probe',
  name: 'Probe',
  listName: 'Probes',
  referenceName: null,
  content: probeContent,
  newContent: { fails: false },
  mapContent: { schema: probeMap, default: { n: 0 } },
});
type ProbeSurface = Surface<z.output<typeof probeContent>, z.output<typeof probeMap>>;
const surfaces: ProbeSurface[] = [];
let claimOnMount = false;
let probeMounts = 0;
function ProbeView({ surface }: { readonly surface: ProbeSurface }) {
  surfaces.push(surface);
  if (surface.content.value.fails) throw new Error('The probe was told to fail.');
  const claim = surface.claim;
  const [count, setCount] = useState(0);
  useEffect(() => {
    if (claimOnMount) claim?.();
  }, [claim]);
  useEffect(() => {
    probeMounts += 1;
  }, []);
  return (
    <div data-testid="probe">
      <Title />
      <button type="button" onClick={() => setCount(count + 1)}>
        Counted {count}
      </button>
    </div>
  );
}
const probeEntry = pluginEntry(
  probePlugin,
  definePluginView(probePlugin, { View: ProbeView, Glyph: () => null }),
);
const probeProps = (overrides: Partial<PluginResourceProps> = {}): PluginResourceProps => ({
  resourceId: 'probe',
  kind: 'ur',
  title: { title: 'Probe', readOnly: false, onReturnFocus: () => undefined },
  content: { fails: false },
  mapContent: { n: 1 },
  outline: 'rectangle',
  state: 'rest',
  graphColor: '#ffc53d',
  readOnly: false,
  operations: { kind: 'ur' },
  ...overrides,
});

const title = { title: 'Decide', readOnly: false, onReturnFocus: () => undefined };

const props = (
  resourceShape: ResourceShape,
  overrides: Partial<PluginResourceProps> = {},
): PluginResourceProps => ({
  resourceId: 'decide',
  kind: 'ur',
  title,
  content: {},
  mapContent: { shape: resourceShape },
  outline: resourceShape,
  state: 'rest',
  graphColor: '#ffc53d',
  readOnly: false,
  operations: { kind: 'ur' },
  ...overrides,
});

/** Why an answer refused, or undefined for one that did not. */
const reasonOf = (answer: Answer | undefined): string | undefined =>
  answer === undefined || answer === 'completed' || answer === 'unchanged'
    ? undefined
    : answer.refused;

const outline = (resource: HTMLElement) => resource.querySelector('.canvas-resource__outline');

describe('the Map host a plugin draws inside (ADR 0142)', () => {
  it.each([
    ['pill', 'rect'],
    ['ellipse', 'rect'],
    ['diamond', 'polygon'],
  ] as const)('draws the shadow, ring and border on a declared %s', (resourceShape, element) => {
    render(
      <PluginResource
        {...props(resourceShape)}
        state="selected"
        size={{ width: 480, height: 300 }}
      />,
    );
    const resource = screen.getByRole('article', { name: 'Decide' });
    expect(resource).toHaveAttribute('data-resource-shape', resourceShape);
    const drawn = outline(resource);
    const ring = drawn?.querySelector('.canvas-resource__outline-ring');
    const edge = drawn?.querySelector('.canvas-resource__outline-edge');
    expect(edge?.tagName).toBe(element);
    expect(ring?.tagName).toBe(element);
    const shadow = drawn?.querySelector('.canvas-resource__outline-shadow');
    expect(shadow?.tagName).toBe(element);
    // Beneath the ring and the edge, whose paint covers it.
    expect(shadow?.nextElementSibling).toBe(ring);
    expect(ring?.nextElementSibling).toBe(edge);
    expect(drawn?.getAttribute('viewBox')).toBe('0 0 480 300');
  });

  it('draws no outline for a rectangle, whose border is the rect', () => {
    render(<PluginResource {...props('rectangle')} />);
    const resource = screen.getByRole('article', { name: 'Decide' });
    expect(resource).toHaveAttribute('data-resource-shape', 'rectangle');
    expect(outline(resource)).toBeNull();
  });

  it("draws the plugin's view, with the Title the host owns", () => {
    render(
      <PluginResource {...props('diamond')} title={{ ...title, title: 'Decide\nwhich way' }} />,
    );
    const resource = screen.getByRole('article', { name: 'Decide' });
    expect(resource.querySelector('[data-outline="diamond"]')).not.toBeNull();
    expect(resource).toHaveTextContent(/Decide/u);
    expect(resource).toHaveTextContent(/which way/u);
  });

  it('offers the rename the Title carries, and writes it in place', () => {
    const begin = vi.fn();
    const { rerender } = render(
      <PluginResource {...props('pill')} title={{ ...title, onBeginTitleEdit: begin }} />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Edit Title Decide' }));
    expect(begin).toHaveBeenCalledTimes(1);
    rerender(
      <PluginResource
        {...props('pill')}
        state="editing"
        title={{ ...title, editor: { onComplete: () => null, onCancel: () => undefined } }}
      />,
    );
    const box = screen.getByRole('textbox', { name: 'Resource title' });
    fireEvent.change(box, { target: { value: 'Decide now' } });
    // A render of the host does not remount the Title, so the draft survives it.
    rerender(
      <PluginResource
        {...props('pill')}
        state="editing"
        graphColor="#00ff00"
        title={{ ...title, editor: { onComplete: () => null, onCancel: () => undefined } }}
      />,
    );
    expect(screen.getByRole('textbox', { name: 'Resource title' })).toBe(box);
  });

  it("draws the plugin's rail commands on the Resource's rail, and runs them", async () => {
    const commitMap = vi.fn((next: JsonValue): Promise<Answer> => {
      expect(next).toEqual({ shape: 'pill' });
      return Promise.resolve('completed');
    });
    render(
      <PluginResource
        {...props('ellipse')}
        state="selected"
        operations={{ kind: 'ur', commitMap }}
      />,
    );
    const face = screen.getByRole('button', { name: 'Shape: Ellipse' });
    expect(face.querySelector('svg[data-resource-shape="ellipse"]')).not.toBeNull();
    fireEvent.click(face);
    const items = await screen.findAllByRole('menuitemradio');
    expect(items.map((item) => item.textContent)).toEqual([
      'Rectangle',
      'Pill',
      'Ellipse',
      'Diamond',
    ]);
    fireEvent.click(screen.getByRole('menuitemradio', { name: 'Pill' }));
    expect(commitMap).toHaveBeenCalledTimes(1);
    // The closing menu hands the caret back to the face, whose tooltip settles.
    await waitFor(() => expect(face).toHaveFocus());
  });

  it('offers a plugin no commit on a read-only surface, so it draws no Shape choice', () => {
    render(
      <PluginResource
        {...props('ellipse')}
        readOnly
        state="selected"
        operations={{ kind: 'ur', commitMap: () => Promise.resolve('completed') }}
      />,
    );
    expect(screen.queryByRole('button', { name: /^Shape/u })).toBeNull();
  });

  it('answers a commit the plugin kept refused once the surface has gone', async () => {
    surfaces.length = 0;
    const commitMap = vi.fn(() => Promise.resolve<Answer>('completed'));
    const { unmount } = render(
      <PluginSurface
        {...probeProps({ operations: { kind: 'ur', commitMap } })}
        entry={probeEntry}
      />,
    );
    const kept = surfaces.at(-1)?.map.commit;
    expect(kept).toBeDefined();
    await expect(kept?.({ n: 2 })).resolves.toBe('completed');
    expect(commitMap).toHaveBeenLastCalledWith({ n: 2 });
    unmount();
    await expect(kept?.({ n: 3 })).resolves.toEqual({
      refused: 'This Resource is no longer drawn here.',
    });
    expect(commitMap).toHaveBeenCalledTimes(1);
  });

  it('refuses a committed value that is not JSON before the host sees it', async () => {
    surfaces.length = 0;
    const commitMap = vi.fn(() => Promise.resolve<Answer>('completed'));
    render(
      <PluginSurface
        {...probeProps({ operations: { kind: 'ur', commitMap } })}
        entry={probeEntry}
      />,
    );
    await expect(surfaces.at(-1)?.map.commit?.({ n: Number.NaN })).resolves.toEqual({
      refused: 'This change cannot be kept.',
    });
    expect(commitMap).not.toHaveBeenCalled();
  });

  it('hands the plugin one Embed and one Title for the surface’s lifetime', () => {
    surfaces.length = 0;
    const { rerender } = render(<PluginSurface {...probeProps()} entry={probeEntry} />);
    rerender(
      <PluginSurface
        {...probeProps({ state: 'selected', mapContent: { n: 9 } })}
        entry={probeEntry}
      />,
    );
    rerender(<PluginSurface {...probeProps({ graphColor: '#000000' })} entry={probeEntry} />);
    expect(surfaces.length).toBeGreaterThanOrEqual(3);
    expect(new Set(surfaces.map((surface) => surface.Embed)).size).toBe(1);
    expect(surfaces.map((surface) => surface.map.value)).toContainEqual({ n: 9 });
  });

  it('offers no commit and no Claim on a read-only surface', () => {
    surfaces.length = 0;
    render(
      <PluginSurface
        {...probeProps({
          readOnly: true,
          operations: {
            kind: 'ur',
            commitMap: () => Promise.resolve('completed'),
            claim: () => undefined,
          },
        })}
        entry={probeEntry}
      />,
    );
    const surface = surfaces.at(-1);
    expect(surface?.map.commit).toBeUndefined();
    expect(surface?.content.commit).toBeUndefined();
    expect(surface?.claim).toBeUndefined();
  });

  /** The store and picker the host offers with its commits, recording what reached them. */
  const offeredAssets = () => {
    const stored: Blob[] = [];
    const picked = [new File(['x'], 'x.txt')];
    return {
      stored,
      picked,
      operations: {
        kind: 'ur',
        commitStore: (bytes: Blob) => {
          stored.push(bytes);
          return Promise.resolve(REF);
        },
        pick: () => Promise.resolve(picked),
      } satisfies PluginResourceProps['operations'],
    };
  };

  it("draws assets from the application's store, and stores and picks through what the host offers", async () => {
    surfaces.length = 0;
    const { stored, picked, operations } = offeredAssets();
    render(
      <PluginAssetsProvider value={APPLICATION_ASSETS}>
        <PluginSurface {...probeProps({ operations })} entry={probeEntry} />
      </PluginAssetsProvider>,
    );
    const assets = surfaces.at(-1)?.assets;
    expect(assets?.url(REF)).toBe(`blob:${REF}`);
    await expect(assets?.read(REF)).resolves.toEqual({ refused: 'asset-absent' });
    await expect(assets?.store?.(new Blob(['a']))).resolves.toBe(REF);
    await expect(assets?.pick?.('*/*')).resolves.toEqual(picked);
    expect(stored).toHaveLength(1);
  });

  it('answers a kept store refused once the surface has gone', async () => {
    surfaces.length = 0;
    const { stored, operations } = offeredAssets();
    const { unmount } = render(
      <PluginSurface {...probeProps({ operations })} entry={probeEntry} />,
    );
    const store = surfaces.at(-1)?.assets.store;
    unmount();
    await expect(store?.(new Blob(['late']))).resolves.toHaveProperty('refused');
    expect(stored).toEqual([]);
  });

  it("hands exclusive work the host's own store", async () => {
    surfaces.length = 0;
    claimOnMount = true;
    const ownStored: Blob[] = [];
    const held: PluginHostClaim = {
      release: () => true,
      exclusively: (work) =>
        work({
          store: (bytes) => {
            ownStored.push(bytes);
            return Promise.resolve(REF);
          },
        }),
      unmount: () => undefined,
    };
    render(
      <PluginSurface
        {...probeProps({ operations: { kind: 'ur', claim: () => held } })}
        entry={probeEntry}
      />,
    );
    claimOnMount = false;
    const answer = await act(async () =>
      surfaces
        .at(-1)
        ?.claim?.()
        ?.exclusively((own) => own.store?.(new Blob(['own'])) ?? Promise.resolve(undefined)),
    );
    expect(answer).toBe(REF);
    expect(ownStored).toHaveLength(1);
  });

  it('draws the Title editor over a plugin that draws no Title while it is renamed', () => {
    const untitled = {
      ...pluginEntry(
        probePlugin,
        definePluginView(probePlugin, { View: () => null, Glyph: () => null }),
      ),
      drawsTitle: false,
    };
    const onComplete = vi.fn(() => null);
    const renaming = {
      title: 'Probe',
      readOnly: false,
      onReturnFocus: () => undefined,
      editor: { onComplete, onCancel: () => undefined },
    };
    const { rerender } = render(<PluginSurface {...probeProps()} entry={untitled} />);
    expect(screen.queryByRole('textbox', { name: 'Resource title' })).toBeNull();
    rerender(<PluginSurface {...probeProps({ title: renaming })} entry={untitled} />);
    expect(screen.getByRole('textbox', { name: 'Resource title' })).toBeInTheDocument();
    rerender(
      <PluginSurface {...probeProps({ title: renaming, readOnly: true })} entry={untitled} />,
    );
    expect(screen.queryByRole('textbox', { name: 'Resource title' })).toBeNull();
  });

  it('draws a plugin bare at rest only while it is unselected and in no Graph', () => {
    const bareEntry = { ...probeEntry, bareAtRest: true };
    const article = () => screen.getByRole('article');
    const { rerender } = render(<PluginSurface {...probeProps()} entry={bareEntry} />);
    expect(article()).toHaveAttribute('data-bare', 'true');
    rerender(<PluginSurface {...probeProps({ state: 'selected' })} entry={bareEntry} />);
    expect(article()).toHaveAttribute('data-bare', 'false');
    rerender(<PluginSurface {...probeProps({ borderColor: '#ffc53d' })} entry={bareEntry} />);
    expect(article()).toHaveAttribute('data-bare', 'false');
    rerender(<PluginSurface {...probeProps()} entry={probeEntry} />);
    expect(article()).toHaveAttribute('data-bare', 'false');
  });

  it.each([
    ['ordinary', probeEntry, undefined, true, 'solid'],
    ['Reference', { ...probeEntry, showsTarget: true }, undefined, true, 'dotted'],
    ['graphless Image', { ...probeEntry, bareAtRest: true }, undefined, false, 'solid'],
    ['Image in a Graph', { ...probeEntry, bareAtRest: true }, '#ffc53d', true, 'solid'],
  ] as const)(
    'uses the %s at rest to seed the first border edit',
    (_, entry, borderColor, shown, style) => {
      const onBorderChange = vi.fn();
      render(
        <PluginSurface
          {...probeProps({ state: 'selected', onBorderChange, borderColor })}
          entry={entry}
        />,
      );
      fireEvent.click(screen.getByRole('button', { name: /^Border of Resource .+/u }));
      const toggle = screen.getByRole('menuitemcheckbox', { name: 'Show border' });
      expect(toggle).toHaveAttribute('aria-checked', String(shown));
      expect(onBorderChange).not.toHaveBeenCalled();
      expect(screen.getByRole('menuitemradio', { name: 'Medium' })).toBeChecked();
      fireEvent.click(toggle);
      expect(onBorderChange).toHaveBeenCalledTimes(1);
      expect(onBorderChange).toHaveBeenCalledWith({
        shown: !shown,
        width: 'medium',
        style,
        opacity: 100,
      });
    },
  );

  it('applies an authored toggle immediately and keeps its settings on Escape', async () => {
    const initial: ResourceBorder = { shown: true, width: 'thick', style: 'dashed', opacity: 0 };
    function Resource() {
      const [border, setBorder] = useState(initial);
      return (
        <PluginResource
          {...props('rectangle', { state: 'selected', border, onBorderChange: setBorder })}
        />
      );
    }
    render(<Resource />);
    const button = screen.getByRole('button', { name: /^Border of Resource .+/u });
    fireEvent.click(button);
    const toggle = screen.getByRole('menuitemcheckbox', { name: 'Show border' });
    expect(toggle).toHaveAttribute('aria-checked', 'true');
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-checked', 'false');
    fireEvent.keyDown(screen.getByRole('menu'), { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('menu')).not.toBeInTheDocument());
    fireEvent.click(button);
    expect(screen.getByRole('menuitemcheckbox', { name: 'Show border' })).toHaveAttribute(
      'aria-checked',
      'false',
    );
    fireEvent.click(screen.getByRole('menuitemcheckbox', { name: 'Show border' }));
    expect(screen.getByRole('menuitemcheckbox', { name: 'Show border' })).toHaveAttribute(
      'aria-checked',
      'true',
    );
    const resource = screen.getByRole('article', { name: 'Decide' });
    expect(resource).toHaveAttribute('data-border-style', 'dashed');
    expect(resource.style.getPropertyValue('--canvas-resource-border-scale')).toBe('2');
    expect(resource.style.getPropertyValue('--canvas-resource-border-opacity')).toBe('0');
  });

  it.each(['rectangle', 'diamond'] as const)(
    'passes authored %s border paint to the drawing',
    (resourceShape) => {
      const border: ResourceBorder = { shown: true, width: 'thick', style: 'dotted', opacity: 50 };
      const { rerender } = render(<PluginResource {...props(resourceShape, { border })} />);
      const resource = screen.getByRole('article', { name: 'Decide' });
      const drawing = outline(resource);
      expect(resource).toHaveAttribute('data-border-style', 'dotted');
      expect(resource.style.getPropertyValue('--canvas-resource-border-scale')).toBe('2');
      expect(resource.style.getPropertyValue('--canvas-resource-border-opacity')).toBe('0.5');
      rerender(
        <PluginResource
          {...props(resourceShape, { border: { ...border, shown: false }, state: 'selected' })}
        />,
      );
      expect(screen.getByRole('article', { name: 'Decide' })).toBe(resource);
      expect(outline(resource)).toBe(drawing);
      expect(resource.style.getPropertyValue('--canvas-resource-border-scale')).toBe('2');
      expect(resource.style.getPropertyValue('--canvas-resource-border-opacity')).toBe('0');
      expect(resource.style.getPropertyValue('--canvas-resource-ring-gap')).toBe('0px');
    },
  );

  it('keeps a graphless Image face bare with an authored border on and selected', () => {
    const entry = { ...probeEntry, bareAtRest: true };
    const border: ResourceBorder = { shown: true, width: 'thin', style: 'solid', opacity: 100 };
    render(<PluginSurface {...probeProps({ state: 'selected', border })} entry={entry} />);
    const resource = screen.getByRole('article');
    expect(resource).toHaveAttribute('data-bare', 'true');
    expect(resource.style.getPropertyValue('--canvas-resource-border-opacity')).toBe('1');
  });

  it.each([{ readOnly: true }, { operations: { kind: 'ur', withdrawn: true } }] as const)(
    'withholds the Border command when authoring is unavailable',
    (overrides) => {
      render(
        <PluginSurface
          {...probeProps({ ...overrides, onBorderChange: vi.fn() })}
          entry={probeEntry}
        />,
      );
      expect(
        screen.queryByRole('button', { name: /^Border of Resource .+/u }),
      ).not.toBeInTheDocument();
    },
  );

  it('offers no store or pick where the host offers none, whatever the application supplies', () => {
    surfaces.length = 0;
    render(
      <PluginAssetsProvider value={APPLICATION_ASSETS}>
        <PluginSurface {...probeProps()} entry={probeEntry} />
      </PluginAssetsProvider>,
    );
    expect(surfaces.at(-1)?.assets.store).toBeUndefined();
    expect(surfaces.at(-1)?.assets.pick).toBeUndefined();
  });

  it('hands a read-only surface the assets to read, and nothing to store or pick', async () => {
    surfaces.length = 0;
    render(
      <PluginAssetsProvider value={APPLICATION_ASSETS}>
        <PluginSurface
          {...probeProps({ readOnly: true, operations: offeredAssets().operations })}
          entry={probeEntry}
        />
      </PluginAssetsProvider>,
    );
    const assets = surfaces.at(-1)?.assets;
    await expect(assets?.read(REF)).resolves.toEqual({ refused: 'asset-absent' });
    expect(assets?.store).toBeUndefined();
    expect(assets?.pick).toBeUndefined();
  });

  it('releases every Claim taken through it when it unmounts, and grants none after', () => {
    surfaces.length = 0;
    claimOnMount = true;
    const unmountClaim = vi.fn();
    const held: PluginHostClaim = {
      release: () => undefined,
      exclusively: () => Promise.resolve('busy'),
      unmount: unmountClaim,
    };
    const claim = vi.fn(() => held);
    const { unmount } = render(
      <PluginSurface {...probeProps({ operations: { kind: 'ur', claim } })} entry={probeEntry} />,
    );
    claimOnMount = false;
    expect(claim).toHaveBeenCalledTimes(1);
    expect(unmountClaim).not.toHaveBeenCalled();
    const kept = surfaces.at(-1)?.claim;
    unmount();
    expect(unmountClaim).toHaveBeenCalledTimes(1);
    expect(kept?.()).toBeUndefined();
    expect(claim).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['a modal or presenting withdraws authoring', { withdrawn: true }],
    ['the Resource becomes read-only', { readOnly: true }],
  ] as const)(
    'keeps a plugin drawn and its Claim held while %s, and offers its commits again after',
    (_, withdrawal) => {
      surfaces.length = 0;
      probeMounts = 0;
      claimOnMount = true;
      const release = vi.fn();
      const unmountClaim = vi.fn();
      const held: PluginHostClaim = {
        release,
        exclusively: () => Promise.resolve('busy'),
        unmount: unmountClaim,
      };
      const authoring = {
        kind: 'ur',
        claim: () => held,
        commitContent: () => Promise.resolve('completed' as const),
      } satisfies PluginResourceProps['operations'];
      const { rerender } = render(
        <PluginSurface {...probeProps({ operations: authoring })} entry={probeEntry} />,
      );
      claimOnMount = false;
      expect(surfaces.at(-1)?.content.commit).toBeDefined();
      rerender(
        <PluginSurface
          {...probeProps({
            readOnly: 'readOnly' in withdrawal,
            operations: { ...authoring, withdrawn: 'withdrawn' in withdrawal },
          })}
          entry={probeEntry}
        />,
      );
      expect(surfaces.at(-1)?.content.commit).toBeUndefined();
      rerender(<PluginSurface {...probeProps({ operations: authoring })} entry={probeEntry} />);
      expect(surfaces.at(-1)?.content.commit).toBeDefined();
      // One mount throughout, and the Claim neither released nor dropped.
      expect(probeMounts).toBe(1);
      expect(release).not.toHaveBeenCalled();
      expect(unmountClaim).not.toHaveBeenCalled();
    },
  );

  it.each([{ readOnly: false }, { readOnly: true }])(
    'tells a plugin a source edit is open inside it where readOnly is $readOnly',
    ({ readOnly }) => {
      surfaces.length = 0;
      const operations = { kind: 'ur', sourceEditInside: true } as const;
      render(<PluginSurface {...probeProps({ readOnly, operations })} entry={probeEntry} />);
      expect(surfaces.at(-1)?.sourceEditInside).toBe(true);
    },
  );

  it('tells the host once that it is gone, however many Claims it took and released', () => {
    surfaces.length = 0;
    const unmountClaim = vi.fn();
    const claim = vi.fn((): PluginHostClaim => ({
      release: () => undefined,
      exclusively: () => Promise.resolve('busy'),
      unmount: unmountClaim,
    }));
    const { unmount } = render(
      <PluginSurface {...probeProps({ operations: { kind: 'ur', claim } })} entry={probeEntry} />,
    );
    const take = surfaces.at(-1)?.claim;
    act(() => {
      for (let taken = 0; taken < 3; taken += 1) take?.()?.release();
    });
    expect(claim).toHaveBeenCalledTimes(3);
    unmount();
    expect(unmountClaim).toHaveBeenCalledTimes(1);
  });

  it('hands the host a release the plugin asks for during its exclusive work, which needs no retry', async () => {
    surfaces.length = 0;
    const release = vi.fn();
    let finish: () => void = () => undefined;
    const held: PluginHostClaim = {
      release,
      exclusively: (work) => work({}),
      unmount: () => undefined,
    };
    const toolbarHeld: boolean[] = [];
    render(
      <PluginSurface
        {...probeProps({ operations: { kind: 'ur', claim: () => held } })}
        renderToolbar={(toolbar, isHeld) => {
          toolbarHeld.push(isHeld);
          return toolbar;
        }}
        entry={probeEntry}
      />,
    );
    let own: ReturnType<NonNullable<ProbeSurface['claim']>> | undefined;
    act(() => {
      own = surfaces.at(-1)?.claim?.();
    });
    expect(toolbarHeld.at(-1)).toBe(true);
    const work = own?.exclusively(
      () =>
        new Promise<void>((resolve) => {
          finish = resolve;
        }),
    );
    // Asked once, mid-work: the host completes it when the work ends
    // (`packages/app/test/plugin-host.test.ts`), so the plugin asks no more.
    act(() => {
      own?.release();
    });
    // The plugin holds nothing from its ask, so the rail no longer carries the
    // edit's ends.
    expect(toolbarHeld.at(-1)).toBe(false);
    finish();
    await work;
    expect(release).toHaveBeenCalledTimes(1);
  });

  it('loses only its own Resource when its plugin throws', () => {
    const onFailure = vi.fn();
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    render(
      <div>
        <PluginSurface
          {...probeProps({ content: { fails: true }, title: { ...title, title: 'Decide' } })}
          entry={probeEntry}
          onFailure={onFailure}
        />
        <PluginResource
          {...props('pill')}
          resourceId="other"
          title={{ ...title, title: 'Other' }}
        />
      </div>,
    );
    error.mockRestore();
    expect(screen.getByRole('article', { name: 'Decide' })).toContainElement(
      screen.getByTestId('resource-failure'),
    );
    expect(screen.getByRole('article', { name: 'Other' })).toHaveTextContent('Other');
    expect(onFailure).toHaveBeenCalledTimes(1);
  });

  it.each([
    [
      'throws',
      (): never => {
        throw new Error('The outline was told to fail.');
      },
    ],
    // A plugin outside this repository's type checker can answer any string.
    ['answers no outline', (): Outline => z.custom<Outline>(() => true).parse('hexagon')],
  ] as const)('loses only its own Resource when its plugin’s outline %s', (_, failing) => {
    const onFailure = vi.fn();
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const outlined = definePlugin({ ...probePlugin, outline: failing });
    const entry = pluginEntry(
      outlined,
      definePluginView(outlined, { View: ProbeView, Glyph: () => null }),
    );
    render(
      <PluginSurface
        {...probeProps({ title: { ...title, title: 'Decide' } })}
        entry={entry}
        onFailure={onFailure}
      />,
    );
    error.mockRestore();
    expect(screen.getByRole('article', { name: 'Decide' })).toContainElement(
      screen.getByTestId('resource-failure'),
    );
    expect(screen.queryByTestId('probe')).toBeNull();
    expect(onFailure).toHaveBeenCalledTimes(1);
  });

  it('draws a glyph that throws as nothing, and what it is drawn in survives', () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const { Glyph } = pluginEntry(
      probePlugin,
      definePluginView(probePlugin, {
        View: ProbeView,
        Glyph: () => {
          throw new Error('The glyph was told to fail.');
        },
      }),
    );
    render(
      <p data-testid="rail">
        <Glyph size={16} />
        Rail
      </p>,
    );
    error.mockRestore();
    expect(screen.getByTestId('rail')).toHaveTextContent('Rail');
  });

  it('reports a throw to the reporter the surface was offered', () => {
    const onFailure = vi.fn();
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    render(
      <PluginSurface
        {...probeProps({ content: { fails: true }, operations: { kind: 'ur', onFailure } })}
        entry={probeEntry}
      />,
    );
    error.mockRestore();
    expect(onFailure).toHaveBeenCalledTimes(1);
  });

  it('draws the plugin again once the Space is replaced or its Map content changes', () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const { rerender } = render(
      <PluginSurface
        {...probeProps({ content: { fails: true }, operations: { kind: 'ur', epoch: 1 } })}
        entry={probeEntry}
      />,
    );
    expect(screen.getByTestId('resource-failure')).toBeInTheDocument();
    // The same content, as drawn: still failed.
    rerender(
      <PluginSurface
        {...probeProps({ content: { fails: false }, operations: { kind: 'ur', epoch: 1 } })}
        entry={probeEntry}
      />,
    );
    expect(screen.getByTestId('resource-failure')).toBeInTheDocument();
    rerender(
      <PluginSurface
        {...probeProps({ content: { fails: false }, operations: { kind: 'ur', epoch: 2 } })}
        entry={probeEntry}
      />,
    );
    expect(screen.getByTestId('probe')).toBeInTheDocument();
    rerender(
      <PluginSurface
        {...probeProps({ content: { fails: true }, operations: { kind: 'ur', epoch: 2 } })}
        entry={probeEntry}
      />,
    );
    rerender(
      <PluginSurface
        {...probeProps({
          content: { fails: false },
          mapContent: { n: 2 },
          operations: { kind: 'ur', epoch: 2 },
        })}
        entry={probeEntry}
      />,
    );
    error.mockRestore();
    expect(screen.getByTestId('probe')).toBeInTheDocument();
  });

  it('keeps a drawing plugin mounted when its Map content changes, so what it holds survives an Open', () => {
    probeMounts = 0;
    const { rerender } = render(<PluginSurface {...probeProps()} entry={probeEntry} />);
    rerender(<PluginSurface {...probeProps({ mapContent: { n: 2 } })} entry={probeEntry} />);
    expect(screen.getByTestId('probe')).toBeInTheDocument();
    expect(probeMounts).toBe(1);
  });

  it('keeps a drawing plugin and its state mounted when its Actions are withdrawn and offered again', () => {
    probeMounts = 0;
    const actions = [[{ id: 'delete', label: 'Delete', onSelect: () => 'done' as const }]];
    const { rerender } = render(
      <PluginSurface {...probeProps({ entityActions: actions })} entry={probeEntry} />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Counted 0' }));
    rerender(<PluginSurface {...probeProps({ entityActions: [] })} entry={probeEntry} />);
    expect(screen.getByRole('button', { name: 'Counted 1' })).toBeInTheDocument();
    rerender(<PluginSurface {...probeProps({ entityActions: actions })} entry={probeEntry} />);
    expect(screen.getByRole('button', { name: 'Counted 1' })).toBeInTheDocument();
    expect(probeMounts).toBe(1);
  });

  it('offers no authoring while exclusive work runs elsewhere, its own Title and Actions included', () => {
    render(
      <PluginResource
        {...props('pill')}
        state="selected"
        title={{ ...title, onBeginTitleEdit: () => undefined }}
        entityActions={[[{ id: 'delete', label: 'Delete', onSelect: () => 'done' as const }]]}
        operations={{ kind: 'ur', withdrawn: true, commitMap: () => Promise.resolve('completed') }}
      />,
    );
    expect(screen.queryByRole('button', { name: 'Edit Title Decide' })).toBeNull();
    expect(screen.queryByRole('button', { name: /^Shape/u })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Actions for Resource Decide' })).toBeNull();
  });

  it('gives the plugin the whole rect to drag in while this drawing holds a Claim, and not another, leaving the wheel the canvas’s', () => {
    const { rerender } = render(<PluginResource {...props('pill')} />);
    const layer = () =>
      screen.getByRole('article', { name: 'Decide' }).querySelector('.canvas-resource__plugin');
    expect(layer()).not.toHaveClass('nodrag');
    rerender(
      <PluginResource
        {...props('pill')}
        operations={{ kind: 'ur', claimHolder: () => 'another-drawing' }}
      />,
    );
    expect(layer()).not.toHaveClass('nodrag');
    rerender(
      <PluginResource
        {...props('pill')}
        operations={{ kind: 'ur', claimHolder: () => 'this-drawing' }}
      />,
    );
    expect(layer()).toHaveClass('nodrag', 'nopan');
    // The canvas still zooms over a claimed Resource (ADR 0064): no `nowheel`.
    expect(layer()).not.toHaveClass('nowheel');
  });

  it('keeps a drawn plugin, its state and its Claim through a change of its Map content', () => {
    surfaces.length = 0;
    claimOnMount = true;
    const unmountClaim = vi.fn();
    const claim = vi.fn((): PluginHostClaim => ({
      release: () => undefined,
      exclusively: () => Promise.resolve('busy'),
      unmount: unmountClaim,
    }));
    const operations = { kind: 'ur' as const, claim };
    const { rerender } = render(
      <PluginSurface {...probeProps({ operations })} entry={probeEntry} />,
    );
    claimOnMount = false;
    fireEvent.click(screen.getByRole('button', { name: 'Counted 0' }));
    rerender(
      <PluginSurface {...probeProps({ operations, mapContent: { n: 2 } })} entry={probeEntry} />,
    );
    expect(screen.getByRole('button', { name: 'Counted 1' })).toBeInTheDocument();
    expect(claim).toHaveBeenCalledTimes(1);
    expect(unmountClaim).not.toHaveBeenCalled();
  });

  it('offers no commit to a drawing while another drawing of its Resource holds a Claim', async () => {
    surfaces.length = 0;
    let holder: symbol | undefined;
    const commitMap = vi.fn(() => Promise.resolve<Answer>('completed'));
    const operations = {
      kind: 'ur' as const,
      commitMap,
      claim: (drawing: symbol): PluginHostClaim | undefined => {
        if (holder !== undefined && holder !== drawing) return undefined;
        holder = drawing;
        return {
          release: () => undefined,
          exclusively: () => Promise.resolve('busy'),
          unmount: () => {
            holder = undefined;
          },
        };
      },
      claimHolder: (drawing: symbol) =>
        holder === undefined ? 'none' : holder === drawing ? 'this-drawing' : 'another-drawing',
    } as const;
    const second = render(
      <PluginSurface
        {...probeProps({ operations, title: { ...title, title: 'Second' } })}
        entry={probeEntry}
      />,
    );
    const kept = surfaces.at(-1)?.map.commit;
    expect(kept).toBeDefined();
    claimOnMount = true;
    render(
      <PluginSurface
        {...probeProps({ operations, title: { ...title, title: 'First' } })}
        entry={probeEntry}
      />,
    );
    claimOnMount = false;
    expect(holder).toBeDefined();
    const claimant = surfaces.at(-1);

    // A commit the second drawing kept from before the Claim answers refused.
    expect(reasonOf(await kept?.({ n: 5 }))).toMatch(/\S/u);
    expect(commitMap).not.toHaveBeenCalled();
    // Drawn again, it is offered none, and no Claim.
    second.rerender(
      <PluginSurface
        {...probeProps({ operations, title: { ...title, title: 'Second' } })}
        entry={probeEntry}
      />,
    );
    expect(surfaces.at(-1)?.map.commit).toBeUndefined();
    expect(surfaces.at(-1)?.claim).toBeUndefined();
    // The claimant's commits stay.
    await expect(claimant?.map.commit?.({ n: 6 })).resolves.toBe('completed');
    expect(commitMap).toHaveBeenCalledTimes(1);
    // Unmounting the second drawing leaves the claimant's Claim held.
    second.unmount();
    expect(holder).toBeDefined();
  });
});

describe('the Stage host a plugin draws inside (ADR 0142)', () => {
  it('hands the plugin one Title for the drawing’s lifetime, which a rename does not remount', () => {
    const { rerender } = render(
      <PresentedPluginResource resourceId="decide" kind="ur" title="Decide" content={{}} />,
    );
    const drawn = screen.getByRole('heading', { name: 'Decide' });
    rerender(
      <PresentedPluginResource resourceId="decide" kind="ur" title="Decided" content={{}} />,
    );
    expect(screen.getByRole('heading', { name: 'Decided' })).toBe(drawn);
  });

  it('gives the plugin the value withoutMap gives, and no commit', () => {
    render(
      <PresentedPluginResource
        resourceId="decide"
        kind="ur"
        title={'Decide\nwhich way'}
        content={{}}
      />,
    );
    const presented = screen.getByTestId('resource-content');
    expect(presented).toHaveAttribute('data-content-kind', 'ur');
    expect(presented.querySelector('[data-outline="rectangle"]')).not.toBeNull();
    expect(screen.getByRole('heading', { name: 'Decide' })).toBeVisible();
    expect(screen.queryByRole('button', { name: /^Shape/u })).toBeNull();
  });

  it('hands the plugin the assets to read, and nothing to store or pick', async () => {
    // The Stage gives the value its kind's `withoutMap` gives, so this probe
    // takes any Map content.
    const stageProbe = definePlugin({
      ...probePlugin,
      mapContent: { schema: z.object({}).passthrough(), default: {} },
    });
    const stageProbeEntry = pluginEntry(
      stageProbe,
      definePluginView(stageProbe, {
        View: ({ surface }) => {
          stageSurfaces.push(surface);
          return null;
        },
        Glyph: () => null,
      }),
    );
    const stageSurfaces: Surface<z.output<typeof probeContent>, object>[] = [];
    render(
      <PluginAssetsProvider value={APPLICATION_ASSETS}>
        <PresentedPluginSurface
          resourceId="probe"
          kind="ur"
          title="Probe"
          content={{ fails: false }}
          entry={stageProbeEntry}
        />
      </PluginAssetsProvider>,
    );
    const assets = stageSurfaces.at(-1)?.assets;
    expect(assets?.url(`/assets/${'A'.repeat(43)}`)).toBe(`blob:/assets/${'A'.repeat(43)}`);
    await expect(assets?.read(REF)).resolves.toEqual({ refused: 'asset-absent' });
    expect(assets?.store).toBeUndefined();
    expect(assets?.pick).toBeUndefined();
  });

  it('draws a short note in place of a plugin that throws', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    await act(async () => {
      render(<PresentedPluginResource resourceId="x" kind="ur" title="X" content="not Ur's" />);
      await Promise.resolve();
    });
    error.mockRestore();
    expect(screen.getByTestId('resource-failure')).toHaveTextContent(
      'This Resource could not be drawn.',
    );
  });

  it('draws the next Resource afresh after one that threw, and after a replacement', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const onFailure = vi.fn();
    let rendered: ReturnType<typeof render> | undefined;
    await act(async () => {
      rendered = render(
        <PresentedPluginResource
          resourceId="x"
          kind="ur"
          title="X"
          content="not Ur's"
          onFailure={onFailure}
        />,
      );
      await Promise.resolve();
    });
    expect(onFailure).toHaveBeenCalledTimes(1);
    const rerender = (ui: Parameters<ReturnType<typeof render>['rerender']>[0]) =>
      rendered?.rerender(ui);
    rerender(<PresentedPluginResource resourceId="y" kind="ur" title="Y" content={{}} />);
    expect(screen.queryByTestId('resource-failure')).toBeNull();
    expect(screen.getByRole('heading', { name: 'Y' })).toBeVisible();
    rerender(<PresentedPluginResource resourceId="y" kind="ur" title="Y" content="not Ur's" />);
    rerender(
      <PresentedPluginResource
        resourceId="y"
        kind="ur"
        title="Y"
        content={{}}
        replacementEpoch={1}
      />,
    );
    error.mockRestore();
    expect(screen.queryByTestId('resource-failure')).toBeNull();
  });
});

/**
 * A Resource whose kind names no plugin in this build is drawn by the default
 * plugin through the same hosts as any other (ADR 0142): its Title, that its
 * kind is not available, in a rectangle the canvas strokes.
 */
describe('a Resource whose plugin is missing', () => {
  const MISSING = 'vnd.example.diagram';
  if (!isMissingKindId(MISSING)) throw new Error('A plugin in this build draws the kind');
  const TARGET = uuidSchema.parse('00000000-0000-4000-8000-0000000000d1');

  it('is drawn on the Map by the default plugin, given its stored kind', () => {
    render(
      <PluginResource
        {...props('rectangle', {
          resourceId: 'chart',
          kind: MISSING,
          title: { ...title, title: 'Flow' },
          content: { source: REF, options: { direction: 'TD' } },
          mapContent: { zoom: 2 },
          operations: { kind: MISSING },
        })}
        state="selected"
        size={{ width: 320, height: 200 }}
      />,
    );
    const resource = screen.getByRole('article', { name: 'Flow' });
    expect(resource).toHaveAttribute('data-resource-shape', 'rectangle');
    expect(resource.querySelector(`[data-missing-kind="${MISSING}"]`)).not.toBeNull();
    expect(screen.getByText(/is not available in this build/u)).toHaveTextContent(MISSING);
  });

  it('is drawn on the Stage by the default plugin', () => {
    render(
      <PresentedPluginResource
        resourceId="chart"
        kind={MISSING}
        title="Flow"
        content={{ source: REF }}
      />,
    );
    expect(screen.getByText(/is not available in this build/u)).toHaveTextContent(MISSING);
  });

  it('is drawn by the default plugin where a Reference embeds it as its Target', () => {
    render(
      <PresentedPluginResource
        resourceId="reference"
        kind="reference"
        title="Flow, again"
        content={{ target: TARGET }}
        embeddable={[{ id: TARGET, title: 'Flow', kind: MISSING, content: { source: REF } }]}
      />,
    );
    expect(screen.getByText(/is not available in this build/u)).toHaveTextContent(MISSING);
  });
});
