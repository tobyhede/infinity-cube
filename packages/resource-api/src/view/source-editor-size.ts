import type { Size } from '../domain';

/** Floor the measured rect on each axis without changing explicit Edit sizes. */
export function floorSuggestedEditSize(measured: Size, minimum?: Size): Size {
  if (minimum === undefined) return measured;
  return {
    width: Math.max(measured.width, minimum.width),
    height: Math.max(measured.height, minimum.height),
  };
}
