import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Ajv2020 } from 'ajv/dist/2020';
import { aggregateFileSchema, importSpaceFileSchema, uuidSchema } from '@project/core';
import { isAcceptedImageUrl } from '@project/plugin-image/domain';
import {
  loadSpace,
  loadSpaceAggregate,
  parseResourceFiles,
  type ResourceFile,
} from '@project/graph';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import aggregateJsonSchema from '../../docs/schema/aggregate.schema.json';
import idSchema from '../../docs/schema/id.schema.json';
import envelopeSchema from '../../docs/schema/resource/envelope.schema.json';
import imageSchema from '../../docs/schema/resource/kinds/image.schema.json';
import markdownSchema from '../../docs/schema/resource/kinds/markdown.schema.json';
import mermaidSchema from '../../docs/schema/resource/kinds/mermaid.schema.json';
import referenceSchema from '../../docs/schema/resource/kinds/reference.schema.json';
import spaceKindSchema from '../../docs/schema/resource/kinds/space.schema.json';
import urSchema from '../../docs/schema/resource/kinds/ur.schema.json';
import locatorSchema from '../../docs/schema/resource/locator.schema.json';
import resourceSchema from '../../docs/schema/resource/resource.schema.json';
import spaceFileSchema from '../../docs/schema/space.schema.json';
import { LISTED_KINDS } from '@project/plugins/testing';

/**
 * `docs/schema/aggregate.schema.json` and `space.schema.json` publish the shapes
 * `@project/core` reads `aggregate.json` and `space.json` with. Their README says
 * they refuse only what intake refuses; this holds each schema to the Zod
 * intake on the same files, so a change to either side that disagrees fails.
 */

const repoRoot = fileURLToPath(new URL('../../', import.meta.url));
const base = 'https://raw.githubusercontent.com/tobyhede/infinity-cube/main/docs/schema/';

const ajv = new Ajv2020({ strict: true, allErrors: true });
ajv.addSchema([
  idSchema,
  aggregateJsonSchema,
  spaceFileSchema,
  locatorSchema,
  envelopeSchema,
  urSchema,
  markdownSchema,
  mermaidSchema,
  imageSchema,
  referenceSchema,
  spaceKindSchema,
  resourceSchema,
]);

function validator(name: string) {
  const validate = ajv.getSchema(`${base}${name}`);
  if (validate === undefined) throw new Error(`${name} is not registered under ${base}`);
  return validate;
}

const aggregateSchema = validator('aggregate.schema.json');
const spaceSchema = validator('space.schema.json');
const resourceFileSchema = validator('resource/resource.schema.json');
const locator = validator('resource/locator.schema.json');

/** A file's content as JSON states it, before any schema reads it. */
type Json = string | number | boolean | null | Json[] | { [key: string]: Json };

const resourceA = 'a0000000-0000-4000-8000-000000000001';
const resourceB = 'a0000000-0000-4000-8000-000000000002';

const edge = () => ({ from: resourceA, to: resourceB, title: 'then' });
const graph = (edges: Json[] = [edge()]) => ({
  id: 'b0000000-0000-4000-8000-000000000002',
  title: 'Main',
  color: '#1f77b4',
  headShape: 'arrow',
  edges,
});
const placement = () => ({ x: 0, y: 0 });
const mapEntry = (
  positions: Record<string, Json> = { [resourceA]: placement() },
  graphs: Json[] = [graph()],
) => ({
  id: 'b0000000-0000-4000-8000-000000000001',
  title: 'Space',
  kind: 'positioned',
  positions,
  graphs,
  activeGraph: 'b0000000-0000-4000-8000-000000000002',
});
const space = (maps: Json[] = [mapEntry()]) => ({
  version: 1,
  id: '2b1c9a40-0f0e-4c55-9d3a-6f1d2e3a4b5c',
  title: 'Rust async',
  maps,
  defaultMap: 'b0000000-0000-4000-8000-000000000001',
});
const withPlacement = (extra: Record<string, Json>) =>
  space([mapEntry({ [resourceA]: { ...placement(), ...extra } })]);
