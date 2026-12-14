import { useLayoutEffect, useState, type ComponentProps } from 'react';
import { EdgeToolbar, NodeToolbar, useConnection, useStore } from '@xyflow/react';
import { edgeToolbarPlacement, observeToolbarAnchorHeight } from './edge-toolbar-placement';

type NodePlacement = ComponentProps<typeof NodeToolbar> & { readonly target: 'resource' };
type EdgePlacement = Omit<ComponentProps<typeof EdgeToolbar>, 'alignY'> & {
  readonly target: 'edge';
  /** An element centered at the anchor. Null while mounting, undefined for no obstacle. */
  readonly above: HTMLDivElement | null | undefined;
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

function EdgeToolbarPlacement({ target: _, above, y, style, ...placement }: EdgePlacement) {
  const [height, setHeight] = useState<number | null>(null);
  const zoom = useStore((state) => state.transform[2]);
  const connecting = useConnection((connection) => connection.inProgress);
  useLayoutEffect(() => observeToolbarAnchorHeight(above, setHeight), [above]);
  const position = edgeToolbarPlacement(above, height, y, zoom, style);

  // A toolbar can overlap a connection target at low zoom.
  return position === null || connecting ? null : <EdgeToolbar {...placement} {...position} />;
}
