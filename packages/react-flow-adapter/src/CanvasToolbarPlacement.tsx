import { useLayoutEffect, useState, type ComponentProps } from 'react';
import { EdgeToolbar, NodeToolbar } from '@xyflow/react';

type NodePlacement = ComponentProps<typeof NodeToolbar> & { readonly target: 'resource' };
type EdgePlacement = Omit<ComponentProps<typeof EdgeToolbar>, 'alignY'> & {
  readonly target: 'edge';
  readonly above: { readonly element: HTMLDivElement | null; readonly gap: number } | undefined;
};

/** Place canvas commands at screen size, anchored to Resource or Edge geometry. */
export function CanvasToolbarPlacement(props: NodePlacement | EdgePlacement) {
  if (props.target === 'edge') {
    return <EdgeToolbarPlacement {...props} />;
  }
  const { target: _, ...placement } = props;
  return <NodeToolbar {...placement} />;
}

function EdgeToolbarPlacement({ target: _, above, y, ...placement }: EdgePlacement) {
  const [height, setHeight] = useState(0);
  const element = above?.element;
  useLayoutEffect(() => {
    if (element == null) return;
    // The Title is centered on the same point, in canvas units.
    const measure = () => setHeight(element.offsetHeight);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [element]);

  return (
    <EdgeToolbar
      {...placement}
      y={above === undefined ? y : y - height / 2 - above.gap}
      alignY={above === undefined ? 'center' : 'bottom'}
    />
  );
}
