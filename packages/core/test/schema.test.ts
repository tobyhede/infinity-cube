import { describe, expect, it } from 'vitest';
import type { ZodIssue } from 'zod';
import {
  EDGE_TITLE_ONE_LINE,
  GRAPH_HEAD_SHAPES,
  DEFAULT_RESOURCE_SHAPE,
  RESOURCE_SHAPES,
  graphEdgeSchema,
  graphSchema,
  resourceDocumentSchema,
  resourceFileSchema,
  resourcePlacementSchema,
  resourceSchema,
  resourceSize,
  spaceFileSchema,
  uuidSchema,
} from '../src/index';
import { isOfKind } from '@project/plugins/testing';

const MAIN = {
  id: '00000000-0000-4000-8000-000000000004',
  title: 'Main',
  edges: [
    { from: '00000000-0000-4000-8000-000000000002', to: '00000000-0000-4000-8000-000000000003' },
  ],
};

/** The Map that owns `MAIN`; positions are its Resource membership (ADR 0040). */
const WORKING = {
  id: '00000000-0000-4000-8000-000000000010',
  title: 'Working',
  kind: 'positioned',
  positions: {
    '00000000-0000-4000-8000-000000000002': { x: 0, y: 0 },
    '00000000-0000-4000-8000-000000000003': { x: 320, y: -40 },
  },
  graphs: [MAIN],
};

const validSpaceFile = {
  version: 1,
  id: '00000000-0000-4000-8000-000000000001',
  title: 'Test deck',
  maps: [WORKING],
};

/** A map carrying one graph, for cases that vary only the graph. */
const withGraphs = (graphs: unknown[]) => ({
  ...validSpaceFile,
  maps: [{ ...WORKING, graphs }],
});

