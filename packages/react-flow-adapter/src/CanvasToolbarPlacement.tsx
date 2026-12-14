import { useLayoutEffect, useState, type ComponentProps } from 'react';
import { EdgeToolbar, NodeToolbar, useStore } from '@xyflow/react';

type NodePlacement = ComponentProps<typeof NodeToolbar> & { readonly target: 'resource' };
type EdgePlacement = Omit<ComponentProps<typeof EdgeToolbar>, 'alignY'> & {
  readonly target: 'edge';
  /** An element centered at the anchor. Null while mounting, undefined for no obstacle. */
  readonly above: HTMLDivElement | null | undefined;
};

/** Place canvas commands at screen size, anchored to Resource or Edge geometry. */
export function CanvasToolbarPlacement(props: NodePlacement | EdgePlacement) {
  if (props.target === 'edge') {
    return <EdgeToolbarPlacement {...props} />;
  }
  const { target: _, ...placement } = props;
  return <NodeToolbar {...placement} />;
}

const EDGE_TOOLBAR_GAP = 14;

function EdgeToolbarPlacement({ target: _, above, y, style, ...placement }: EdgePlacement) {
  const [height, setHeight] = useState<number | null>(null);
  const zoom = useStore((state) => state.transform[2]);
  useLayoutEffect(() => {
    if (above == null) return;
    const measure = () => setHeight(above.offsetHeight);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(above);
    return () => observer.disconnect();
  }, [above]);

  if (above === undefined) {
    return <EdgeToolbar {...placement} y={y} style={style} alignY="center" />;
  }
  if (above === null || height === null) return null;

  // Keep the canvas-unit gap in the pointer area after EdgeToolbar cancels zoom.
  return (
    <EdgeToolbar
      {...placement}
      y={y - height / 2}
      alignY="bottom"
      style={{ ...style, paddingBottom: EDGE_TOOLBAR_GAP * zoom }}
    />
  );
}