const withEdge = (next: Json) => space([mapEntry(undefined, [graph([next])])]);
const { title: _title, ...untitledEdge } = edge();
const zeroOpacityBorder = { shown: true, width: 'thick', style: 'dashed', opacity: 0 };
const aggregateFile = { version: 1, metaSpaceId: '2b1c9a40-0f0e-4c55-9d3a-6f1d2e3a4b5c' };

const spaceCases: [string, Json][] = [
  ['a whole file', space()],
  [
    'no Space, Map or Graph ids and no Map kind',
    {
      version: 1,
      title: 'T',
      maps: [{ title: 'M', positions: {}, graphs: [{ title: 'G', edges: [] }] }],
    },
  ],
  ['no Maps', { version: 1, title: 'T' }],
  ['version 2', { ...space(), version: 2 }],
  ['an unknown top-level key', { ...space(), resources: [] }],
  ['an empty title', { ...space(), title: '' }],
  ['a Map kind other than positioned', space([{ ...mapEntry(), kind: 'grid' }])],
  ['a Map with no Graphs', space([mapEntry(undefined, [])])],
  ['a position keyed by a non-Id', space([mapEntry({ nope: placement() })])],
  ['a misspelt placement key', withPlacement({ opne: true })],
  ['Map content', withPlacement({ content: { shape: 'pill' } })],
  ['Map content that is not an object', withPlacement({ content: ['any', 1, null] })],
  ['an enabled border at zero opacity', withPlacement({ border: zeroOpacityBorder })],
  ['a partial border', withPlacement({ border: { shown: false } })],
  [
    'an unsupported border opacity',
    withPlacement({ border: { ...zeroOpacityBorder, opacity: 10 } }),
  ],
  ['an unknown border key', withPlacement({ border: { ...zeroOpacityBorder, color: 'blue' } })],
  ['a shape key, which Map content replaced', withPlacement({ shape: 'pill' })],
  ['a size', withPlacement({ size: { width: 480, height: 320 } })],
  ['a size below the minimum', withPlacement({ size: { width: 100, height: 146 } })],
  ['an unknown size key', withPlacement({ size: { width: 300, height: 200, depth: 1 } })],
  ['an unknown head shape', space([mapEntry(undefined, [{ ...graph(), headShape: 'none' }])])],
  ['an empty colour', space([mapEntry(undefined, [{ ...graph(), color: '' }])])],
  ['a Graph with no edges key', space([mapEntry(undefined, [{ title: 'G' }])])],
  ['an untrimmed Edge title', withEdge({ ...edge(), title: ' then' })],
  ['a two-line Edge title', withEdge({ ...edge(), title: 'a\nb' })],
  ['an empty Edge title', withEdge({ ...edge(), title: '' })],
  ['an Edge title with inner spaces', withEdge({ ...edge(), title: 'then  later' })],
  ['a hidden Edge title', withEdge({ ...edge(), titleHidden: true })],
  ['a hidden Edge title with no title', withEdge({ ...untitledEdge, titleHidden: true })],
  ['titleHidden false', withEdge({ ...edge(), titleHidden: false })],
  ['an unknown Edge key', withEdge({ ...edge(), label: 'x' })],
  ['a defaultMap that is not an Id', { ...space(), defaultMap: 'x' }],
];

const aggregateCases: [string, Json][] = [
  ['a whole file', aggregateFile],
  ['an unknown key', { ...aggregateFile, spaces: [] }],
  ['version 2', { ...aggregateFile, version: 2 }],
  ['no metaSpaceId', { version: 1 }],
  ['a metaSpaceId that is not an Id', { ...aggregateFile, metaSpaceId: 'x' }],
];