describe('space file schema', () => {
  it('nests a Graph under the Map that owns it, with no Space-level collection', () => {
    // A Graph is an owned value of one Map, so a parsed file has no Space-level
    // array. A file carrying one is rejected rather than half-read — by
    // `loadSpace`, not here: declaring the key in this schema would put it in
    // the inferred document type the HTTP contract is checked against. The
    // rejection is a pre-parse check beside the version answer; `space.test.ts`
    // covers it.
    const file = spaceFileSchema.parse({
      version: 1,
      id: '00000000-0000-4000-8000-000000000001',
      title: 'Test deck',
      maps: [
        {
          id: '00000000-0000-4000-8000-000000000010',
          title: 'Working',
          positions: {
            '00000000-0000-4000-8000-000000000002': { x: 0, y: 0 },
            '00000000-0000-4000-8000-000000000003': { x: 320, y: -40 },
          },
          graphs: [
            {
              id: '00000000-0000-4000-8000-000000000004',
              title: 'Main',
              edges: [
                {
                  from: '00000000-0000-4000-8000-000000000002',
                  to: '00000000-0000-4000-8000-000000000003',
                },
              ],
            },
          ],
        },
      ],
    });

    expect('graphs' in file).toBe(false);
    expect(file.maps?.[0]?.graphs.map((graph) => graph.title)).toEqual(['Main']);
  });

  it('requires the space to name itself', () => {
    // An id is optional only in import input (ADR 0030); the space file
    // itself requires one.
    const { id: _id, ...withoutId } = validSpaceFile;
    const result = spaceFileSchema.safeParse(withoutId);
    expect(result.success).toBe(false);
    if (!result.success) expect(result.error.issues[0]?.path).toEqual(['id']);
  });

  it('rejects an empty space id', () => {
    expect(spaceFileSchema.safeParse({ ...validSpaceFile, id: '' }).success).toBe(false);
  });

  it('parses a valid space file', () => {
    const file = spaceFileSchema.parse(validSpaceFile);
    expect(file.title).toBe('Test deck');
    expect(file.maps?.[0]?.graphs).toHaveLength(1);
  });

  it('rejects an undeclared key rather than opening on a Map its author did not name', () => {
    // If the schema stripped rather than refused, a file naming its opening Map
    // under a key the schema does not declare would reach `workingSpace`, which
    // adopts `maps[0]` and commits it — the author's stated Map silently
    // replaced and then written back.
    //
    // The key below is arbitrary on purpose. Rejection is by policy and not by
    // name, so neither the schema nor this test spells a particular key; a test
    // that did would be the codebase carrying knowledge of a shape that cannot
    // reach it, which is what ADR 0056 forbids.
    const result = spaceFileSchema.safeParse({
      ...validSpaceFile,
      undeclaredKey: '00000000-0000-4000-8000-000000000010',
    });
    expect(result.success).toBe(false);
  });

  it('holds no resources — a resource exists because its file does (ADR 0020)', () => {
    // Strict, so the array is refused rather than dropped, and nothing can
    // half-load from it.
    const result = spaceFileSchema.safeParse({
      ...validSpaceFile,
      resources: [
        { id: '00000000-0000-4000-8000-000000000002', title: 'A', content: 'resources/a.md' },
      ],
    });
    expect(result.success).toBe(false);
  });

  it('rejects version 2, which put the graphs beside the maps instead of in them', () => {
    // The disposable pre-release shape. InfinityCube is unreleased, so it has no
    // compatibility claim on the first-public one and is rejected, not migrated
    // (ADR 0040). `loadSpace` says so in one error; here it is the literal.
    const result = spaceFileSchema.safeParse({
      version: 2,
      id: '00000000-0000-4000-8000-000000000001',
      title: 'Old space',
      graphs: [MAIN],
      maps: [
        {
          id: '00000000-0000-4000-8000-000000000010',
          title: 'Working',
          positions: { '00000000-0000-4000-8000-000000000002': { x: 0, y: 0 } },
          activeGraph: '00000000-0000-4000-8000-000000000004',
        },
      ],
    });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues.some((issue) => issue.path.join('.') === 'version')).toBe(true);
    }
  });

  it('rejects slug identity everywhere an id appears', () => {
    const result = spaceFileSchema.safeParse({
      version: 1,
      id: 'space',
      title: 'Old space',
      maps: [
        {
          id: 'working',
          title: 'Working',
          positions: { a: { x: 0, y: 0 } },
          graphs: [{ id: 'main', title: 'Main', edges: [{ from: 'a', to: 'b' }] }],
        },
      ],
      defaultMap: 'working',
    });
    expect(result.success).toBe(false);
  });

  it('rejects a top-level edges array, which graphs replaced', () => {
    // A top-level `edges` array is not part of the document; a graph's own
    // `edges` are a different concept that happens to share the word. A file
    // carrying one is refused rather than read past.
    const result = spaceFileSchema.safeParse({
      ...validSpaceFile,
      edges: [
        {
          id: '00000000-0000-4000-8000-000000000008',
          source: '00000000-0000-4000-8000-000000000002',
          target: '00000000-0000-4000-8000-000000000003',
        },
      ],
    });
    expect(result.success).toBe(false);
  });

  it('accepts a space file with no maps — a new space has no structure yet', () => {
    // It renders; it cannot be presented (ADR 0015). A Map owns at least one
    // Graph, so having no Maps is what having no Graphs is.
    const { maps: _maps, ...withoutMaps } = validSpaceFile;
    expect(spaceFileSchema.safeParse(withoutMaps).success).toBe(true);
    expect(spaceFileSchema.safeParse({ ...validSpaceFile, maps: [] }).success).toBe(true);
  });

  it('rejects a map that owns no graphs — one is the fewest it is created with', () => {
    // Creating a Map creates its initial Graph in the same Edit, and Graph
    // management cannot delete the last (ADR 0040), so none is a state no
    // gesture produces.
    expect(spaceFileSchema.safeParse(withGraphs([])).success).toBe(false);
  });

  it('requires the graphs key on a map, so a dropped array is a shape error', () => {
    const { graphs: _graphs, ...withoutGraphs } = WORKING;
    expect(spaceFileSchema.safeParse({ ...validSpaceFile, maps: [withoutGraphs] }).success).toBe(
      false,
    );
  });

  it('accepts a graph with no edges — a Map mints its initial Graph empty', () => {
    // Creating a Map creates its initial empty Active Graph in the same Edit
    // (ADR 0040), so an edge-less Graph is a state the product produces.
    // Deleting the last Edge of a Graph leaves the same shape.
    const result = spaceFileSchema.safeParse(
      withGraphs([{ id: '00000000-0000-4000-8000-000000000004', title: 'Main', edges: [] }]),
    );
    expect(result.success).toBe(true);
  });

  it('accepts a graph that forks and merges — shape puts no limit on either', () => {
    // Edge-set uniqueness and resolved endpoints need the whole Graph/Space in
    // view, so it lives in `@project/graph`; nothing here should reject a graph.
    const result = spaceFileSchema.safeParse(
      withGraphs([
        {
          id: '00000000-0000-4000-8000-000000000004',
          title: 'Main',
          edges: [
            {
              from: '00000000-0000-4000-8000-000000000002',
              to: '00000000-0000-4000-8000-000000000003',
            },
            {
              from: '00000000-0000-4000-8000-000000000002',
              to: '00000000-0000-4000-8000-000000000005',
            },
            {
              from: '00000000-0000-4000-8000-000000000003',
              to: '00000000-0000-4000-8000-000000000006',
            },
            {
              from: '00000000-0000-4000-8000-000000000005',
              to: '00000000-0000-4000-8000-000000000006',
            },
          ],
        },
      ]),
    );
    expect(result.success).toBe(true);
  });

  it('accepts each of the four head shapes and leaves an absent one absent (ADR 0105)', () => {
    for (const headShape of GRAPH_HEAD_SHAPES) {
      const graph = graphSchema.parse({ ...MAIN, headShape });
      expect(graph.headShape).toBe(headShape);
    }
    expect(GRAPH_HEAD_SHAPES).toEqual(['arrow', 'vee', 'dot', 'diamond']);
    expect(graphSchema.parse(MAIN)).not.toHaveProperty('headShape');
  });

  it('refuses a head shape outside the four, including one that draws no head', () => {
    for (const headShape of ['none', 'tee', 'box', 'Arrow', '', 1, null]) {
      expect(graphSchema.safeParse({ ...MAIN, headShape }).success, String(headShape)).toBe(false);
    }
  });

  it('refuses a Graph carrying a key the format does not declare, rather than stripping it', () => {
    expect(graphSchema.safeParse({ ...MAIN, colour: 'red' }).success).toBe(false);
    expect(spaceFileSchema.safeParse(withGraphs([{ ...MAIN, colour: 'red' }])).success).toBe(false);
  });

  it('rejects an edge missing an endpoint', () => {
    for (const edge of [
      { from: '00000000-0000-4000-8000-000000000002' },
      { to: '00000000-0000-4000-8000-000000000003' },
      { from: '00000000-0000-4000-8000-000000000002', to: '' },
    ]) {
      const result = spaceFileSchema.safeParse(
        withGraphs([{ id: '00000000-0000-4000-8000-000000000004', title: 'Main', edges: [edge] }]),
      );
      expect(result.success).toBe(false);
    }
  });
});

