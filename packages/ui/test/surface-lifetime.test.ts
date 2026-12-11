import { describe, expect, it, vi } from 'vitest';
import type { PluginHostClaim } from '../src/plugin-catalog';
import { createSurfaceLifetime, drawnClaim, selectWhileDrawn } from '../src/surface-lifetime';

/**
 * The lifetime every Map and embedded surface mints: a drawing of its own, and
 * the latest Claim handed out through it, whose `unmount` tells the host once
 * that the surface is gone when it ends.
 */

const claim = () => {
  const unmount = vi.fn();
  const held: PluginHostClaim = {
    release: () => undefined,
    unmount,
    exclusively: () => Promise.resolve<'busy'>('busy'),
  };
  return { held, unmount };
};

describe('a surface lifetime', () => {
  it('tells the host once that it is gone, through the latest Claim it holds', () => {
    const lifetime = createSurfaceLifetime();
    const first = claim();
    const second = claim();
    lifetime.hold(first.held);
    lifetime.hold(second.held);
    expect(first.unmount).not.toHaveBeenCalled();

    lifetime.end();
    lifetime.begin();
    lifetime.end();

    expect(first.unmount).not.toHaveBeenCalled();
    expect(second.unmount).toHaveBeenCalledTimes(1);
  });

  it('is drawn until it ends and again once it begins', () => {
    const lifetime = createSurfaceLifetime();
    expect(lifetime.drawn()).toBe(true);
    lifetime.end();
    expect(lifetime.drawn()).toBe(false);
    lifetime.begin();
    expect(lifetime.drawn()).toBe(true);
  });

  it('mints a drawing of its own for each surface', () => {
    expect(createSurfaceLifetime().drawing).not.toBe(createSurfaceLifetime().drawing);
  });
});

describe('selecting a parked edit through a surface (ADR 0193)', () => {
  it('selects only while the surface is drawn', () => {
    const lifetime = createSurfaceLifetime();
    const selectEdit = vi.fn(() => true);
    const select = selectWhileDrawn(lifetime, selectEdit);
    expect(select?.(lifetime.drawing)).toBe(true);
    lifetime.end();
    expect(select?.(lifetime.drawing)).toBe(false);
    expect(selectEdit).toHaveBeenCalledTimes(1);
    expect(selectWhileDrawn(lifetime, undefined)).toBeUndefined();
  });
});

describe('where a drawing stands as the Editor Drawer reads it (ADR 0193)', () => {
  const says = () => 'this-drawing' as const;
  it.each([
    { case: 'it holds the Claim', claimHolder: says, holder: 'this-drawing', claim: 'selected' },
    {
      case: 'another drawing holds it',
      claimHolder: says,
      holder: 'another-drawing',
      claim: 'parked',
    },
    {
      case: 'the host says nothing of the Claim',
      claimHolder: undefined,
      holder: 'none',
      claim: 'unsaid',
    },
  ] as const)('is $claim where $case', ({ claimHolder, holder, claim }) => {
    expect(drawnClaim(claimHolder, holder)).toBe(claim);
  });
});
