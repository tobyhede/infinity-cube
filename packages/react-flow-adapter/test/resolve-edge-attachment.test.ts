import { Position } from '@xyflow/react';
import { describe, expect, it } from 'vitest';
import { edgeAttachment, resolveEdgeAttachment, selfEdgeAttachment } from '../src/edge-attachment';

const projected = {
  source: 'a',
  target: 'b',
  sourceX: 1,
  sourceY: 2,
  sourcePosition: Position.Bottom,
  targetX: 3,
  targetY: 4,
  targetPosition: Position.Left,
};
const source = {
  internals: { positionAbsolute: { x: 10, y: 20 } },
  measured: { width: 100, height: 80 },
  width: 12,
  height: 14,
};
const target = {
  internals: { positionAbsolute: { x: 210, y: 20 } },
  measured: {},
  width: 50,
  height: 60,
};
const measuredRect = { x: 10, y: 20, width: 100, height: 80 };

describe('resolve Edge attachment', () => {
  it('uses projected anchors until both nodes are available', () => {
    expect(resolveEdgeAttachment(projected, source, undefined)).toEqual({
      sourceX: 1,
      sourceY: 2,
      sourcePosition: Position.Bottom,
      targetX: 3,
      targetY: 4,
      targetPosition: Position.Left,
    });
  });

  it('uses live positions and chooses measured dimensions before declared dimensions', () => {
    expect(resolveEdgeAttachment(projected, source, target)).toEqual(
      edgeAttachment(measuredRect, { x: 210, y: 20, width: 50, height: 60 }),
    );
  });

  it('attaches a self-Edge to one live rect', () => {
    expect(resolveEdgeAttachment({ ...projected, target: 'a' }, source, source)).toEqual(
      selfEdgeAttachment(measuredRect),
    );
  });
});