describe('resource file schema', () => {
  const A = '00000000-0000-4000-8000-000000000002';
  const MARKDOWN_FILE = {
    id: A,
    title: 'A',
    kind: 'markdown',
    content: { url: '/assets/47DEQpj8HBSa-_TImW-5JCeuQeRkm5NMpJWZG3hSuFU' },
  };

  /** The messages a refused file prints, in order. */
  const messages = (result: ReturnType<typeof resourceFileSchema.safeParse>): readonly string[] =>
    result.error?.issues.map(({ message }) => message) ?? [];

  it('rejects an empty resource id', () => {
    expect(resourceFileSchema.safeParse({ ...MARKDOWN_FILE, id: '' }).success).toBe(false);
  });

  it('requires an id — a Resource file names the Resource it holds', () => {
    const { id: _id, ...unnamed } = MARKDOWN_FILE;
    expect(resourceFileSchema.safeParse(unnamed).success).toBe(false);
  });

  it('requires a kind, defaulting none', () => {
    const { kind: _kind, ...unkinded } = MARKDOWN_FILE;
    expect(resourceFileSchema.safeParse(unkinded).success).toBe(false);
    expect(resourceFileSchema.safeParse({ id: A, title: 'A', content: {} }).success).toBe(false);
  });

  it('refuses a kind that is not a kind id', () => {
    expect(resourceFileSchema.safeParse({ ...MARKDOWN_FILE, kind: 'a.b' }).success).toBe(false);
    expect(resourceFileSchema.safeParse({ ...MARKDOWN_FILE, kind: '' }).success).toBe(false);
  });

  it('reads a kind no plugin draws whole, its content unread (ADR 0142)', () => {
    const chart = { ...MARKDOWN_FILE, kind: 'chart', content: { series: [1, 2], legend: null } };
    expect(resourceFileSchema.parse(chart)).toEqual(chart);
  });

  it('refuses content a present plugin rejects, though a missing plugin would read it', () => {
    expect(
      resourceFileSchema.safeParse({ ...MARKDOWN_FILE, content: { series: [1, 2] } }).success,
    ).toBe(false);
  });

  it('reads a Markdown Resource file as the URL of the asset holding its text (ADR 0142)', () => {
    expect(resourceFileSchema.parse(MARKDOWN_FILE)).toEqual(MARKDOWN_FILE);
  });

  it('refuses a Markdown Resource file that carries its source, a sidecar or an outside URL', () => {
    for (const content of [
      { source: '# A' },
      { path: `${A}.md`, mediaType: 'text/markdown' },
      { url: 'https://example.com/a.md' },
    ])
      expect(resourceFileSchema.safeParse({ ...MARKDOWN_FILE, content }).success).toBe(false);
  });

  it('refuses a key the envelope does not declare, naming it', () => {
    expect(
      messages(resourceFileSchema.safeParse({ ...MARKDOWN_FILE, description: 'What A is' })),
    ).toEqual(["Unrecognized key(s) in object: 'description'"]);
  });

  it('refuses a key the content does not declare, naming it', () => {
    expect(
      messages(
        resourceFileSchema.safeParse({
          ...MARKDOWN_FILE,
          content: { ...MARKDOWN_FILE.content, description: 'x' },
        }),
      ),
    ).toEqual(["Unrecognized key(s) in object: 'description'"]);
  });

  it('parses a reference resource, which points at a target instead of holding content', () => {
    const reference = resourceFileSchema.parse({
      id: '00000000-0000-4000-8000-000000000007',
      title: 'A, again',
      kind: 'reference',
      content: { target: A },
    });
    expect(isOfKind(reference, 'reference') && reference.content.target).toBe(A);
  });

  it('gives a reference resource no body field at all', () => {
    const reference = resourceSchema.parse({
      id: '00000000-0000-4000-8000-000000000007',
      title: 'A, again',
      kind: 'reference',
      content: { target: A },
    });

    expect('body' in reference).toBe(false);
    if (!isOfKind(reference, 'reference')) throw new Error(`Parsed as ${reference.kind}`);
    expect('body' in reference.content).toBe(false);
  });

  it('parses a Space Resource that names both the Map and the Graph it selects', () => {
    const selected = resourceFileSchema.parse({
      id: '00000000-0000-4000-8000-000000000006',
      title: 'Nested space',
      kind: 'space',
      content: {
        spaceId: '00000000-0000-4000-8000-000000000007',
        map: '00000000-0000-4000-8000-000000000008',
        graph: '00000000-0000-4000-8000-000000000009',
      },
    });

    expect(selected).toMatchObject({
      kind: 'space',
      content: {
        map: '00000000-0000-4000-8000-000000000008',
        graph: '00000000-0000-4000-8000-000000000009',
      },
    });
  });

  it("refuses an undeclared key inside a Space Resource file's framing", () => {
    const space = {
      id: '00000000-0000-4000-8000-000000000006',
      title: 'Nested space',
      kind: 'space',
    };
    const selection = {
      spaceId: '00000000-0000-4000-8000-000000000007',
      map: '00000000-0000-4000-8000-000000000008',
      graph: '00000000-0000-4000-8000-000000000009',
    };
    const framing = { centreX: 0, centreY: 0, zoom: 1 };
    expect(
      resourceFileSchema.safeParse({ ...space, content: { ...selection, framing } }).success,
    ).toBe(true);
    expect(
      messages(
        resourceFileSchema.safeParse({
          ...space,
          content: { ...selection, framing: { ...framing, spin: 2 } },
        }),
      ),
    ).toEqual(["Unrecognized key(s) in object: 'spin'"]);
  });

  /**
   * The selection is part of what a Space Resource **is**, not an option on it
   * (ADR 0079). A Space Resource names a Map of its target and a Graph that
   * Map owns from the moment it exists: creating one against a mapless
   * target initializes that target first and stores what initialization mints,
   * and `spaceFileSchema` already guarantees every Map owns at least one
   * Graph, so there is always a pair to name. That leaves the schema with no
   * shape for an unmade choice — an absent `map` or `graph` is a malformed
   * file rather than a Resource inheriting its target's opening selection.
   */
  it('rejects a Space Resource that leaves either half of its selection unwritten', () => {
    const nested = {
      id: '00000000-0000-4000-8000-000000000010',
      title: 'Nested space',
      kind: 'space',
    };
    const spaceId = '00000000-0000-4000-8000-000000000007';
    const mapId = '00000000-0000-4000-8000-000000000008';
    const graph = '00000000-0000-4000-8000-000000000009';

    expect(resourceFileSchema.safeParse({ ...nested, content: { spaceId } }).success).toBe(false);
    expect(
      resourceFileSchema.safeParse({ ...nested, content: { spaceId, map: mapId } }).success,
    ).toBe(false);
    expect(resourceFileSchema.safeParse({ ...nested, content: { spaceId, graph } }).success).toBe(
      false,
    );
  });

  it('rejects a reference resource with no target', () => {
    expect(
      resourceFileSchema.safeParse({ id: A, title: 'A', kind: 'reference', content: {} }).success,
    ).toBe(false);
  });

  it("strips a key beside the stored envelope, and refuses one its kind's content does not declare", () => {
    const resource = resourceSchema.parse({
      id: A,
      title: 'A',
      kind: 'markdown',
      content: { url: '/assets/47DEQpj8HBSa-_TImW-5JCeuQeRkm5NMpJWZG3hSuFU' },
      description: 'What A is',
    });
    expect('description' in resource).toBe(false);
    expect(
      resourceSchema.safeParse({
        id: A,
        title: 'A',
        kind: 'markdown',
        content: {
          url: '/assets/47DEQpj8HBSa-_TImW-5JCeuQeRkm5NMpJWZG3hSuFU',
          description: 'What A is',
        },
      }).success,
    ).toBe(false);
  });
});

