import type { ResourceId } from '@project/core';
import type { EditorSizing } from '@project/resource-api/view';
import type { ClaimChain, DrawingKey, Embedding } from './plugin-host/claim-chain';
import { editorsOn } from './plugin-host/plugin-gate';

interface EditorNode {
  readonly data: { readonly resourceId: ResourceId };
}

export function canvasEditors(
  chain: ClaimChain,
  editors: ReadonlyMap<DrawingKey, EditorSizing>,
  embeddedIn: Embedding | undefined,
  nodes: readonly EditorNode[],
): ReadonlyMap<ResourceId, EditorSizing> {
  const editing = editorsOn(chain, editors, embeddedIn ?? []);
  const visible = new Map<ResourceId, EditorSizing>();
  for (const {
    data: { resourceId },
  } of nodes) {
    const editor = editing.get(resourceId);
    if (editor !== undefined) visible.set(resourceId, editor);
  }
  return visible;
}

export function editingPluginBody(chain: ClaimChain, lent: ReadonlySet<DrawingKey>): boolean {
  return chain.holders.some((held) => {
    const drawing = held.at(-1);
    return drawing !== undefined && !lent.has(drawing.key);
  });
}
