import {
  SPACE_FILE_VERSION,
  spaceFileSchema,
  spaceSnapshotSchema,
  type Resource,
  type Map,
  type Graph,
  type SpaceSnapshot,
  type UUID,
} from '@project/core';
import { parseResourceFiles, type ResourceFile, type ResourceFileError } from './resource-file';
import { buildSpaceLookup, type SpaceLookup } from './lookup';
import { validateReferences, type SpaceReferenceError } from './validate';
import { fieldOf, located, type IntakeLocation } from './intake-location';

/** The intake brand's carrier. See {@link Space} for what it means. */
declare const SPACE_INTAKE: unique symbol;

/**
 * A Space: the validated, indexed top-level domain value (ADR 0010). It carries
 * the same data as the file it was loaded from, plus a lookup, so resolution is
 * O(1). A Space exists only as the output of {@link loadSpace} or
 * {@link loadSpaceSnapshot}, so its consistency is guaranteed by construction.
 *
 * **The brand is what makes that a guarantee rather than a convention.** It is
 * a private unique symbol, so nothing outside this module can write an object
 * literal that typechecks as a Space — a value that only looks like one has not
 * been through the reference check, and the type says so. It is
 * compiler-only: no such property exists at runtime, and nothing may start
 * reading one.
 *
 * `lookup` is an ordinary enumerable runtime property, and deliberately so. A
 * Space is a runtime value and never the persistence representation — what gets
 * stored is projected back to a `SpaceSnapshot`, which names the fields it wants
 * rather than serializing this.
 */
export interface Space {
  /** What names this space. Not its title, and not its file path. */
  readonly id: UUID;
  readonly title: string;
  readonly resources: readonly Resource[];
  /**
   * Every Graph in the Space, **flattened** across the Maps that own them —
   * Maps in declared order, each Map's Graphs in authored order.
   * Derived, never stored: a Graph is an owned value of one Map (ADR
   * 0040), and this is the collection a view whose subject is the Space's Resources
   * draws. Closed for free, since every Edge endpoint is a Resource of some Map
   * and so a Resource of the Space.
   *
   * The exact nested values, never copies: a Graph read off here and one read
   * through `lookup.graph` are the same object.
   */
  readonly graphs: readonly Graph[];
  /**
   * The positioned Maps the author wrote, if any. Empty only for a stored or
   * imported Space its first working load has not yet initialized (ADR 0079):
   * automatic strategies carry no data, so they are declared nowhere.
   */
  readonly maps: readonly Map[];
  /** Which Map this Space opens in — one UUID namespace for both variants. */
  readonly defaultMap: UUID | undefined;
  /**
   * Contextual entity resolution — the only one. The Maps behind it are closed
   * over and appear nowhere on this value, so no caller can index the space a
   * second way or hold a collection that disagrees with this one.
   */
  readonly lookup: SpaceLookup;
  readonly [SPACE_INTAKE]: true;
}

/** What a document declaring a version this build does not read earns. */
type UnsupportedVersionError = {
  kind: 'unsupported-version';
  message: string;
  at: IntakeLocation;
};

/**
 * Why a load failed: a bad shape, a resource file that will not parse, or a
 * reference that does not resolve. `at` is where, which every refusal intake
 * makes carries; see {@link IntakeLocation}.
 */
export type SpaceError =
  | { kind: 'invalid-shape'; message: string; at: IntakeLocation }
  | UnsupportedVersionError
  | { kind: 'retired-space-graphs'; message: string; at: IntakeLocation }
  | ResourceFileError
  | SpaceReferenceError;

/** Each member of `E` without its location. */
type Unlocated<E> = E extends unknown ? Omit<E, 'at'> : never;

/**
 * A {@link SpaceError} as the HTTP commit refusal carries it: kind, ids and
 * message, without where intake located it.
 */
export type WireSpaceError = Unlocated<SpaceError>;

/**
 * The one error a document of the wrong version earns, or `null` to let the
 * ordinary shape check speak.
 *
 * Read before parsing, because a version 2 document does not fail *once* under
 * version 1 — its Maps each lack the Graphs they now own, so the shape check
 * answers a cascade in which nothing says which version arrived. A version this
 * cannot read at all (absent, not a number) is left to the shape check, whose
 * message for it is already the right one.
 *
 * It is *the* answer to which version this build reads, and a second one would
 * drift from it — which is why every door asks it through {@link documentRefusal}
 * rather than deciding a version of its own.
 */