describe('space file maps', () => {
  const working = WORKING;

  it('parses a file that declares no maps — the hand-authored case', () => {
    const { maps: _maps, ...withoutMaps } = validSpaceFile;
    const file = spaceFileSchema.parse(withoutMaps);
    expect(file.maps).toBeUndefined();
    expect(file.defaultMap).toBeUndefined();
  });

  it('parses a positioned map and its positions', () => {
    const file = spaceFileSchema.parse({ ...validSpaceFile, maps: [working] });
    const parsed = file.maps?.[0];
    expect(parsed?.kind).toBe('positioned');
    expect(parsed?.positions).toEqual({
      '00000000-0000-4000-8000-000000000002': { x: 0, y: 0 },
      '00000000-0000-4000-8000-000000000003': { x: 320, y: -40 },
    });
  });

  describe('non-finite geometry', () => {
    const A = '00000000-0000-4000-8000-000000000002';
    interface Placement {
      x: number;
      y: number;
      open?: boolean;
      size?: { width: number; height: number };
    }
    const parsePlacement = (placement: Placement) =>
      spaceFileSchema.safeParse({
        ...validSpaceFile,
        maps: [
          {
            ...working,
            positions: { ...working.positions, [A]: { ...placement } },
          },
        ],
      }).success;

    it.each([Infinity, -Infinity, NaN])('rejects a coordinate of %s', (value) => {
      expect(parsePlacement({ x: value, y: 0 })).toBe(false);
      expect(parsePlacement({ x: 0, y: value })).toBe(false);
    });

    it.each([Infinity, NaN])('rejects a size dimension of %s', (value) => {
      expect(parsePlacement({ x: 0, y: 0, size: { width: value, height: 146 } })).toBe(false);
      expect(parsePlacement({ x: 0, y: 0, size: { width: 260, height: value } })).toBe(false);
      expect(parsePlacement({ x: 0, y: 0, size: { width: value, height: value } })).toBe(false);
    });

    it('rejects the infinity a numeric overflow in JSON decodes to', () => {
      const encoded = JSON.stringify({ ...validSpaceFile, maps: [working] }).replace(
        '"x":320',
        '"x":1e400',
      );
      expect(encoded).toContain('1e400');
      const decoded: unknown = JSON.parse(encoded);
      expect(spaceFileSchema.safeParse(decoded).success).toBe(false);
    });

    it('keeps negative coordinates and the minimum size', () => {
      expect(parsePlacement({ x: -1e6, y: -0.5, size: { width: 260, height: 146 } })).toBe(true);
    });

    it('round-trips accepted finite geometry through JSON', () => {
      const file = spaceFileSchema.parse({
        ...validSpaceFile,
        maps: [
          {
            ...working,
            positions: {
              ...working.positions,
              [A]: {
                x: -12.5,
                y: 1e300,
                size: { width: 260, height: 146 },
                content: { shape: 'diamond' },
                border: { shown: true, width: 'thick', style: 'dashed', opacity: 0 },
              },
            },
          },
        ],
      });
      const decoded: unknown = JSON.parse(JSON.stringify(file));
      expect(spaceFileSchema.parse(decoded)).toEqual(file);
    });
  });

  describe('a Resource border on each entry', () => {
    const border = { shown: true, width: 'thick', style: 'dashed', opacity: 0 };

    it('keeps an enabled zero-opacity border and leaves an older entry sparse', () => {
      const entry = { x: 0, y: 0 };
      expect(resourcePlacementSchema.parse(entry)).toStrictEqual(entry);
      expect(resourcePlacementSchema.parse({ ...entry, border })).toStrictEqual({
        ...entry,
        border,
      });
    });

    it.each([
      { opacity: undefined, message: 'required: expected number' },
      { opacity: 10, message: 'must be 0, 25, 50, 75 or 100' },
      { opacity: '25', message: 'must be 0, 25, 50, 75 or 100' },
    ])('explains the opacity fault for $opacity', ({ opacity, message }) => {
      const result = resourcePlacementSchema.safeParse({
        x: 0,
        y: 0,
        border: { ...border, opacity },
      });
      expect(result.error?.issues).toMatchObject([{ path: ['border', 'opacity'], message }]);
    });

    it.each([
      null,
      { shown: false },
      { ...border, shown: 'false' },
      { ...border, width: 'wide' },
      { ...border, style: 'double' },
      { ...border, opacity: 10 },
      { ...border, color: '#00ff00' },
    ])('refuses an invalid border %j', (invalid) => {
      expect(resourcePlacementSchema.safeParse({ x: 0, y: 0, border: invalid }).success).toBe(
        false,
      );
    });
  });

  describe('Map content on each entry (ADR 0142)', () => {
    const A = '00000000-0000-4000-8000-000000000002';
    /** An entry as a hand or a stale writer might put it on disk. */
    interface StoredEntry {
      readonly x: number;
      readonly y: number;
      readonly open?: boolean;
      readonly size?: { readonly width: number; readonly height: number };
      readonly content?: unknown;
      readonly shape?: string;
    }
    const parseEntry = (entry: StoredEntry) =>
      spaceFileSchema.safeParse({
        ...validSpaceFile,
        maps: [{ ...working, positions: { ...working.positions, [A]: entry } }],
      });

    it('keeps any JSON value as Map content, at any size, leaving its meaning to the plugin', () => {
      for (const content of [{ shape: 'pill' }, 'x', 3, true, null, [1, { a: [] }]]) {
        const closed = parseEntry({ x: 0, y: 0, content });
        expect(closed.success, JSON.stringify(content)).toBe(true);
        expect(closed.data?.maps?.[0]?.positions[uuidSchema.parse(A)]?.content).toEqual(content);
        const sized = parseEntry({ x: 0, y: 0, size: { width: 400, height: 300 }, content });
        expect(sized.success, JSON.stringify(content)).toBe(true);
      }
    });

    it('leaves an entry with no Map content without one', () => {
      const parsed = parseEntry({ x: 0, y: 0 });
      expect(parsed.success).toBe(true);
      expect(parsed.data?.maps?.[0]?.positions[uuidSchema.parse(A)]).not.toHaveProperty('content');
      expect(DEFAULT_RESOURCE_SHAPE).toBe('rectangle');
      expect(RESOURCE_SHAPES).toEqual(['rectangle', 'pill', 'ellipse', 'diamond']);
    });

    it('refuses a value JSON cannot carry, and the retired shape and open keys', () => {
      expect(parseEntry({ x: 0, y: 0, content: Number.POSITIVE_INFINITY }).success).toBe(false);
      expect(parseEntry({ x: 0, y: 0, content: { at: Number.NaN } }).success).toBe(false);
      expect(parseEntry({ x: 0, y: 0, shape: 'pill' }).success).toBe(false);
      expect(parseEntry({ x: 0, y: 0, open: false }).success).toBe(false);
      expect(parseEntry({ x: 0, y: 0, open: true }).success).toBe(false);
    });
  });

  describe('a size on each entry', () => {
    const A = '00000000-0000-4000-8000-000000000002';
    /** An entry as a hand or a stale writer might put it on disk, the retired key included. */
    interface StoredEntry {
      readonly x: number;
      readonly y: number;
      readonly size?: { readonly width: number; readonly height: number };
      readonly openSize?: { readonly width: number; readonly height: number };
    }
    const parseEntry = (entry: StoredEntry) =>
      spaceFileSchema.safeParse({
        ...validSpaceFile,
        maps: [{ ...working, positions: { ...working.positions, [A]: entry } }],
      });
    const placedOf = (entry: StoredEntry) =>
      parseEntry(entry).data?.maps?.[0]?.positions[uuidSchema.parse(A)];

    it('reads an entry with none as the Closed Size', () => {
      const placed = placedOf({ x: 0, y: 0 });
      expect(placed).toEqual({ x: 0, y: 0 });
      expect(placed === undefined ? undefined : resourceSize(placed)).toEqual({
        width: 260,
        height: 146,
      });
    });

    it('answers a stored size as the one drawn', () => {
      expect(resourceSize({ size: { width: 400, height: 300 } })).toEqual({
        width: 400,
        height: 300,
      });
      expect(placedOf({ x: 0, y: 0, size: { width: 400, height: 300 } })).toEqual({
        x: 0,
        y: 0,
        size: { width: 400, height: 300 },
      });
    });

    it('refuses a size below the Closed Size on either axis', () => {
      const at = (width: number, height: number) =>
        parseEntry({ x: 0, y: 0, size: { width, height } }).success;
      expect(at(259, 146)).toBe(false);
      expect(at(260, 145)).toBe(false);
      expect(at(260, 146)).toBe(true);
    });

    it('refuses the retired openSize', () => {
      expect(parseEntry({ x: 0, y: 0, openSize: { width: 400, height: 300 } }).success).toBe(false);
    });

    it('refuses a size carrying a key the format does not declare, rather than stripping it', () => {
      const result = spaceFileSchema.safeParse({
        ...validSpaceFile,
        maps: [
          {
            ...working,
            positions: {
              ...working.positions,
              [A]: { x: 0, y: 0, size: { width: 400, height: 300, depth: 3 } },
            },
          },
        ],
      });
      expect(result.success).toBe(false);
    });
  });

  it('defaults a map with no kind to positioned, so one can be hand-written', () => {
    const file = spaceFileSchema.parse({
      ...validSpaceFile,
      maps: [
        {
          id: '00000000-0000-4000-8000-000000000010',
          title: 'Working',
          positions: {},
          graphs: [MAIN],
        },
      ],
    });
    expect(file.maps?.[0]?.kind).toBe('positioned');
  });

  it('accepts an empty position map — positions are sparse, and none is the limit', () => {
    const file = spaceFileSchema.parse({
      ...validSpaceFile,
      maps: [{ ...working, positions: {} }],
    });
    expect(file.maps?.[0]?.positions).toEqual({});
  });

  it('rejects a position that is not a point', () => {
    for (const positions of [
      { '00000000-0000-4000-8000-000000000002': { x: 0 } },
      { '00000000-0000-4000-8000-000000000002': [0, 0] },
      { '00000000-0000-4000-8000-000000000002': { x: '0', y: '0' } },
    ]) {
      expect(
        spaceFileSchema.safeParse({ ...validSpaceFile, maps: [{ ...working, positions }] }).success,
      ).toBe(false);
    }
  });

  it('rejects a position keyed by an empty resource id', () => {
    const result = spaceFileSchema.safeParse({
      ...validSpaceFile,
      maps: [{ ...working, positions: { '': { x: 0, y: 0 } } }],
    });
    expect(result.success).toBe(false);
  });

  it('rejects a map kind it does not know', () => {
    const result = spaceFileSchema.safeParse({
      ...validSpaceFile,
      maps: [
        {
          id: '00000000-0000-4000-8000-000000000098',
          title: 'Auto',
          kind: 'elk',
          positions: {},
          graphs: [MAIN],
        },
      ],
    });
    expect(result.success).toBe(false);
  });

  it('rejects a map whose graphs are ids rather than owned values', () => {
    // A list of Graph ids shares a key with the collection a map owns, so the
    // shape check is what tells them apart — a file saying "draw only these"
    // is not one owning them.
    const result = spaceFileSchema.safeParse({
      ...validSpaceFile,
      maps: [{ ...working, graphs: ['00000000-0000-4000-8000-000000000011'] }],
    });
    expect(result.success).toBe(false);
  });

  it('rejects a key the map does not declare, rather than stripping it', () => {
    const result = spaceFileSchema.safeParse({
      ...validSpaceFile,
      maps: [{ ...working, hidden: ['00000000-0000-4000-8000-000000000011'] }],
    });
    expect(result.success).toBe(false);
  });

  it('parses the graph a map opens active', () => {
    const file = spaceFileSchema.parse({
      ...validSpaceFile,
      maps: [{ ...working, activeGraph: '00000000-0000-4000-8000-000000000012' }],
    });
    expect(file.maps?.[0]?.activeGraph).toBe('00000000-0000-4000-8000-000000000012');
  });

  it('leaves it absent — the first graph is active', () => {
    // Absent is the meaningful case, not a missing field to be filled in: it is
    // how a map defers the active graph (ADR 0040).
    const file = spaceFileSchema.parse({ ...validSpaceFile, maps: [working] });
    expect(file.maps?.[0]?.activeGraph).toBeUndefined();
  });

  it('rejects an activeGraph that is not an id', () => {
    expect(
      spaceFileSchema.safeParse({
        ...validSpaceFile,
        maps: [{ ...working, activeGraph: '' }],
      }).success,
    ).toBe(false);
  });

  it('accepts an activeGraph no graph has — resolution is a reference check', () => {
    // Shape only, as everywhere here. That it names a real graph needs the whole
    // space in view (@project/graph).
    const file = spaceFileSchema.parse({
      ...validSpaceFile,
      maps: [{ ...working, activeGraph: '00000000-0000-4000-8000-000000000099' }],
    });
    expect(file.maps?.[0]?.activeGraph).toBe('00000000-0000-4000-8000-000000000099');
  });

  it('accepts defaultMap as a durable Map id', () => {
    // Shape only: whether the name resolves is a reference check, since it needs
    // the declared maps in view.
    const file = spaceFileSchema.parse({
      ...validSpaceFile,
      defaultMap: '00000000-0000-4000-8000-000000000010',
    });
    expect(file.defaultMap).toBe('00000000-0000-4000-8000-000000000010');
    expect(spaceFileSchema.safeParse({ ...validSpaceFile, defaultMap: 'flow' }).success).toBe(
      false,
    );
  });
});

