import type { ComponentProps, CSSProperties } from 'react';
import { describe, expect, expectTypeOf, it } from 'vitest';
import type { CanvasToolbarPlacement } from '@project/react-flow-adapter';
import { edgeToolbarPlacement } from '../src/edge-toolbar-placement';

describe('placing an Edge toolbar', () => {
  it('centres on the anchor when nothing is drawn there', () => {
    expect(edgeToolbarPlacement(undefined, 40, 100, 2)).toEqual({
      y: 100,
      alignY: 'center',
      paddingBottom: undefined,
    });
  });

  it('has no place until the element it clears is mounted and measured', () => {
    expect(edgeToolbarPlacement(null, 40, 100, 1)).toBeNull();
    expect(edgeToolbarPlacement(document.createElement('div'), null, 100, 1)).toBeNull();
  });

  it.each([
    { zoom: 0.5, paddingBottom: 7 },
    { zoom: 1, paddingBottom: 14 },
    { zoom: 2, paddingBottom: 28 },
  ])('sits above a measured element, its gap scaled to zoom $zoom', ({ zoom, paddingBottom }) => {
    expect(edgeToolbarPlacement(document.createElement('div'), 40, 100, zoom)).toEqual({
      y: 80,
      alignY: 'bottom',
      paddingBottom,
    });
  });

  // A runtime no-op: the root `pnpm typecheck` enforces it.
  it('takes no stacking from its caller, which the adapter sets', () => {
    type EdgeStyle = NonNullable<
      Extract<ComponentProps<typeof CanvasToolbarPlacement>, { readonly target: 'edge' }>['style']
    >;
    expectTypeOf<{ visibility: 'hidden' }>().toExtend<EdgeStyle>();
    expectTypeOf<{ zIndex: number }>().not.toExtend<EdgeStyle>();
    expectTypeOf<CSSProperties>().not.toExtend<EdgeStyle>();
  });
});
