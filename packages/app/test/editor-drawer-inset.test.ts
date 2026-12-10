import { describe, expect, it } from 'vitest';
import { dockInset } from '../src/editor-drawer-inset';

const container = { top: 100, right: 1100, bottom: 900, left: 100 };

describe('the band the Editor Drawer keeps clear of the Command Dock', () => {
  it('is the Dock’s depth from the edge it is docked to, and a gap', () => {
    expect(dockInset('top', container, { top: 112, right: 700, bottom: 156, left: 400 })).toEqual({
      top: 64,
    });
    expect(
      dockInset('bottom', container, { top: 844, right: 700, bottom: 888, left: 400 }),
    ).toEqual({ bottom: 64 });
    expect(dockInset('left', container, { top: 300, right: 156, bottom: 600, left: 112 })).toEqual({
      left: 64,
    });
    expect(
      dockInset('right', container, { top: 300, right: 1088, bottom: 600, left: 1044 }),
    ).toEqual({ right: 64 });
  });

  it('keeps clear of nothing where the Dock names no edge', () => {
    expect(dockInset(undefined, container, { top: 0, right: 0, bottom: 0, left: 0 })).toEqual({});
  });
});