describe('an Edge Title', () => {
  const ENDPOINTS = {
    from: '00000000-0000-4000-8000-000000000002',
    to: '00000000-0000-4000-8000-000000000003',
  };

  /** Whether a refusal carries the domain's identity for a Title with a line break. */
  const refusesLineBreak = (issues: readonly ZodIssue[]): boolean =>
    issues.some(
      (issue) => issue.code === 'custom' && issue.params?.['code'] === EDGE_TITLE_ONE_LINE,
    );

  it('accepts an untitled Edge — a Title is absent unless authored', () => {
    expect(graphEdgeSchema.parse(ENDPOINTS)).toEqual(ENDPOINTS);
  });

  it('accepts a titled Edge, and a titled Edge whose Title is hidden', () => {
    const titled = { ...ENDPOINTS, title: 'Only on success' };
    expect(graphEdgeSchema.parse(titled)).toEqual(titled);
    const hidden = { ...titled, titleHidden: true };
    expect(graphEdgeSchema.parse(hidden)).toEqual(hidden);
  });

  it('refuses an empty Title — an Edit clears the key rather than storing nothing', () => {
    expect(graphEdgeSchema.safeParse({ ...ENDPOINTS, title: '' }).success).toBe(false);
  });

  it.each([' Why ', 'Why ', ' Why'])('refuses a Title that is not stored trimmed: %j', (title) => {
    expect(graphEdgeSchema.safeParse({ ...ENDPOINTS, title }).success).toBe(false);
  });

  it('accepts a trimmed Title', () => {
    expect(graphEdgeSchema.safeParse({ ...ENDPOINTS, title: 'Why' }).success).toBe(true);
  });

  it.each(['First\nSecond', 'First\rSecond', 'First\r\nSecond', 'Trailing\n'])(
    'refuses a Title with a line break, naming the one-line rule: %j',
    (title) => {
      const result = graphEdgeSchema.safeParse({ ...ENDPOINTS, title });
      expect(result.success).toBe(false);
      expect(refusesLineBreak(result.error?.issues ?? [])).toBe(true);
    },
  );

  it('puts no cap on how long a Title may be', () => {
    const title = 'x'.repeat(10_000);
    expect(graphEdgeSchema.safeParse({ ...ENDPOINTS, title }).success).toBe(true);
  });

  it('refuses titleHidden on an Edge without a Title', () => {
    expect(graphEdgeSchema.safeParse({ ...ENDPOINTS, titleHidden: true }).success).toBe(false);
  });

  it('refuses titleHidden: false — a shown Title stores no key at all', () => {
    expect(
      graphEdgeSchema.safeParse({ ...ENDPOINTS, title: 'Shown', titleHidden: false }).success,
    ).toBe(false);
  });

  it('refuses a key the Edge does not declare, rather than stripping it', () => {
    // A misspelt `titlehidden` would otherwise vanish on the next save.
    expect(
      graphEdgeSchema.safeParse({ ...ENDPOINTS, title: 'Shown', titlehidden: true }).success,
    ).toBe(false);
  });

  it('refuses an Edge carrying an undeclared key inside a space file', () => {
    const result = spaceFileSchema.safeParse(
      withGraphs([
        {
          id: '00000000-0000-4000-8000-000000000004',
          title: 'Main',
          edges: [{ ...ENDPOINTS, label: 'Not the word' }],
        },
      ]),
    );
    expect(result.success).toBe(false);
  });
});

