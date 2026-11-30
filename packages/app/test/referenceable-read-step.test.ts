import { describe, expect, it } from 'vitest';
import { referenceableReadStep } from '../src/referenceable-read-step';

describe('referenceable Spaces read step', () => {
  const idle = { epoch: null, token: 0 };

  it('requests a new epoch and leaves a repeated epoch unchanged', () => {
    const next = referenceableReadStep(idle, { kind: 'read', epoch: 2 });
    expect(next).toEqual({ kind: 'request', state: { epoch: 2, token: 1 } });
    const repeat = referenceableReadStep(next.state, { kind: 'read', epoch: 2 });
    expect(repeat.kind).toBe('unchanged');
    expect(repeat.state).toBe(next.state);
  });

  it('ignores overtaken settlements and permits retry after the current failure', () => {
    const active = { epoch: 2, token: 3 };
    expect(referenceableReadStep(active, { kind: 'failed', token: 2 }).state).toBe(active);
    expect(referenceableReadStep(active, { kind: 'answered', token: 2, spaces: [] }).kind).toBe(
      'unchanged',
    );
    expect(referenceableReadStep(active, { kind: 'answered', token: 3, spaces: [] })).toEqual({
      kind: 'install',
      state: active,
      spaces: [],
    });
    const failed = referenceableReadStep(active, { kind: 'failed', token: 3 });
    expect(failed).toEqual({ kind: 'install', state: { epoch: null, token: 3 }, spaces: [] });
    expect(referenceableReadStep(failed.state, { kind: 'read', epoch: 2 }).kind).toBe('request');
  });
});