describe('the aggregate JSON Schemas agree with intake', () => {
  it.each(spaceCases)('space.json: %s', (_name, file) => {
    expect(spaceSchema(file)).toBe(importSpaceFileSchema.safeParse(file).success);
  });

  it.each(aggregateCases)('aggregate.json: %s', (_name, file) => {
    expect(aggregateSchema(file)).toBe(aggregateFileSchema.safeParse(file).success);
  });

  it("accepts docs/aggregate-directory.md's aggregate.json and space.json examples", () => {
    const text = readFileSync(join(repoRoot, 'docs/aggregate-directory.md'), 'utf8');
    const fences = [...text.matchAll(/```json\n([\s\S]*?)```/g)].map((match) => match[1] ?? '');
    // Each example is found by the key only its file has, not by its place on the page.
    const named = (key: string) =>
      fences
        .filter((fence) => fence.includes(`"${key}"`))
        .map((fence) => {
          const parsed: unknown = JSON.parse(fence);
          return parsed;
        });
    const [aggregateExample, ...otherAggregates] = named('metaSpaceId');
    const [spaceExample, ...otherSpace] = named('maps');
    expect([otherAggregates, otherSpace]).toEqual([[], []]);
    expect(aggregateSchema(aggregateExample)).toBe(true);
    expect(spaceSchema(spaceExample)).toBe(true);
    expect(aggregateFileSchema.safeParse(aggregateExample).success).toBe(true);
    expect(importSpaceFileSchema.safeParse(spaceExample).success).toBe(true);
  });
});

const id = '6f1d6a2e-3b7c-4d2a-9c1e-0a5b7d9e1f20';
const envelope = (kind: string, content: Json) => ({ id, title: 'A', kind, content });
/** A Markdown Resource's text, by its asset reference: here the empty text's. */
const TEXT = '/assets/47DEQpj8HBSa-_TImW-5JCeuQeRkm5NMpJWZG3hSuFU';

const refused: [string, Json, { instancePath: string; keyword: string }][] = [
  [
    'a Resource with no kind',
    { id, title: 'A', content: {} },
    { instancePath: '', keyword: 'required' },
  ],
  [
    'a media type as a vendor kind',
    envelope('vnd.acme.image/png', {}),
    { instancePath: '/kind', keyword: 'pattern' },
  ],
  [
    'a vendor kind with no name',
    envelope('vnd.acme', {}),
    { instancePath: '/kind', keyword: 'pattern' },
  ],
  [
    'a vendor kind with an empty owner',
    envelope('vnd..chart', {}),
    { instancePath: '/kind', keyword: 'pattern' },
  ],
  [
    'an unknown Markdown content key',
    envelope('markdown', { url: TEXT, source: 'x' }),
    { instancePath: '/content', keyword: 'unevaluatedProperties' },
  ],
  [
    'an unknown envelope key',
    { ...envelope('ur', {}), body: 'x' },
    { instancePath: '', keyword: 'additionalProperties' },
  ],
  [
    'an unknown content key',
    envelope('image', { url: 'https://example.com/a.png', alt: 'x' }),
    { instancePath: '/content', keyword: 'unevaluatedProperties' },
  ],
  [
    'Ur content',
    envelope('ur', { source: 'x' }),
    { instancePath: '/content', keyword: 'additionalProperties' },
  ],
  [
    'Markdown content by an external URL',
    envelope('markdown', { url: 'https://example.com/a.md' }),
    { instancePath: '/content/url', keyword: 'pattern' },
  ],
  [
    'Markdown content by path',
    envelope('markdown', { path: `${id}.md`, mediaType: 'text/markdown' }),
    { instancePath: '/content', keyword: 'required' },
  ],
  [
    'Image content by path',
    envelope('image', { path: `${id}.png`, mediaType: 'image/png' }),
    { instancePath: '/content', keyword: 'required' },
  ],
];

/**
 * The schema is held to compiling under strict mode, to accepting the example
 * its README publishes for each kind, to refusing what ADR 0128 names at the
 * place it names (a missing or malformed `kind`, an unknown key at either
 * level, Ur content, and a locator form
 * the kind does not take), and to accepting what only intake refuses. The
 * next block holds it to intake itself.
 */
