import { uuidSchema } from '@project/core';
import { describe, expect, it } from 'vitest';
import { cancelTargetRead, settleTargetRead, targetReadStep } from '../src/space-target-read-step';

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
});
