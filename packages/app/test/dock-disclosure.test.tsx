import { useState, type ReactNode } from 'react';
import { act, renderHook } from '@testing-library/react';
import { expect, it } from 'vitest';
import { DockDisclosureContext, useDockDisclosure } from '../src/components/command-dock-shared';

function Dock({ children }: { readonly children: ReactNode }) {
  const [openId, setOpenId] = useState<string | null>(null);
  return (
    <DockDisclosureContext.Provider value={{ openId, setOpenId }}>
      {children}
    </DockDisclosureContext.Provider>
  );
}

it('keeps the Graph menu open when the previous Map menu dismisses late', () => {
  const { result } = renderHook(() => ({ map: useDockDisclosure(), graph: useDockDisclosure() }), {
    wrapper: Dock,
  });
  act(() => result.current.map.onOpenChange(true));
  expect(result.current.map.open).toBe(true);
  act(() => {
    result.current.graph.onOpenChange(true);
    result.current.map.onOpenChange(false);
  });
  expect(result.current.map.open).toBe(false);
  expect(result.current.graph.open).toBe(true);
  act(() => result.current.graph.onOpenChange(false));
  expect(result.current.graph.open).toBe(false);
});