describe('the Resource file JSON Schema', () => {
  const examples = join(repoRoot, 'docs/schema/resource/examples');

  it.each(LISTED_KINDS)('specifies the registered %s kind beside the others', (kind) => {
    expect(existsSync(join(repoRoot, `docs/schema/resource/kinds/${kind}.schema.json`))).toBe(true);
    expect(existsSync(join(examples, `${kind}.json`))).toBe(true);
  });

  // The `if` choosing builtInKinds lists the listed plugins' kinds by hand; a kind
  // left out of it would be read as one whose plugin is missing.
  it('applies builtInKinds to exactly the listed kinds', () => {
    expect([...resourceSchema.if.properties.kind.enum].sort()).toEqual([...LISTED_KINDS].sort());
    expect(
      resourceSchema.$defs.builtInKinds.oneOf.map(({ properties }) => properties.kind.const).sort(),
    ).toEqual([...LISTED_KINDS].sort());
  });

  // Both runtimes' corpus runners accept that case and Export it to the bytes
  // its `export/` records (`conformance/intake/README.md`), so this holds
  // each runtime to accepting every published example.
  it.each(LISTED_KINDS)(
    'carries the published %s example byte for byte in the corpus case accepted-resource-file-examples',
    (kind) => {
      const text = readFileSync(join(examples, `${kind}.json`), 'utf8');
      const { id: exampleId } = z.object({ id: z.string() }).parse(JSON.parse(text));
      const carried = join(
        repoRoot,
        'conformance/intake/directory/accepted-resource-file-examples/aggregate',
        '10000000-0000-4000-8000-000000000001/resources',
        `${exampleId}.json`,
      );
      expect(readFileSync(carried, 'utf8')).toBe(text);
    },
  );

  it.each(LISTED_KINDS)('accepts the published %s example', (kind) => {
    const example: unknown = JSON.parse(readFileSync(join(examples, `${kind}.json`), 'utf8'));
    expect(resourceFileSchema(example), JSON.stringify(resourceFileSchema.errors)).toBe(true);
  });

  it.each([
    ['a vendor kind with any content', envelope('vnd.acme.chart', { series: [1, 2] })],
    ['a vendor kind in upper case', envelope('vnd.Acme.Chart', {})],
    ['a bare kind no build registers, with any content', envelope('video', { frames: [] })],
  ])('accepts %s', (_name, file) => {
    expect(resourceFileSchema(file), JSON.stringify(resourceFileSchema.errors)).toBe(true);
  });

  it.each(refused)('refuses %s', (_name, file, error) => {
    expect(resourceFileSchema(file)).toBe(false);
    expect(resourceFileSchema.errors).toContainEqual(expect.objectContaining(error));
  });

  it.each(['http:', 'https://', 'https://exa mple.com/a.png'])(
    'accepts the Image URL %j, which only intake refuses',
    (url) => {
      expect(resourceFileSchema(envelope('image', { url }))).toBe(true);
      expect(isAcceptedImageUrl(url)).toBe(false);
    },
  );

  it.each([
    { path: 'a.md', mediaType: 'text/markdown' },
    { path: 'a.md', url: '/assets/a' },
    { url: '/assets/a', mediaType: 'text/markdown' },
  ])('refuses a locator naming a path or a media type, %j', (content) => {
    expect(locator(content)).toBe(false);
  });

  it('locates by a URL', () => {
    expect(locator({ url: 'https://example.com/a.png' }), JSON.stringify(locator.errors)).toBe(
      true,
    );
  });

  it("names a Markdown text by the Image schema's stored-asset pattern", () => {
    expect(markdownSchema.properties.url.pattern).toBe(
      imageSchema.properties.url.anyOf[1]?.pattern,
    );
  });
});

/**
 * The Resource file schema is necessary, not sufficient: every file it refuses
 * intake refuses too, and intake refuses more. Intake here is the whole of it,
 * in order: the kind's file codec (`parseResourceFiles`), the Space's
 * (`loadSpace`, where a Target resolves) and the aggregate's
 * (`loadSpaceAggregate`, where a Space Resource's Space resolves).
 */
