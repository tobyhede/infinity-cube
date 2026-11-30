import { uuidSchema } from '@project/core';
import { describe, expect, it } from 'vitest';
import { drawnEmbeddingReport } from '../src/map-embedding/map-embedding';

describe('drawn embedding report', () => {
  it('reports drawn node identities in order without changing the requests or readiness', () => {
    const spaceId = uuidSchema.parse('00000000-0000-4000-8000-000000000001');
    const requests = [{ parent: { id: 'a' }, spaceId, mapId: 'map', graphId: 'graph' }];
    const report = drawnEmbeddingReport([{ id: 'b' }, { id: 'a' }], requests, false);
    expect(report.nodeIds).toEqual(['b', 'a']);
    expect(report.requests).toBe(requests);
    expect(report.ready).toBe(false);
  });
});