describe('an Image Resource', () => {
  const IMAGE = {
    id: '00000000-0000-4000-8000-000000000011',
    title: 'Figure',
    kind: 'image',
  };
  /** The unpadded base64url SHA-256 of the empty string, a real stored-image id. */
  const STORED_ID = '47DEQpj8HBSa-_TImW-5JCeuQeRkm5NMpJWZG3hSuFU';

  /** Whether a refusal names the image URL, which the Image plugin's content schema refuses. */
  const refusesUrl = (issues: readonly ZodIssue[]): boolean =>
    issues.some((issue) => issue.code === 'custom' && issue.path.at(-1) === 'url');

  it.each([
    'https://example.com/figure.png',
    'http://example.com/figure.png',
    `/assets/${STORED_ID}`,
  ])('parses an image URL it accepts: %s', (url) => {
    expect(resourceSchema.parse({ ...IMAGE, content: { url } })).toEqual({
      ...IMAGE,
      content: { url },
    });
    expect(resourceFileSchema.parse({ ...IMAGE, content: { url } })).toEqual({
      ...IMAGE,
      content: { url },
    });
  });

  it.each([
    'data:image/png;base64,iVBORw0KGgo=',
    'javascript:alert(1)',
    'ftp://example.com/figure.png',
    'figure.png',
    './figure.png',
    '../images/figure.png',
    '//example.com/figure.png',
    '/files/figure.png',
    '/assets/',
    `/assets/${STORED_ID}.png`,
    `/assets/${STORED_ID.slice(1)}`,
    `/assets/${STORED_ID}=`,
    '',
  ])('refuses an image URL it does not accept, naming the rule: %j', (url) => {
    const result = resourceSchema.safeParse({ ...IMAGE, content: { url } });
    expect(result.success).toBe(false);
    expect(refusesUrl(result.error?.issues ?? [])).toBe(true);
  });

  it('refuses an Image Resource with no URL', () => {
    expect(resourceSchema.safeParse(IMAGE).success).toBe(false);
    expect(resourceSchema.safeParse({ ...IMAGE, content: {} }).success).toBe(false);
  });

  it('records a natural size when one is given, and none otherwise', () => {
    const url = 'https://example.com/figure.png';
    const measured = { ...IMAGE, content: { url, naturalSize: { width: 640, height: 480.5 } } };
    expect(resourceSchema.parse(measured)).toEqual(measured);
    expect(resourceSchema.parse({ ...IMAGE, content: { url } }).content).not.toHaveProperty(
      'naturalSize',
    );
  });

  it.each([0, -1, Number.POSITIVE_INFINITY, Number.NaN])(
    'refuses a natural size with a dimension of %s',
    (dimension) => {
      const url = 'https://example.com/figure.png';
      for (const naturalSize of [
        { width: dimension, height: 480 },
        { width: 640, height: dimension },
      ]) {
        expect(resourceSchema.safeParse({ ...IMAGE, content: { url, naturalSize } }).success).toBe(
          false,
        );
      }
    },
  );

  it('gives an Image Resource no body — it owns its URL, not its bytes', () => {
    const image = resourceSchema.parse({
      ...IMAGE,
      content: { url: 'https://example.com/a.png' },
      body: 'x',
    });
    expect('body' in image).toBe(false);
    expect(
      resourceSchema.safeParse({
        ...IMAGE,
        content: { url: 'https://example.com/a.png', body: 'x' },
      }).success,
    ).toBe(false);
  });
});

describe('an Ur Resource', () => {
  const UR = {
    id: '00000000-0000-4000-8000-000000000012',
    title: 'Node',
    kind: 'ur',
  };

  it('is an id, a Title, its kind and empty content, in a file and as a Resource', () => {
    const resource = { ...UR, content: {} };
    expect(resourceFileSchema.parse(resource)).toEqual(resource);
    expect(resourceSchema.parse(resource)).toEqual(resource);
    const { id: _resourceId, ...document } = resource;
    expect(resourceDocumentSchema.parse(document)).toEqual(document);
  });

  it('gives an Ur Resource no body — it has no content', () => {
    const ur = resourceSchema.parse({ ...UR, content: {}, body: 'x' });
    expect('body' in ur).toBe(false);
    expect(ur.content).toEqual({});
    expect(resourceSchema.safeParse({ ...UR, content: { body: 'x' } }).success).toBe(false);
  });

  it('refuses an Ur Resource with no Title', () => {
    expect(resourceSchema.safeParse({ ...UR, content: {}, title: '  ' }).success).toBe(false);
  });
});
