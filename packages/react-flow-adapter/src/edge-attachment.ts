import { Position, type InternalNode, type Node } from '@xyflow/react';

import { AUTHORING_HANDLE_DIAMETER } from './authoring-handle';

/** A Resource's rect on the canvas, in flow coordinates. */
export interface AnchorRect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/** The two sides an Edge attaches to: one on each Resource. */
export interface FacingSides {
  readonly source: Position;
  readonly target: Position;
}

const centre = (rect: AnchorRect) => ({
  x: rect.x + rect.width / 2,
  y: rect.y + rect.height / 2,
});

/**
 * How far apart two rects are on one axis: positive when they are clear of each
 * other, negative by the depth of the overlap when they are not.
 */
const gap = (aMin: number, aMax: number, bMin: number, bMax: number): number =>
  Math.max(aMin - bMax, bMin - aMax);

/** Whether the target lies on the positive side: by the chosen axis, or the other where it ties. */
const ahead = (along: number, across: number): boolean => (along === 0 ? across >= 0 : along > 0);

/**
 * Which side of each Resource faces the other (ADR 0087).
 *
 * The axis is chosen by the **gap between the rects**, not by the vector between
 * their middles. Two Resources are side by side when they are clear of each other
 * horizontally and overlapping vertically, whatever their sizes — and a large
 * Open Resource beside a collapsed one is the normal state of a Map someone is
 * reading, not an edge case. The centre vector answers that pair wrongly,
 * because a tall Resource's middle is far from a small neighbour sitting by its
 * lower edge.
 *
 * When the rects overlap on both axes neither gap is positive, and the larger —
 * the axis they overlap on least — still names the side an Edge crosses by the
 * shortest route. The direction is then the centre vector's, which is the only
 * fact that can answer it once the axis is fixed. Where the middles
 * are level on that axis, the vector's other component decides, so an Edge and
 * its reverse always face opposite ways (ADR 0143's two-way lanes read their
 * side from it).
 */
export function facingSides(source: AnchorRect, target: AnchorRect): FacingSides {
  const horizontal = gap(source.x, source.x + source.width, target.x, target.x + target.width);
  const vertical = gap(source.y, source.y + source.height, target.y, target.y + target.height);
  const from = centre(source);
  const to = centre(target);

  // Middles level on the chosen axis take their direction from the other
  // axis, so an Edge and its reverse still face opposite ways; only middles
  // that coincide fall to the positive side.
  if (horizontal >= vertical) {
    return ahead(to.x - from.x, to.y - from.y)
      ? { source: Position.Right, target: Position.Left }
      : { source: Position.Left, target: Position.Right };
  }
  return ahead(to.y - from.y, to.x - from.x)
    ? { source: Position.Bottom, target: Position.Top }
    : { source: Position.Top, target: Position.Bottom };
}

/** A point on the canvas, in flow coordinates. */
export interface AnchorPoint {
  readonly x: number;
  readonly y: number;
}

/**
 * Where an Edge meets the anchor on one side of a Resource.
 *
 * The same point React Flow resolves from the declaration `projection.ts` makes
 * for that side: the handle's own rect, offset from the Resource's, with the edge
 * of it facing outwards taken. Both read `AUTHORING_HANDLE_DIAMETER`, so a
 * drawn Edge lands on the anchor that was declared rather than near it.
 */
export function anchorPoint(rect: AnchorRect, side: Position): AnchorPoint {
  const radius = AUTHORING_HANDLE_DIAMETER / 2;
  switch (side) {
    case Position.Top:
      return { x: rect.x + rect.width / 2, y: rect.y - radius };
    case Position.Right:
      return { x: rect.x + rect.width + radius, y: rect.y + rect.height / 2 };
    case Position.Bottom:
      return { x: rect.x + rect.width / 2, y: rect.y + rect.height + radius };
    case Position.Left:
      return { x: rect.x - radius, y: rect.y + rect.height / 2 };
  }
}

/**
 * Where an Edge begins and ends, in the shape `getBezierPath` reads.
 *
 * The same six fields React Flow hands a custom Edge as props. This module
 * answers them again because the props name the handles the *projection* chose,
 * and the side has to be chosen from where the two Resources are at this moment
 * (ADR 0087).
 */
export interface EdgeAttachment {
  readonly sourceX: number;
  readonly sourceY: number;
  readonly sourcePosition: Position;
  readonly targetX: number;
  readonly targetY: number;
  readonly targetPosition: Position;
}

/** The anchors an Edge between two Resources attaches to. */
export function edgeAttachment(source: AnchorRect, target: AnchorRect): EdgeAttachment {
  const sides = facingSides(source, target);
  const from = anchorPoint(source, sides.source);
  const to = anchorPoint(target, sides.target);
  return {
    sourceX: from.x,
    sourceY: from.y,
    sourcePosition: sides.source,
    targetX: to.x,
    targetY: to.y,
    targetPosition: sides.target,
  };
}

/**
 * The anchors a self-Edge attaches to: a fixed loop over two adjacent sides.
 *
 * Taken before the general rule rather than as a correction after it. The facing
 * rule would answer, not fail: one rect against itself overlaps on both axes, so
 * the shallower overlap picks an axis and the two coincident centres fall to the
 * `>=` — Bottom leaving, Top entering. Those two sides face away from each other
 * with the Resource between them, so the curve would be drawn straight through the
 * Resource it belongs to. A plausible answer rather than a broken one is why this
 * is taken first rather than caught afterwards.
 */
export function selfEdgeAttachment(rect: AnchorRect): EdgeAttachment {
  const from = anchorPoint(rect, Position.Right);
  const to = anchorPoint(rect, Position.Top);
  return {
    sourceX: from.x,
    sourceY: from.y,
    sourcePosition: Position.Right,
    targetX: to.x,
    targetY: to.y,
    targetPosition: Position.Top,
  };
}

/**
 * The rect React Flow currently holds for a Resource: where it is now, which is
 * what a drag moves and the projection does not.
 *
 * The size is read the way React Flow's own `getNodeDimensions` reads it —
 * measured first, then what the projection declared — so a Resource whose rect the
 * Map placed attaches correctly before anything has been measured.
 */
const rectOf = (node: AttachmentNode): AnchorRect => ({
  x: node.internals.positionAbsolute.x,
  y: node.internals.positionAbsolute.y,
  width: node.measured.width ?? node.width ?? 0,
  height: node.measured.height ?? node.height ?? 0,
});

interface AttachmentNode extends Pick<InternalNode<Node>, 'measured' | 'width' | 'height'> {
  readonly internals: Pick<InternalNode<Node>['internals'], 'positionAbsolute'>;
}

interface ProjectedAttachment extends EdgeAttachment {
  readonly source: string;
  readonly target: string;
}

export function resolveEdgeAttachment(
  projected: ProjectedAttachment,
  source: AttachmentNode | undefined,
  target: AttachmentNode | undefined,
): EdgeAttachment {
  if (source === undefined || target === undefined) {
    const { sourceX, sourceY, sourcePosition, targetX, targetY, targetPosition } = projected;
    return { sourceX, sourceY, sourcePosition, targetX, targetY, targetPosition };
  }
  // A self-Edge attaches to one rect rather than using the facing rule (ADR 0032).
  if (projected.source === projected.target) return selfEdgeAttachment(rectOf(source));
  return edgeAttachment(rectOf(source), rectOf(target));
}
