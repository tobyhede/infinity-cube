import type { ClaimChain, DrawingKey } from './plugin-host/claim-chain';

export function editingPluginBody(chain: ClaimChain, lent: ReadonlySet<DrawingKey>): boolean {
  return chain.holders.some((held) => {
    const drawing = held.at(-1);
    return drawing !== undefined && !lent.has(drawing.key);
  });
}
