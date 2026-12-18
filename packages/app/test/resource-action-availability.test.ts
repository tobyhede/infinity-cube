import { describe, expect, it } from 'vitest';
import { uuidSchema } from '@project/core';
import type { EntityAction } from '@project/ui';
import { createPluginGate } from '../src/plugin-host/plugin-gate';
import {
  protectionReason,
  removalReason,
  unavailableFor,
} from '../src/resource-action-availability';

const MAP = uuidSchema.parse('00000000-0000-4000-8000-000000000001');
const OTHER_MAP = uuidSchema.parse('00000000-0000-4000-8000-000000000002');

describe('what an open source edit makes unavailable', () => {
  it('draws an item unavailable for a reason, and leaves it as it is without one', () => {
    const item: EntityAction = {
      id: 'remove-from-map',
      label: 'Remove from Map',
      onSelect: () => 'done',
    };
    expect(unavailableFor(item, undefined)).toBe(item);
    expect(unavailableFor(item, 'Close the “Note” tab first.')).toEqual({
      ...item,
      disabled: true,
      description: 'Close the “Note” tab first.',
      shortcut: undefined,
    });
  });

  it('names the tab only for a removal from the Map the edit is drawn on', () => {
    const gate = createPluginGate();
    expect(protectionReason(gate, ['note'], MAP)).toBeUndefined();
    gate.claim(
      [{ resource: 'note', mapId: MAP, title: () => 'Note', key: Symbol() }],
      () => null,
      true,
    );
    expect(protectionReason(gate, ['note'], MAP)).toBe('Close the “Note” tab first.');
    expect(protectionReason(gate, ['note'], OTHER_MAP)).toBeUndefined();
    expect(protectionReason(gate, ['other'], MAP)).toBeUndefined();
  });

  it('collects the selection a removal takes along only while a source edit is open', () => {
    const gate = createPluginGate();
    const collected: string[] = [];
    const alongside = () => {
      collected.push('scan');
      return ['note'];
    };
    expect(removalReason(gate, gate.sourceEdits(), 'other', alongside, MAP)).toBeUndefined();
    expect(collected).toEqual([]);
    gate.claim(
      [{ resource: 'note', mapId: MAP, title: () => 'Note', key: Symbol() }],
      () => null,
      true,
    );
    expect(removalReason(gate, gate.sourceEdits(), 'other', alongside, MAP)).toBe(
      'Close the “Note” tab first.',
    );
    expect(collected).toEqual(['scan']);
  });
});
