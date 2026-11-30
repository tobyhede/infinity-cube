import type { Edge } from '@xyflow/react';
import {
  shortTitle,
  type Graph,
  type GraphId,
  type Resource,
  type ResourceId,
} from '@project/core';
import {
  edgeSelectionOf,
  sameSelection,
  type CanvasSelection,
  type EdgeSelection,
} from './render-adapter';

export function edgeResourceTitles(
  resources: readonly Resource[],
): ReadonlyMap<ResourceId, string> {
  return new Map(resources.map((resource) => [resource.id, shortTitle(resource.title)]));
}

export function edgeGraphTitles(graphs: readonly Graph[]): ReadonlyMap<GraphId, string> {
  return new Map(graphs.map((graph) => [graph.id, graph.title]));
}

interface EdgeDecorationContext {
  readonly enabled: boolean;
  readonly activeGraphId: GraphId | null;
  readonly selection: CanvasSelection;
  readonly resourceTitles: ReadonlyMap<ResourceId, string>;
  readonly graphTitles: ReadonlyMap<GraphId, string>;
}

interface EdgeDecoration {
  readonly edge: Edge;
  readonly subject: EdgeSelection | null;
  readonly focusSubject: EdgeSelection | null;
}

export function decorateEdgeFacts(edge: Edge, context: EdgeDecorationContext): EdgeDecoration {
  const subject = edgeSelectionOf(edge);
  const interactive =
    context.enabled && subject !== null && subject.graphId === context.activeGraphId;
  const facts = {
    selected: interactive && sameSelection(context.selection, subject),
    selectable: interactive,
    focusable: interactive,
    deletable: interactive,
  };
  if (subject === null) return { edge: { ...edge, ...facts }, subject, focusSubject: null };
  const {
    edge: { from, to },
    graphId,
  } = subject;
  const fromName = context.resourceTitles.get(from) ?? from;
  const toName = context.resourceTitles.get(to) ?? to;
  const graphTitle = context.graphTitles.get(graphId) ?? 'this Graph';
  return {
    subject,
    focusSubject: interactive ? subject : null,
    edge: { ...edge, ...facts, ariaLabel: `Edge from ${fromName} to ${toName} in ${graphTitle}` },
  };
}
