import { useState } from 'react';
import {
  resourcesDisclosureState,
  type AddressedMap,
  type ResourcesDisclosure,
  type ResourcesDisclosureState,
} from './resources-disclosure-state';

export { revealStep } from './resources-disclosure-state';
export type { AddressedMap, ResourcesDisclosure } from './resources-disclosure-state';

/**
 * The outstanding request that the Dock disclose its Resources list, if any.
 *
 * **A request, not the open state** — the Dock owns whether the list is open,
 * because it owns the one slot that keeps its disclosures exclusive
 * (`DockResourcesList`). A fresh object per request is the signal; an equal one
 * recomputed by an unrelated Edit reopens nothing the reader has closed.
 *
 * A withdrawn list takes its outstanding request with it, or the list would
 * reopen itself — and take focus — the moment authoring came back. Both rules
 * are render-time transitions rather than effects, so neither draws a frame
 * behind the state it answers.
 */
export function useResourcesDisclosure(
  available: boolean,
  address: AddressedMap,
): ResourcesDisclosure | null {
  const [last, setLast] = useState<ResourcesDisclosureState>({ disclose: null, revealed: null });
  const next = resourcesDisclosureState(last, available, address);
  if (next !== last) setLast(next);
  return next.disclose;
}
