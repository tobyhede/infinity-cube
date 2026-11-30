import { describe, expect, it } from 'vitest';
import { chromeTitleEditing, reportChromeTitleEditing } from '../src/authoring-availability';

describe('chrome Title editing', () => {
  const idle = { replacementEpoch: 1, editing: false };
  const editing = { replacementEpoch: 1, editing: true };

  it('keeps the current report while the rename can continue', () => {
    expect(chromeTitleEditing(editing, 1, true)).toBe(editing);
    expect(reportChromeTitleEditing(editing, true)).toBe(editing);
  });

  it('withdraws the report when availability is lost or the Space is replaced', () => {
    expect(chromeTitleEditing(editing, 1, false)).toEqual(idle);
    expect(chromeTitleEditing(editing, 2, true)).toEqual({ replacementEpoch: 2, editing: false });
    expect(chromeTitleEditing(idle, 1, false)).toBe(idle);
  });
});
