import { useLayoutEffect, useState } from 'react';
import type { EditorDrawerInset } from '@project/ui';
import { watchDockInset, type DockFrame } from './editor-drawer-inset';

/**
 * The inset of the Command Dock drawn inside `container`, measured again
 * whenever the Dock is docked to another slot (`docked`, as the Dock reports it).
 */
export function useCommandDockInset(
  container: HTMLElement | null,
  docked: DockFrame | null,
): EditorDrawerInset {
  const [inset, setInset] = useState<EditorDrawerInset>({});
  useLayoutEffect(() => watchDockInset(container, docked, setInset), [container, docked]);
  return inset;
}
