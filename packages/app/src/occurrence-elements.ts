import type { Edge } from '@xyflow/react';
import type { ResourceId } from '@project/core';
import type { EdgeCaretTarget } from './edge-authoring';
import { edgeSelectionOf, sameEdgeSubject, type EdgeSubject } from './render-adapter';

/**
 * Finds what one Occurrence draws, as live elements, read afresh on each call.
 *
 * Every Occurrence in a Space shares one `canvas`; its node ids tell them
 * apart. `nodeIdOf` gives this Occurrence's node id for a Resource: the
 * Resource's own id on the Canvas Map, the default, and the id
 * `embeddedNodeId` makes in a drawn Map. `node` and `actions` take that node id
 * directly. A target this Occurrence does not draw is `null`, never a sibling's
 * element (`canvas-continuation.test.tsx`, `resolves the %s Edge until that
 * drawing disappears`); where the caret goes then is the caller's decision.
 */
export function occurrenceElements(
  canvas: HTMLElement | null,
  nodeIdOf: (id: ResourceId) => string = (id) => id,
) {
  const find = (selector: string) => canvas?.querySelector<HTMLElement>(selector) ?? null;
  const node = (id: string) => find(`.react-flow__node[data-id="${CSS.escape(id)}"]`);
  const resource = (id: ResourceId) => node(nodeIdOf(id));
  const edge = (target: EdgeSubject, drawnEdges: readonly Edge[]) => {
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
  };
  return {
    canvas,
    node,
    resource,
    actions: (nodeId: string) =>
      find(`[data-resource-rail-for="${CSS.escape(nodeId)}"] [data-slot="entity-actions-trigger"]`),
    edge,
    /** Where a caret target is drawn, or the canvas when this drawing does not draw it. */
    caret(target: EdgeCaretTarget, drawnEdges: readonly Edge[]): HTMLElement | SVGElement | null {
      if (target.kind === 'canvas') return canvas;
      const drawn =
        target.kind === 'resource' ? resource(target.resourceId) : edge(target, drawnEdges);
      return drawn ?? canvas;
    },
  };
}
