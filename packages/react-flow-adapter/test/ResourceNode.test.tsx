import { authorsContent, embedsMap, type Resource } from '@project/core';
import '@testing-library/jest-dom/vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import type * as ReactFlowReact from '@xyflow/react';
import { Position, type NodeProps } from '@xyflow/react';
import type { HTMLAttributes, ReactNode } from 'react';
import { vi } from 'vitest';
import { ResourceNode } from '../src/ResourceNode';
import { ConnectionEndEligibilityContext } from '../src/connection-end-eligibility';
import {
  bareKindData,
  type ResourceFlowNode,
  type ResourceNodeData,
  type ResourceTitleEditor,
} from '../src/projection';
import type { ResourceContent } from '@project/core';
import {
  createSourceEditorDrawerStore,
  graphPaint,
  SourceEditorDrawerProvider,
  type PluginOperations,
} from '@project/ui';
import { textAsset, WithTexts } from './markdown-texts';
import { uuid } from './uuid';
import { type PluginKind } from '@project/plugins/testing';

/**
 * React Flow is the system boundary here, so the mock stands in for it and the
 * assertions read what ResourceNode told it. `updateNodeInternals` is the whole of
 * React Flow's remeasure contract — it has no rendered consequence to observe —
 * and the real `useUpdateNodeInternals` reaches for a store this component is
 * deliberately rendered without. `ResourceNode` must not call it, and it is
 * stubbed so that a call is caught here rather than only in a browser.
 */
/** The live connection React Flow reports, so a test can put a drag in flight. */
interface MockConnectionState {
  inProgress: boolean;
  toNode?: { id: string };
}

const { updateNodeInternals, connection, proximity } = vi.hoisted(() => {
  const connection: MockConnectionState = {
    inProgress: false,
  };
  return {
    updateNodeInternals: vi.fn(),
    connection,
    proximity: { near: true },
  };
});

vi.mock('../src/connection-target-proximity', () => ({
  useConnectionTargetProximity: () => proximity.near,
}));

/** React Flow's `Handle` decides on its own whether a drag may start or end at
 *  it; the stand-in records the two answers it was given. */
type MockHandleProps = HTMLAttributes<HTMLButtonElement> & {
  isConnectable?: boolean;
  isConnectableStart?: boolean;
  isConnectableEnd?: boolean;
};

/** The floor and position `ResourceNode` hands React Flow's one bottom-right resize
 *  control. */
type MockResizeControlProps = {
  position?: string;
  minWidth?: number;
  minHeight?: number;
  className?: string;
  children?: ReactNode;
  onResizeStart?: (
    event: { sourceEvent: Event },
    start: { x: number; y: number; width: number; height: number },
  ) => void;
  shouldResize?: (
    event: { sourceEvent: Event },
    size: { width: number; height: number },
  ) => boolean | undefined;
};

/**
 * What the stood-in resize control reports: the rect a drag starts from, and
 * the size React Flow proposes on each move, which it has already clamped to
 * the control's floors.
 */
const resizeGesture = vi.hoisted(() => ({
  start: { x: 0, y: 0, width: 400, height: 300 },
  proposed: { width: 620, height: 440 },
}));

/** The ids of the Resources the stood-in flow store holds selected. */
const flow = vi.hoisted(() => {
  const selected: string[] = [];
  return { selected };
});

/** The props `ResourceNode` hands React Flow's `NodeToolbar`. */
type MockNodeToolbarProps = {
  isVisible?: boolean;
  position?: string;
  align?: string;
  children?: ReactNode;
  'data-resource-rail-for'?: string;
};

vi.mock('@xyflow/react', async (importOriginal) => {
  const actual = await importOriginal<typeof ReactFlowReact>();
  return {
    ...actual,
    useUpdateNodeInternals: () => updateNodeInternals,
    useViewport: () => ({ zoom: 1 }),
    useConnection: <T,>(selector: (state: MockConnectionState) => T): T => selector(connection),
    /** The flow store, read here only for how many Resources are selected. */
    useStore: <T,>(
      selector: (state: { nodes: readonly { id: string; selected: boolean }[] }) => T,
    ): T => selector({ nodes: flow.selected.map((id) => ({ id, selected: true })) }),
    /**
     * React Flow's own node toolbar, which portals into the flow's renderer and
     * so cannot render outside a provider. Stood in for with what it decides: its
     * children, drawn only while it is visible, carrying the props it forwards.
     */
    NodeToolbar: ({
      isVisible,
      position,
      align,
      children,
      'data-resource-rail-for': railFor,
    }: MockNodeToolbarProps) =>
      isVisible === true ? (
        <div
          className="react-flow__node-toolbar"
          data-position={position}
          data-align={align}
          data-resource-rail-for={railFor}
        >
          {children}
        </div>
      ) : null,
    /**
     * React Flow's own resize control, which reaches for the flow store and so
     * cannot render outside a provider. Stood in for like every other piece of
     * React Flow here, replicating the class list React Flow's own control
     * publishes for a given `position` — `controlPosition.split('-')` — so a
     * test can pin the same `.bottom.right` selector production code and
     * `editing.spec.ts` both key off, rather than asserting a fixture invention.
     */
    NodeResizeControl: ({
      position,
      minWidth,
      minHeight,
      className,
      children,
      onResizeStart,
      shouldResize,
    }: MockResizeControlProps) => (
      <div
        className={[
          'react-flow__resize-control',
          'nodrag',
          ...(position ?? '').split('-'),
          'handle',
          className ?? '',
        ]
          .filter((part) => part.length > 0)
          .join(' ')}
        data-testid="resize-control"
        data-min-width={String(minWidth)}
        data-min-height={String(minHeight)}
        // React Flow hands both callbacks d3-drag's event, whose `sourceEvent`
        // is the pointer event underneath.
        onMouseDown={(event) =>
          onResizeStart?.({ sourceEvent: event.nativeEvent }, resizeGesture.start)
        }
        onMouseMove={(event) =>
          shouldResize?.({ sourceEvent: event.nativeEvent }, resizeGesture.proposed)
        }
        onTouchStart={(event) =>
          onResizeStart?.({ sourceEvent: event.nativeEvent }, resizeGesture.start)
        }
        onTouchMove={(event) =>
          shouldResize?.({ sourceEvent: event.nativeEvent }, resizeGesture.proposed)
        }
      >
        {children}
      </div>
    ),
    Handle: ({
      className,
      style,
      'aria-label': ariaLabel,
      'aria-hidden': ariaHidden,
      isConnectable,
      isConnectableStart,
      isConnectableEnd,
    }: MockHandleProps) => (
      <button
        className={className}
        style={style}
        aria-label={ariaLabel}
        aria-hidden={ariaHidden}
        data-connectable={String(isConnectable)}
        data-connectable-start={String(isConnectableStart)}
        data-connectable-end={String(isConnectableEnd)}
      />
    ),
  };
});

beforeEach(() => {
  flow.selected = [];
  connection.inProgress = false;
  delete connection.toNode;
  proximity.near = true;
});

const graphId = uuid('00000000-0000-4000-8000-000000000010');
const resourceId = uuid('00000000-0000-4000-8000-000000000001');
const targetId = uuid('00000000-0000-4000-8000-0000000000f0');

/** A Reference Resource's Target: an Image Resource's picture. */
const pictureTarget = (url: string): Resource => ({
  id: targetId,
  title: 'Harbour',
  kind: 'image',
  content: { url },
});

