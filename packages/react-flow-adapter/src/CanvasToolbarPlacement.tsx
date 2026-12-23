import {
  useCallback,
  useLayoutEffect,
  useRef,
  useState,
  type ComponentProps,
  type CSSProperties,
} from 'react';
import { EdgeToolbar, NodeToolbar, useConnection, useStore } from '@xyflow/react';
import {
  applyEdgeToolbarVisibility,
  clearEdgeToolbarOfHandles,
  edgeToolbarPlacement,
  observeToolbarSize,
} from './edge-toolbar-placement';
import type { ToolbarSize } from './edge-toolbar-placement';

export const RAISED_EDGE_CHROME_Z_INDEX = 2000;

type NodePlacement = ComponentProps<typeof NodeToolbar> & { readonly target: 'resource' };
type EdgePlacement = Omit<ComponentProps<typeof EdgeToolbar>, 'alignX' | 'alignY' | 'style'> & {
  readonly target: 'edge';
  /** Stacking is the adapter's: every Edge toolbar is raised above Resources. */
  readonly style?: (CSSProperties & { readonly zIndex?: never }) | undefined;
  /** An element centered at the anchor. Null while mounting, undefined for no obstacle. */
  readonly above: HTMLDivElement | null | undefined;
  readonly onWithdraw: (toolbar: HTMLElement) => void;
};

/** Place canvas commands at screen size, anchored to Resource or Edge geometry. */
export function CanvasToolbarPlacement(props: NodePlacement | EdgePlacement) {
  const { target, ...nodePlacement } = props;
  return target === 'edge' ? (
    <EdgeToolbarPlacement {...props} />
  ) : (
    <NodeToolbar {...nodePlacement} />
  );
}

function EdgeToolbarPlacement({
  target: _,
  above,
  x,
  y,
  style,
  children,
  onWithdraw,
  ...placement
}: EdgePlacement) {
  const [anchor, setAnchor] = useState<ToolbarSize | null>(null);
  const [content, setContent] = useState<HTMLDivElement | null>(null);
  const [size, setSize] = useState<ToolbarSize | null>(null);
  const toolbarRef = useRef<HTMLElement | null>(null);
  const wasConnecting = useRef(false);
  const attachContent = useCallback((element: HTMLDivElement | null) => {
    toolbarRef.current = element?.parentElement ?? null;
    setContent(element);
  }, []);
  const zoom = useStore((state) => state.transform[2]);
  const connecting = useConnection((connection) => connection.inProgress);
  useLayoutEffect(() => observeToolbarSize(above, setAnchor), [above]);
  useLayoutEffect(() => observeToolbarSize(content, setSize), [content]);
  useLayoutEffect(() => {
    wasConnecting.current = applyEdgeToolbarVisibility({
      toolbar: toolbarRef.current,
      connecting,
      wasConnecting: wasConnecting.current,
      measured: size !== null,
      idleVisibility: style?.visibility,
      onWithdraw,
    });
  }, [connecting, onWithdraw, size, style?.visibility]);

  const position = edgeToolbarPlacement(above, anchor?.height ?? null, y, zoom);
  const clearY = useStore((state) => clearEdgeToolbarOfHandles(state, x, position, size));
  const toolbarStyle = {
    ...style,
    zIndex: RAISED_EDGE_CHROME_Z_INDEX,
    paddingBottom: position?.paddingBottom ?? style?.paddingBottom,
  };

  return position === null ? null : (
    <EdgeToolbar
      {...placement}
      alignY={position.alignY}
      x={x}
      y={clearY ?? position.y}
      style={toolbarStyle}
    >
      <div ref={attachContent} className="flex flex-col items-center gap-1">
        {children}
      </div>
    </EdgeToolbar>
  );
}
