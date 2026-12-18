import type { Edge } from '@xyflow/react';
import type { ResourceId } from '@project/core';
import { edgeSelectionOf, sameEdgeSubject, type EdgeSubject } from './render-adapter';

export function occurrenceElements(
  canvas: HTMLElement | null,
  nodeIdOf: (id: ResourceId) => string = (id) => id,
) {
  const find = (selector: string) => canvas?.querySelector<HTMLElement>(selector) ?? null;
  const node = (id: string) => find(`.react-flow__node[data-id="${CSS.escape(id)}"]`);
  return {
    canvas,
    node,
    resource: (id: ResourceId) => node(nodeIdOf(id)),
    actions: (nodeId: string) =>
      find(`[data-resource-rail-for="${CSS.escape(nodeId)}"] [data-slot="entity-actions-trigger"]`),
    edge(target: EdgeSubject, drawnEdges: readonly Edge[]) {
      const drawn = drawnEdges.find((candidate) => {
        const subject = edgeSelectionOf(candidate);
        return (
          candidate.source === nodeIdOf(target.edge.from) &&
          subject !== null &&
          sameEdgeSubject(subject, target)
        );
      });
      return drawn
        ? (canvas?.querySelector<SVGElement>(
            `.react-flow__edge[data-id="${CSS.escape(drawn.id)}"]`,
          ) ?? null)
        : null;
    },
  };
}