function unsupportedDocumentVersion(document: unknown): UnsupportedVersionError | null {
  if (typeof document !== 'object' || document === null) return null;
  // SAFETY: the guard above narrows `document` to a non-null object, and every
  // object may or may not carry a `version` key — reading it through this
  // optional-property shape stays `unknown` either way, so nothing is assumed
  // about what `version` actually is; the `typeof` check right below narrows it.
  const declared: unknown = (document as { version?: unknown }).version;
  if (typeof declared !== 'number' || declared === SPACE_FILE_VERSION) return null;
  return {
    kind: 'unsupported-version',
    message: `Space document version ${declared} is not supported; this build reads version ${SPACE_FILE_VERSION}`,
    at: { file: 'space.json', field: 'version' },
  };
}

/**
 * The one error a document carrying the retired space-level `graphs` earns, or
 * `null` when it does not carry one.
 *
 * Read before parsing, beside {@link unsupportedDocumentVersion}, because
 * `spaceFileSchema` is strict, so an undeclared key is already refused rather
 * than stripped. This runs ahead of it to *name* the one that matters. A space-level
 * `graphs` carried the whole topology (ADR 0040), and a reader told only that
 * some key is undeclared has to work out which and why; a version 1 document
 * carrying both shapes at once is the case worth a sentence of its own.
 *
 * Here rather than declared in the schema. Declaring the key — as `z.never()`
 * or `z.undefined()` — puts it in the inferred document type, and Hono maps an
 * always-undefined property to `never` when it infers the JSON response, so the
 * RPC contract stops matching the schema it is checked against
 * (`space-http-app-types.test.ts`). The pre-parse hook has no such cost, and it
 * is already where the version answer lives.
 *
 * A version 2 document is answered by its version before this is reached; what
 * this catches is a version 1 document, hand-edited or written by a stale
 * producer, that carries both shapes at once.
 */
function retiredSpaceGraphs(document: unknown): SpaceError | null {
  if (typeof document !== 'object' || document === null) return null;
  if (!('graphs' in document)) return null;
  return {
    kind: 'retired-space-graphs',
    message:
      'This document carries a space-level `graphs` array, which is retired: a Map owns the Graphs it draws (ADR 0040)',
    at: { file: 'space.json', field: 'graphs' },
  };
}

/**
 * The one error a document earns *before* its shape is parsed, or `null` to let
 * the ordinary shape check speak. Version first, so a version 2 document is
 * answered by its version rather than by the shape it happens to carry.
 *
 * **Offered, and composed rather than named one at a time — that composition is
 * the point.** Both checks above exist because the schema's own answer for
 * these documents misleads: a cascade of moved keys in one case, a refusal that
 * names the key without saying it is retired in the other. Any door that parses
 * ahead of intake needs *all* of them, and a door that reaches for them
 * individually gets the ones its author knew about — a door that asked only the
 * version check would import a Space with its whole `graphs` array dropped,
 * looking complete. One function is what makes the next check added here reach
 * the importer without anyone remembering to carry it there.
 *
 * **This docblock is where that argument is written out** — the index clause
 * and the importer point here rather than restating it.
 *
 * Three doors ask it: the two intakes below, and `readSingleSpace`, which parses
 * against import schemas that run ahead of intake (ADR 0030). The snapshot
 * decoders do not — they parse `spaceSnapshotSchema` first, so they refuse a
 * version 2 snapshot by cascade rather than by name. Deliberate, not an
 * oversight: there are no version 2 documents, and a directory is the only one a
 * human writes by hand. If it ever matters, ask this earlier there; never
 * decide a version somewhere new.
 */
export function documentRefusal(document: unknown): SpaceError | null {
  return unsupportedDocumentVersion(document) ?? retiredSpaceGraphs(document);
}

export type LoadSpaceResult = { ok: true; space: Space } | { ok: false; errors: SpaceError[] };

export type LoadSpaceSnapshotResult =
  { ok: true; space: Space; snapshot: SpaceSnapshot } | { ok: false; errors: SpaceError[] };