/** A Reference Resource's Target: a Markdown Resource whose text is `source`. */
const textTarget = (source: string): Resource => ({
  id: targetId,
  title: 'The Target’s own Title',
  kind: 'markdown',
  content: { url: textAsset(source) },
});

/** A Reference plugin's Map content commit, which answers as a host would. */
const referenceMap = () => ({ commitMap: vi.fn(() => Promise.resolve('completed' as const)) });

interface Overrides {
  selected?: boolean;
  selectedForAuthoring?: boolean;
  dragging?: boolean;
  /** What React Flow answers for this node from `nodesConnectable`/`node.connectable`. */
  isConnectable?: boolean;
  title?: string;
  kind?: PluginKind;
  titleEditor?: ResourceTitleEditor;
  onBeginTitleEditing?: () => void;
  open?: boolean;
  /** The Markdown an Open Markdown or Reference Resource draws, stored as an asset. */
  source?: string;
  /** The picture an Open Image Resource draws. */
  url?: string;
  /**
   * The resolved content an Open Resource draws. Defaults to what
   * the projection resolves for the fixture's own kind: its `source`, its
   * `url`, a Space view, or a Target's Markdown for a Reference Resource.
   */
  content?: ResourceContent;
  /** What the host offers an Image Resource's plugin. */
  imageOperations?: Omit<PluginOperations, 'kind'>;
  /**
   * The Target a Reference Resource's plugin embeds, which makes the fixture a
   * Reference the Reference plugin draws, as the projection gives one whose
   * Target a plugin draws (ADR 0142). Absent, a Reference is drawn by the
   * application's frame, as one to a Space Resource is.
   */
  target?: Resource;
  /** What the host offers a Reference Resource's plugin. */
  referenceOperations?: Omit<PluginOperations, 'kind'>;
  resize?: ResourceNodeData['resize'];
  readOnly?: boolean;
  connectionAuthoringEnabled?: boolean;
  resourceShape?: ResourceNodeData['shape'];
}

/** What the projection resolves for a fixture Resource of `kind`. */
function ownContent(kind: PluginKind, source: string, url: string): ResourceContent {
  switch (kind) {
    case 'markdown':
    case 'mermaid':
      return { kind, content: { url: textAsset(source) }, via: 'self' };
    case 'image':
      return { kind: 'image', content: { url }, via: 'self' };
    case 'reference':
      // A Target with no text given is an Ur Resource, which draws nothing that
      // arrives later; one given text is a Markdown Resource's, read as an asset.
      return source === ''
        ? { kind: 'ur', content: {}, via: 'target' }
        : { kind: 'markdown', content: { url: textAsset(source) }, via: 'target' };
    case 'space':
      return {
        kind: 'space',
        content: {
          spaceId: uuid('00000000-0000-4000-8000-0000000000aa'),
          map: uuid('00000000-0000-4000-8000-0000000000ab'),
          graph: uuid('00000000-0000-4000-8000-0000000000ac'),
        },
        via: 'self',
      };
    case 'ur':
      return { kind: 'ur', content: {}, via: 'self' };
  }
}

function props({
  selected = false,
  selectedForAuthoring = false,
  dragging = false,
  isConnectable = true,
  title = 'A',
  kind = 'reference',
  titleEditor,
  onBeginTitleEditing,
  open,
  source = '',
  url = 'https://example.com/harbour.png',
  content,
  imageOperations,
  target,
  referenceOperations,
  resize,
  readOnly = false,
  connectionAuthoringEnabled,
  resourceShape = 'rectangle',
}: Overrides = {}): NodeProps<ResourceFlowNode> {
  const resolved = content ?? ownContent(kind, source, url);
  const data: ResourceFlowNode['data'] = {
    shape: resourceShape,
    // Every kind is drawn by its plugin, from its stored content and Map
    // content, as the projection gives them (ADR 0142).
    ownContent:
      kind === 'ur'
        ? {}
        : kind === 'image'
          ? { url }
          : kind === 'markdown'
            ? { url: textAsset(source) }
            : kind === 'reference'
              ? { target: target?.id ?? targetId }
              : resolved.kind === 'space'
                ? resolved.content
                : {},
    mapContent:
      kind === 'ur' ? { shape: resourceShape } : kind === 'image' ? {} : { open: open === true },
    embeddable: target === undefined ? [] : [target],
    resourceId,
    title,
    ...bareKindData(kind),
    authorsContent: authorsContent(resolved),
    embedsMap: embedsMap(resolved),
    selectedForAuthoring,
    activeGraphId: graphId,
    activeGraphColor: '#1f77b4',
    borderColor: null,
    receding: false,
    readOnly,
  };
  if (onBeginTitleEditing !== undefined) data.onBeginTitleEditing = onBeginTitleEditing;
  if (titleEditor !== undefined) data.titleEditor = titleEditor;
  if (imageOperations !== undefined && data.kind === 'image')
    data.kindOperations = { kind: 'image', ...imageOperations };
  if (referenceOperations !== undefined && data.kind === 'reference')
    data.kindOperations = { kind: 'reference', ...referenceOperations };
  if (resize !== undefined) data.resize = resize;
  if (connectionAuthoringEnabled !== undefined)
    data.connectionAuthoringEnabled = connectionAuthoringEnabled;

  return {
    id: resourceId,
    selected,
    draggable: true,
    selectable: true,
    deletable: true,
    dragging,
    zIndex: 0,
    isConnectable,
    positionAbsoluteX: 0,
    positionAbsoluteY: 0,
    type: 'resource',
    data,
  };
}

/**
 * `ResourceNode`'s focus-restoration operation reaches for the `.react-flow__node`
 * ancestor React Flow itself renders around whatever this component returns —
 * an ancestor this test has to supply, since `ResourceNode` never renders it. The
 * class is React Flow's own, not a fixture invention: `SpaceCanvas.tsx` reads
 * it back the same way to focus a created or renamed Resource (`editing.spec.ts`,
 * `resource-rail-actions.test.tsx`).
 */
function renderInNode(node: NodeProps<ResourceFlowNode>): void {
  render(
    <div className="react-flow__node" tabIndex={-1}>
      <ResourceNode {...node} />
    </div>,
  );
}

