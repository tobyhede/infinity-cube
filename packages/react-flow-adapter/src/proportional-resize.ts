export type ResizeSize = {
  readonly width: number;
  readonly height: number;
};

/**
 * The size a proportional Resize draws for the size React Flow proposes: the
 * start rect's width-to-height ratio, driven by whichever axis the pointer has
 * changed more relative to the start, so moving inward on one axis shrinks the
 * rect. Both dimensions are whole canvas units, and neither falls under its
 * floor; rounding and the floors can move the ratio by under one unit.
 */
export function proportionalSize(
  start: ResizeSize,
  proposed: ResizeSize,
  floor: ResizeSize,
): ResizeSize {
  const ratio = start.width / start.height;
  const widthChange = Math.abs(proposed.width - start.width) / start.width;
  const heightChange = Math.abs(proposed.height - start.height) / start.height;
  const driven = widthChange >= heightChange ? proposed.width : proposed.height * ratio;
  const width = Math.max(Math.round(driven), floor.width, Math.round(floor.height * ratio));
  return { width, height: Math.max(Math.round(width / ratio), floor.height) };
}

interface ResizePoint {
  readonly x: number;
  readonly y: number;
}

export interface ProportionalResizeStart {
  readonly size: ResizeSize;
  readonly pointer: ResizePoint;
}

export function resizeProposal(
  next: ResizeSize,
  start: ProportionalResizeStart | undefined,
  pointer: ResizePoint | undefined,
  zoom: number,
  floor: ResizeSize,
): ResizeSize {
  if (start === undefined || pointer === undefined) {
    return { width: next.width, height: next.height };
  }
  return proportionalSize(
    start.size,
    {
      width: start.size.width + (pointer.x - start.pointer.x) / zoom,
      height: start.size.height + (pointer.y - start.pointer.y) / zoom,
    },
    floor,
  );
}

interface ResizeMarkStyle {
  readonly right: string;
  readonly bottom: string;
  readonly scale: string;
}

export function resizeMarkStyle(zoom: number): ResizeMarkStyle {
  const scale = Math.max(1 / zoom, 1);
  const offset = `${-4 * scale}px`;
  return { right: offset, bottom: offset, scale: String(scale) };
}