/**
 * Parse, validate references, and index raw input into a {@link Space}.
 *
 * Takes the space file *and* the resource files, because a resource exists by virtue of
 * its file existing (ADR 0020) — the space file holds structure and nothing
 * else. This is one more argument, not one more capability: it does no I/O and
 * stays synchronous. Reading the bytes belongs to the caller.
 */
export function loadSpace(input: unknown, resourceFiles: readonly ResourceFile[]): LoadSpaceResult {
  const refusal = documentRefusal(input);
  if (refusal !== null) return { ok: false, errors: [refusal] };

  const parsed = spaceFileSchema.safeParse(input);
  if (!parsed.success) {
    const errors: SpaceError[] = parsed.error.issues.map((issue) => ({
      kind: 'invalid-shape',
      message: `${issue.path.join('.') || '(root)'}: ${issue.message}`,
      at: located('space.json', fieldOf(issue.path)),
    }));
    return { ok: false, errors };
  }
  const file = parsed.data;

  const parsedResources = parseResourceFiles(resourceFiles);
  if (!parsedResources.ok) return { ok: false, errors: parsedResources.errors };
  const resources: Resource[] = [];
  const pathById = new Map<string, string>();
  const resourceErrors: SpaceError[] = [];
  for (const { path, resource } of parsedResources.resources) {
    // Which file you are editing must not depend on scan order, so a repeated
    // id is an error and not a silent winner. The message names both files —
    // "which two" is the only useful part of it.
    const seen = pathById.get(resource.id);
    if (seen !== undefined) {
      resourceErrors.push({
        kind: 'duplicate-resource-id',
        ref: resource.id,
        message: `Duplicate resource id "${resource.id}" in ${seen} and ${path}`,
        // Located at the file Export writes for it, as every later fault is,
        // whatever its files are named; the message names the files.
        at: { file: `resources/${resource.id}.json`, id: resource.id },
      });
      continue;
    }
    pathById.set(resource.id, path);
    resources.push(resource);
  }
  if (resourceErrors.length > 0) return { ok: false, errors: resourceErrors };

  return buildSpace({
    id: file.id,
    title: file.title,
    resources,
    maps: file.maps,
    defaultMap: file.defaultMap,
  });
}

/** Validate and index a fully identified persistence aggregate. */
export function loadSpaceSnapshot(input: unknown): LoadSpaceSnapshotResult {
  const path = nulPath(input);
  if (path) {
    return {
      ok: false,
      errors: [
        {
          kind: 'invalid-shape',
          message: 'Contains NUL (U+0000)',
          at: locateSnapshotIssue(input, path),
        },
      ],
    };
  }

  // SAFETY: the `typeof`/`null` check just narrowed `input` to a non-null
  // object, and every object may or may not carry a `document` key — reading
  // it through this optional-property shape stays `unknown` either way, ahead
  // of `documentRefusal`'s own checks and the real `spaceSnapshotSchema` parse
  // below.
  const storedDocument =
    typeof input === 'object' && input !== null ? (input as { document?: unknown }).document : null;
  const refusal = documentRefusal(storedDocument);
  if (refusal !== null) return { ok: false, errors: [refusal] };

  const parsed = spaceSnapshotSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      errors: parsed.error.issues.map((issue) => ({
        kind: 'invalid-shape',
        message: `${issue.path.join('.') || '(root)'}: ${issue.message}`,
        at: locateSnapshotIssue(input, issue.path),
      })),
    };
  }

  const { id, document, resources: storedResources } = parsed.data;
  const resources: Resource[] = storedResources.map(
    ({ id: resourceId, document: resourceDocument }) => ({ id: resourceId, ...resourceDocument }),
  );
  const loaded = buildSpace({
    id,
    title: document.title,
    resources,
    maps: document.maps,
    defaultMap: document.defaultMap,
  });
  return loaded.ok ? { ...loaded, snapshot: parsed.data } : loaded;
}

