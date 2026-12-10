import type { ResourceId } from '@project/core';
import type { ClaimChain, DrawingKey, Embedding } from './plugin-host/claim-chain';
import { editorsOn } from './plugin-host/plugin-gate';

interface EditorNode {
  readonly data: { readonly resourceId: ResourceId };
}

export function canvasEditors(
  chain: ClaimChain,
  editors: ReadonlyMap<DrawingKey, true>,
  embeddedIn: Embedding | undefined,
  nodes: readonly EditorNode[],
): ReadonlyMap<ResourceId, true> {
  const editing = editorsOn(chain, editors, embeddedIn ?? []);
  const visible = new Map<ResourceId, true>();
  for (const {
    data: { resourceId },
  } of nodes) {
    if (editing.has(resourceId)) visible.set(resourceId, true);
  }
  return visible;
}

export function editingPluginBody(chain: ClaimChain, lent: ReadonlySet<DrawingKey>): boolean {
  return chain.holders.some((held) => {
    const drawing = held.at(-1);
    return drawing !== undefined && !lent.has(drawing.key);
  });
}