describe('the Resource file JSON Schema refuses only what intake refuses', () => {
  const examples = join(repoRoot, 'docs/schema/resource/examples');
  const space = uuidSchema.parse('c0000000-0000-4000-8000-000000000001');
  const other = 'c0000000-0000-4000-8000-000000000002';
  /** A Resource file at `resources/<id>.json`. */
  const filesOf = (file: Json): ResourceFile[] => [
    { path: `resources/${id}.json`, text: JSON.stringify(file) },
  ];

  const intakeRefuses = (files: readonly ResourceFile[]): boolean => {
    const decoded = parseResourceFiles(files);
    if (!decoded.ok) return true;
    const loaded = loadSpace({ version: 1, id: space, title: 'Space', maps: [] }, files);
    if (!loaded.ok) return true;
    const snapshot = {
      id: space,
      document: { version: 1, title: 'Space', maps: [] },
      resources: decoded.resources.map(({ resource: { id: resourceId, ...document } }) => ({
        id: resourceId,
        document,
      })),
    };
    return !loadSpaceAggregate({ metaSpaceId: space, snapshots: [snapshot] }).ok;
  };

  it.each(LISTED_KINDS)(
    "decodes the published %s example through its kind's file codec",
    (kind) => {
      const text = readFileSync(join(examples, `${kind}.json`), 'utf8');
      const example: unknown = JSON.parse(text);
      expect(resourceFileSchema(example)).toBe(true);
      const decoded = parseResourceFiles([{ path: `resources/${kind}.json`, text }]);
      expect(decoded.ok, JSON.stringify(decoded)).toBe(true);
    },
  );

  it('admits a valid Resource file through the whole of intake', () => {
    expect(intakeRefuses(filesOf(envelope('ur', {})))).toBe(false);
    expect(intakeRefuses(filesOf(envelope('markdown', { url: TEXT })))).toBe(false);
    const target = {
      path: `resources/${other}.json`,
      text: JSON.stringify({ id: other, title: 'T', kind: 'ur', content: {} }),
    };
    expect(intakeRefuses([...filesOf(envelope('reference', { target: other })), target])).toBe(
      false,
    );
  });

  /** Row by row: whether the schema refuses the file as well as intake. */
  const invalid: [string, ResourceFile[], 'both' | 'only intake'][] = [
    ['a Resource with no kind', filesOf({ id, title: 'A', content: {} }), 'both'],
    ['a malformed kind id', filesOf(envelope('a.b', {})), 'both'],
    ['an unknown envelope key', filesOf({ ...envelope('ur', {}), body: 'x' }), 'both'],
    [
      'an unknown content key',
      filesOf(envelope('image', { url: 'https://example.com/a.png', alt: 'x' })),
      'both',
    ],
    ['an Image URL of "https://"', filesOf(envelope('image', { url: 'https://' })), 'only intake'],
    [
      'an Image URL with a space in its host',
      filesOf(envelope('image', { url: 'https://exa mple.com/a.png' })),
      'only intake',
    ],
    [
      'Markdown content by an external URL',
      filesOf(envelope('markdown', { url: 'https://example.com/a.md' })),
      'both',
    ],
    [
      'Markdown content by path',
      filesOf(envelope('markdown', { path: `${id}.md`, mediaType: 'text/markdown' })),
      'both',
    ],
    [
      'a .md no Resource file names',
      [...filesOf(envelope('ur', {})), { path: 'resources/stray.md', text: 'Stray.\n' }],
      'only intake',
    ],
    [
      'a Reference whose Target does not resolve',
      filesOf(envelope('reference', { target: other })),
      'only intake',
    ],
    [
      'a Space Resource whose Space does not resolve',
      filesOf(envelope('space', { spaceId: other, map: other, graph: other })),
      'only intake',
    ],
  ];

  it.each(invalid)('intake refuses %s, and the schema: %s', (_name, files, refusedBy) => {
    expect(intakeRefuses(files)).toBe(true);
    const [resourceFile] = files;
    if (resourceFile === undefined) throw new Error('a row has its Resource file first');
    expect(resourceFileSchema(JSON.parse(resourceFile.text))).toBe(refusedBy === 'only intake');
  });

  it.each(refused)('intake refuses %s too, which the schema refuses', (_name, file) => {
    expect(intakeRefuses(filesOf(file))).toBe(true);
  });

  it.each([
    ['a bare kind no plugin draws', envelope('video', { frames: [{ at: 0 }] })],
    ['a vendor kind no plugin draws', envelope('vnd.acme.chart', { series: [1, 2] })],
  ])('intake and the schema both accept %s, its content unread (ADR 0142)', (_name, file) => {
    expect(intakeRefuses(filesOf(file))).toBe(false);
    expect(resourceFileSchema(file), JSON.stringify(resourceFileSchema.errors)).toBe(true);
  });

  it('intake and the schema both refuse a kind no plugin draws whose content is not an object', () => {
    const file = envelope('video', ['frame']);
    expect(intakeRefuses(filesOf(file))).toBe(true);
    expect(resourceFileSchema(file)).toBe(false);
  });
});