function buildSpace(input: {
  id: UUID;
  title: string;
  resources: Resource[];
  maps: Map[] | undefined;
  defaultMap: UUID | undefined;
}): LoadSpaceResult {
  // Array order is read only by automatic strategies, so title order is the one
  // default stable across filesystem scans and unordered relational reads. Ties
  // break on id, making the order total rather than dependent on input order.
  const resources = [...input.resources].sort(
    (left, right) => left.title.localeCompare(right.title) || left.id.localeCompare(right.id),
  );
  const maps = input.maps ?? [];
  const referenceErrors = validateReferences({ ...input, resources, maps });
  if (referenceErrors.length > 0) return { ok: false, errors: referenceErrors };

  // The flatten: Maps in declared order, each Map's owned Graphs in
  // authored order. Derived and never stored (ADR 0108) — it exists so the
  // readers that key colour, handles, render edge ids and activation on a Graph
  // id alone keep reading one collection while ownership sits on the Map.
  // The reference check above has already refused a repeated id, so the lookup
  // built below can drop nothing.
  const graphs = maps.flatMap((m) => m.graphs);
  const built = buildSpaceLookup({ resources, maps });
  if (!built.ok) {
    return {
      ok: false,
      errors: [
        {
          kind: 'invalid-shape',
          message: `maps: map "${built.mapWithoutGraph}" owns no graph`,
          // A shape fault, so located from the file's root as Zod's own are.
          at: located(
            'space.json',
            `maps.${maps.findIndex(({ id }) => id === built.mapWithoutGraph)}.graphs`,
          ),
        },
      ],
    };
  }
  return {
    ok: true,
    space: intake({
      id: input.id,
      title: input.title,
      resources,
      graphs,
      maps,
      defaultMap: input.defaultMap,
      lookup: built.lookup,
    }),
  };
}

/**
 * The one place a Space is minted, and the whole of what the brand costs.
 *
 * SAFETY: it sits here rather than at each loader because `buildSpace` is the
 * function that has just run the reference check the brand asserts. The
 * argument is the Space without it, so the cast can add nothing else: every
 * field is still checked against the declared shape, and the only assertion being
 * asserted is that this value came through intake.
 */
const intake = (space: Omit<Space, typeof SPACE_INTAKE>): Space => space as Space;

/** The Resource file a stored Resource is written to: its id names it, or its position when it has none. */
const resourceFileAt = (snapshot: unknown, index: number): string => {
  const resources =
    typeof snapshot === 'object' && snapshot !== null && 'resources' in snapshot
      ? snapshot.resources
      : undefined;
  const resource: unknown = Array.isArray(resources) ? resources[index] : undefined;
  const id =
    typeof resource === 'object' && resource !== null && 'id' in resource ? resource.id : undefined;
  return typeof id === 'string' ? `resources/${id}.json` : `resources/[${index}].json`;
};

/**
 * Where a Zod issue on a stored Space snapshot (`{ id, document, resources }`)
 * falls among the Space directory's files: the snapshot's `id` and `document`
 * are `space.json`, and each of `resources` is its Resource file, whose
 * `document` is the file's root beside its `id`. A Resource whose id is not a
 * string is named by its position, `resources/[<index>].json`. A fault in
 * `resources` itself, missing or not an array, is the Space directory's
 * `resources` directory.
 */
export const locateSnapshotIssue = (
  snapshot: unknown,
  path: readonly PropertyKey[],
): IntakeLocation => {
  const [head, index, part, ...rest] = path;
  if (head === 'resources' && index === undefined) return { file: 'resources' };
  if (head === 'resources' && typeof index === 'number') {
    const file = resourceFileAt(snapshot, index);
    if (part === 'document') return located(file, fieldOf(rest));
    return located(file, fieldOf(part === undefined ? [] : [part, ...rest]));
  }
  if (head === 'document') return located('space.json', fieldOf(path.slice(1)));
  return located('space.json', fieldOf(path));
};

// A snapshot built in memory can bypass the JSON reader.
function nulPath(value: unknown, seen = new WeakSet<object>()): PropertyKey[] | undefined {
  if (typeof value === 'string') return value.includes('\0') ? [] : undefined;
  if (typeof value !== 'object' || value === null) return undefined;
  if (seen.has(value)) return undefined;
  seen.add(value);
  for (const [key, child] of Object.entries(value)) {
    if (key.includes('\0')) return [];
    const path = nulPath(child, seen);
    if (path) return [Array.isArray(value) ? Number(key) : key, ...path];
  }
  return undefined;
}
