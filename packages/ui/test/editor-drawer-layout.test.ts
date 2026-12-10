// @vitest-environment node
import { describe, expect, it } from 'vitest';
import {
  inOrder,
  insetBorders,
  movedFrom,
  moveLabel,
  panelSizes,
  rememberedSide,
  rememberedWidth,
  rememberWidth,
  storeFor,
  watchNarrow,
  type EditorDrawerStorage,
} from '../src/editor-drawer-layout';

const memory = (initial: Record<string, string> = {}): EditorDrawerStorage => {
  const kept = new Map(Object.entries(initial));
  return {
    getItem: (key) => kept.get(key) ?? null,
    setItem: (key, value) => {
      kept.set(key, value);
    },
  };
};

describe('what the Editor Drawer remembers', () => {
  it('uses the store it is given, and none where it is given null', () => {
    const storage = memory();
    expect(storeFor(storage)).toBe(storage);
    expect(storeFor(null)).toBeNull();
  });

  it('moves to the other side and opens there next time', () => {
    const storage = memory();
    expect(rememberedSide(storage)).toBe('right');
    expect(movedFrom(storage, 'right')).toBe('left');
    expect(rememberedSide(storage)).toBe('left');
    expect(movedFrom(storage, 'left')).toBe('right');
    expect(rememberedSide(storage)).toBe('right');
  });

  it('names the move by where it goes', () => {
    expect(moveLabel('right')).toBe('Dock editor on the left');
    expect(moveLabel('left')).toBe('Dock editor on the right');
  });

  it('remembers a width the author dragged to, rounded, and no other, and opens next at it', () => {
    const storage = memory();
    expect(rememberWidth(storage, false, 700, 600)).toBe(600);
    expect(rememberWidth(storage, true, undefined, 600)).toBe(600);
    expect(rememberedWidth(storage)).toBe(520);

    expect(rememberWidth(storage, true, 640.6, 600)).toBe(641);
    expect(rememberedWidth(storage)).toBe(641);
  });

  it.each([['wide'], ['120'], ['']])('opens at the default width where %j is stored', (stored) => {
    expect(rememberedWidth(memory({ 'infinity-cube.editor-drawer.width': stored }))).toBe(520);
  });
});

describe('the room the Editor Drawer takes', () => {
  it('leaves a strip of canvas beside it, and takes everything where the room is narrow', () => {
    expect(panelSizes(false)).toEqual({ clearMin: 64, clearMax: undefined, editorMin: 320 });
    expect(panelSizes(true)).toEqual({ clearMin: 0, clearMax: 0, editorMin: '100%' });
  });

  it('borders the edges an inset leaves the canvas showing past', () => {
    expect(insetBorders({})).toBe('');
    expect(insetBorders({ top: 68 })).toBe('border-t');
    expect(insetBorders({ top: 68, bottom: 60 })).toBe('border-t border-b');
  });

  it('puts the editor against the edge it is docked to', () => {
    expect(inOrder('right', 'clear', 'handle', 'editor')).toEqual(['clear', 'handle', 'editor']);
    expect(inOrder('left', 'clear', 'handle', 'editor')).toEqual(['editor', 'handle', 'clear']);
  });

  it('watches nothing while closed or without a container', () => {
    const told: boolean[] = [];
    expect(watchNarrow(true, null, {}, (narrow) => told.push(narrow))).toBeUndefined();
    expect(told).toEqual([]);
  });
});
