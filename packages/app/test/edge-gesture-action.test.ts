import { uuidSchema } from '@project/core';
import { describe, expect, it } from 'vitest';
import { edgeGestureAction } from '../src/edge-authoring';
import {
  edgeDraftConnection,
  edgeKeyModifier,
  edgePointerModifier,
  edgeReleaseDrop,
  edgeReleasePointer,
  refuseSelectionWhileConnecting,
} from '../src/edge-gesture-action';
import type { EdgeReleaseDrawing } from '../src/edge-gesture-action';
import { RESOURCE_SIZE } from '../src/resource';

describe('Edge gesture action', () => {
  const from = uuidSchema.parse('00000000-0000-4000-8000-000000000001');
  const to = uuidSchema.parse('00000000-0000-4000-8000-000000000002');

  it('offers a connection only when both ends resolve to Resources', () => {
    expect(edgeGestureAction(from, to)).toEqual({ kind: 'connect', from, to });
    expect(edgeGestureAction(from, undefined)).toBeNull();
    expect(edgeGestureAction(undefined, to)).toBeNull();
  });

  it('offers a seeking end only while a pointer connection is drafted', () => {
    expect(edgeDraftConnection(null, to)).toBeNull();
    expect(edgeDraftConnection({ kind: 'pointer-connect', from }, to)).toEqual({
      kind: 'connect',
      from,
      to,
    });
  });

  it('reads an Alt release only when there is a source node and a mouse point', () => {
    const mouse = { altKey: true, clientX: 16, clientY: 49 };
    expect(edgeReleasePointer(null, mouse)).toBeNull();
    expect(edgeReleasePointer(from, { type: 'touchend' })).toBeNull();
    expect(edgeReleasePointer(from, mouse)).toEqual({
      sourceId: from,
      point: { x: 16, y: 49 },
      modifierHeld: true,
    });
  });

  it('uses drawn Map coordinates and gives a nearby connection target precedence', () => {
    const release = { sourceId: from, point: { x: 16, y: 49 }, modifierHeld: true };
    const accepts = (): boolean => true;
    const canvas: EdgeReleaseDrawing = {
      point: { x: 112, y: 245 },
      connectionTarget: false,
      element: 'empty-canvas',
    };
    expect(edgeReleaseDrop(release, canvas, accepts)).toEqual({
      sourceId: from,
      position: {
        x: canvas.point.x - RESOURCE_SIZE.width / 2,
        y: canvas.point.y - RESOURCE_SIZE.height / 2,
      },
    });
    expect(edgeReleaseDrop(release, { ...canvas, connectionTarget: true }, accepts)).toBeNull();
    expect(edgeReleaseDrop(release, { ...canvas, element: 'off-canvas' }, accepts)).toBeNull();
    expect(edgeReleaseDrop({ ...release, modifierHeld: false }, canvas, accepts)).toBeNull();
    expect(edgeReleaseDrop(release, canvas, () => false)).toBeNull();
  });

  it('accepts the mouse Alt reading only when it is over empty canvas', () => {
    expect(edgePointerModifier('empty-canvas', true)).toBe(true);
    expect(edgePointerModifier('empty-canvas', false)).toBe(false);
    expect(edgePointerModifier('resource', false)).toBeNull();
    expect(edgePointerModifier('off-canvas', true)).toBeNull();
  });

  it('only tracks Alt key events during a connection drag', () => {
    expect(edgeKeyModifier(true, 'Alt', 'keydown')).toBe(true);
    expect(edgeKeyModifier(true, 'Alt', 'keyup')).toBe(false);
    expect(edgeKeyModifier(true, 'Shift', 'keydown')).toBeNull();
    expect(edgeKeyModifier(false, 'Alt', 'keydown')).toBeNull();
  });

  it('refuses a text selection only while a connection is drawn', () => {
    const begins = (connecting: boolean): boolean => {
      const selectStart = new Event('selectstart', { cancelable: true });
      refuseSelectionWhileConnecting(connecting, selectStart);
      return !selectStart.defaultPrevented;
    };

    expect(begins(true)).toBe(false);
    expect(begins(false)).toBe(true);
  });
});
