import { useId } from 'react';
import type { OutlinePoint, OutlineSize, ResourceShapeOutline } from './resource-shape-outline';

/**
 * A Shape's paper and edge, drawn in place of the Resource's own border
 * and fill, which `canvas-resource.css` withdraws for it.
 *
 * Drawn in the units of the rect the Resource is drawn at, so the drawing is
 * not stretched and the outline touches the midpoint of each of the rect's
 * sides, where the adapter's handles sit and Edges attach (ADR 0110, ADR
 * 0121). The stroke keeps the border's width however the drawing is scaled,
 * because `canvas-resource.css` gives it `vector-effect: non-scaling-stroke`.
 *
 * The drag shadow, ring and border follow the same outline. The mask keeps the ring
 * outside the border even when the face or border is transparent.
 */
export function ResourceShapeOutlineDrawing({
  outline,
  size: { width, height },
}: {
  readonly outline: ResourceShapeOutline;
  readonly size: OutlineSize;
}) {
  const ringMask = useId();
  const layer = ({ className, mask }: { className: string; mask?: string }) =>
    outline.kind === 'polygon' ? (
      <polygon className={className} points={points(outline.points)} mask={mask} />
    ) : (
      <rect
        className={className}
        width={width}
        height={height}
        rx={outline.rx}
        ry={outline.ry}
        mask={mask}
      />
    );

  return (
    <svg
      className="canvas-resource__outline"
      viewBox={`0 0 ${width} ${height}`}
      preserveAspectRatio="none"
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        <mask
          id={ringMask}
          maskUnits="userSpaceOnUse"
          x="-100%"
          y="-100%"
          width="300%"
          height="300%"
        >
          <rect x="-100%" y="-100%" width="300%" height="300%" fill="white" />
          {layer({ className: 'canvas-resource__outline-ring-cutout' })}
        </mask>
      </defs>
      {layer({ className: 'canvas-resource__outline-shadow' })}
      {layer({ className: 'canvas-resource__outline-ring', mask: `url(#${ringMask})` })}
      {layer({ className: 'canvas-resource__outline-edge' })}
    </svg>
  );
}

/** An outline polygon's vertices, as its `points` attribute spells them. */
const points = (vertices: readonly OutlinePoint[]): string =>
  vertices.map(({ x, y }) => `${x},${y}`).join(' ');