describe('ResourceNode canvas Resource state adapter', () => {
  it('translates React Flow selection and dragging into shared visual states', () => {
    const { rerender } = render(<ResourceNode {...props({ selected: true })} />);

    expect(screen.getByRole('article', { name: 'A' })).toHaveAttribute('data-state', 'selected');

    rerender(<ResourceNode {...props({ dragging: true })} />);
    expect(screen.getByRole('article', { name: 'A' })).toHaveAttribute('data-state', 'dragging');
  });

  /*
   * A Resource being moved has one gesture, and its hover chrome is no part of it.
   * The anchors and the resize control are `opacity: 0` at rest and revealed by
   * hover, Selection or focus — every one of which a drag satisfies, the pointer
   * being on the Resource it is carrying and React Flow having Selected it. So the
   * withdrawal is stated where the reveal is decided, and this is the fact the
   * stylesheet reads to decide it.
   */
  it('publishes whether it is being moved, which is what the chrome reveal reads', () => {
    const { rerender } = render(<ResourceNode {...props({})} />);
    expect(document.querySelector('.rf-resource-node__inner')).toHaveAttribute(
      'data-dragging',
      'false',
    );

    rerender(<ResourceNode {...props({ dragging: true, selected: true })} />);
    expect(document.querySelector('.rf-resource-node__inner')).toHaveAttribute(
      'data-dragging',
      'true',
    );
  });

  it('renders a Reference Resource through the shared kind treatment', () => {
    render(
      <ResourceNode
        {...props({
          kind: 'reference',
          title: 'A, again',
          selected: true,
          referenceOperations: referenceMap(),
        })}
      />,
    );

    expect(screen.getByRole('article', { name: 'A, again' })).toHaveAttribute(
      'data-kind',
      'reference',
    );
    expect(screen.getByRole('img', { name: 'Reference Resource' })).toBeVisible();
  });

  /**
   * Node data carries a kind's operations whole, and `ResourceNode` hands them to
   * `PluginResource` as they are: nothing here re-derives them from other fields.
   * The Map embedding's commands are the host's and drawn on the rail beside
   * the plugin's own Close (ADR 0142).
   */
  it("passes a Space Resource's kind operations through whole", () => {
    const commitMap = vi.fn(() => Promise.resolve<'completed'>('completed'));
    const node = props({ kind: 'space', title: 'Elsewhere', open: true, selected: true });
    render(
      <ResourceNode
        {...node}
        data={{
          ...node.data,
          kind: 'space',
          kindOperations: {
            kind: 'space',
            commitMap,
            mapRail: <button type="button">Map: Overview</button>,
          },
        }}
      />,
    );

    expect(screen.getByRole('button', { name: 'Map: Overview' })).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Close Resource Elsewhere' }));
    expect(commitMap).toHaveBeenCalledWith({ open: false });
  });

  it('draws an Ur Resource through its plugin host, its Shape choice committing Map content', () => {
    const commitMap = vi.fn(() => Promise.resolve<'completed'>('completed'));
    const node = props({ kind: 'ur', title: 'Gateway', selected: true });
    render(
      <ResourceNode
        {...node}
        data={{
          ...node.data,
          kind: 'ur',
          kindOperations: { kind: 'ur', commitMap },
          shape: 'diamond',
          ownContent: {},
          mapContent: { shape: 'diamond' },
        }}
      />,
    );

    const resource = screen.getByRole('article', { name: 'Gateway' });
    expect(resource).toHaveClass('canvas-resource--plugin');
    expect(resource).toHaveAttribute('data-resource-shape', 'diamond');
    expect(screen.getByRole('button', { name: 'Shape: Diamond' })).toBeVisible();
  });

  it('draws an Ur Resource read-only with no Shape choice', () => {
    const node = props({ kind: 'ur', title: 'Gateway', selected: true, readOnly: true });
    render(
      <ResourceNode
        {...node}
        data={{
          ...node.data,
          kind: 'ur',
          kindOperations: { kind: 'ur', commitMap: () => Promise.resolve('completed') },
          ownContent: {},
          mapContent: { shape: 'pill' },
          shape: 'pill',
        }}
      />,
    );

    expect(screen.getByRole('article', { name: 'Gateway' })).toHaveAttribute(
      'data-resource-shape',
      'pill',
    );
    expect(screen.queryByRole('button', { name: /^Shape/u })).toBeNull();
  });

  it('draws an Image Resource through its plugin: its picture, named by its Title, with no Open or Edit', () => {
    const url = 'https://example.com/harbour.png';
    render(
      <ResourceNode
        {...props({ kind: 'image', url, selected: true, referenceOperations: referenceMap() })}
      />,
    );

    expect(screen.getByRole('article', { name: 'A' })).toHaveAttribute('data-kind', 'image');
    expect(screen.getByRole('img', { name: 'A' })).toHaveAttribute('src', url);
    expect(screen.queryByRole('button', { name: 'Open Resource A' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Edit Resource A' })).toBeNull();
  });

  it('offers an Image Resource Replace on the rail where the host offers its content, Claim and picker', async () => {
    const url = 'https://example.com/harbour.png';
    const pressed: string[] = [];
    const pick = vi.fn(() => {
      pressed.push('pick');
      return Promise.resolve([]);
    });
    const held = {
      release: () => true,
      exclusively: vi.fn(),
      unmount: () => undefined,
    };
    const claim = vi.fn(() => {
      pressed.push('claim');
      return held;
    });
    render(
      <ResourceNode
        {...props({
          kind: 'image',
          url,
          selected: true,
          imageOperations: {
            commitContent: () => Promise.resolve('completed'),
            claim,
            pick,
          },
        })}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Replace image of Resource A' }));
    // The Claim is taken in the press, then the picker opens in it.
    expect(pressed).toEqual(['claim', 'pick']);
    // Nothing picked, the plugin releases its Claim, which the surface counts.
    await act(() => Promise.resolve());
  });

  it('opens no picker where the host refuses the Claim', () => {
    const pick = vi.fn(() => Promise.resolve([]));
    render(
      <ResourceNode
        {...props({
          kind: 'image',
          url: 'https://example.com/harbour.png',
          selected: true,
          imageOperations: {
            commitContent: () => Promise.resolve('completed'),
            claim: () => undefined,
            pick,
          },
        })}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Replace image of Resource A' }));
    expect(pick).not.toHaveBeenCalled();
  });

  it('draws a Space Resource through its plugin host, offering nothing with no commits', () => {
    render(<ResourceNode {...props({ kind: 'space', open: true })} />);

    const resource = screen.getByRole('article', { name: 'A' });
    expect(resource).toHaveAttribute('data-kind', 'space');
    expect(resource).toHaveClass('canvas-resource--plugin');
    expect(screen.queryByRole('button', { name: 'Close Resource A' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Edit Resource A' })).toBeNull();
  });
});

describe('ResourceNode draws what the display shows', () => {
  const FIGURE = 'https://example.com/harbour.png';

  it("draws an Open Reference Resource to an Image Resource as its Target's picture, named by the Reference, with no Replace", () => {
    render(
      <ResourceNode
        {...props({
          kind: 'reference',
          title: 'Harbour, again',
          open: true,
          selected: true,
          target: pictureTarget(FIGURE),
          referenceOperations: referenceMap(),
        })}
      />,
    );

    const picture = screen.getByRole('img', { name: 'Harbour, again' });
    expect(picture).toHaveAttribute('src', FIGURE);
    expect(screen.queryByRole('heading')).toBeNull();
    expect(screen.getByRole('button', { name: 'Close Resource Harbour, again' })).toBeVisible();
    expect(screen.queryByRole('button', { name: /^Replace image/u })).toBeNull();

    fireEvent.error(picture);
    expect(screen.getByTestId('image-failed')).toBeVisible();
    expect(screen.queryByRole('button', { name: /^Replace image/u })).toBeNull();
  });

  it('draws a deleted Target as a note on the Open Resource', () => {
    render(<ResourceNode {...props({ kind: 'reference', open: true })} />);

    expect(screen.getByTestId('embedding-note')).toHaveTextContent(
      'The Resource this shows was deleted.',
    );
  });

  it("draws an Ur Resource's Shape, which its plugin declares", () => {
    render(<ResourceNode {...props({ kind: 'ur', title: 'Gateway', resourceShape: 'diamond' })} />);
    const resource = screen.getByRole('article', { name: 'Gateway' });
    expect(resource).toHaveAttribute('data-resource-shape', 'diamond');
  });
});

/**
 * An Ur Resource is drawn by its plugin (ADR 0142): Open is not a rule the
 * application offers it, so it draws no Open, Close or Edit, and it resizes as
 * any Resource does.
 */
describe('ResourceNode Ur Resource', () => {
  const resize = {
    minWidth: 260,
    minHeight: 146,
    onResizeStart: () => undefined,
    onResizeEnd: () => undefined,
    onResize: () => undefined,
    onResizeCancel: () => undefined,
  };

  it('offers no Open or Edit, even when one is supplied, and the resize control', () => {
    render(
      <ResourceNode
        {...props({
          kind: 'ur',
          title: 'Gateway',
          selected: true,
          referenceOperations: referenceMap(),
          resize,
        })}
      />,
    );

    expect(screen.getByRole('article', { name: 'Gateway' })).toHaveAttribute('data-kind', 'ur');
    expect(screen.queryByRole('button', { name: 'Edit Resource Gateway' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Open Resource Gateway' })).toBeNull();
    expect(screen.getByTestId('resize-control')).toBeInTheDocument();
  });

  it('draws an Open Reference Resource to an Ur Resource as its Title alone, read-only', () => {
    render(
      <ResourceNode
        {...props({
          kind: 'reference',
          title: 'Gateway, again',
          open: true,
          selected: true,
          target: { id: targetId, title: 'Gateway', kind: 'ur', content: {} },
          referenceOperations: referenceMap(),
        })}
      />,
    );

    const resource = screen.getByRole('article', { name: 'Gateway, again' });
    expect(resource).toHaveAttribute('data-kind', 'reference');
    expect(resource.querySelector('.resource-embedded-plugin')).toHaveAttribute(
      'data-content-kind',
      'ur',
    );
    expect(screen.getByRole('heading', { name: 'Gateway, again' })).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Edit Resource Gateway, again' })).toBeNull();
  });
});

describe("ResourceNode floats a Resource's commands in React Flow's NodeToolbar", () => {
  const toolbar = () => screen.queryByRole('toolbar', { name: 'Resource A' });

  it('draws them above the top-right corner while the Resource is the one selected', () => {
    flow.selected = [resourceId];
    render(<ResourceNode {...props({ selected: true, referenceOperations: referenceMap() })} />);

    const floating = toolbar()?.closest('.react-flow__node-toolbar');
    expect(floating).toHaveAttribute('data-position', 'top');
    expect(floating).toHaveAttribute('data-align', 'end');
    expect(floating).toHaveAttribute('data-resource-rail-for', resourceId);
  });

  it('draws none on a Resource at rest', () => {
    render(<ResourceNode {...props({ referenceOperations: referenceMap() })} />);
    expect(toolbar()).toBeNull();
  });

  it('draws none while several Resources are selected', () => {
    flow.selected = [resourceId, 'other'];
    render(<ResourceNode {...props({ selected: true, referenceOperations: referenceMap() })} />);
    expect(toolbar()).toBeNull();
  });

  it('draws none for the authoring selection while React Flow holds another Resource selected', () => {
    flow.selected = ['other'];
    render(
      <ResourceNode
        {...props({ selectedForAuthoring: true, referenceOperations: referenceMap() })}
      />,
    );
    expect(toolbar()).toBeNull();
  });

  it('draws none while the Resource is dragged', () => {
    flow.selected = [resourceId];
    render(
      <ResourceNode
        {...props({ selected: true, dragging: true, referenceOperations: referenceMap() })}
      />,
    );
    expect(toolbar()).toBeNull();
  });

  it('restores the toolbar when the resize operation is withdrawn mid-gesture', () => {
    flow.selected = [resourceId];
    const resize = {
      minWidth: 260,
      minHeight: 146,
      onResizeStart: () => undefined,
      onResize: () => undefined,
      onResizeEnd: vi.fn(),
      onResizeCancel: () => undefined,
    };
    const selected = { selected: true, open: true, referenceOperations: referenceMap() };
    const { rerender } = render(<ResourceNode {...props({ ...selected, resize })} />);
    expect(toolbar()).not.toBeNull();

    fireEvent.mouseDown(screen.getByTestId('resize-control'));
    expect(toolbar()).toBeNull();

    rerender(<ResourceNode {...props(selected)} />);
    expect(toolbar()).not.toBeNull();

    rerender(<ResourceNode {...props({ ...selected, resize })} />);
    fireEvent.pointerUp(window);
    expect(resize.onResizeEnd).not.toHaveBeenCalled();
  });

  /**
   * An Open Markdown Resource its plugin can edit: it may commit and take a
   * Claim.
   */
  const editable = (selected: boolean): NodeProps<ResourceFlowNode> => {
    const node = props({ kind: 'markdown', open: true, source: 'Body', selected });
    return {
      ...node,
      data: {
        ...node.data,
        kind: 'markdown',
        kindOperations: {
          kind: 'markdown',
          commitContent: () => Promise.resolve('completed'),
          commitMap: () => Promise.resolve('completed'),
          commitStore: () => Promise.resolve(textAsset('Stored')),
          claim: () => ({
            release: () => true,
            exclusively: () => Promise.resolve('busy'),
            unmount: () => undefined,
          }),
        },
      },
    };
  };

  it('keeps the exits of a running edit, and returns focus to the Resource when it ends, although the Resource is no longer selected', async () => {
    const drawer = createSourceEditorDrawerStore();
    const WithDrawer = ({ children }: { readonly children?: ReactNode }) => (
      <WithTexts>
        <SourceEditorDrawerProvider store={drawer}>{children}</SourceEditorDrawerProvider>
      </WithTexts>
    );
    const inNode = (node: NodeProps<ResourceFlowNode>) => (
      <div className="react-flow__node" tabIndex={-1}>
        <ResourceNode {...node} />
      </div>
    );
    const { container, rerender } = render(inNode(editable(true)), { wrapper: WithDrawer });
    fireEvent.click(await screen.findByRole('button', { name: 'Edit Resource A' }));

    // The plugin holds a Claim, so its rail stays up while the edit runs.
    rerender(inNode(editable(false)));
    expect(toolbar()).not.toBeNull();
    // The edit is drawn in the Editor Drawer, whose tab ends it with the edit's Cancel.
    const [edit] = drawer.edits();
    if (edit === undefined) throw new Error('The edit was not handed to the Editor Drawer.');
    act(() => edit.editor.onCancel?.());

    expect(toolbar()).toBeNull();
    expect(container.querySelector('.react-flow__node')).toHaveFocus();
  });
});

describe('ResourceNode Open authoring', () => {
  /**
   * Open is the plugin's own Map content commit, not one field of the Resource:
   * renaming is the title's own gesture and `F2`.
   */
  it("opens the Resource through its plugin's Map content commit, without touching the title", () => {
    const operations = referenceMap();
    const onBeginTitleEditing = vi.fn();
    render(
      <ResourceNode
        {...props({
          selected: true,
          referenceOperations: operations,
          onBeginTitleEditing,
        })}
      />,
    );

    screen.getByRole('button', { name: 'Open Resource A' }).click();

    expect(operations.commitMap).toHaveBeenCalledOnce();
    expect(operations.commitMap).toHaveBeenCalledWith({ open: true });
    expect(onBeginTitleEditing).not.toHaveBeenCalled();
  });

  it('offers no affordance on a Resource with no Map content commit supplied', () => {
    render(<ResourceNode {...props({ selected: true })} />);

    expect(screen.queryByRole('button', { name: /^Open Resource/ })).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'A' })).toBeVisible();
  });
});

/**
 * Presence of the operation is the whole capability. `PluginResource` omits a
 * control it has no operation for, and the adapter must not manufacture one on
 * its behalf.
 */
describe('ResourceNode withholds a control the composition supplied no operation for', () => {
  it('leaves the title unrenameable when no title-editing operation is supplied', () => {
    render(<ResourceNode {...props({ selected: true })} />);
    const heading = screen.getByRole('heading', { name: 'A' });

    // The heading is the Title Lines; `data-editable` is the Title's own box,
    // which the activation control wraps when there is one (ADR 0083).
    expect(heading.closest('.canvas-resource__title')).toHaveAttribute('data-editable', 'false');
    fireEvent.click(heading);
    expect(screen.queryByRole('textbox', { name: 'Resource title' })).not.toBeInTheDocument();
  });
});

describe('ResourceNode title authoring', () => {
  it('withdraws an active title editor when the Resource becomes read-only', () => {
    const titleEditor = { onComplete: vi.fn(() => null), onCancel: vi.fn() };
    const { rerender } = render(<ResourceNode {...props({ titleEditor })} />);
    expect(screen.getByRole('textbox', { name: 'Resource title' })).toBeVisible();

    rerender(<ResourceNode {...props({ titleEditor, readOnly: true })} />);

    expect(screen.queryByRole('textbox', { name: 'Resource title' })).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'A' })).toBeVisible();
  });

  it('draws no shared Description slot on the drawn Resource', () => {
    render(<ResourceNode {...props()} />);

    expect(screen.queryByTestId('resource-description')).not.toBeInTheDocument();
  });

  it('begins inline title editing from the Title control', () => {
    const onBeginTitleEditing = vi.fn();
    const { rerender } = render(
      <ResourceNode {...props({ selected: true, onBeginTitleEditing })} />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Edit Title A' }));
    expect(onBeginTitleEditing).toHaveBeenCalledOnce();

    rerender(
      <ResourceNode
        {...props({
          selected: true,
          titleEditor: { onComplete: () => null, onCancel: () => undefined },
          onBeginTitleEditing,
        })}
      />,
    );
    expect(screen.getByRole('textbox', { name: 'Resource title' })).toHaveValue('A');
  });

  it('keeps an invalid title local, completes a valid one with Enter, and returns focus to the node', () => {
    const onCompleteTitleEditing = vi.fn((title: string) =>
      title.length === 0 ? 'A Resource title is required.' : null,
    );
    renderInNode(
      props({
        selected: true,
        titleEditor: { onComplete: onCompleteTitleEditing, onCancel: () => undefined },
      }),
    );
    const input = screen.getByRole('textbox', { name: 'Resource title' });

    fireEvent.change(input, { target: { value: '' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(screen.getByRole('alert')).toHaveTextContent('A Resource title is required.');
    expect(onCompleteTitleEditing).toHaveBeenLastCalledWith('');
    expect(document.querySelector('.react-flow__node')).not.toHaveFocus();

    fireEvent.change(input, { target: { value: 'Renamed A' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(onCompleteTitleEditing).toHaveBeenLastCalledWith('Renamed A');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(document.querySelector('.react-flow__node')).toHaveFocus();
  });

  it('completes on blur, cancels and returns focus to the node on Escape, without leaking editor events', () => {
    const onCompleteTitleEditing = vi.fn(() => null);
    const onCancelTitleEditing = vi.fn();
    const leakedClick = vi.fn();
    const leakedPointer = vi.fn();
    const leakedKey = vi.fn();
    render(
      <div className="react-flow__node" tabIndex={-1} onClick={leakedClick}>
        <div onPointerDown={leakedPointer} onKeyDown={leakedKey}>
          <ResourceNode
            {...props({
              selected: true,
              titleEditor: {
                onComplete: onCompleteTitleEditing,
                onCancel: onCancelTitleEditing,
              },
            })}
          />
        </div>
      </div>,
    );
    const input = screen.getByRole('textbox', { name: 'Resource title' });

    fireEvent.change(input, { target: { value: 'Blurred A' } });
    fireEvent.pointerDown(input);
    fireEvent.click(input);
    fireEvent.blur(input);
    expect(onCompleteTitleEditing).toHaveBeenCalledWith('Blurred A');
    // A blur is the author clicking elsewhere; taking focus back would be a steal.
    expect(document.querySelector('.react-flow__node')).not.toHaveFocus();

    fireEvent.keyDown(input, { key: 'Escape' });
    expect(onCancelTitleEditing).toHaveBeenCalledOnce();
    expect(document.querySelector('.react-flow__node')).toHaveFocus();
    expect(leakedClick).not.toHaveBeenCalled();
    expect(leakedPointer).not.toHaveBeenCalled();
    expect(leakedKey).not.toHaveBeenCalled();
  });
});

/**
 * `readOnly` is the suppression a dormant embedded Resource relies on, and no
 * per-control flag stands beside it. `ResourceNode`
 * forwards `data.readOnly` to `PluginResource`, which withholds Open/Close and
 * begin-title-edit regardless of whether the composition supplied the
 * operation — these cases supply it, so the assertion is genuinely about
 * `readOnly` and not about an absent operation.
 */
describe('ResourceNode readOnly suppresses controls despite a supplied operation', () => {
  it('withholds the Open control from a read-only Closed Resource', () => {
    render(
      <ResourceNode
        {...props({ selected: true, readOnly: true, referenceOperations: referenceMap() })}
      />,
    );

    expect(screen.queryByRole('button', { name: 'Open Resource A' })).not.toBeInTheDocument();
  });

  it('withholds the Close control from a read-only Open Resource', () => {
    render(
      <ResourceNode
        {...props({
          selected: true,
          readOnly: true,
          open: true,
          referenceOperations: referenceMap(),
        })}
      />,
    );

    expect(screen.queryByRole('button', { name: 'Close Resource A' })).not.toBeInTheDocument();
  });

  it('withholds the begin-title-edit affordance from a read-only Resource', () => {
    const onBeginTitleEditing = vi.fn();
    render(<ResourceNode {...props({ selected: true, readOnly: true, onBeginTitleEditing })} />);

    expect(screen.queryByRole('button', { name: 'Edit Title A' })).not.toBeInTheDocument();
  });
});

/** The four spatial handles of one role, read back as whether a drag may begin
 *  or end at each. */
const connectable = (label: 'Connect from' | 'Connect to', end: 'start' | 'end') =>
  screen
    .getAllByRole('button', { name: new RegExp(`^${label} `) })
    .map((handle) => handle.getAttribute(`data-connectable-${end}`) === 'true');

describe('ResourceNode graph authoring', () => {
  /*
   * A handle does two jobs and ADR 0087 separates them. As an **anchor** it is
   * where an Edge meets a Resource, and that is not optional: a Resource inside a
   * Space Resource's embedded Map draws Edges while it withholds every
   * authoring control, and React Flow renders no Edge at all for a Resource whose
   * handles it cannot resolve. As an **affordance** it is where an author
   * begins or ends drawing, and that is what read-only withholds.
   */
  it('keeps the four anchors of each role on a read-only Resource', () => {
    render(<ResourceNode {...props({ selected: true, readOnly: true })} />);

    expect(document.querySelectorAll('.rf-resource-node__authoring-handle--source')).toHaveLength(
      4,
    );
    expect(document.querySelectorAll('.rf-resource-node__authoring-handle--target')).toHaveLength(
      4,
    );
  });

  /*
   * The anchors are always in the DOM, so what withdraws the *affordance* from
   * an embedded or read-only Resource is the stylesheet, and this is what it reads.
   * The handles are `opacity: 0` at rest and revealed by hover, Selection or a
   * drag in flight; without this the reveal would fire on a Resource that cannot
   * be authored.
   */
  it('publishes whether its anchors are affordances, which is what the reveal reads', () => {
    const { rerender } = render(<ResourceNode {...props({ readOnly: true })} />);
    expect(document.querySelector('.rf-resource-node__inner')).toHaveAttribute(
      'data-connection-authoring',
      'false',
    );

    rerender(<ResourceNode {...props({ connectionAuthoringEnabled: false })} />);
    expect(document.querySelector('.rf-resource-node__inner')).toHaveAttribute(
      'data-connection-authoring',
      'false',
    );

    rerender(<ResourceNode {...props({})} />);
    expect(document.querySelector('.rf-resource-node__inner')).toHaveAttribute(
      'data-connection-authoring',
      'true',
    );
  });

  it('offers no affordance on a Resource the flow withholds connection from', () => {
    render(<ResourceNode {...props({ selected: true, isConnectable: false })} />);

    expect(document.querySelector('.rf-resource-node__inner')).toHaveAttribute(
      'data-connection-authoring',
      'false',
    );
    expect(screen.queryByRole('button', { name: /^Connect (from|to) / })).not.toBeInTheDocument();
    const anchors = [...document.querySelectorAll('.rf-resource-node__authoring-handle')];
    expect(anchors).toHaveLength(8);
    expect(anchors.every((anchor) => anchor.getAttribute('aria-hidden') === 'true')).toBe(true);
  });

  it('offers no drag affordance on a read-only Resource', () => {
    render(<ResourceNode {...props({ selected: true, readOnly: true })} />);

    expect(screen.queryByRole('button', { name: /^Connect from / })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Connect to / })).not.toBeInTheDocument();
    const anchors = [...document.querySelectorAll('.rf-resource-node__authoring-handle')];
    expect(anchors.every((anchor) => anchor.getAttribute('aria-hidden') === 'true')).toBe(true);
    expect(anchors.every((anchor) => anchor.getAttribute('data-connectable') === 'false')).toBe(
      true,
    );
  });

  it('shows four active-Graph-coloured spatial source handles on a selected Resource', () => {
    render(<ResourceNode {...props({ selected: true })} />);

    const handles = screen.getAllByRole('button', { name: /^Connect from / });
    expect(handles).toHaveLength(4);
    expect(handles.map((handle) => handle.getAttribute('aria-label'))).toEqual([
      `Connect from ${Position.Top}`,
      `Connect from ${Position.Right}`,
      `Connect from ${Position.Bottom}`,
      `Connect from ${Position.Left}`,
    ]);
    expect(handles.map((handle) => handle.style.background)).toEqual(
      Array.from({ length: 4 }, () => graphPaint('#1f77b4')),
    );
  });

  it('starts a drag from a source handle while no Edge is being drawn', () => {
    render(<ResourceNode {...props({ selected: true })} />);

    expect(connectable('Connect from', 'start')).toEqual([true, true, true, true]);
    expect(connectable('Connect to', 'end')).toEqual([false, false, false, false]);
  });

  it('ends a drag on a target handle while an Edge is being drawn', () => {
    connection.inProgress = true;

    render(<ResourceNode {...props({ selected: true })} />);

    expect(connectable('Connect to', 'end')).toEqual([true, true, true, true]);
    expect(connectable('Connect from', 'start')).toEqual([false, false, false, false]);
    expect(document.querySelector('.rf-resource-node__inner')).toHaveAttribute(
      'data-connection-seeking',
      'target',
    );
  });

  it('reveals seeking ends when React Flow has snapped to the Resource', () => {
    connection.inProgress = true;
    connection.toNode = { id: resourceId };
    proximity.near = false;

    render(<ResourceNode {...props({ selected: true })} />);

    expect(document.querySelector('.rf-resource-node__inner')).toHaveAttribute(
      'data-connection-seeking',
      'target',
    );
  });

  it('withholds the seeking reveal when the pointer is not near the Resource', () => {
    connection.inProgress = true;
    proximity.near = false;

    render(<ResourceNode {...props({ selected: true })} />);

    expect(document.querySelector('.rf-resource-node__inner')).toHaveAttribute(
      'data-connection-seeking',
      'none',
    );
    // Snap may still land once the pointer enters the magnet; eligibility alone
    // gates connectable-end, and with no provider every Resource stays eligible.
    expect(connectable('Connect to', 'end')).toEqual([true, true, true, true]);
  });

  it('withholds seeking ends when eligibility refuses the Resource', () => {
    connection.inProgress = true;

    render(
      <ConnectionEndEligibilityContext.Provider value={{ mayOffer: () => false }}>
        <ResourceNode {...props({ selected: true })} />
      </ConnectionEndEligibilityContext.Provider>,
    );

    expect(document.querySelector('.rf-resource-node__inner')).toHaveAttribute(
      'data-connection-seeking',
      'none',
    );
    expect(connectable('Connect to', 'end')).toEqual([false, false, false, false]);
  });

  /**
   * React Flow's connectability switch has to be forwarded, and this is the only
   * place that can.
   *
   * `nodesConnectable` on the flow, and `connectable` on a node, are resolved by
   * `NodeWrapper` into one answer that arrives here as `NodeProps.isConnectable`
   * — **advisory to the node**. React Flow enforces nothing on a handle it did
   * not render itself; its own `DefaultNode` passes the prop straight to both of
   * its `Handle`s, and a custom node that drops it silently keeps every handle
   * live while the flow believes they are off.
   *
   * The four authoring handles are the only ones that can begin a gesture — the
   * graph ports are `isConnectable={false}` outright, being invisible attachment
   * points for overview Edges — so they are what the switch has to reach, or
   * the flow-level flag governs nothing but whether the connection *line*
   * renders. CSS hiding the handles is presentation, not a withdrawal: a
   * withdrawal that depends on something being drawn over it leaves a hidden
   * control with a live gesture.
   */
  it.each([
    ['no drag in flight', false, 'source' as const, 'start' as const],
    ['a drag looking for a target', true, 'target' as const, 'end' as const],
  ])(
    'offers no connectable handle when the flow is not connectable, with %s',
    (_name, inProgress, role, end) => {
      connection.inProgress = inProgress;

      render(<ResourceNode {...props({ selected: true, isConnectable: false })} />);

      const handles = [
        ...document.querySelectorAll(`.rf-resource-node__authoring-handle--${role}`),
      ];
      expect(handles).toHaveLength(4);
      expect(handles.map((handle) => handle.getAttribute(`data-connectable-${end}`))).toEqual([
        'false',
        'false',
        'false',
        'false',
      ]);
      expect(handles.map((handle) => handle.getAttribute('data-connectable'))).toEqual([
        'false',
        'false',
        'false',
        'false',
      ]);
    },
  );
});

/*
 * `projection.ts` declares each laid-out Resource's handle geometry on the node, and
 * React Flow's `parseHandles` takes that in preference to measuring the DOM, so
 * `ResourceNode` leaves measuring to React Flow and never calls
 * `updateNodeInternals` itself. A call on mount or on Opening breaks the canvas in a
 * browser: `editing.spec.ts` "a second connection drawn in the same session
 * resolves its handles" and "opening a Resource displaces its neighbours once, and
 * dragging it never displaces them again", and the Ladle `edge-toolbar.spec.ts`
 * "hovering an Edge's line reveals its toolbar", fail with it in place. These
 * tests catch the call without a browser.
 *
 * Asserting the absence of that call is the only seam that can say so: its
 * effect is in React Flow's node lookup and nowhere in the rendered output, and
 * a test reaching into that lookup would pin @xyflow/system's private shape.
 */
describe('ResourceNode handle geometry', () => {
  beforeEach(() => {
    updateNodeInternals.mockClear();
  });

  it('leaves a freshly mounted Resource to React Flow, which measures it', () => {
    render(<ResourceNode {...props()} />);

    expect(updateNodeInternals).not.toHaveBeenCalled();
  });

  it('leaves the declared geometry alone when Opening the Resource moves its anchors', () => {
    const { rerender } = render(<ResourceNode {...props()} />);

    // An Open Resource occupies a larger rect, so all four of its anchors move
    // (ADR 0064). The projection re-declares them on a freshly allocated node,
    // which is the whole of how a moved anchor reaches React Flow.
    rerender(<ResourceNode {...props({ open: true })} />);

    expect(updateNodeInternals).not.toHaveBeenCalled();
  });
});

/**
 * `canvas-resource.css` keeps the Resource's hover treatment alive while the pointer is
 * on one of the four authoring handles, which sit centred on the border and so
 * take the pointer out of `.canvas-resource`'s own box without taking it off the
 * Resource. It reads that through `:has(~ .rf-resource-node__authoring-handle:hover)`,
 * a *following*-sibling selector — so every authoring handle has to be a
 * sibling that follows the Resource, and a handle rendered before it is one the
 * rule silently cannot reach.
 */
test('renders every authoring handle as a sibling following the Resource', () => {
  render(<ResourceNode {...props()} />);

  const resource = screen.getByTestId('resource');
  const inner = resource.parentElement;
  expect(inner).not.toBeNull();

  const children = [...inner!.children];
  const resourceIndex = children.indexOf(resource);
  const authoringHandles = children.filter((child) =>
    child.classList.contains('rf-resource-node__authoring-handle'),
  );

  expect(authoringHandles).toHaveLength(8);
  for (const handle of authoringHandles) {
    expect(children.indexOf(handle)).toBeGreaterThan(resourceIndex);
  }
});

describe('ResourceNode Open Resource', () => {
  const SOURCE = '# Strategies\n\nNo strategy is privileged.';

  it("draws the Resource's rendered Markdown on the Resource", async () => {
    render(<ResourceNode {...props({ kind: 'markdown', open: true, source: SOURCE })} />, {
      wrapper: WithTexts,
    });

    expect(await screen.findByRole('heading', { name: 'Strategies' })).toBeVisible();
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
    expect(screen.getByText('No strategy is privileged.')).toBeVisible();
  });

  it('draws its title alone until the Map Opens it', () => {
    render(<ResourceNode {...props({ kind: 'markdown', source: SOURCE })} />, {
      wrapper: WithTexts,
    });

    expect(
      screen.queryByRole('button', { name: 'Edit Markdown source of A' }),
    ).not.toBeInTheDocument();
    expect(screen.queryByText('No strategy is privileged.')).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'A' })).toBeVisible();
  });

  it("draws an Open Reference Resource's Target Markdown read-only under the Reference Resource's Title, once", async () => {
    render(
      <ResourceNode
        {...props({
          kind: 'reference',
          title: 'Return',
          open: true,
          selected: true,
          target: textTarget(SOURCE),
          referenceOperations: referenceMap(),
        })}
      />,
      { wrapper: WithTexts },
    );

    expect(await screen.findByText('No strategy is privileged.')).toBeVisible();
    expect(screen.getAllByRole('heading', { name: 'Return' })).toHaveLength(1);
    expect(screen.queryByText('The Target’s own Title')).not.toBeInTheDocument();
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Edit Resource/ })).not.toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: /^(Open|Close) Resource/u })).toHaveLength(1);
    expect(screen.getByRole('button', { name: 'Close Resource Return' })).toBeVisible();
  });

  it('keeps Opening and renaming independent, because one is authored and the other a gesture', async () => {
    render(
      <ResourceNode
        {...props({
          kind: 'markdown',
          open: true,
          source: SOURCE,
          titleEditor: { onComplete: () => null, onCancel: () => undefined },
        })}
      />,
      { wrapper: WithTexts },
    );

    // The title editor is open *and* the rendered body is drawn. A branch would have
    // made these exclusive; the slot is a prop precisely so they are not.
    expect(await screen.findByRole('heading', { name: 'Strategies' })).toBeVisible();
    expect(screen.getByRole('textbox', { name: 'Resource title' })).toBeVisible();
  });

  it('draws exactly one bottom-right resize control on an Open Resource given a resize operation', () => {
    const resize = {
      minWidth: 260,
      minHeight: 146,
      onResizeStart: () => undefined,
      onResize: () => undefined,
      onResizeEnd: () => undefined,
      onResizeCancel: () => undefined,
    };
    render(<ResourceNode {...props({ open: true, selected: true, resize })} />);

    // One control, not React Flow's eight — a bottom-right-only control cannot
    // move the authored origin by construction, so there is nothing else to draw.
    const controls = screen.getAllByTestId('resize-control');
    expect(controls).toHaveLength(1);
    expect(controls[0]).toHaveClass('react-flow__resize-control', 'bottom', 'right');
    expect(controls[0]).toHaveAttribute('data-min-width', '260');
    expect(controls[0]).toHaveAttribute('data-min-height', '146');
  });

  it('cancels an active resize when the interaction loses the window', () => {
    const onResizeCancel = vi.fn();
    const resize = {
      minWidth: 260,
      minHeight: 146,
      onResizeStart: () => undefined,
      onResize: () => undefined,
      onResizeEnd: () => undefined,
      onResizeCancel,
    };
    render(<ResourceNode {...props({ open: true, selected: true, resize })} />);

    fireEvent.mouseDown(screen.getByTestId('resize-control'));
    fireEvent.blur(window);

    expect(onResizeCancel).toHaveBeenCalledOnce();
  });

  it('proposes nothing from a gesture that was already cancelled', () => {
    const onResize = vi.fn();
    const resize = {
      minWidth: 260,
      minHeight: 146,
      onResizeStart: () => undefined,
      onResize,
      onResizeEnd: () => undefined,
      onResizeCancel: () => undefined,
    };
    render(<ResourceNode {...props({ open: true, selected: true, resize })} />);

    fireEvent.mouseDown(screen.getByTestId('resize-control'));
    fireEvent.blur(window);
    fireEvent.mouseMove(screen.getByTestId('resize-control'));

    // Losing the window discards the draft, but it does not end the drag:
    // d3-drag installs its own `mousemove`/`mouseup` on the window at
    // `mousedown` and removes them only at `mouseup`, so React Flow keeps
    // asking this Resource for geometry while the pointer is still down. A
    // cancelled gesture proposes nothing, so the Resource the author sees and the
    // draft the adapter holds cannot disagree.
    expect(onResize).not.toHaveBeenCalled();
  });

  it('proposes resize geometry without allowing React Flow to apply it locally', () => {
    const onResize = vi.fn();
    const resize = {
      minWidth: 260,
      minHeight: 146,
      onResizeStart: () => undefined,
      onResize,
      onResizeEnd: () => undefined,
      onResizeCancel: () => undefined,
    };
    render(<ResourceNode {...props({ open: true, selected: true, resize })} />);

    // The press is the gesture: geometry is proposed only from a drag this Resource
    // started, so a move without it proves nothing about the live one.
    fireEvent.mouseDown(screen.getByTestId('resize-control'));
    fireEvent.mouseMove(screen.getByTestId('resize-control'));

    expect(onResize).toHaveBeenCalledWith({ width: 620, height: 440 });
  });

  it('drives a proportional Resize from the pointer, not the size React Flow already floored', () => {
    const onResize = vi.fn();
    const resize = {
      minWidth: 260,
      minHeight: 146,
      onResizeStart: () => undefined,
      onResize,
      onResizeEnd: () => undefined,
      onResizeCancel: () => undefined,
    };
    render(<ResourceNode {...props({ open: true, selected: true, resize })} />);
    const control = screen.getByTestId('resize-control');

    // 400 × 300, dragged 300 left and 110 down: React Flow floors the width at
    // 260 before asking, so its proposal reads as a larger change in height.
    resizeGesture.proposed = { width: 260, height: 410 };
    fireEvent.mouseDown(control, { shiftKey: true, clientX: 500, clientY: 400 });
    fireEvent.mouseMove(control, { shiftKey: true, clientX: 200, clientY: 510 });
    resizeGesture.proposed = { width: 620, height: 440 };

    expect(onResize).toHaveBeenLastCalledWith({ width: 260, height: 195 });
  });

  it('takes the proportions from the rect stored on this Map, not the size React Flow measured', () => {
    const onResize = vi.fn();
    const resize = {
      minWidth: 260,
      minHeight: 146,
      onResizeStart: () => undefined,
      onResize,
      onResizeEnd: () => undefined,
      onResizeCancel: () => undefined,
    };
    // The mocked control reports a measured 400 × 300; the Placement is 600 × 200.
    render(
      <ResourceNode {...props({ open: true, selected: true, resize })} width={600} height={200} />,
    );
    const control = screen.getByTestId('resize-control');

    fireEvent.mouseDown(control, { shiftKey: true, clientX: 500, clientY: 400 });
    fireEvent.mouseMove(control, { shiftKey: true, clientX: 800, clientY: 400 });

    expect(onResize).toHaveBeenLastCalledWith({ width: 900, height: 300 });
  });

  it('keeps proportions for a touch drag started with Shift held', () => {
    const onResize = vi.fn();
    const resize = {
      minWidth: 260,
      minHeight: 146,
      onResizeStart: () => undefined,
      onResize,
      onResizeEnd: () => undefined,
      onResizeCancel: () => undefined,
    };
    render(<ResourceNode {...props({ open: true, selected: true, resize })} />);
    const control = screen.getByTestId('resize-control');

    fireEvent.touchStart(control, { shiftKey: true, touches: [{ clientX: 500, clientY: 400 }] });
    fireEvent.touchMove(control, { shiftKey: true, touches: [{ clientX: 700, clientY: 410 }] });

    expect(onResize).toHaveBeenLastCalledWith({ width: 600, height: 450 });
  });

  it('finishes the active draft on pointer release', () => {
    const onResizeEnd = vi.fn();
    const resize = {
      minWidth: 260,
      minHeight: 146,
      onResizeStart: () => undefined,
      onResize: () => undefined,
      onResizeEnd,
      onResizeCancel: () => undefined,
    };
    render(<ResourceNode {...props({ open: true, selected: true, resize })} />);

    fireEvent.mouseDown(screen.getByTestId('resize-control'));
    fireEvent.pointerUp(window);

    expect(onResizeEnd).toHaveBeenCalledOnce();
  });

  it('offers the resize control on a selected Resource, Open or Closed, and none on an unselected one', () => {
    const resize = {
      minWidth: 260,
      minHeight: 146,
      onResizeStart: () => undefined,
      onResize: () => undefined,
      onResizeEnd: () => undefined,
      onResizeCancel: () => undefined,
    };
    const { rerender } = render(<ResourceNode {...props({ selected: true, resize })} />);
    expect(screen.getByTestId('resize-control')).toHaveClass('bottom', 'right');

    rerender(<ResourceNode {...props({ selectedForAuthoring: true, resize })} />);
    expect(screen.getByTestId('resize-control')).toBeInTheDocument();

    rerender(<ResourceNode {...props({ open: true, resize })} />);
    expect(screen.queryByTestId('resize-control')).not.toBeInTheDocument();

    rerender(<ResourceNode {...props({ resize })} />);
    expect(screen.queryByTestId('resize-control')).not.toBeInTheDocument();

    rerender(<ResourceNode {...props({ selected: true, readOnly: true, resize })} />);
    expect(screen.queryByTestId('resize-control')).not.toBeInTheDocument();
  });

  it('frames a selected Shape at its rect with the resize control, and leaves the rectangle unframed', () => {
    const resize = {
      minWidth: 260,
      minHeight: 146,
      onResizeStart: () => undefined,
      onResize: () => undefined,
      onResizeEnd: () => undefined,
      onResizeCancel: () => undefined,
    };
    const frame = () => document.querySelector('.rf-resource-node__resize-frame');
    const { rerender } = render(
      <ResourceNode {...props({ kind: 'ur', resourceShape: 'diamond', selected: true, resize })} />,
    );
    expect(frame()).not.toBeNull();
    expect(screen.getByTestId('resize-control')).toBeInTheDocument();

    rerender(<ResourceNode {...props({ kind: 'ur', resourceShape: 'diamond', resize })} />);
    expect(frame()).toBeNull();

    rerender(<ResourceNode {...props({ kind: 'ur', selected: true, resize })} />);
    expect(frame()).toBeNull();
    expect(screen.getByTestId('resize-control')).toBeInTheDocument();
  });

  it('offers no resize control on an Open Resource the composition gave no resize operation', () => {
    render(<ResourceNode {...props({ open: true })} />);
    // The capability carries its own floor, so a Resource offered no operation is
    // offered no control either — there is no minimum for this package to guess.
    expect(screen.queryByTestId('resize-control')).not.toBeInTheDocument();
  });

  it('offers a resize control on an Open Reference Resource, because resize follows state rather than Resource kind', async () => {
    const resize = {
      minWidth: 260,
      minHeight: 146,
      onResizeStart: () => undefined,
      onResize: () => undefined,
      onResizeEnd: () => undefined,
      onResizeCancel: () => undefined,
    };
    render(
      <ResourceNode
        {...props({
          kind: 'reference',
          open: true,
          selected: true,
          target: textTarget('Body'),
          resize,
        })}
      />,
      { wrapper: WithTexts },
    );

    // The resize gate never reads the kind: resize is Resource behaviour.
    expect(screen.getByTestId('resize-control')).toBeInTheDocument();
    expect(await screen.findByText('Body')).toBeVisible();
  });

  it('draws the inert resize mark behind the Resource, separately from the interactive control', () => {
    const resize = {
      minWidth: 260,
      minHeight: 146,
      onResizeStart: () => undefined,
      onResize: () => undefined,
      onResizeEnd: () => undefined,
      onResizeCancel: () => undefined,
    };
    render(<ResourceNode {...props({ open: true, selected: true, resize })} />);

    // The control owns the hit target's upper layer. The inert mark is its
    // preceding sibling so the later Resource face can occlude their overlap.
    const control = screen.getByTestId('resize-control');
    const mark = document.querySelector<HTMLElement>('.rf-resource-node__resize-mark');
    expect(mark).not.toBeNull();
    expect(control).not.toContainElement(mark);
    expect(mark?.nextElementSibling).toBe(control);
  });
});
