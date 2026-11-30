import type { Edge } from '@xyflow/react';
import { uuidSchema } from '@project/core';
import { EMPTY_ASSET } from '@project/resource-api/domain';
import { describe, expect, it } from 'vitest';
import { decorateEdgeFacts, edgeGraphTitles, edgeResourceTitles } from '../src/edge-decoration';
import { edgeSelectionOf, NO_SELECTION } from '../src/render-adapter';

const graphId = uuidSchema.parse('00000000-0000-4000-8000-000000000001');
const from = uuidSchema.parse('00000000-0000-4000-8000-000000000002');
const to = uuidSchema.parse('00000000-0000-4000-8000-000000000003');
const edge: Edge = {
  id: 'projected',
  source: 'embedded-from',
  target: 'embedded-to',
  type: 'embedded',
  data: { graphId, resourceEdge: { from, to } },
};
const subject = edgeSelectionOf(edge);
const context = {
  activeGraphId: graphId,
  selection: subject ?? NO_SELECTION,
  enabled: true,
  resourceTitles: new Map([
    [from, 'Start'],
    [to, 'End'],
  ]),
  graphTitles: new Map([[graphId, 'Route']]),
};

describe('Edge decoration', () => {
  it('looks up short Resource Titles and Graph Titles by their IDs', () => {
    const resources = edgeResourceTitles([
      { id: from, kind: 'markdown', content: { url: EMPTY_ASSET }, title: 'Start\nDetails' },
      { id: to, kind: 'markdown', content: { url: EMPTY_ASSET }, title: 'End' },
    ]);
    const graphs = edgeGraphTitles([{ id: graphId, title: 'Route', edges: [] }]);

    expect(resources).toEqual(
      new Map([
        [from, 'Start…'],
        [to, 'End'],
      ]),
    );
    expect(graphs).toEqual(new Map([[graphId, 'Route']]));
  });

  it('names and enables an Edge in the Active Graph', () => {
    const result = decorateEdgeFacts(edge, context);
    expect(result.edge).toMatchObject({
      ariaLabel: 'Edge from Start to End in Route',
      selected: true,
      selectable: true,
      focusable: true,
      deletable: true,
    });
    expect(result.focusSubject).toEqual({ kind: 'edge', graphId, edge: { from, to } });
  });

  it('does not retain selection or offer focus for an inactive Edge', () => {
    const result = decorateEdgeFacts(edge, { ...context, activeGraphId: null });
    expect(result.edge).toMatchObject({
      selected: false,
      selectable: false,
      focusable: false,
      deletable: false,
    });
    expect(result.focusSubject).toBeNull();
  });

  it('does not offer actions for an Edge without a subject', () => {
    const result = decorateEdgeFacts({ id: 'other', source: 'a', target: 'b' }, context);
    expect(result.subject).toBeNull();
    expect(result.edge).toMatchObject({
      selected: false,
      selectable: false,
      focusable: false,
      deletable: false,
    });
  });
});
