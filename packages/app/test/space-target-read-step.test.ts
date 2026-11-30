import { uuidSchema } from '@project/core';
import { describe, expect, it } from 'vitest';
import {
  cancelTargetRead,
  NO_SPACE_RESOURCE_TARGETS,
  settleTargetRead,
  targetReadStep,
  visibleStoredTargets,
} from '../src/space-target-read-step';
import { openDerivationSpace } from './app-derivation-fixtures';

const target = uuidSchema.parse('00000000-0000-4000-8000-000000000001');
const entries: readonly never[] = [];
const idle = { requested: null, generation: 0, entries };

describe('Space target read step', () => {
  it('reads each set once and leaves a repeated request unchanged', () => {
    const first = targetReadStep(idle, [target], entries);
    expect(first.ids).toEqual([target]);
    const repeated = targetReadStep(first.state, [target], entries);
    expect(repeated.ids).toEqual([]);
    expect(repeated.state).toBe(first.state);
  });

  it('invalidates pending reads when the references disappear or the hook unmounts', () => {
    const first = targetReadStep(idle, [target], entries);
    const empty = targetReadStep(first.state, [], entries);
    expect(empty.ids).toEqual([]);
    expect(settleTargetRead(empty.state, first.state.generation, [])).toBeNull();
    const unmounted = cancelTargetRead(first.state);
    expect(settleTargetRead(unmounted, first.state.generation, [])).toBeNull();
    expect(targetReadStep(unmounted, [target], entries).ids).toEqual([target]);
  });

  it('allows another read of the same references when a current read failed', () => {
    const first = targetReadStep(idle, [target], entries);
    const read = first.state;
    expect(settleTargetRead(read, read.generation, [])).toBe(read);
    const failed = settleTargetRead(read, read.generation, [{ id: target, answered: false }]);
    expect(failed?.requested).toBeNull();
  });

  it('asks for the same referenced Space again when its composed entry is removed', () => {
    const composed = openDerivationSpace();
    const ids = [composed.id];
    const first = targetReadStep(idle, ids, [composed]);
    const afterClose = targetReadStep(first.state, ids, entries);

    expect(afterClose.ids).toBe(ids);
    expect(afterClose.state.generation).toBe(first.state.generation + 1);
    expect(settleTargetRead(afterClose.state, first.state.generation, [])).toBeNull();
  });

  it('clears stored targets when the last reference is removed and otherwise keeps identity', () => {
    const stored = new Map([[target, { id: target, title: 'Stored', maps: [] }]]);

    expect(visibleStoredTargets([], stored)).toBe(NO_SPACE_RESOURCE_TARGETS);
    expect(visibleStoredTargets([target], stored)).toBe(stored);
    expect(visibleStoredTargets([], NO_SPACE_RESOURCE_TARGETS)).toBe(NO_SPACE_RESOURCE_TARGETS);
  });
});
