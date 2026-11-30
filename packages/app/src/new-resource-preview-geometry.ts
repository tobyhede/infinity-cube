import type { MapPosition } from '@project/core';
import { RESOURCE_SIZE } from './resource';

export function newResourcePreviewTransform(position: MapPosition, scale: number): string {
  const x = position.x + (RESOURCE_SIZE.width * (1 - scale)) / 2;
  const y = position.y + (RESOURCE_SIZE.height * (1 - scale)) / 2;
  return `translate(${x}px, ${y}px) scale(${scale})`;
}
