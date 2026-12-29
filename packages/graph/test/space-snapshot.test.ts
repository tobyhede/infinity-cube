import { describe, expect, it } from 'vitest';
import { type SpaceSnapshot } from '@project/core';
import { isOfKind } from '@project/plugins/testing';
import { loadSpaceSnapshot } from '../src/index';
import { uuid } from './resource-files';
import { textRef } from './text-asset';

const SPACE_ID = uuid('00000000-0000-4000-8000-000000000001');
const RESOURCE_A = uuid('00000000-0000-4000-8000-000000000002');
const RESOURCE_B = uuid('00000000-0000-4000-8000-000000000003');
const GRAPH_ID = uuid('00000000-0000-4000-8000-000000000004');
const MAP_ID = uuid('00000000-0000-4000-8000-000000000022');

const snapshot: SpaceSnapshot = {
  id: SPACE_ID,
  document: {
    version: 1,
    title: 'Snapshot space',
    maps: [
      {
        id: MAP_ID,
        title: 'Working',
        kind: 'positioned',
        positions: {
          [RESOURCE_A]: { x: 0, y: 0 },
          [RESOURCE_B]: { x: 320, y: 0 },
        },
        graphs: [{ id: GRAPH_ID, title: 'Main', edges: [{ from: RESOURCE_A, to: RESOURCE_B }] }],
      },
    ],
  },
  resources: [
    {
      id: RESOURCE_A,
      document: { title: 'A', kind: 'markdown', content: { url: textRef('Body A') } },
    },
    {
      id: RESOURCE_B,
      document: { title: 'B', kind: 'markdown', content: { url: textRef('Body B') } },
    },
  ],
};

