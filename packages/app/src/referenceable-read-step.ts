import type { SpaceSummary } from '@project/persistence';

export interface ReferenceableReadState {
  readonly epoch: number | null;
  readonly token: number;
}

type ReadEvent =
  | { readonly kind: 'read'; readonly epoch: number }
  | { readonly kind: 'answered'; readonly token: number; readonly spaces: readonly SpaceSummary[] }
  | { readonly kind: 'failed'; readonly token: number };

type ReadStep =
  | { readonly kind: 'unchanged'; readonly state: ReferenceableReadState }
  | { readonly kind: 'request'; readonly state: ReferenceableReadState }
  | {
      readonly kind: 'install';
      readonly state: ReferenceableReadState;
      readonly spaces: readonly SpaceSummary[];
    };

export function referenceableReadStep(last: ReferenceableReadState, event: ReadEvent): ReadStep {
  if (event.kind === 'read') {
    if (last.epoch === event.epoch) return { kind: 'unchanged', state: last };
    return { kind: 'request', state: { epoch: event.epoch, token: last.token + 1 } };
  }
  if (event.token !== last.token) return { kind: 'unchanged', state: last };
  if (event.kind === 'answered') return { kind: 'install', state: last, spaces: event.spaces };
  return { kind: 'install', state: { ...last, epoch: null }, spaces: [] };
}