describe('loadSpaceSnapshot', () => {
  it('refuses NUL in a key the snapshot schema would strip', () => {
    expect(loadSpaceSnapshot({ ...snapshot, extra: { 'a\0b': 1 } })).toMatchObject({
      ok: false,
      errors: [{ kind: 'invalid-shape', at: { file: 'space.json', field: 'extra' } }],
    });
  });

  it('reports NUL alone before document and schema faults', () => {
    expect(loadSpaceSnapshot({ document: { graphs: [], title: 'a\0b' } })).toMatchObject({
      ok: false,
      errors: [{ kind: 'invalid-shape', at: { file: 'space.json', field: 'title' } }],
    });
  });

  it('continues past a cycle in an extra field when scanning raw input', () => {
    type Cycle = { self?: Cycle };
    const extra: Cycle = {};
    extra.self = extra;
    expect(loadSpaceSnapshot({ ...snapshot, extra, later: 'a\0b' })).toMatchObject({
      ok: false,
      errors: [{ kind: 'invalid-shape', at: { file: 'space.json', field: 'later' } }],
    });
  });

  it('locates NUL in an in-memory Title', () => {
    expect(
      loadSpaceSnapshot({ ...snapshot, document: { ...snapshot.document, title: 'a\0b' } }),
    ).toMatchObject({
      ok: false,
      errors: [{ kind: 'invalid-shape', at: { file: 'space.json', field: 'title' } }],
    });
  });

  it.each([
    {
      where: 'a Resource Title',
      document: { title: 'a\0b', kind: 'markdown', content: { url: textRef('Body B') } },
      field: 'title',
    },
    {
      where: 'a key in Resource content',
      document: { title: 'B', kind: 'vnd.example.note', content: { 'a\0b': 1 } },
      field: 'content',
    },
  ])('locates NUL in $where at its Resource file', ({ document, field }) => {
    const resources = snapshot.resources.map((resource) =>
      resource.id === RESOURCE_B ? { ...resource, document } : resource,
    );
    expect(loadSpaceSnapshot({ ...snapshot, resources })).toMatchObject({
      ok: false,
      errors: [{ kind: 'invalid-shape', at: { file: `resources/${RESOURCE_B}.json`, field } }],
    });
  });

  it('rejects a stored document that still carries a Space-level graphs array', () => {
    // The same pre-parse check `loadSpace` runs, reached through the other
    // intake — so a stale producer cannot commit one either. A commit validates
    // through here, so this is what stops it becoming stored state.
    const result = loadSpaceSnapshot({
      ...snapshot,
      document: {
        ...snapshot.document,
        graphs: [{ id: GRAPH_ID, title: 'Main', edges: [] }],
      },
    });

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.errors).toHaveLength(1);
    expect(result.errors[0]?.kind).toBe('retired-space-graphs');
  });

  it('refuses the infinite geometry a JSON numeric overflow decodes to', () => {
    const encoded = JSON.stringify(snapshot).replace('"x":320', '"x":1e400');
    expect(encoded).toContain('1e400');
    const result = loadSpaceSnapshot(JSON.parse(encoded));

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.errors[0]?.kind).toBe('invalid-shape');
    expect(result.errors[0]?.message).toContain(`positions.${RESOURCE_B}.x`);
  });

  it('refuses an infinite remembered Open Size', () => {
    const firstMap = snapshot.document.maps?.[0];
    if (firstMap === undefined) throw new Error('fixture has a Map');
    const result = loadSpaceSnapshot({
      ...snapshot,
      document: {
        ...snapshot.document,
        maps: [
          {
            ...firstMap,
            positions: {
              ...firstMap.positions,
              [RESOURCE_A]: { x: 0, y: 0, size: { width: Infinity, height: 146 } },
            },
          },
        ],
      },
    });

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.errors[0]?.kind).toBe('invalid-shape');
  });

  it('reports an invalid persistence shape without constructing a Space', () => {
    const result = loadSpaceSnapshot({ ...snapshot, id: 'space' });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.errors[0]?.kind).toBe('invalid-shape');
    expect(result.errors[0]?.message).toContain('id');
  });

  /**
   * The format a caller reports a snapshot refusal with. Never
   * `parsed.error.message`: that is Zod's entire serialized issue array as one
   * string, a JSON document nested inside a field the client renders as a
   * sentence. A located refusal is what `docs/agents/http.md` pins
   * under "A wire codec throws prose, not Zod".
   *
   * The *shape* is pinned, not the sentence: a located field path, then Zod's
   * own reason, whatever wording a version of Zod gives it.
   */
  it('locates an invalid shape in prose rather than dumping Zod', () => {
    const result = loadSpaceSnapshot({
      ...snapshot,
      resources: [
        { id: RESOURCE_A, document: { kind: 'markdown', content: { url: textRef('Body A') } } },
      ],
    });

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.errors.map(({ kind }) => kind)).toEqual(['invalid-shape']);

    const message = result.errors.map((error) => error.message).join('\n');
    expect(message).toMatch(/^resources\.0\.document\.title: \S/);
    expect(message.startsWith('[')).toBe(false);
    // SAFETY: `JSON.parse` returns `any`; narrowing to `unknown` only stops
    // that `any` from leaking into the assertion above — this call is
    // expected to throw regardless of what it would otherwise have returned.
    expect(() => JSON.parse(message) as unknown).toThrow();
  });

  it('builds the validated indexed Space consumed by graph logic', () => {
    const result = loadSpaceSnapshot(snapshot);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.space.id).toBe(SPACE_ID);
    const resource = result.space.lookup.resource(RESOURCE_A);
    expect(resource !== undefined && isOfKind(resource, 'markdown') && resource.content.url).toBe(
      textRef('Body A'),
    );
    expect(result.space.lookup.graph(GRAPH_ID)?.graph.title).toBe('Main');
  });

  it('returns the parsed snapshot accepted by intake', () => {
    // The parsed value and not the argument: a Map written without its
    // `kind` is the shape `mapSchema` fills in, so a snapshot carrying the
    // default back is the parse's own answer rather than the input echoed.
    const { kind: _kind, ...authoredMap } = snapshot.document.maps![0]!;
    const result = loadSpaceSnapshot({
      ...snapshot,
      document: { ...snapshot.document, maps: [authoredMap] },
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.snapshot).toEqual(snapshot);
  });

  it('rejects a stored document carrying a key the shape does not declare', () => {
    // `spaceFileObjectSchema` is strict and `.omit()` carries the mode, so the
    // stored door answers an undeclared key the way the file door does — which
    // is what stops a stale producer committing one. The key here is arbitrary,
    // because the refusal is by policy rather than by name (ADR 0056).
    const result = loadSpaceSnapshot({
      ...snapshot,
      document: { ...snapshot.document, undeclaredKey: MAP_ID },
    });

    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.errors[0]?.kind).toBe('invalid-shape');
  });

  it('canonicalizes backend resource order by title and id', () => {
    const reversed = { ...snapshot, resources: [...snapshot.resources].reverse() };
    const fromOriginal = loadSpaceSnapshot(snapshot);
    const fromReversed = loadSpaceSnapshot(reversed);
    expect(fromOriginal.ok).toBe(true);
    expect(fromReversed.ok).toBe(true);
    if (!fromOriginal.ok || !fromReversed.ok) return;

    expect(fromReversed.space.resources.map((resource) => resource.id)).toEqual(
      fromOriginal.space.resources.map((resource) => resource.id),
    );
    expect(fromReversed.space.resources.map((resource) => resource.id)).toEqual([
      RESOURCE_A,
      RESOURCE_B,
    ]);
  });
});
