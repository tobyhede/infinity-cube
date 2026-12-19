import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';

/**
 * ADR 0041 makes Graph the first-public name for the entity that was Route, and
 * states its own completion criterion as a repository scan: the retired names
 * survive only in historical records and in qualified HTTP or graph-layout
 * prose. Nothing was reading for that. `tsc` catches a reference to a name
 * nothing declares, but not a name reintroduced together with its declaration,
 * and it never opens a stylesheet, a `space.json` fixture or a resource file.
 *
 * This reads the tracked source, test, script, configuration and Space-data
 * files themselves, in the idiom `conflict-markers.test.ts` already established
 * here for the same shape of problem: one scan over everything, rather than a
 * hand-kept list of the places someone remembered to look. Prose documents are
 * out of scope (`isMarkdownDocument`).
 */

const repoRoot = fileURLToPath(new URL('../../', import.meta.url));

/**
 * The retired words, built by joining fragments and never named by a constant
 * that is itself one of the shapes below, so this file holds none of them
 * literally and the scan can read it like every other tracked file. Excluding
 * this path instead would leave the one file that discusses the retired
 * vocabulary as the one file it could hide in.
 */
const ENTITY = ['R', 'oute'].join('');
const TRAVERSAL = ['W', 'alk'].join('');
// Separated by a space *or a hyphen*: the retired terms can be written as
// compound adjectives, and a guard that knew only the spaced form would leave
// the hyphenated one as the spelling the sweep could hide in.
// A hyphen, a space — or a line break with the comment's own leading `*`, which
// is the separator a wrapped doc comment writes. `hits` reads line by line, so
// a two-word term the wrap split would be invisible to it in either half. The
// scan below uses `spanningHits` for this reason, as the callback arm above
// already does. The terms stay
// composed rather than spelled here, as everything retired in this file does,
// because this comment sits inside what the scan reads.
const RETIRED_TERM_GAP = '[ -]|\\s*\\n\\s*\\*?\\s*';
const RETIRED_CANVAS_TERMS = new RegExp(
  `${['Computed', 'View'].join(`(?:${RETIRED_TERM_GAP})`)}|${['Algorithmic', 'View'].join(`(?:${RETIRED_TERM_GAP})`)}|${['Space', 'View'].join(`(?:${RETIRED_TERM_GAP})`)}`,
  'i',
);
const RETIRED_OPENING_FIELD = ['default', 'Renderer'].join('');

const lower = ENTITY.toLowerCase();
const upper = ENTITY.toUpperCase();

/**
 * The retired vocabulary in **identifier shape**, which is what makes one
 * pattern safe to run over prose as well as code.
 *
 * The bare English words are unavoidable and legitimate: Hono routes requests,
 * ELK routes an edge around a resource, TanStack Router owns a URL route, and the
 * ADRs and CONTEXT.md have to name what was retired in order to retire it. A
 * word-level ban on those would be enforced by an ever-growing list of
 * exceptions. A compound is different — nothing writes one of these by
 * accident, and the entity cannot come back without one, because it needs an
 * id, an edge and a field to live in.
 *
 * The `Routed*` geometry `docs/agents/domain.md` carves out falls out of the shape rather
 * than needing an exception: the retired name followed by a *lowercase* letter
 * is a different word, so that component and the bare English one never match.
 * The carve-out is the *shape*, not any dependency.
 */
const RETIRED_COMPOUND = new RegExp(
  [
    // PascalCase compounds opening with it: its id, its edge, its HUD.
    `${ENTITY}[A-Z]`,
    // Compounds ending in it: the active one, the getter, the factory.
    `[A-Za-z]${ENTITY}\\b`,
    // camelCase compounds opening with it: its resource ids, its id.
    `\\b${lower}[A-Z]`,
    // The screaming-case constants — the bare word, its plural, its palette.
    `\\b${upper}S?\\b`,
    `\\b${upper}_[A-Z]`,
    // The retired collection field, in a document or an object literal.
    `\\b${lower}s["']?\\s*[:=]`,
    // ...and read back off a value.
    `\\.${lower}s\\b`,
    // The same three shapes for the traversal name Traversal replaced.
    `${TRAVERSAL}[A-Z]`,
    `[A-Za-z]${TRAVERSAL}\\b`,
    `\\b${TRAVERSAL.toLowerCase()}[A-Z]`,
  ].join('|'),
);

/**
 * A bare retired name is the retired *type* itself. It can only be read that
 * way inside implementation source, where every name is ours — a spec file may
 * import Playwright's own same-named type, and a document has to be able to say
 * what the old name was. So the strict read is scoped to a tree rather than
 * bought with per-file exceptions.
 */
const RETIRED_BARE = new RegExp(`\\b(?:${ENTITY}|${TRAVERSAL})\\b`);

/**
 * The retired name's *initial*, bound over a Graph collection. A single-letter
 * callback binding is below what the two patterns above can read — they need a
 * compound or a whole word — so `space.graphs.map((r) => r.id)` would survive a
 * rename with the guard green.
 *
 * A bare ban on the letter is what makes this look unaffordable: `r` is
 * legitimately a result, a row, a request or a repository, and the deny-list
 * that follows would never stop growing. Requiring the Graph collection on the
 * same line is what removes that cost entirely — the repo's convention is the
 * domain initial (`(r)` for Resource, `(m)` for Map, `(e)` for Edge), so a
 * binding introduced over `graphs` has exactly one correct letter and the
 * retired name's is not it.
 *
 * The collection has to be the **receiver of the callback**, with nothing
 * between them. Allowing any gap would match a correct
 * `space.graphs.map((graph) => …)` followed on the same line by
 * `rows.map((r) => …)`, where the letter is bound by something this guard does
 * not govern. It reads across lines and does not require parentheses, because
 * those are the two forms Prettier actually produces — an unparenthesized
 * single parameter, and a callback broken across lines.
 */
const RETIRED_INITIAL_BINDING = new RegExp(
  [
    // The Graph collection, then the iteration method it is the receiver of.
    `\\.graphs\\s*\\.\\s*[A-Za-z]+\\s*\\(`,
    // The callback's first parameter: parenthesized, optionally annotated, or
    // bare. `\\b` is what keeps `result`, `rows` and `repositories` out.
    `\\s*(?:\\(\\s*${ENTITY[0]?.toLowerCase() ?? ''}\\s*(?::[^)]*)?\\)|${ENTITY[0]?.toLowerCase() ?? ''}\\b)\\s*=>`,
  ].join(''),
);

const isImplementationSource = (file: string): boolean =>
  file.startsWith('src/') || /^packages\/[^/]+\/src\//.test(file);

/**
 * An accepted ADR is immutable and a resolved issue record is history — both
 * exist to say what the design used to be, so both have to keep saying it
 * (`docs/agents/workflow.md`). These are trees rather than paths: a record that
 * moves inside one stays covered, and there is nothing to re-list.
 */
const HISTORICAL_TREES = ['docs/adr/', 'docs/superpowers/', '.scratch/'] as const;

/**
 * Live files speaking a different library's routing vocabulary belong here.
 * The list is empty: no routing library owns product navigation.
 */
const QUALIFIED_FILES = [] as const;

/**
 * The one file where the retired name is a **foreign** identifier rather than a
 * domain one.
 *
 * `packages/ui/src/icons.tsx` is the Lucide facade, and Lucide's glyph for a
 * path between two pins is exported under the retired entity name. The icon is
 * what a Graph is drawn as (`GraphIcon`) — the name arrives with the library
 * and names a shape rather than a domain type, so ADR 0041 has nothing to say
 * about it, and the bare scan cannot tell the two apart because they are
 * spelled identically.
 *
 * This is the same carve-out the block below already makes for React Flow's own
 * edge-label component and CSS class: a name that is not ours to sweep. It is a
 * **file** exemption rather than a shape one precisely because there is no shape
 * to read.
 *
 * Kept honest two ways. It is scoped to the facade, which is the only module in
 * the package allowed to import Lucide at all, so the foreign name cannot spread
 * behind it; and it is asserted below to still be earning itself, so deleting
 * the import deletes the exemption rather than leaving a hole.
 *
 * **The compound arm still governs this file.** Only the bare word is forgiven:
 * the retired name carrying an id, an edge or an `active` prefix is the domain
 * name wherever it is written, and is still reported here.
 */
const FOREIGN_BARE_FILES: readonly string[] = ['packages/ui/src/icons.tsx'];

/** The index modes of an ordinary blob; a tracked symlink is `120000`. */
const REGULAR_FILE_MODES = new Set(['100644', '100755']);

/**
 * The repository's tracked regular files. Git rather than a directory walk:
 * `node_modules` dwarfs everything worth reading, and an untracked working file
 * cannot reach a commit. `CLAUDE.md` is a tracked symlink to `AGENTS.md`, and
 * the mode filter is what keeps it from being read (and reported) twice.
 */
const trackedFiles = (): readonly string[] =>
  execFileSync('git', ['ls-files', '--stage', '-z'], { cwd: repoRoot, encoding: 'utf8' })
    .split('\0')
    .flatMap((entry) => {
      // `<mode> <object> <stage>\t<path>`, and a path may itself contain a tab.
      const separator = entry.indexOf('\t');
      if (separator === -1) return [];
      return REGULAR_FILE_MODES.has(entry.slice(0, 6)) ? [entry.slice(separator + 1)] : [];
    });

/**
 * A Markdown Resource's text is a Markdown asset, `assets/<hash>.md`, and it
 * is product data the fixtures and the example Space seed, so it is read like
 * its Resource file and `space.json`.
 */
const SPACE_CONTENT_TREES = ['packages/app/example/', 'packages/app/fixture/'] as const;

/**
 * A prose document — the README, CONTEXT.md, AGENTS.md, `docs/**`, a skill.
 * Documents are not scanned: the guard holds the source, tests, scripts,
 * configuration and Space data the product is built from.
 */
const isMarkdownDocument = (file: string): boolean =>
  file.endsWith('.md') && !SPACE_CONTENT_TREES.some((tree) => file.startsWith(tree));

/**
 * The requirements lock (ADR 0175) is written by `scripts/adr_snapshot.py`, never
 * by hand, and names each ADR by its file. An ADR's file name is as fixed as its
 * text, so the lock repeats whatever word an ADR's title retires. Those paths are
 * masked; the rest of the lock, its `na` reasons included, is scanned.
 */
const REQUIREMENTS_LOCK = 'docs/requirements/snapshot.lock.json';
const ADR_PATH = /"docs\/adr\/(?:superseded\/)?\d{4}-[^"]+\.md"/g;
const withoutAdrPaths = (file: string, source: string): string =>
  file === REQUIREMENTS_LOCK ? source.replace(ADR_PATH, '"adr"') : source;

/**
 * Every tracked file the historical trees do not account for, bar prose
 * documents — what every block below starts from, and the reason none of them
 * writes the exclusion out again.
 */
const scannableFiles = (): readonly string[] =>
  trackedFiles().filter(
    (file) => !HISTORICAL_TREES.some((tree) => file.startsWith(tree)) && !isMarkdownDocument(file),
  );

/** Every line of `text` matching `pattern`, as `line: text` for a readable failure. */
const hits = (text: string, pattern: RegExp): string[] =>
  text
    .split('\n')
    .flatMap((line, index) => (pattern.test(line) ? [`${index + 1}: ${line.trim()}`] : []));

/**
 * Every match of `pattern` anywhere in `text`, as `line: text`. Separate from
 * `hits` because a callback may be broken across lines and a line-by-line read
 * cannot see one. The pattern is recompiled global here rather than declared
 * that way, so `lastIndex` never carries between calls or into a `.test()`.
 */
const spanningHits = (text: string, pattern: RegExp): string[] =>
  [...text.matchAll(new RegExp(pattern.source, 'g'))].map((match) => {
    const line = text.slice(0, match.index).split('\n').length;
    return `${line}: ${match[0].replace(/\s+/g, ' ')}`;
  });

const readTracked = (file: string): string | null => {
  const absolute = join(repoRoot, file);
  // A tracked file deleted in the working tree is still an index entry, and
  // what it no longer contains cannot reach a commit.
  return existsSync(absolute) ? withoutAdrPaths(file, readFileSync(absolute, 'utf8')) : null;
};

/**
 * An exemption outlives its reason silently, and the scan then covers less than
 * it reads as covering. Each one has to still be doing something, so each is
 * read against the pattern it was granted against.
 */
const expectEachExemptionEarned = (files: readonly string[], pattern: RegExp): void => {
  for (const file of files) {
    const source = readTracked(file);
    expect(source, `${file} is exempted but no longer tracked`).not.toBeNull();
    expect(hits(source ?? '', pattern), `${file} no longer needs its exemption`).not.toEqual([]);
  }
};

describe('the retired domain vocabulary is gone from tracked files', () => {
  // SAFETY: `includes` only needs to compare `file` against the literal
  // members of `QUALIFIED_FILES` at runtime — the cast doesn't claim `file`
  // is one of them, it just lets a plain `string` be checked against a
  // narrower tuple's `includes` signature.
  const scanned = scannableFiles().filter(
    (file) => !QUALIFIED_FILES.includes(file as (typeof QUALIFIED_FILES)[number]),
  );

  it('reaches the kinds of file the rename actually touched', () => {
    // A file list that quietly stopped resolving would report nothing forever.
    // The scan crosses source, Markdown text assets, and Resource files and
    // `space.json` fixtures, and only the first is a compiler's concern.
    expect(scanned).toContain('packages/core/src/schema.ts');
    expect(scanned).not.toContain('AGENTS.md');
    expect(scanned.filter((file) => file.endsWith('.ts')).length).toBeGreaterThan(0);
    expect(scanned.filter((file) => file.endsWith('.md')).length).toBeGreaterThan(0);
    expect(scanned.filter((file) => file.endsWith('.json')).length).toBeGreaterThan(0);
  });

  it('finds no compound of the retired names anywhere it still governs', () => {
    const found = scanned.flatMap((file) => {
      const source = readTracked(file);
      return source === null ? [] : hits(source, RETIRED_COMPOUND).map((hit) => `${file}:${hit}`);
    });

    expect(found).toEqual([]);
  });

  it('finds no bare retired type name in implementation source', () => {
    const found = scanned
      .filter(isImplementationSource)
      .filter((file) => !FOREIGN_BARE_FILES.includes(file))
      .flatMap((file) => {
        const source = readTracked(file);
        return source === null ? [] : hits(source, RETIRED_BARE).map((hit) => `${file}:${hit}`);
      });

    expect(found).toEqual([]);
  });

  it('still reports the compound sense inside the foreign-name exemption', () => {
    // The exemption forgives the bare word and nothing else, so the file stays
    // in the compound scan above. Composed rather than written out, in this
    // file's usual idiom: spelled literally, the fixture would be a hit this
    // scan reports against its own source.
    for (const file of FOREIGN_BARE_FILES) {
      expect(scanned).toContain(file);
      expect(readTracked(file), `${file} is exempted but no longer tracked`).not.toBeNull();
    }
    expect(hits(`const active${ENTITY} = map.active${ENTITY};`, RETIRED_COMPOUND)).not.toEqual([]);
  });

  it('finds no retired initial bound over a Graph collection', () => {
    const found = scanned.filter(isImplementationSource).flatMap((file) => {
      const source = readTracked(file);
      return source === null
        ? []
        : spanningHits(source, RETIRED_INITIAL_BINDING).map((hit) => `${file}:${hit}`);
    });

    expect(found).toEqual([]);
  });

  it('keeps no exemption that has stopped earning itself', () => {
    expectEachExemptionEarned(QUALIFIED_FILES, RETIRED_COMPOUND);
    // Read against the pattern it was granted against: the day the facade stops
    // importing the foreign glyph, the exemption stops being earned and goes.
    expectEachExemptionEarned(FOREIGN_BARE_FILES, RETIRED_BARE);
  });

  it('finds no retired canvas vocabulary in live files', () => {
    // `spanningHits` rather than `hits`: a two-word term wrapped across a line
    // break is present in neither line on its own, and a line-by-line read
    // reports nothing at all for it.
    const found = scannableFiles().flatMap((file) => {
      const source = readTracked(file);
      return source === null
        ? []
        : spanningHits(source, RETIRED_CANVAS_TERMS).map((hit) => `${file}:${hit}`);
    });

    expect(found).toEqual([]);
  });

  it('finds no retired opening field in live files', () => {
    const found = scannableFiles().flatMap((file) => {
      const source = readTracked(file);
      return source?.includes(RETIRED_OPENING_FIELD) === true ? [file] : [];
    });

    expect(found).toEqual([]);
  });
});

/**
 * The guard above is only as sharp as the pattern under it, and a pattern that
 * silently stopped matching would pass every file forever. Read it against the
 * names ADR 0041 retired, and against the ones it deliberately leaves alone.
 */
describe('the vocabulary that guard reads', () => {
  it('reports a retired canvas term however the separator is written', () => {
    // This arm had no fixture until two terms escaped through it, which is most
    // of why they did: the file list said it reached every tracked file, and
    // nothing said what it reached inside one. The composed halves are the
    // three terms' own, so a term that leaves the regex leaves this too.
    const first = ['Computed', 'View'];
    const second = ['Algorithmic', 'View'];

    for (const separator of [' ', '-', '\n * ', '\n   ']) {
      const line = `a ${second.join(separator)} authors nothing`;
      expect(spanningHits(line, RETIRED_CANVAS_TERMS), JSON.stringify(line)).not.toEqual([]);
    }

    // The wrapped form in the shape a doc comment actually writes it — which is
    // the one `hits` cannot see at all, neither line holding the whole term.
    const wrapped = ` * the whole rendered map is adopted: an ${first[0] ?? ''}\n * ${first[1] ?? ''} authors nothing`;
    expect(spanningHits(wrapped, RETIRED_CANVAS_TERMS)).not.toEqual([]);
    expect(hits(wrapped, RETIRED_CANVAS_TERMS), 'a line-by-line read is why this escaped').toEqual(
      [],
    );

    // The compound that keeps the word: a Resources View is live vocabulary
    // (`CONTEXT.md`), and no arm names it.
    for (const line of [
      '<ResourcesView resources={absent} />',
      'the Resources View lists what the Map omits',
    ]) {
      expect(spanningHits(line, RETIRED_CANVAS_TERMS), line).toEqual([]);
    }
  });

  it('reports the retired names in every shape they were written in', () => {
    const retired = [
      `export type ${ENTITY}Id = string;`,
      `import type { ${ENTITY}Edge } from '@project/core';`,
      `const active${ENTITY} = map.active${ENTITY};`,
      `export const get${ENTITY} = (space: Space) => space.${lower}s[0];`,
      `const ${lower}ResourceIds = new Set();`,
      `const ${upper}_PALETTE = ['#000'];`,
      `{ "${lower}s": [] }`,
      `const ${TRAVERSAL}History = [];`,
    ];

    for (const line of retired) {
      expect(RETIRED_COMPOUND.test(line), line).toBe(true);
    }
    expect(RETIRED_BARE.test(`export type ${ENTITY} = { id: string };`)).toBe(true);
    expect(RETIRED_BARE.test(`export interface ${TRAVERSAL} { resources: string[] }`)).toBe(true);
  });

  it('reports the retired initial only where a Graph collection introduces it', () => {
    const initial = ENTITY[0]?.toLowerCase() ?? '';
    const bound = [
      `for (const id of duplicates(space.graphs.map((${initial}) => ${initial}.id))) {`,
      `const graphIds = new Set(space.graphs.map((${initial}) => ${initial}.id));`,
      `const byId = new Map(input.graphs.map((${initial}) => [${initial}.id, ${initial}]));`,
      // A single parameter needs no parentheses, and Prettier removes them at
      // the repo's width often enough that this is the form a new one arrives in.
      `const ids = space.graphs.map(${initial} => ${initial}.id);`,
      // Broken across lines, which is what Prettier does once the line is long.
      `const ids = space.graphs.map(\n      (${initial}) => ${initial}.id,\n    );`,
      // Annotated, which the inferred call sites do not write but a new one might.
      `space.graphs.map((${initial}: Graph) => ${initial}.id)`,
      // Any iteration method, not just `map`.
      `map.graphs.some((${initial}) => ${initial}.id === graphId)`,
    ];

    for (const line of bound) {
      expect(RETIRED_INITIAL_BINDING.test(line), line).toBe(true);
    }
  });

  it('stays silent on the letter in every sense that is not a Graph', () => {
    const initial = ENTITY[0]?.toLowerCase() ?? '';
    const kept = [
      // The domain initial that is correct over a Graph collection.
      `const graphIds = new Set(space.graphs.map((g) => g.id));`,
      `space.graphs.map((graph) => graph.id)`,
      // The letter, legitimately, over anything that is not a Graph.
      `const rows = result.rows.map((${initial}) => ${initial}.id);`,
      `responses.map((${initial}) => ${initial}.status)`,
      `repositories.forEach((${initial}) => ${initial}.close());`,
      // The collection without a binding, and a binding without the collection.
      `const all = space.graphs.map((graph) => graph.id);`,
      `const ids = resources.map((${initial}) => ${initial}.id);`,
      // The one the unconstrained form got wrong: a correct Graph callback, then
      // a later callback over a *derived* collection on the same line. The
      // letter there is bound by `rows`, not by anything this guard governs.
      `const ids = space.graphs.map((graph) => graph.id).concat(rows.map((${initial}) => ${initial}.id));`,
      // `.graphs` reached, but not as the receiver of the callback.
      `if (map.graphs.includes(graphId)) return rows.map((${initial}) => ${initial}.id);`,
    ];

    for (const line of kept) {
      expect(RETIRED_INITIAL_BINDING.test(line), line).toBe(false);
    }
  });

  it('stays silent on the qualified senses the ADR keeps', () => {
    const kept = [
      // Routed graph-layout geometry and its component (docs/agents/domain.md).
      `import { ${ENTITY}dEdge } from './${ENTITY}dEdge';`,
      `// a single layout pass ${lower}s them around the resources`,
      // Hono and the HTTP application.
      `// the portable ${lower} module quietly depends on`,
      // The historical scratch path, and ordinary English.
      `\`.scratch/multi-${lower}/\` retains its historical path`,
      `Named ${TRAVERSAL.toLowerCase()}throughs, each an id and a title`,
    ];

    for (const line of kept) {
      expect(RETIRED_COMPOUND.test(line), line).toBe(false);
    }
  });
});

/**
 * What draws the canvas earns the same guard ADR 0041's rename did. Three
 * retired names each called it after a different interaction or surface — the
 * act of selecting one, the control that offered the choice, and the header
 * that showed which one won — so every new presentation invited a fourth.
 *
 * ADR 0079 settles the noun itself: an authored **Map** is the only entity
 * that draws the canvas, its identity is `MapId` in `@project/core`, and
 * resolution is `resolveMap`. Every spelling of a render-layer indirection
 * between a Map id and the Map it names is retired below, so it cannot grow
 * back under a name a reader would have to follow to recognise.
 *
 * The persisted key is deliberately **not** read here. ADR 0054 rolls the
 * unreleased prototype forward with no back-compat path for that key, so there
 * is no live source this scan would be protecting.
 *
 * The names below have no qualified sense anywhere, unlike ADR 0041's, so this
 * scan carries no exemption list beyond the historical trees.
 *
 * **The bare render-layer word is not read, and cannot be.** React Flow ships
 * `EdgeLabelRenderer` and a `react-flow__renderer` class, `SpaceAppRenderer`
 * genuinely renders a React element, and a Markdown renderer is a renderer.
 * What is read is each spelling the retired indirection was actually written
 * in — the same shape rule ADR 0041 uses, for the same reason.
 */
const RETIRED_RENDERER_NAMES = [
  // The type, and the key function that was built on its name.
  ['Renderer', 'Selection'],
  ['renderer', 'Selection'],
  // The aggregate, its camelCase builder, and the module both lived in.
  ['Canvas', 'Choice'],
  ['canvas', 'Choice'],
  ['canvas', '-choice'],
  // The reference error whose kind named a field the format no longer has.
  ['unresolved-default', '-view'],
  // ADR 0079: the aggregate the resolver answered, and the subject inside it.
  ['Resolved', 'Renderer'],
  ['Renderer', 'Subject'],
  ['Renderer', 'Invariant'],
  // The resolver, its factory and its injected function type.
  ['resolve', 'Renderer'],
  ['Resolve', 'Renderer'],
  ['createRenderer', 'Resolver'],
  // The row type the Sidebar took, its collection, its module and its builder.
  ['Canvas', 'Renderer'],
  ['canvas', 'Renderers'],
  ['canvas', '-renderers'],
  ['canvasRenderer', 'Key'],
  ['current', 'Renderer'],
  // Navigation's field and the two operations that moved between Maps.
  ['selected', 'Renderer'],
  ['select', 'Renderer'],
  ['continueIn', 'Renderer'],
  // The DOM hooks the Map row carried.
  ['data-', 'renderer'],
  ['canvas', '-renderer'],
].map((parts) => parts.join(''));

/**
 * The header component's retired name, read as a prefix like every other name
 * above, so one entry covers it and every longer name built on it.
 *
 * Joined here rather than written out, in this file's established idiom, and the
 * prose above says which names these are without spelling one: no retired name
 * appears literally, so the scan reads this file like every other tracked one
 * instead of excluding the file that discusses them.
 */
const RETIRED_SELECTED_CANVAS = ['Selected', 'Canvas', 'Renderer'].join('');

const RETIRED_RENDERER_NAME = new RegExp(
  [...RETIRED_RENDERER_NAMES.map((name) => `\\b${name}`), `\\b${RETIRED_SELECTED_CANVAS}`].join(
    '|',
  ),
);

describe('the canvas renderer is named once (ADR 0079)', () => {
  const scanned = scannableFiles();

  it('reaches the kinds of file this rename actually touched', () => {
    // The Space command surface, which used one identifier for two concepts.
    // A file list that quietly stopped resolving would report nothing forever.
    // The canary follows the component rather than the filename.
    expect(scanned).toContain('packages/app/src/components/CommandDock.tsx');
    expect(scanned.filter((file) => file.endsWith('.tsx')).length).toBeGreaterThan(0);
  });

  it('finds no name the canvas renderer was called after its control', () => {
    const found = scanned.flatMap((file) => {
      const source = readTracked(file);
      return source === null
        ? []
        : hits(source, RETIRED_RENDERER_NAME).map((hit) => `${file}:${hit}`);
    });

    expect(found).toEqual([]);
  });

  /**
   * The indirection ADR 0079 removes, in the shapes it was written in. A rename
   * that leaves a line in the silent arm has retired nothing.
   *
   * Composed from the two constants where one exists, for this file's usual
   * reason; the rest are assembled here rather than written out, so this file
   * still reads like every other tracked one under its own scan.
   */
  it('reports every spelling the Map indirection was written in', () => {
    const aggregate = ['Resolved', 'Renderer'].join('');
    const row = ['Canvas', 'Renderer'].join('');
    const retired = [
      `export function ${RETIRED_SELECTED_CANVAS}({ ${['renderer'].join('')} }: { readonly ${['renderer'].join('')}: ${row} }) {`,
      `import type { ${row}s, ${row} } from '../${['canvas', '-renderers'].join('')}';`,
      `const key = ${['canvasRenderer', 'Key'].join('')}(selected);`,
      `const current = ${['current', 'Renderer'].join('')}(renderers, navigationState.${['selected', 'Renderer'].join('')});`,
      `const ${['resolve', 'Renderer'].join('')} = ${['createRenderer', 'Resolver'].join('')}();`,
      `function openedState(selection: ${row}Id, view: ${aggregate}) {`,
      `<button ${['data-', 'renderer'].join('')}={map.id} data-testid="${['canvas', '-renderer'].join('')}" />`,
    ];

    for (const line of retired) {
      expect(RETIRED_RENDERER_NAME.test(line), line).toBe(true);
    }
  });

  it('stays silent on the names that replaced them, and on the foreign ones', () => {
    // What the scan must not report: the vocabulary this rename arrived at, and
    // three names that are not ours to sweep — React Flow's edge-label renderer
    // and its own class, and the function type that renders a React element.
    const kept = [
      `export function SelectedMapName({ map }: { readonly map: Map }) {`,
      `import { resolveMap, mapResources } from '../map-resolution';`,
      `const selected = maps.find((map) => map.id === selectedMapId);`,
      `<button data-map-id={map.id} data-testid="map-row" />`,
      `navigation.selectMap(mapId); navigation.continueInMap(mapId, graphId);`,
      `expect(errors[0]?.kind).toBe('unresolved-default-map');`,
      `import { EdgeLabelRenderer } from '@xyflow/react';`,
      `element.className = 'react-flow__renderer';`,
      `export type SpaceAppRenderer = (element: ReactElement) => void;`,
    ];

    for (const line of kept) {
      expect(RETIRED_RENDERER_NAME.test(line), line).toBe(false);
    }
  });
});

/**
 * `CONTEXT.md` lists the retired chrome word under Space's `_Avoid_` for two
 * readings — the loaded Space itself, and the app chrome around it. This is
 * what keeps the code from drifting from that entry, and the word is the one
 * most likely to drift back: unlike the names above, it is what every other tool
 * in the ecosystem calls this shape of resource, so an agent reaches for it
 * unprompted.
 *
 * Neither block above transfers. ADR 0041's trick was that a *compound* is
 * unambiguous while the bare English word is fine, and here that is inverted —
 * pnpm's sense is written in compounds too, so no shape rule separates the two
 * senses in code. A bare-word scan over the whole tree reports pnpm's sense
 * everywhere, which is the ever-growing exception list ADR 0041's own comment
 * rejects.
 *
 * So the senses are separated by **where they can live** rather than by how
 * they are spelled. The bare word is read over the source the repo authors —
 * `packages/**`, `src/**`, `test/**`, `scripts/**` and the root `.ts` configs
 * — and the root tool configuration is out, because `eslint.config.js`,
 * `.oxlintrc.json`, `.coderabbit.yaml`, `ci.yml` and the two `pnpm-*.yaml`
 * files are each written in some tool's vocabulary and hold no domain name.
 * That falls outside by construction rather than by exemption.
 *
 * The scope reaches `test/**`, `scripts/**` and the root configs because the
 * drift reaches them too, not only `packages/**` and `src/**`.
 */
const RETIRED_LOOSE_NAME = ['work', 'space'].join('');
const RETIRED_LOOSE_NAME_CAPITAL = ['Work', 'space'].join('');

/**
 * The bare word, in any casing. Inside the scanned paths there is no other
 * sense left to confuse it with, so nothing narrower is needed there.
 */
const RETIRED_LOOSE_BARE = new RegExp(RETIRED_LOOSE_NAME, 'i');

/**
 * The source the repo authors, which is everywhere the domain can be written.
 * Deliberately broader than `isImplementationSource` — the rename crossed E2E
 * specs, Ladle stories, story fixtures, `styles.css`, the root unit tests and
 * `vitest.setup.ts`, and only the first of those sits under a `src/`.
 */
const AUTHORED_TREES = [
  'packages/',
  'src/',
  'test/',
  'scripts/',
  'crates/',
  'conformance/',
] as const;

const isAuthoredSource = (file: string): boolean =>
  AUTHORED_TREES.some((tree) => file.startsWith(tree)) ||
  (!file.includes('/') && file.endsWith('.ts'));

/**
 * The modules that are pnpm's vocabulary rather than ours: the alias table,
 * the shared database Vite config, the mount build's Vite config and the HTTP
 * server and desktop sidecar build configs that import it, the plugin alias
 * test and its support module, which import the alias table to resolve every
 * plugin through it, and the toolchain check that reads the package list plus its test. Cargo's
 * inheritance keys are forgiven by line instead (`CARGO_INHERITANCE`), and so is
 * the name of Cargo's inherited package table in the Rust toolchain check
 * (`CARGO_PACKAGE_TABLE`). The two
 * target-specific Vite configs delegate to that one shared owner and carry no
 * exemption.
 * Composed from the fragment above for the same reason every retired name in
 * this file is — written out, this file would hold the word it bans, and it
 * is scanned.
 */
const MONOREPO_VOCABULARY: readonly string[] = [
  `packages/app/${RETIRED_LOOSE_NAME}-aliases.ts`,
  'packages/app/database-vite-config.ts',
  'packages/app/vite.mount.config.ts',
  'packages/app/http-server-build.config.ts',
  'packages/app/desktop-sidecar-build.config.ts',
  'test/support/plugin-packages.ts',
  'test/unit/plugin-aliases.test.ts',
  'scripts/check-typescript-toolchain.ts',
  'test/unit/check-typescript-toolchain.test.ts',
];

/** A package manifest, anchored at a package root rather than by filename. */
const MONOREPO_MANIFEST = /^packages\/[^/]+\/package\.json$/;

/** A Cargo package's manifest, at any depth. */
const CARGO_TOML = /(?:^|\/)Cargo\.toml$/;

/** A field or dependency name that does not itself carry the word. */
const CARGO_KEY = `(?![\\w-]*${RETIRED_LOOSE_NAME})[\\w-]+`;

/**
 * A hit that is a whole line of Cargo's inheritance keys, which take an entry
 * from the root `Cargo.toml`: a field (`edition.<key> = true`), the lint table
 * (`<key> = true`) and a dependency (`name = { <key> = true, ... }`). A line
 * that also names a package or a feature with the word is not one.
 */
const CARGO_INHERITANCE = new RegExp(
  `^\\d+: (?:(?:${CARGO_KEY}\\.)?${RETIRED_LOOSE_NAME} = true|${CARGO_KEY} = \\{ ${RETIRED_LOOSE_NAME} = true(?:, (?!.*${RETIRED_LOOSE_NAME}).*)? \\})$`,
  'i',
);

/**
 * The Rust toolchain check reads `rust-version` from Cargo's inherited package
 * table, whose name carries the word. Only that name is forgiven, and only in
 * the check and its test: the rest of each line is still scanned, so prose
 * using the word beside it is still reported.
 */
const CARGO_PACKAGE_TABLE_READERS: readonly string[] = [
  'scripts/check-rust-toolchain.ts',
  'test/unit/check-rust-toolchain.test.ts',
];
const CARGO_PACKAGE_TABLE = new RegExp(
  `(?<![\\w.-])${RETIRED_LOOSE_NAME}\\.package(?![\\w.-])`,
  'g',
);

/**
 * The bare-word hits a file is answerable for.
 *
 * A manifest is exempted **for the dependency protocol and nothing else**, so
 * the protocol line is what is forgiven rather than the file: a script name, an
 * `imports` entry or a renamed package lands in a manifest and nowhere else,
 * and exempting the file would let all three through. That also keeps the
 * exemption one rule rather than six paths — the protocol is in every manifest
 * that depends on a sibling, and a new package brings another. A Cargo
 * package's manifest is forgiven Cargo's inheritance keys by the same reasoning.
 */
const reportableHits = (file: string, source: string): string[] => {
  const found = hits(source, RETIRED_LOOSE_BARE);
  if (MONOREPO_MANIFEST.test(file)) {
    return found.filter((hit) => !hit.includes(`"${RETIRED_LOOSE_NAME}:`));
  }
  if (CARGO_PACKAGE_TABLE_READERS.includes(file)) {
    return found.filter((hit) => RETIRED_LOOSE_BARE.test(hit.replace(CARGO_PACKAGE_TABLE, '')));
  }
  return CARGO_TOML.test(file) ? found.filter((hit) => !CARGO_INHERITANCE.test(hit)) : found;
};

describe('the name used loosely for a Space and its chrome is gone', () => {
  const scanned = scannableFiles();
  const authored = scanned
    .filter(isAuthoredSource)
    .filter((file) => !MONOREPO_VOCABULARY.includes(file));

  it('reaches the kinds of file the rename actually touched', () => {
    // The component the chrome was named after, the stylesheet whose block
    // names moved with it, and the two outside `packages/` that the first draft
    // of this scope could not see. A file list that quietly stopped resolving
    // would report nothing forever.
    expect(authored).toContain('packages/app/src/components/CommandDock.tsx');
    expect(authored).toContain('packages/app/src/styles.css');
    expect(authored).toContain('test/unit/app-http-startup.test.ts');
    expect(authored).toContain('vitest.setup.ts');
    expect(authored.filter((file) => file.endsWith('.tsx')).length).toBeGreaterThan(0);
    expect(authored.filter((file) => file.endsWith('.ts')).length).toBeGreaterThan(0);
    expect(authored.filter((file) => file.endsWith('.css')).length).toBeGreaterThan(0);
    // The Rust the repo authors: a crate's manifest and its source, and the
    // desktop shell's.
    expect(authored).toContain('crates/host/Cargo.toml');
    expect(authored).toContain('crates/host/src/lib.rs');
    expect(authored).toContain('packages/desktop/src-tauri/Cargo.toml');
  });

  it('finds no retired word in the source the repo authors', () => {
    const found = authored.flatMap((file) => {
      const source = readTracked(file);
      return source === null ? [] : reportableHits(file, source).map((hit) => `${file}:${hit}`);
    });

    expect(found).toEqual([]);
  });

  it('keeps no exemption that has stopped earning itself', () => {
    expectEachExemptionEarned(MONOREPO_VOCABULARY, RETIRED_LOOSE_BARE);

    // The protocol rule earns itself as a rule rather than per manifest:
    // `core` declares no sibling and holds no hit, and requiring every manifest
    // to carry one would fail on a package that is simply a leaf. What has to
    // still be true is that the forgiveness is forgiving something.
    const manifests = scanned.filter((file) => MONOREPO_MANIFEST.test(file));
    expect(manifests.length, 'the protocol rule exempts nothing').toBeGreaterThan(0);
    expect(
      manifests.filter((file) => {
        const source = readTracked(file) ?? '';
        return hits(source, RETIRED_LOOSE_BARE).length > reportableHits(file, source).length;
      }),
      'no manifest still uses the protocol its exemption exists for',
    ).not.toEqual([]);

    const cargoFiles = scanned.filter((file) => CARGO_TOML.test(file));
    expect(
      cargoFiles.filter((file) => {
        const source = readTracked(file) ?? '';
        return hits(source, RETIRED_LOOSE_BARE).length > reportableHits(file, source).length;
      }),
      "no Cargo manifest still inherits from the root, which Cargo's rule exists for",
    ).not.toEqual([]);

    const reader = CARGO_PACKAGE_TABLE_READERS[0] ?? '';
    const table = `${RETIRED_LOOSE_NAME}.package`;
    expect(reportableHits(reader, `x = '${table}';`)).toEqual([]);
    for (const longer of [`${table}s`, `my${table}`, `${table}.extra`]) {
      expect(reportableHits(reader, `x = '${longer}';`), longer).not.toEqual([]);
    }

    for (const file of CARGO_PACKAGE_TABLE_READERS) {
      const source = readTracked(file) ?? '';
      expect(
        hits(source, RETIRED_LOOSE_BARE).length,
        `${file} no longer names Cargo's inherited package table`,
      ).toBeGreaterThan(reportableHits(file, source).length);
    }
  });
});

/**
 * The pattern above is only as sharp as what it matches, and one that
 * silently stopped matching would pass every file forever. Read it against
 * the retired names, and against pnpm's.
 *
 * The bare word matches pnpm's spellings too — it is *where* they sit that
 * keeps them silent — so pnpm's half of this reads the exemption predicate
 * rather than the pattern.
 */
describe('the vocabulary the loose-name guard reads', () => {
  it('reports the retired names in every shape they were written in', () => {
    const retired = [
      `export function ${RETIRED_LOOSE_NAME_CAPITAL}Sidebar({ navigation }: Props) {`,
      `const opened = openStored${RETIRED_LOOSE_NAME_CAPITAL}(repository);`,
      `mount${RETIRED_LOOSE_NAME_CAPITAL}(document.getElementById('root'));`,
      `const ${RETIRED_LOOSE_NAME}Title = space.title;`,
      `<div data-testid="${RETIRED_LOOSE_NAME}-sidebar">`,
      `.${RETIRED_LOOSE_NAME}-selection { display: grid; }`,
      `components--${RETIRED_LOOSE_NAME}-sidebar--settled`,
      // A citation of the retired module: the word is on the right of the kebab.
      `see \`packages/app/src/open-${RETIRED_LOOSE_NAME}.ts\``,
      // The bare capitalised word, which is the entity CONTEXT.md renames.
      `The ${RETIRED_LOOSE_NAME_CAPITAL} is the app chrome around the canvas.`,
    ];

    for (const line of retired) {
      expect(RETIRED_LOOSE_BARE.test(line), line).toBe(true);
    }
  });

  it('leaves pnpm the compounds it writes in code, by the file and by the line', () => {
    // The bare word cannot tell the senses apart, so all three of pnpm's own
    // spellings are hits. Naming both halves is the point: the pattern matching
    // them is exactly what the two mechanisms below exist for.
    const pnpmCompounds = [
      `import { ${RETIRED_LOOSE_NAME}Aliases } from './${RETIRED_LOOSE_NAME}-aliases';`,
      `export const ${RETIRED_LOOSE_NAME}Packages = Object.keys(${RETIRED_LOOSE_NAME}Aliases());`,
      `    "@project/core": "${RETIRED_LOOSE_NAME}:*",`,
    ];

    for (const line of pnpmCompounds) {
      expect(RETIRED_LOOSE_BARE.test(line), line).toBe(true);
    }

    // The first two are silent because the module holding them is pnpm's.
    expect(MONOREPO_VOCABULARY).toContain(`packages/app/${RETIRED_LOOSE_NAME}-aliases.ts`);
    expect(MONOREPO_VOCABULARY).not.toContain('packages/app/src/components/CommandDock.tsx');

    // The third is silent because of the line it is on, and a manifest is
    // forgiven that line and nothing else — a script name, an `imports` entry
    // or a renamed package lands in a manifest and is still reported.
    const manifest = 'packages/app/package.json';
    expect(reportableHits(manifest, pnpmCompounds[2] ?? '')).toEqual([]);
    expect(
      reportableHits(manifest, `  "scripts": { "dev:${RETIRED_LOOSE_NAME}": "vite" }`),
    ).not.toEqual([]);
    expect(reportableHits(manifest, `  "name": "@project/${RETIRED_LOOSE_NAME}-ui",`)).not.toEqual(
      [],
    );

    // A Cargo manifest is forgiven Cargo's inheritance keys and nothing else:
    // a field, the lint table and a dependency taking the root's entry are
    // silent, and a package or feature named with the word is still reported.
    const cargoFile = 'crates/host/Cargo.toml';
    for (const line of [
      `version.${RETIRED_LOOSE_NAME} = true`,
      `rust-version.${RETIRED_LOOSE_NAME} = true`,
      `${RETIRED_LOOSE_NAME} = true`,
      `thiserror = { ${RETIRED_LOOSE_NAME} = true }`,
      `tokio = { ${RETIRED_LOOSE_NAME} = true, features = ["fs", "rt"] }`,
    ]) {
      expect(reportableHits(cargoFile, line), line).toEqual([]);
    }
    expect(reportableHits(cargoFile, `name = "${RETIRED_LOOSE_NAME}-host"`)).not.toEqual([]);
    expect(reportableHits(cargoFile, `${RETIRED_LOOSE_NAME}-sync = { version = "1" }`)).not.toEqual(
      [],
    );
    expect(
      reportableHits(cargoFile, `${RETIRED_LOOSE_NAME}-sync = { ${RETIRED_LOOSE_NAME} = true }`),
    ).not.toEqual([]);
    expect(
      reportableHits(cargoFile, `${RETIRED_LOOSE_NAME}-sync.${RETIRED_LOOSE_NAME} = true`),
    ).not.toEqual([]);
    expect(
      reportableHits(
        cargoFile,
        `serde = { ${RETIRED_LOOSE_NAME} = true, features = ["${RETIRED_LOOSE_NAME}"] }`,
      ),
    ).not.toEqual([]);

    // Nothing outside a manifest is forgiven a line at all.
    expect(
      reportableHits('packages/app/src/space.ts', `const ${RETIRED_LOOSE_NAME}: Space = load();`),
    ).not.toEqual([]);
  });
});

/**
 * The retired name for the surface over the open set.
 *
 * Built from fragments for the reason every other retired word here is: this
 * file is scanned like any other tracked file, and a literal would make the one
 * file that discusses the word the one place it could hide.
 *
 * `CONTEXT.md` names Open Spaces as both the set and the surface that draws it.
 * The retired word named the set after `switchTo`, the operation that spends
 * it, which is an implementation name promoted to a product one. It is in
 * neither `CONTEXT.md` nor any ADR. ADR 0082 leaves what
 * the surface is *called* to stories and tests, which is why this is a scan
 * rather than a decision record: nothing above it was ever going to catch it.
 */
const RETIRED_SURFACE = ['s', 'witcher'].join('');
const RETIRED_SURFACE_NAME = new RegExp(RETIRED_SURFACE, 'i');

describe('the retired name for the surface over the open set is gone', () => {
  it('finds it nowhere Open Spaces is what is meant', () => {
    const offenders = scannableFiles().flatMap((file) => {
      const source = readTracked(file);
      return source === null
        ? []
        : hits(source, RETIRED_SURFACE_NAME).map((hit) => `${file}:${hit}`);
    });

    expect(offenders).toEqual([]);
  });

  it('reads the shapes the word was actually written in', () => {
    // The prose noun, the camelCase local, the PascalCase component and the
    // kebab-case union member and CSS block — every spelling the rename found.
    for (const spelling of [
      `the ${RETIRED_SURFACE} holds the rest`,
      `const ${RETIRED_SURFACE} = controls === 'parent-and-${RETIRED_SURFACE}';`,
      `function Spaces${RETIRED_SURFACE.replace('s', 'S')}({`,
      `.dock__${RETIRED_SURFACE} {`,
    ]) {
      expect(RETIRED_SURFACE_NAME.test(spelling), spelling).toBe(true);
    }
  });
});

/**
 * The retired names for the Opener and the Dock control that names it.
 *
 * `CONTEXT.md` names the Space a Space was Entered from its **Opener**. The Dock
 * given the same name, and the control drawing it, a step — one back, or the
 * parent's — which is a trail's word for a history `CONTEXT.md` defines as a
 * record, not a path. Built from fragments for the reason the block above is.
 *
 * Read spanning lines, because prose wraps the two words apart, and a
 * line-by-line grep would miss exactly that.
 *
 * The identifier shapes are here too:
 * the component and the prop that drew the Opener, and the type that named it
 * and every Open Spaces row as a step. The camelCase and kebab-case arms close
 * on any letter rather than a lowercase one, because the aggregate differential
 * test calls the Spaces Meta's Space Resources point at its parents and writes
 * their ids as one camelCase compound — containment, not the Opener, and not
 * this block's to report. The PascalCase arm opens on the left, so a compound
 * built on a retired type is still read.
 */
const RETIRED_OPENER_GAP = '[ -]|\\s*\\n\\s*(?:\\*|//)?\\s*';
/** The retired identifiers, as the two lowercase words each was compounded from. */
const RETIRED_OPENER_COMPOUNDS: readonly (readonly [string, string])[] = [
  ['parent', 'space'],
  ['space', 'step'],
  ['meta', 'step'],
];
const capitalised = (word: string): string => word.replace(/^./, (first) => first.toUpperCase());
// Case is spelled into the pattern rather than flagged, because `spanningHits`
// recompiles with `g` alone and would drop an `i`.
const RETIRED_OPENER_NAME = new RegExp(
  [
    ['[Pp]arent', '[Ss]tep'].join(`(?:${RETIRED_OPENER_GAP})`),
    ['[Ss]tep', '[Bb]ack'].join(`(?:${RETIRED_OPENER_GAP})`),
    ...RETIRED_OPENER_COMPOUNDS.flatMap(([head, tail]) => [
      `${head}${capitalised(tail)}`,
      `${head}-${tail}`,
    ]),
  ]
    // Letters rather than `\\b` at the edges: a BEM block puts `_` before it.
    .map((phrase) => `(?<![A-Za-z])${phrase}(?![A-Za-z])`)
    .concat(
      RETIRED_OPENER_COMPOUNDS.map(
        ([head, tail]) => `${capitalised(head)}${capitalised(tail)}(?![a-z])`,
      ),
    )
    .join('|'),
);

describe('the Opener is named once', () => {
  it('finds no retired name for it', () => {
    const offenders = scannableFiles().flatMap((file) => {
      const source = readTracked(file);
      return source === null
        ? []
        : spanningHits(source, RETIRED_OPENER_NAME).map((hit) => `${file}:${hit}`);
    });

    expect(offenders).toEqual([]);
  });

  it('reads the shapes the names were actually written in', () => {
    for (const spelling of [
      `the ${['parent', 'step'].join(' ')} and the Open Spaces menu`,
      `beside the ${['parent', 'step'].join('\n * ')}, where`,
      `// root draws. ${['Parent', 'step'].join(' ')} is for.`,
      `names one ${['step', 'back'].join(' ')}`,
      `.dock__${['parent', 'step'].join('-')} {`,
      `function ${['Parent', 'Space'].join('')}({`,
      `const ${['parent', 'Space'].join('')} = useMemo(`,
      `type ${['Space', 'Step'].join('')},`,
      `const ${['space', 'Step'].join('')} = open[0];`,
      `interface Open${['Space', 'Step'].join('')}Props {`,
      `const ${['meta', 'Step'].join('')} = null;`,
      `readonly meta: ${['Meta', 'Step'].join('')} | null;`,
      `.command-dock__${['parent', 'space'].join('-')}-mark {`,
      `data-testid="${['space', 'step'].join('-')}"`,
      `data-testid="${['meta', 'step'].join('-')}"`,
    ]) {
      expect(spanningHits(spelling, RETIRED_OPENER_NAME), JSON.stringify(spelling)).not.toEqual([]);
    }
  });

  it('stays silent on a step that is not the Opener', () => {
    for (const line of [
      'The band was one growth-step wide',
      'the lightest step a hover takes',
      'A parent\n * component passes it down',
      `...${['parent', 'Space', 'Ids'].join('')}.map((spaceId, index) =>`,
      'requires at least two parent Spaces',
      'the ideal space-stepping rule',
    ]) {
      expect(spanningHits(line, RETIRED_OPENER_NAME), JSON.stringify(line)).toEqual([]);
    }
  });
});

/**
 * ADR 0085 retires Layout as the name of the entity ADR 0101 names Map, and
 * states the same completion criterion ADR 0041 did: a repository scan finds
 * the retired name only in historical records and in qualified layout-strategy
 * prose. The ADR's other noun has its own block below.
 *
 * The shape rule transfers from ADR 0041 exactly, and for the same reason: the
 * bare English word is legitimate — a strategy lays resources out, the Command Dock
 * takes no layout space, React Flow's docs name a section after the gerund —
 * while a compound is unambiguous. Nothing writes the retired id, the retired
 * collection or the retired opening field by accident.
 *
 * The gerund is described rather than written out, because the suffix arm below
 * reports it and only `CITED_PATH` forgives the URL it appears in. An English
 * suffix gives no capital, no boundary and no hyphen, so the retired spelling
 * of `mapless` — the adjective this codebase writes about a Space with no Map —
 * passes every other arm.
 *
 * **Two carve-outs are shape rather than exception**, in the `Routed*` idiom
 * this file already uses:
 *
 *  - `LayoutStrategy` and everything built on it keeps its name, which ADR 0085
 *    records as a negative in as many words and ADR 0101 restates. The word
 *    there is the verb: `gridStrategy` reads no Map at all, so naming the contract
 *    after the entity would assert a relationship they do not have and would
 *    reintroduce the conflation ADR 0014 exists to correct.
 *  - React's `useLayoutEffect` is a hook, not a domain type, and it is spelled
 *    the one way a lookbehind can separate from the entity.
 *
 * What is left needing a **file** exemption is what needs one for the same
 * reason `packages/ui/src/icons.tsx` already has one above: a foreign name,
 * with no shape to read. Lucide exports the grid glyph under the retired word —
 * an identifier spelled exactly as the entity was, in someone else's catalogue.
 * The file is asserted to still be earning itself, so a dependency that stops
 * exporting it deletes the exemption rather than leaving a hole.
 * It is not written out here for the reason nothing retired is written out
 * in this file: it is read by its own scan.
 */
const RETIRED_MAP = ['L', 'ayout'].join('');
const retiredMapLower = RETIRED_MAP.toLowerCase();
const RETIRED_MAP_UPPER = RETIRED_MAP.toUpperCase();

const RETIRED_MAP_NAME = new RegExp(
  [
    // PascalCase compounds opening with it: its id, its schema, its error. The
    // lookbehind is React's hook; the lookahead is the strategy contract.
    `(?<!use)${RETIRED_MAP}(?!Strategy)[A-Z]`,
    // Compounds ending in it: the selected one, the default one, the resolved one.
    // `s?` because a lowercase plural ends the word without a boundary landing
    // after the retired name, so every compound that ends in its plural would
    // be invisible to this arm without it.
    `[A-Za-z]${RETIRED_MAP}s?\\b`,
    // camelCase compounds opening with it: its id, its resources, its title.
    `\\b${retiredMapLower}(?!Strategy)[A-Z]`,
    // The screaming-case constants: the bare word, its plural, its fixtures.
    `\\b${RETIRED_MAP_UPPER}S?\\b`,
    // Deliberately without a leading `\\b`: `_` is a word character, so a
    // boundary never lands mid-identifier and the shape most of this rename
    // was written in — the retired word between two underscores — goes unseen.
    `${RETIRED_MAP_UPPER}_[A-Z]`,
    // The retired field, singular and plural, in a document or an object
    // literal.
    // `(?<!-)` because a hyphen makes it a different word, and prose about
    // re-running a strategy ends the clause with a colon exactly as a key does.
    `(?<!-)\\b${retiredMapLower}s?["']?\\s*[:=]`,
    // ...and read back off a value.
    `\\.${retiredMapLower}s\\b`,
    // The kebab-case compounds, which are the shape most of this rename was
    // written in: refusal codes, completion kinds, test ids and CSS blocks. A
    // hyphen is not a word character, so `\\b` lands either side of the retired
    // word and every compound arm above reads straight past it. Qualified
    // spellings are masked out before the scan rather than carved out here —
    // see `withoutQualifiedSpellings`, which is where a path citation, a
    // foreign glyph and the verb are separated from the entity.
    `${retiredMapLower}-[a-z]`,
    // `(?![a-z])` rather than `\\b`: an underscore is a word character, so no
    // boundary lands after the retired word in a BEM block and `.canvas-x__rail`
    // would read as clean.
    `[a-z]-${retiredMapLower}s?(?![a-z])`,
    // The optional field. The key arm above cannot cross the `?`.
    `\\b${retiredMapLower}s?\\?\\s*:`,
    // The callback binding this repo's own convention writes, where the retired
    // word is the whole parameter and no capital follows it to end a compound.
    `\\(\\s*${retiredMapLower}\\s*\\)\\s*=>`,
    // The screaming constant with no trailing segment. The underscore arm above
    // needs a following capital, so a bare `DEFAULT_` prefix would go unseen
    // behind it, an underscore being a word character. The lookbehind is the
    // verb in the one screaming-case shape that keeps it, a CSS class group,
    // in the same idiom `(?<!use)` separates React's hook above.
    `(?<!GROUP)_${RETIRED_MAP_UPPER}\\b`,
    // The retired word carrying a lowercase suffix that makes it a different
    // word. Every arm above needs a capital after it, a boundary after it or a
    // hyphen joined to it, and an English suffix offers none of the three — so
    // the adjective this codebase writes, `mapless`, would go unseen in its
    // retired spelling. The
    // plural is ruled out by name: `s` followed by a boundary is the compound
    // arms' business, and claiming it here would report every `${retiredMapLower}s`
    // twice.
    `\\b${retiredMapLower}(?!s?\\b)[a-z]`,
  ].join('|'),
);

/**
 * The retired name standing alone, which no compound arm can see. ADR 0085
 * states the completion criterion ADR 0041 did — the word does not survive as
 * an alias — and `RETIRED_BARE` above is what holds that for Route. The two
 * names that keep the word need no exemption here: a boundary cannot land
 * inside the strategy contract, React's hook or Lucide's glyph.
 */
const RETIRED_MAP_BARE = new RegExp(`\\b${RETIRED_MAP}\\b`);

/**
 * The foreign spellings the exemption below forgives: Lucide's grid glyph, and
 * the event `react-resizable-panels` raises when a resize settles.
 */
const FOREIGN_MAP_SPELLINGS = new RegExp(`${RETIRED_MAP}Grid|on${RETIRED_MAP}Changed`);

/**
 * An exempted file read with that spelling masked out. Masking rather
 * than skipping is the point: a retired domain compound added to one of these
 * modules is our vocabulary wearing a forgiven file's name, and it stays
 * visible to the scan.
 */
const withoutForeignSpellings = (source: string): string =>
  source.replace(new RegExp(FOREIGN_MAP_SPELLINGS.source, 'g'), 'foreign');

/**
 * A retired name quoted as **history** rather than used as vocabulary: the
 * continuation control value that went with the retired gutter (ADR 0082),
 * which `packages/app/test/SpaceApp.test.tsx` still names as absent.
 *
 * Masked rather than exempted by file, in the idiom directly above, and
 * asserted below to still be present, so a test that stops telling the story
 * stops carrying the licence to tell it.
 */
const HISTORICAL_QUOTATIONS = [`${retiredMapLower}-header`] as const;

const withoutHistoricalQuotations = (source: string): string =>
  HISTORICAL_QUOTATIONS.reduce((text, quotation) => text.split(quotation).join('history'), source);

/**
 * Spellings where the retired word is **qualified** — it names a path, a
 * foreign glyph, the verb, or someone else's guidance about CSS — rather than
 * naming the entity.
 *
 * The kebab arms exist because that is the shape this rename mostly carried, and
 * they are the only arms broad enough to need this: a hyphen ends a word, so
 * they see every hyphenated occurrence including the ones ADR 0085 deliberately
 * leaves in the old spelling. Three kinds, and they are three different
 * arguments:
 *
 *  - **A path is not vocabulary.** `.scratch/` and `docs/adr/` are trees this
 *    rename does not rewrite, so a current-state document that cites one cites
 *    it under the name it has on disk. Renaming a citation does not update a
 *    record, it breaks a link. Masked by shape, as any run of
 *    non-whitespace carrying a `/`, plus the `NNNN-` filename form an ADR row
 *    and the roadmap generator both write bare.
 *  - **A foreign glyph arrives with a dependency.** Lucide spells its grid
 *    icon with the retired word, and they are names in someone else's
 *    catalogue rather than ours to sweep.
 *  - **The verb keeps the word** (ADR 0014, ADR 0085), in the hyphenated shapes
 *    the strategy contract and the prose about arranging a screen are written
 *    in.
 *
 * Each is held below to still be earning itself, so a spelling that leaves the
 * tree takes its mask with it rather than leaving a hole.
 */
const QUALIFIED_SPELLINGS: readonly string[] = [
  // Lucide's grid glyph.
  `${retiredMapLower}-grid`,
  // The verb: the contract, the engine, the caller's own arranging, and the
  // prose about re-running one.
  `${retiredMapLower}-strategy`,
  `graph-${retiredMapLower}`,
  `caller-${retiredMapLower}`,
  `re-${retiredMapLower}`,
  // The tracked fixture's name. The unhyphenated phrase is already the verb by
  // the rename script's own reckoning, which protects `${retiredMapLower} fixture`
  // as prose about arranging rather than as the entity; the hyphenated form is
  // the same phrase and takes the same reading.
  `abstract-${retiredMapLower}`,
  // A package's name in the lockfile: Cytoscape's base library, which Mermaid
  // brings in, and which is someone else's catalogue as Lucide's glyph is.
  `${retiredMapLower}-base`,
];

const CITED_PATH = /\S*\/\S*|\b\d{4}-[a-z0-9-]+/g;

const withoutQualifiedSpellings = (source: string): string =>
  QUALIFIED_SPELLINGS.reduce(
    (text, spelling) => text.split(spelling).join('qualified'),
    source.replace(CITED_PATH, 'path'),
  );

/**
 * The files where the retired spelling is a **foreign** identifier rather than
 * a domain one — Lucide's glyph, and the resize event of the panels library. A
 * file exemption rather than a shape one precisely because there is no shape to
 * read: each is spelled exactly as the entity was.
 *
 * Each is scoped to the module that owns its dependency — `icons.tsx` is the
 * only module allowed to import Lucide, and `components/resizable.tsx` the only
 * one that imports the panels library — so a foreign name cannot spread
 * behind it.
 */
const FOREIGN_MAP_FILES: readonly string[] = [
  'packages/ui/src/icons.tsx',
  'packages/ui/src/components/resizable.tsx',
];

describe('a Map is named once (ADR 0085, ADR 0101)', () => {
  const scanned = scannableFiles();

  it('reaches the kinds of file this rename actually touched', () => {
    // The domain schema and the resolver the app reads a Map through. A file
    // list that quietly stopped resolving would report nothing forever.
    expect(scanned).toContain('packages/core/src/schema.ts');
    expect(scanned).toContain('packages/app/src/map-resolution.ts');
  });

  it('finds no compound of the retired name anywhere it still governs', () => {
    const found = scanned.flatMap((file) => {
      const source = readTracked(file);
      if (source === null) return [];
      const foreign = FOREIGN_MAP_FILES.includes(file) ? withoutForeignSpellings(source) : source;
      return hits(
        withoutQualifiedSpellings(withoutHistoricalQuotations(foreign)),
        RETIRED_MAP_NAME,
      ).map((hit) => `${file}:${hit}`);
    });

    expect(found).toEqual([]);
  });

  it('keeps no exemption that has stopped earning itself', () => {
    // Read against the spellings it was granted against: the day a dependency
    // stops exporting one, the exemption stops being earned and goes.
    expectEachExemptionEarned(FOREIGN_MAP_FILES, FOREIGN_MAP_SPELLINGS);

    // The same rule for the historical quotation: it is forgiven only while
    // some tracked file is still telling that story.
    const everything = scanned.map((file) => readTracked(file) ?? '').join('\n');
    for (const quotation of HISTORICAL_QUOTATIONS) {
      expect(everything, `nothing tracked still quotes ${quotation}`).toContain(quotation);
    }

    // And for every qualified spelling: a mask outlives its reason the moment
    // nothing writes the spelling it forgives, and a mask with no reason is a
    // hole. Read against everything scanned, historical trees excluded — the
    // same set the mask is applied to.
    for (const spelling of QUALIFIED_SPELLINGS) {
      expect(everything, `nothing tracked still writes ${spelling}`).toContain(spelling);
    }
  });

  it('still reports a domain compound inside a foreign-name exemption', () => {
    const source = [
      `import { ${RETIRED_MAP}Grid } from 'lucide-react';`,
      `export const MapIcon = ${RETIRED_MAP}Grid;`,
      `const chosen = space.default${RETIRED_MAP};`,
    ].join('\n');

    expect(hits(withoutForeignSpellings(source), RETIRED_MAP_NAME)).toEqual([
      `3: const chosen = space.default${RETIRED_MAP};`,
    ]);
  });

  it('finds no bare retired name in implementation source', () => {
    const found = scanned.filter(isImplementationSource).flatMap((file) => {
      const source = readTracked(file);
      return source === null ? [] : hits(source, RETIRED_MAP_BARE).map((hit) => `${file}:${hit}`);
    });

    expect(found).toEqual([]);
  });

  it('reports the retired name in every shape it was written in', () => {
    // Composed rather than written out, in this file's usual idiom: spelled
    // literally, each fixture would be a hit this scan reports against its own
    // source.
    const retired = [
      `export type ${RETIRED_MAP}Id = string;`,
      `import { ${RETIRED_MAP}NotFoundError } from './${retiredMapLower}-resolution';`,
      `const selected${RETIRED_MAP} = space.${retiredMapLower}s[0];`,
      `const ${retiredMapLower}Resources = resolve${RETIRED_MAP}(space, id);`,
      `const ${RETIRED_MAP_UPPER}_ID = uuidSchema.parse('...');`,
      `const SECOND_${RETIRED_MAP_UPPER}_ID = uuidSchema.parse('...');`,
      `const DELETE_${RETIRED_MAP_UPPER}_ACTION_ID = 'x';`,
      `{ "${retiredMapLower}s": [], "default${RETIRED_MAP}": null }`,
      `for (const entry of space.${retiredMapLower}s) {`,
      // The kebab-case shapes, which are most of what this rename actually
      // carried: a refusal code, a completion kind, a test id, a CSS block. A
      // hyphen is not a word character, but a compound arm anchored on a letter
      // class either side of the word cannot see one, and the field arm rules a
      // leading hyphen out by name.
      `refusal: { code: '${retiredMapLower}-not-found' },`,
      `return 'space-must-keep-${retiredMapLower}';`,
      `<div data-testid="space-${retiredResourceLower}-${retiredMapLower}">`,
      `.${retiredMapLower}-header { display: flex; }`,
      // The optional field, whose `?` the field arm's quote-then-colon cannot
      // cross. This is the Space Card frontmatter key's own declared shape.
      `readonly ${retiredMapLower}?: UUID;`,
      // The callback binding, where the retired word is the whole parameter
      // name and no capital follows it. This repo's own convention writes it.
      `space.maps.map((${retiredMapLower}) => ${retiredMapLower}.id)`,
      // The screaming constant with no trailing segment, which the underscore
      // arm needs a following capital to see.
      `const DEFAULT_${RETIRED_MAP_UPPER} = null;`,
      // The English suffix, in the retired spelling of the adjective this
      // codebase writes about a Space that has none. No capital follows the
      // word, no boundary lands after it and no hyphen joins it, so every arm
      // above reads straight past it.
      `const ${retiredMapLower}less = space.${retiredMapLower}s.length === 0;`,
      `// first working load initializes a stored ${retiredMapLower}less Space`,
    ];

    for (const line of retired) {
      expect(RETIRED_MAP_NAME.test(line), line).toBe(true);
    }
  });

  it('reports the retired name standing alone', () => {
    for (const line of [
      `export type ${RETIRED_MAP} = Map;`,
      `import type { ${RETIRED_MAP} } from '@project/core';`,
    ]) {
      expect(RETIRED_MAP_BARE.test(line), line).toBe(true);
    }

    for (const line of [
      `import type { ${RETIRED_MAP}Strategy } from './${retiredMapLower}';`,
      `const measured = use${RETIRED_MAP}Effect(() => measure(), []);`,
      `import { ${RETIRED_MAP}Grid } from 'lucide-react';`,
    ]) {
      expect(RETIRED_MAP_BARE.test(line), line).toBe(false);
    }
  });

  it('stays silent on the verb, on the foreign names, and on the vocabulary that replaced it', () => {
    const kept = [
      // The contract ADR 0085 records as keeping its name, in every shape.
      `import type { ${RETIRED_MAP}Strategy, ${RETIRED_MAP}StrategyGraph } from './${retiredMapLower}';`,
      `export const gridStrategy: ${RETIRED_MAP}Strategy = async (graph) => graph;`,
      `const ${retiredMapLower}Strategy = gridStrategy();`,
      // React's hook, which is spelled the one way a lookbehind separates.
      `const measured = use${RETIRED_MAP}Effect(() => measure(), []);`,
      // The verb, in the prose ADR 0085 leaves alone.
      `// it is furniture over the canvas and takes no ${retiredMapLower} space`,
      `const GROUP_${RETIRED_MAP_UPPER} = 'inline-flex items-center gap-1';`,
      // The vocabulary this rename arrived at.
      `const selectedMap = space.maps.find((m) => m.id === id);`,
      `export type MapId = z.infer<typeof uuidSchema>;`,
    ];

    for (const line of kept) {
      expect(RETIRED_MAP_NAME.test(line), line).toBe(false);
    }
  });

  it('reads a cited foreign path as the citation it is, not as the word', () => {
    // React Flow's own docs site spells a section with the retired word, and a
    // comment citing it is a citation. The suffix arm reports
    // it — correctly, since nothing about the shape says foreign — and
    // `CITED_PATH` is what forgives it, which is the same masking the kebab
    // arms above rely on. Asserted from both ends so neither half can go
    // silently: the raw line is a hit, the masked one is not.
    const cited = `// see reactflow.dev/learn/${retiredMapLower}ing/sub-flows for nesting`;

    expect(RETIRED_MAP_NAME.test(cited), cited).toBe(true);
    expect(RETIRED_MAP_NAME.test(withoutQualifiedSpellings(cited)), cited).toBe(false);
  });
});

/**
 * ADR 0101 gives the entity a name that is also an Array method, and keeps the
 * two apart by convention: no value is bound to a local named `map`. A callback
 * binds the domain initial `(m)` and a longer-lived local takes a descriptive
 * name, so lowercase bare `map` in code is the method or a property key and
 * nothing else.
 *
 * The rule is about **bindings**, which a line pattern cannot tell from the
 * other senses: `(map)` is a parameter in a callback and an argument in a
 * call, `map:` is a parameter annotation, an object key and a property
 * signature, and `{ map }` is a destructuring binding or an object literal
 * shorthand. So the source is parsed and the declared names are read off the
 * tree. A parse also blanks comments and string literals for free, which is
 * what lets this file quote the violations below without reporting itself.
 *
 * It reads every `.ts`/`.tsx` file the repo authors — tests, stories, E2E
 * specs and scripts as well as implementation source — because the
 * convention is how the code is written, not only what ships. It forgives
 * nothing: every sense a foreign library gives the word is a method or a
 * property, never a local.
 *
 * A binding here is a declaration that puts a **value** named `map` in scope:
 * a variable, parameter or destructured element, a function or class
 * (declared or named as an expression), an enum, a namespace, or an import.
 * A type alias, interface or type parameter names a type rather than a value,
 * and an enum member, label or export alias is not a local, so none of those
 * is read.
 */
const bindsMap = (node: ts.Node): ts.Identifier | undefined => {
  const named =
    ts.isVariableDeclaration(node) ||
    ts.isParameter(node) ||
    ts.isBindingElement(node) ||
    ts.isFunctionDeclaration(node) ||
    ts.isFunctionExpression(node) ||
    ts.isClassDeclaration(node) ||
    ts.isClassExpression(node) ||
    ts.isEnumDeclaration(node) ||
    ts.isModuleDeclaration(node) ||
    ts.isImportSpecifier(node) ||
    ts.isImportClause(node) ||
    ts.isNamespaceImport(node) ||
    ts.isImportEqualsDeclaration(node);
  if (!named || node.name === undefined || !ts.isIdentifier(node.name)) return undefined;
  return node.name.text === 'map' ? node.name : undefined;
};

/** Every binding named `map` in `source`, as `line: text` for a readable failure. */
const mapBindings = (source: string, file = 'scan-source.tsx'): string[] => {
  const sourceFile = ts.createSourceFile(
    file,
    source,
    ts.ScriptTarget.Latest,
    false,
    file.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
  );
  const lines = source.split('\n');
  const found: string[] = [];
  const visit = (node: ts.Node): void => {
    const name = bindsMap(node);
    if (name !== undefined) {
      const line = sourceFile.getLineAndCharacterOfPosition(name.getStart(sourceFile)).line;
      found.push(`${line + 1}: ${lines[line]?.trim() ?? ''}`);
    }
    ts.forEachChild(node, visit);
  };
  visit(sourceFile);
  return found;
};

describe('no value is bound to a local named after the Map (ADR 0101)', () => {
  const authored = scannableFiles()
    .filter(isAuthoredSource)
    .filter((file) => /\.tsx?$/.test(file));

  it('reaches the kinds of file the convention governs', () => {
    // Implementation source, a component, a unit test, an E2E spec, a story
    // and a script. A file list that quietly stopped resolving would report
    // nothing forever.
    expect(authored).toContain('packages/app/src/space-authoring.ts');
    expect(authored).toContain('packages/app/src/components/SpaceCanvas.tsx');
    expect(authored).toContain('packages/graph/test/graph.property.test.ts');
    expect(authored).toContain('packages/app/e2e/space-routing.spec.ts');
    expect(authored).toContain('packages/app/stories/support/spaces.ts');
    expect(authored).toContain('scripts/persistence-cost/scenarios.ts');
  });

  it('finds no binding named map in the source the repo authors', () => {
    const found = authored.flatMap((file) => {
      const source = readTracked(file);
      return source === null ? [] : mapBindings(source, file).map((hit) => `${file}:${hit}`);
    });

    expect(found).toEqual([]);
  });

  it('reports the binding in every form a value declaration takes', () => {
    const bound = [
      `const map = space.maps[0];`,
      `let map: Map | undefined;`,
      `for (const map of space.maps) visit(map);`,
      // The callback forms, which is where the convention asks for (m).
      `space.maps.find((map) => map.id === mapId);`,
      `space.maps.find(map => map.id === mapId);`,
      `space.maps.find((map: Map) => map.id === mapId);`,
      `space.maps.forEach(function (map) { visit(map); });`,
      // A parameter of a declared function, and of a function type.
      `export function mapResources(space: Space, map: Map) { return map; }`,
      `type Select = (map: Pick<Map, 'id'>, graphId: GraphId) => void;`,
      // Destructuring: shorthand, array position and nested.
      `const { map } = resolveMap(space);`,
      `const [map] = snapshot.document.maps ?? [];`,
      `const { resolved: { map } } = input;`,
      `export function use({ map, presenting }: Input) { return map; }`,
      // A function named for the builder rather than the value, and an import.
      `function map(id: string) { return { id }; }`,
      `import { map } from 'somewhere';`,
      // A named function or class expression binds its name inside itself.
      `space.maps.forEach(function map(m) { visit(m); });`,
      `const Builder = class map {};`,
      // The other declarations that bind a value in the enclosing scope.
      `class map {}`,
      `enum map { Open, Closed }`,
      `namespace map { export const id = 1; }`,
    ];

    for (const line of bound) {
      expect(mapBindings(line), line).toHaveLength(1);
    }
  });

  it('stays silent on the method, the property, the builtin and the compounds', () => {
    const kept = [
      // The Array method and its sibling, and a lookup's method.
      `const ids = space.maps.map((m) => m.id);`,
      `const graphs = space.maps.flatMap((m) => m.graphs);`,
      `const resolved = space.lookup.map(mapId)?.map;`,
      // The property key, in every place one is written.
      `const { map: selectedMap } = input;`,
      `export interface Input { readonly map: SpaceMap }`,
      `const document = { kind: 'space', spaceId, map: mapId, graph: graphId };`,
      `const entity = { kind: 'map', map: selectedMap };`,
      `const lookup = { map(id: MapId) { return byId.get(id); } };`,
      `class Lookup { map(id: MapId) { return undefined; } }`,
      // The builtin and the foreign names ADR 0101 leaves alone.
      `const byId = new Map<string, Resource>();`,
      `const seen: ReadonlyMap<string, Map> = new WeakMap() as never;`,
      // The domain initial and the descriptive names the convention asks for.
      `const selectedMap = space.maps.find((m) => m.id === id);`,
      `for (const otherMap of space.maps) visit(otherMap);`,
      // The word in a comment or a string is not a binding.
      `// const map = space.maps[0];`,
      `const fixture = 'const map = space.maps[0];';`,
      // Types, enum members and export aliases put no value named map in scope.
      `type map = SpaceMap;`,
      `interface map { id: MapId }`,
      `enum Kind { map, graph }`,
      `export { selectedMap as map };`,
    ];

    for (const line of kept) {
      expect(mapBindings(line), line).toEqual([]);
    }
  });
});

/**
 * ADR 0085 retires Card as the name of the entity ADR 0101 names Resource,
 * and states the same completion criterion ADR 0041 did: a repository scan
 * finds the retired name only in historical records and in the vendored
 * registry carve-out. The Map block above is the ADR's other noun.
 *
 * **This block is why the name is Resource and not Object.** A scan for
 * `Object[A-Z]`, `[A-Za-z]Object`, `object[A-Z]` and `OBJECTS?` matches
 * foreign spellings throughout the tree (`RefObject`, `toMatchObject`, oxlint's
 * `ObjectExpression`), and a domain word whose guard needs an exception for
 * each has no guard. ADR 0085 rejected Object on that ground, and ADR 0101
 * kept the rejection when it chose Resource.
 *
 * **The English words need no exemption.** `cardinality`, `discard` and
 * `wildcard` are all invisible to every arm below, and not by luck: each arm
 * requires either a capital after the retired word, a word boundary before it,
 * or a key's colon after it, and none of the three offers any.
 *
 * **`migrations-sql/` is excluded here and in `RETIRED_SCHEMA_TREES`.**
 * `migrations-sql/postgres/` holds the plain-SQL statements of a schema that
 * really did have a Card model, the one schema history `infinity-cube migrate`
 * applies (ADR 0174); ADR 0085 says migration history is not rewritten. It is scoped to this block rather than added
 * to `HISTORICAL_TREES` because that list feeds `scannableFiles()`, which every
 * other block starts from, and none of them has been asked whether it wants the
 * tree gone. `src/prisma/` stays in scope: `contract.prisma` is authored and the
 * two emitted artifacts beside it are regenerated from it, so a retired model
 * name there is a live defect rather than a record.
 *
 * What needs a **file** exemption is the one carve-out: the vendored shadcn
 * registry. `packages/ui/src/components/card.tsx`
 * exports seven components under the retired name, and four other modules import
 * them — a barrel, two components and a baseline test. A foreign name with no
 * shape to read, exactly as Lucide's glyph is for Route.
 *
 * The registry's Tailwind tokens and custom properties need **nothing**, and
 * the collection-key arm's `(?<!-)` and the qualified masker between them cover
 * every one: each carries a hyphen immediately before the retired word, or a
 * slash, so a rule written to keep prose about re-running a strategy out of a
 * Map scan keeps a whole vendored palette out of this one.
 */
const RETIRED_RESOURCE = ['C', 'ard'].join('');
const retiredResourceLower = RETIRED_RESOURCE.toLowerCase();
const RETIRED_RESOURCE_UPPER = RETIRED_RESOURCE.toUpperCase();

const RETIRED_RESOURCE_NAME = new RegExp(
  [
    // PascalCase compounds opening with it: its id, its schema, its node.
    `${RETIRED_RESOURCE}[A-Z]`,
    // Compounds ending in it: the canvas one, the space one, the markdown one.
    // `s?` for the reason the Map arm above carries it — a lowercase plural
    // ends the word without a boundary landing after the retired name, so every
    // compound that ended in its plural would be invisible to this arm.
    `[A-Za-z]${RETIRED_RESOURCE}s?\\b`,
    // camelCase compounds opening with it: its id, its kind, its title.
    `\\b${retiredResourceLower}[A-Z]`,
    // The screaming-case constants: the bare word, its plural, its fixtures.
    `\\b${RETIRED_RESOURCE_UPPER}S?\\b`,
    // Deliberately without a leading `\\b`: `_` is a word character, so a
    // boundary never lands mid-identifier and the shape most of a screaming
    // constant is written in goes unseen.
    `${RETIRED_RESOURCE_UPPER}_[A-Z]`,
    // The retired collection, in a document, an object literal or a table
    // declaration. `(?<!-)` because a hyphen makes it a different word, and it
    // is what keeps the registry's whole Tailwind palette out of this scan.
    `(?<!-)\\b${retiredResourceLower}s?["']?\\s*[:=]`,
    // ...and read back off a value.
    `\\.${retiredResourceLower}s\\b`,
    // The retired name as a whole quoted string, which is how the database
    // spells it and how no compound arm above can see it: a Prisma `@@map`, a
    // migration's table field, a raw identifier in the repository. Without this
    // the model rename could land with every table name still retired and the
    // scan silent.
    `["']${retiredResourceLower}s?["']`,
    // The kebab-case compounds, which are the shape most of this rename was
    // written in: refusal codes, completion kinds, test ids, CSS blocks and every
    // `data-` attribute. A hyphen is not a word character, so `\\b` lands either
    // side of the retired word and every arm above reads straight past
    // `resource-not-found`, `edited-resource` and `.canvas-resource`. The registry's own
    // hyphenated tokens are the reason the exemption below is masked by
    // spelling rather than skipped by file.
    `${retiredResourceLower}-[a-z]`,
    // `(?![a-z])` rather than `\\b`, because an underscore is a word character
    // and no boundary lands after the retired word in a BEM block — which is
    // exactly how this rename's CSS was written: `canvas-resource__rail`,
    // `resource-rail__action`. The Map block's `\\b` would have read past every
    // one of them.
    `[a-z]-${retiredResourceLower}s?(?![a-z])`,
    // The optional field, which the key arm cannot cross the `?` to reach.
    `\\b${retiredResourceLower}s?\\?\\s*:`,
    // The binding written as a whole parameter, where no capital follows the
    // retired word to end a compound. The terminator is `,` as well as `)`,
    // because a binding that takes the index too is the same blind spot, and
    // no arrow is required, because a `function` expression binds the word
    // without one — and an argument passed under the retired name is the same
    // leftover either way. The comment
    // cannot spell any of the three, for the reason the fixtures below are
    // composed rather than written out: this scan reads its own source.
    `\\(\\s*${retiredResourceLower}s?\\s*[,)]`,
    // The declaration binding, which no parenthesis of its own precedes: the
    // loop variable of a `for...of` over the Resource collection, which a sweep
    // that renames the collection leaves standing.
    `\\b(?:const|let|var)\\s+${retiredResourceLower}s?\\b`,
  ].join('|'),
);

/**
 * The retired name standing alone, which no compound arm can see. ADR 0085
 * states the completion criterion ADR 0041 did — the word does not survive as an
 * alias — and this is what holds it. Scoped to implementation source, like the
 * Route and Map bare arms, because the bare English word is legitimate in
 * prose and a glossary entry retiring a noun has to spell the noun.
 */
const RETIRED_RESOURCE_BARE = new RegExp(`\\b${RETIRED_RESOURCE}\\b`);

/**
 * Spellings the kebab arms are broad enough to reach and which ADR 0085
 * deliberately leaves alone, masked out **before** the scan reads any file
 * rather than carved out per file — the idiom `withoutQualifiedSpellings`
 * established for the Map block, and needed here for the same reason: a
 * hyphen is what makes a kebab arm see a token at all, and it is also what
 * every one of these is built from.
 *
 * Two kinds. The shadcn registry's Tailwind tokens, custom properties and
 * `data-slot` values, which are read in six modules outside the vendored one
 * and are not ours to sweep (ADR 0047, ADR 0050). And `CITED_PATH`, shared with the block above,
 * for every citation that does carry a prefix: a renamed citation into a tree
 * this rename does not rewrite is a broken link.
 */
const QUALIFIED_RESOURCE_SPELLINGS = [
  `text-${retiredResourceLower}-foreground`,
  `--color-${retiredResourceLower}-foreground`,
  `--${retiredResourceLower}-foreground`,
  `--${retiredResourceLower}-spacing`,
  `--color-${retiredResourceLower}`,
  `data-slot="${retiredResourceLower}`,
  // Tailwind's attribute-variant spelling of the same slot values.
  `[slot=${retiredResourceLower}`,
  `bg-${retiredResourceLower}`,
  `--${retiredResourceLower}\``,
] as const;

const withoutQualifiedResourceSpellings = (source: string): string =>
  QUALIFIED_RESOURCE_SPELLINGS.reduce(
    (text, spelling) => text.split(spelling).join('qualified'),
    source.replace(CITED_PATH, 'path'),
  );

/**
 * The six registry compounds the exemption below forgives. The registry's
 * seventh export is the bare word, which no compound arm reads and which the
 * bare arm forgives by file instead.
 */
const FOREIGN_RESOURCE_SPELLINGS = new RegExp(
  [
    `${RETIRED_RESOURCE}Action`,
    `${RETIRED_RESOURCE}Content`,
    `${RETIRED_RESOURCE}Description`,
    `${RETIRED_RESOURCE}Footer`,
    `${RETIRED_RESOURCE}Header`,
    `${RETIRED_RESOURCE}Title`,
    // Tailwind's group variant, which the collection-key arm reads as a key
    // because a slash is a word boundary where a hyphen is not.
    `/${retiredResourceLower}:`,
    // The registry's own slot value, which the quoted-string arm reads.
    `data-slot="${retiredResourceLower}"`,
  ].join('|'),
);

/**
 * An exempted file read with those six spellings masked out. Masking rather than
 * skipping is the point, and it matters more here than anywhere else in this
 * file: `packages/ui/src/index.ts` is a barrel exporting 25+ domain names, and a
 * whole-file exemption there would forgive the entire package surface to
 * accommodate seven vendored ones.
 */
const withoutForeignResourceSpellings = (source: string): string =>
  source.replace(new RegExp(FOREIGN_RESOURCE_SPELLINGS.source, 'g'), 'foreign');

/**
 * The files where the retired spelling is the **shadcn registry's** rather than
 * ours: the vendored module, the barrel that re-exports it, the component
 * and the catalogue fixture that render it, and the vendored skill's evals
 * (ADR 0047, ADR 0050, ADR 0085).
 */
const FOREIGN_RESOURCE_FILES: readonly string[] = [
  // The vendored shadcn skill set, which `skills-lock.json` pins and which is
  // written in shadcn's own vocabulary. Its Markdown is prose and unscanned;
  // the evals are data, masked by spelling rather than skipped, so a
  // pinned-skills bump that put a domain compound there would still be reported.
  '.agents/skills/shadcn/evals/evals.json',
  'packages/ui/src/components/card.tsx',
  'packages/ui/src/index.ts',
  'packages/ui/src/MapTitle.tsx',
  'packages/ui/test/design-system-baseline.test.tsx',
];

/**
 * The implementation source that renders the registry's *bare* component, which
 * is spelled exactly as the domain type was. Narrower than the list above on
 * purpose: `MapTitle` takes only the title, and the catalogue fixture and
 * the skill's evals are not implementation source, so neither reaches the bare arm at all.
 */
const FOREIGN_BARE_RESOURCE_FILES: readonly string[] = [
  'packages/ui/src/components/card.tsx',
  'packages/ui/src/index.ts',
  'packages/ui/src/PluginResource.tsx',
];

/**
 * The callback binding, in the arm ADR 0041's Route block established and for
 * the reason its comment records: the convention is the domain initial
 * (`(r)` for Resource, `(m)` for Map, `(e)` for Edge), so a binding introduced
 * over the Resource collection has exactly one correct letter and the retired
 * name's is not it. A text sweep cannot see such a binding, because
 * substituting the collection's own name leaves the callback's parameter
 * untouched.
 *
 * The collection has to be the **receiver**, with nothing between them, which is
 * what keeps a `count`, a `cell` or a `colour` bound by something this guard
 * does not govern out of it. A binding over a foreign collection is deliberately
 * outside its reach and should stay there — someone else's `children` has no
 * domain initial to take.
 */
const RETIRED_RESOURCE_INITIAL_BINDING = new RegExp(
  [
    `\\.resources\\s*\\.\\s*[A-Za-z]+\\s*\\(`,
    `\\s*(?:\\(\\s*${retiredResourceLower[0] ?? ''}\\s*(?::[^)]*)?\\)|${retiredResourceLower[0] ?? ''}\\b)\\s*=>`,
  ].join(''),
);

/**
 * Snapshots of a schema that really did carry the retired model. Excluded from
 * this block alone; see the block comment for why it is not a shared historical
 * tree.
 */
const MIGRATION_SNAPSHOTS = ['migrations-sql/'] as const;

describe('a Resource is named once (ADR 0085, ADR 0101)', () => {
  const scanned = scannableFiles().filter(
    (file) => !MIGRATION_SNAPSHOTS.some((tree) => file.startsWith(tree)),
  );

  it('reaches the kinds of file this rename actually touched', () => {
    // The domain schema and the authored database contract. A file list that
    // quietly stopped resolving would report nothing forever.
    expect(scanned).toContain('packages/core/src/schema.ts');
    expect(scanned).toContain('src/prisma/contract.prisma');
  });

  it('finds no compound of the retired name anywhere it still governs', () => {
    const found = scanned.flatMap((file) => {
      const source = readTracked(file);
      if (source === null) return [];
      const qualified = withoutQualifiedResourceSpellings(source);
      const read = FOREIGN_RESOURCE_FILES.includes(file)
        ? withoutForeignResourceSpellings(qualified)
        : qualified;
      return hits(read, RETIRED_RESOURCE_NAME).map((hit) => `${file}:${hit}`);
    });

    expect(found).toEqual([]);
  });

  it('finds no bare retired name in implementation source', () => {
    const found = scanned
      .filter(isImplementationSource)
      .filter((file) => !FOREIGN_BARE_RESOURCE_FILES.includes(file))
      .flatMap((file) => {
        const source = readTracked(file);
        return source === null
          ? []
          : hits(withoutQualifiedResourceSpellings(source), RETIRED_RESOURCE_BARE).map(
              (hit) => `${file}:${hit}`,
            );
      });

    expect(found).toEqual([]);
  });

  it('finds no retired initial bound over a Resource collection', () => {
    const found = scanned.flatMap((file) => {
      const source = readTracked(file);
      return source === null
        ? []
        : spanningHits(source, RETIRED_RESOURCE_INITIAL_BINDING).map((hit) => `${file}:${hit}`);
    });

    expect(found).toEqual([]);
  });

  it('keeps no exemption that has stopped earning itself', () => {
    // Read against the spellings each was granted against: the day the registry
    // stops exporting one, or a consumer stops importing it, the exemption stops
    // being earned and goes.
    expectEachExemptionEarned(FOREIGN_RESOURCE_FILES, FOREIGN_RESOURCE_SPELLINGS);
    expectEachExemptionEarned(FOREIGN_BARE_RESOURCE_FILES, RETIRED_RESOURCE_BARE);

    // And each excluded tree is excluded because it still carries the record it
    // is excluded for, rather than out of habit.
    for (const tree of MIGRATION_SNAPSHOTS) {
      const snapshots = trackedFiles().filter((file) => file.startsWith(tree));
      expect(snapshots, `${tree} is excluded but contains no tracked files`).not.toEqual([]);
      expect(
        snapshots.flatMap((file) => hits(readTracked(file) ?? '', RETIRED_RESOURCE_NAME)),
        `no migration snapshot in ${tree} still records the retired model`,
      ).not.toEqual([]);
    }
  });

  it('still reports a domain compound inside the registry exemption', () => {
    const source = [
      `import { ${RETIRED_RESOURCE}Header, ${RETIRED_RESOURCE}Title } from './components/${retiredResourceLower}';`,
      `export { ${RETIRED_RESOURCE}Content } from './components/${retiredResourceLower}';`,
      `const chosen = map.selected${RETIRED_RESOURCE};`,
    ].join('\n');

    expect(hits(withoutForeignResourceSpellings(source), RETIRED_RESOURCE_NAME)).toEqual([
      `3: const chosen = map.selected${RETIRED_RESOURCE};`,
    ]);
  });

  it('reports the retired name in every shape it was written in', () => {
    // Composed rather than written out, in this file's usual idiom: spelled
    // literally, each fixture would be a hit this scan reports against its own
    // source.
    const retired = [
      `export type ${RETIRED_RESOURCE}Id = string;`,
      `import { parse${RETIRED_RESOURCE}File } from './${retiredResourceLower}-file';`,
      `const canvas${RETIRED_RESOURCE} = space.${retiredResourceLower}s[0];`,
      `const ${retiredResourceLower}Kind = resource.kind;`,
      `const ${RETIRED_RESOURCE_UPPER}_ID = uuidSchema.parse('...');`,
      `const COLLAPSED_${RETIRED_RESOURCE_UPPER}_SIZE = 120;`,
      `{ "${retiredResourceLower}s": [], "default${RETIRED_RESOURCE}": null }`,
      `model ${RETIRED_RESOURCE} { @@map("${retiredResourceLower}s") }`,
      `for (const entry of space.${retiredResourceLower}s) {`,
      // The kebab-case shapes, which are most of what this rename carried and
      // what every arm above reads straight past: refusal codes, completion
      // kinds, test ids, CSS blocks and `data-` attributes.
      `refusal.code = '${retiredResourceLower}-not-found';`,
      `case 'edited-${retiredResourceLower}':`,
      `<article data-testid="canvas-${retiredResourceLower}">`,
      `.canvas-${retiredResourceLower}__rail { display: flex; }`,
      `'space-${retiredResourceLower}-target-missing',`,
      // The optional field, which the key arm cannot cross the `?` to reach.
      `readonly ${retiredResourceLower}?: ${RETIRED_RESOURCE}Id;`,
      // The binding written as a whole parameter, with no capital to end it.
      `space.resources.map((${retiredResourceLower}) => ${retiredResourceLower}.id)`,
      // ...and the three bindings a `)` terminator and an arrow could not
      // reach, which are the same drift in the same shape: a second parameter
      // after it, a `for...of` declaration, and a `function` expression.
      `space.resources.map((${retiredResourceLower}, index) => ${retiredResourceLower}.id)`,
      `for (const ${retiredResourceLower} of space.resources) { use(${retiredResourceLower}); }`,
      `space.resources.forEach(function (${retiredResourceLower}) { draw(${retiredResourceLower}); })`,
    ];

    for (const line of retired) {
      expect(RETIRED_RESOURCE_NAME.test(line), line).toBe(true);
    }
  });

  it('reports the retired name standing alone', () => {
    for (const line of [
      `export type ${RETIRED_RESOURCE} = Resource;`,
      `import type { ${RETIRED_RESOURCE} } from '@project/core';`,
    ]) {
      expect(RETIRED_RESOURCE_BARE.test(line), line).toBe(true);
    }
  });

  it('reports the retired initial only where a Resource collection introduces it', () => {
    for (const line of [
      `space.resources.map((${retiredResourceLower[0] ?? ''}) => ${retiredResourceLower[0] ?? ''}.id)`,
      `strategyGraph.resources.map(${retiredResourceLower[0] ?? ''} => ${retiredResourceLower[0] ?? ''}.width)`,
      `laid.resources.find((${retiredResourceLower[0] ?? ''}: Resource) => true)`,
    ]) {
      expect(spanningHits(line, RETIRED_RESOURCE_INITIAL_BINDING), line).not.toEqual([]);
    }

    for (const line of [
      // The correct initial over the correct collection.
      'space.resources.map((r) => r.id)',
      // The letter bound by something this guard does not govern.
      'children.map((c) => c.id)',
      'rows.flatMap((c) => c.cells)',
      // The collection named, but not as the receiver of the callback.
      'const ids = space.resources; rows.map((c) => c.id)',
    ]) {
      expect(spanningHits(line, RETIRED_RESOURCE_INITIAL_BINDING), line).toEqual([]);
    }
  });

  it('stays silent on the registry, on ordinary English, and on the vocabulary that replaced it', () => {
    const kept = [
      // Ordinary English that merely contains the letters.
      `const ${retiredResourceLower}inality = new Set(ids).size;`,
      `// the author dis${retiredResourceLower}ed the draft rather than saving it`,
      `const pattern = 'wild${retiredResourceLower}';`,
      // The same three English words in the two binding shapes the arms above
      // were widened to reach: both need the retired word whole, so a letter
      // either side of it is what keeps them out rather than an exemption.
      `for (const ${retiredResourceLower}inality of counts) {`,
      `matches.map((wild${retiredResourceLower}, index) => wild${retiredResourceLower}.source)`,
      `rows.forEach(function (dis${retiredResourceLower}ed) { drop(dis${retiredResourceLower}ed); })`,
      // The vocabulary this rename arrived at.
      `const selectedResource = space.resources.find((resource) => resource.id === id);`,
      `export type ResourceId = z.infer<typeof uuidSchema>;`,
    ];

    for (const line of kept) {
      expect(RETIRED_RESOURCE_NAME.test(line), line).toBe(false);
    }

    // The registry's component names are forgiven by the exemption rather than
    // by the shape — the arms above read them exactly as they read a domain
    // compound, which is the whole reason this carve-out is by file.
    // The registry's hyphenated tokens and a citation into a tree this rename
    // does not rewrite: forgiven by the qualified masker, which runs before the
    // scan reads any file, rather than by the shape or by a file exemption.
    for (const line of [
      `'rounded-xl bg-${retiredResourceLower} text-sm text-${retiredResourceLower}-foreground'`,
      `  --color-${retiredResourceLower}: var(--${retiredResourceLower}-foreground);`,
      `  * see \`.scratch/${retiredResourceLower}-route-editing/edge-authoring-design.md\``,
    ]) {
      expect(RETIRED_RESOURCE_NAME.test(line), line).toBe(true);
      expect(RETIRED_RESOURCE_NAME.test(withoutQualifiedResourceSpellings(line)), line).toBe(false);
    }

    for (const line of [
      `import { ${RETIRED_RESOURCE}Header } from './components/${retiredResourceLower}';`,
      `<${RETIRED_RESOURCE}Content className="canvas-resource__body">`,
      `<div data-slot="${retiredResourceLower}" className="group/${retiredResourceLower}" />`,
    ]) {
      expect(RETIRED_RESOURCE_NAME.test(line), line).toBe(true);
      expect(RETIRED_RESOURCE_NAME.test(withoutForeignResourceSpellings(line)), line).toBe(false);
    }
  });
});

/**
 * ADR 0101 gives Map and Resource their final first-public names. These two
 * scans retire the nouns they replaced, using every identifier shape the
 * vocabulary guards above read. The migration trees are history and
 * are excluded here only: their snapshots must continue to describe the schema
 * that existed when each migration was generated.
 */
const PREVIOUS_MAP = ['D', 'iagram'].join('');
const PREVIOUS_RESOURCE = ['T', 'hing'].join('');

const retiredIdentifierPattern = (retired: string): RegExp => {
  const lowercase = retired.toLowerCase();
  const uppercase = retired.toUpperCase();

  return new RegExp(
    [
      // PascalCase compounds, opening and closing. The opening arm carries the
      // plural because a collection compound puts the `s` between the retired
      // word and the segment after it: neither `<Retired>sById` — no capital to
      // open on — nor `selected<Retired>sById` — no boundary between `s` and
      // `B` for the closing arm to end on — is reachable without it.
      `${retired}s?[A-Z]`,
      `[A-Za-z]${retired}s?\\b`,
      // camelCase compounds.
      `\\b${lowercase}[A-Z]`,
      // Screaming case: the bare constant and its plural, and the constant the
      // retired word *opens*. Both need a boundary an underscore never yields,
      // so neither can see the constant the retired word ends or sits inside —
      // `DEFAULT_<retired>_ID` and `SELECTED_<retired>`. That is the third arm,
      // written as the Space block below writes its own: the segment separator
      // rather than `\\b`, and a letter after the word is a different word.
      `\\b${uppercase}S?\\b`,
      `\\b${uppercase}_[A-Z]`,
      `_${uppercase}S?(?![A-Za-z])`,
      // kebab-case, with the retired noun on either side. The closing arm ends
      // on a lookahead rather than `\b`, because `_` is a word character and a
      // BEM element suffix — `canvas-<retired>__rail` — therefore offers no
      // boundary after the word, as in the Map block above's own kebab arm. A
      // following
      // lowercase letter is a longer word and stays with the English-suffix arm
      // below, which reads it.
      `\\b${lowercase}-[a-z]`,
      `\\b[a-z]+-${lowercase}s?(?![a-z])`,
      // snake_case, with the retired noun on either side.
      `\\b${lowercase}_[a-z]`,
      `\\b[a-z]+_${lowercase}s?(?:_|\\b)`,
      // A lowercase English suffix. The plural remains owned by the compound
      // and collection arms rather than being reported twice.
      `\\b${lowercase}(?!s?\\b)[a-z]`,
      // A quoted storage or protocol identifier.
      `["']${lowercase}s?["']`,
      // Collection fields where a document or object declares one.
      `\\b${lowercase}s["']?\\s*[:=]`,
      // ...and where code reads it back from a value.
      `\\.${lowercase}s\\b`,
      // A path segment: a module specifier's last segment, a cited file, an
      // HTTP collection route. The kebab arms see only a hyphenated segment,
      // and a plural before a quote or a dot ends on a boundary the suffix arm
      // requires to be absent, so `/<retired>s'` is reachable by neither.
      `/${lowercase}s?(?![a-z])`,
    ].join('|'),
  );
};

const previousMapPattern = retiredIdentifierPattern(PREVIOUS_MAP);
const previousResourcePattern = retiredIdentifierPattern(PREVIOUS_RESOURCE);
const previousMapBare = new RegExp(`\\b${PREVIOUS_MAP}\\b`);
const previousResourceBare = new RegExp(`\\b${PREVIOUS_RESOURCE}\\b`);

const RETIRED_SCHEMA_TREES = ['migrations-sql/'] as const;

const currentVocabularyFiles = (): readonly string[] =>
  scannableFiles().filter((file) => !RETIRED_SCHEMA_TREES.some((tree) => file.startsWith(tree)));

/**
 * The Mermaid plugin draws diagrams in Mermaid's own sense (ADR 0158): the word
 * there names what the library draws inside one Resource's rect, never a Map.
 * Its tree is exempt from the retired Map name only; the retired Resource name
 * is still scanned there, and the exemption is held earned below.
 */
const MERMAID_PLUGIN_TREES = ['packages/plugin-mermaid/'] as const;

const mapVocabularyFiles = (): readonly string[] =>
  currentVocabularyFiles().filter(
    (file) => !MERMAID_PLUGIN_TREES.some((tree) => file.startsWith(tree)),
  );

/**
 * A citation into a tree this rename does not rewrite — the historical records
 * and the working notes — named under the spelling it has on disk. Renaming one
 * breaks a link rather than updating a record, which is the same argument the
 * Map and Resource blocks above make for their own cited paths.
 *
 * The three prefixes only, not `CITED_PATH`: that pattern forgives *any* token
 * carrying a slash, which is most of a live relative import specifier, an HTTP
 * route and a document's citation of a live module — and a module reintroducing
 * the retired name is one of the shapes this guard exists to catch. This is the
 * mask the ADR 0092 block below already chose, for that reason.
 */
const withoutHistoricalCitations = (source: string): string =>
  source.replace(CITED_HISTORICAL_PATH, 'path');

const expectNoRetiredIdentifier = (
  pattern: RegExp,
  files: readonly string[] = currentVocabularyFiles(),
): void => {
  const found = files.flatMap((file) => {
    const source = readTracked(file);
    return source === null
      ? []
      : spanningHits(withoutHistoricalCitations(source), pattern).map((hit) => `${file}:${hit}`);
  });

  expect(found).toEqual([]);
};

/**
 * The name of a tracked file is vocabulary too — a module, a fixture directory
 * or a stylesheet carries the domain noun in its path, and every scan above
 * reads only what is *inside* a file. A path holds no foreign sense of either
 * word to protect: the only tracked paths that spell one are in the historical
 * trees and the migration trees, both already excluded from the list this
 * reads, so the bare word is enough, in the two cases
 * a kebab-case or PascalCase name writes it in. Spelled rather than read with
 * the `i` flag, which would make `(?![a-z])` reject the capital that follows
 * the word in a PascalCase name; and that lookahead is what keeps the English
 * words ending in one of them out.
 */
const retiredFileNamePattern = (retired: string): RegExp =>
  new RegExp(`\\b(?:${retired}|${retired.toLowerCase()})s?(?![a-z])`);

const previousMapFileName = retiredFileNamePattern(PREVIOUS_MAP);
const previousResourceFileName = retiredFileNamePattern(PREVIOUS_RESOURCE);

const expectNoRetiredFileName = (pattern: RegExp): void => {
  expect(currentVocabularyFiles().filter((file) => pattern.test(file))).toEqual([]);
};

const expectNoRetiredBareType = (
  pattern: RegExp,
  files: readonly string[] = currentVocabularyFiles(),
): void => {
  const found = files.filter(isImplementationSource).flatMap((file) => {
    const source = readTracked(file);
    return source === null ? [] : hits(source, pattern).map((hit) => `${file}:${hit}`);
  });

  expect(found).toEqual([]);
};

const expectSchemaExclusionsEarned = (): void => {
  for (const tree of RETIRED_SCHEMA_TREES) {
    const files = trackedFiles().filter((file) => file.startsWith(tree));
    expect(files, `${tree} is excluded but contains no tracked files`).not.toEqual([]);
    const sources = files.map((file) => readTracked(file) ?? '').join('\n');
    expect(
      [previousMapPattern, previousResourcePattern].flatMap((pattern) =>
        spanningHits(sources, pattern),
      ),
      `${tree} no longer records either retired schema name`,
    ).not.toEqual([]);
  }
};

describe('a Map has no retired identifier (ADR 0101)', () => {
  it('reaches source and both live database contracts', () => {
    const scanned = currentVocabularyFiles();
    expect(scanned).toContain('packages/core/src/schema.ts');
    expect(scanned).toContain('src/prisma/contract.prisma');
    expect(scanned).toContain('src/sqlite/contract.prisma');
  });

  it('finds no retired identifier shape', () => {
    expectNoRetiredIdentifier(previousMapPattern, mapVocabularyFiles());
  });

  it('finds no retired bare type in implementation source', () => {
    expectNoRetiredBareType(previousMapBare, mapVocabularyFiles());
  });

  it('keeps the Mermaid-plugin exemption earned', () => {
    for (const tree of MERMAID_PLUGIN_TREES) {
      const files = currentVocabularyFiles().filter((file) => file.startsWith(tree));
      expect(files, `${tree} is exempt but contains no scanned files`).not.toEqual([]);
      const sources = files.map((file) => readTracked(file) ?? '').join('\n');
      expect(
        hits(sources, previousMapBare),
        `${tree} no longer names a diagram in Mermaid's sense`,
      ).not.toEqual([]);
    }
  });

  it('finds no retired name in a tracked file name', () => {
    expectNoRetiredFileName(previousMapFileName);
  });

  it('keeps each migration-tree exclusion earned', () => {
    expectSchemaExclusionsEarned();
  });
});

describe('the retired Map noun guard reads every shape it governs', () => {
  it('reports every identifier arm, including both collection-field shapes', () => {
    const lowerName = PREVIOUS_MAP.toLowerCase();
    const upperName = PREVIOUS_MAP.toUpperCase();
    const retired = [
      `type ${PREVIOUS_MAP}Id = string`,
      `type ${PREVIOUS_MAP}sById = Record<string, Map>`,
      `const selected${PREVIOUS_MAP} = value`,
      `const selected${PREVIOUS_MAP}sById = value`,
      `const ${lowerName}Id = value`,
      `const mode = '${upperName}'`,
      `const modes = '${upperName}S'`,
      `const ${upperName}_ID = value`,
      `const DEFAULT_${upperName}_ID = value`,
      `const SELECTED_${upperName}_ID = value`,
      `const SELECTED_${upperName} = value`,
      `${lowerName}-not-found`,
      `data-${lowerName}-selector`,
      `<div className="canvas-${lowerName}__rail" />`,
      `${lowerName}_id`,
      `selected_${lowerName}_id`,
      `const ${lowerName}less = true`,
      `table: '${lowerName}s'`,
      `{ ${lowerName}s: [] }`,
      `space.${lowerName}s`,
    ];

    for (const line of retired) {
      expect(previousMapPattern.test(line), line).toBe(true);
    }
    expect(previousMapBare.test(`type ${PREVIOUS_MAP} = Map`)).toBe(true);
    expect(previousMapFileName.test(`packages/app/src/${lowerName}-resolution.ts`)).toBe(true);
    expect(previousMapFileName.test(`packages/core/src/${PREVIOUS_MAP}Id.ts`)).toBe(true);
  });

  it('reads a live specifier, route and cited module, and forgives a historical citation', () => {
    const lowerName = PREVIOUS_MAP.toLowerCase();
    for (const line of [
      `import { resolve } from './${lowerName}-resolution';`,
      `app.get('/api/spaces/:spaceId/${lowerName}s', handler)`,
      `  * see \`packages/app/src/${lowerName}-resolution.ts\``,
    ]) {
      expect(spanningHits(withoutHistoricalCitations(line), previousMapPattern), line).not.toEqual(
        [],
      );
    }

    for (const line of [
      `  * see \`.scratch/${lowerName}-graph-orchestration/issues/01.md\``,
      `  * ADR \`docs/adr/0085-name-a-${lowerName}-once.md\``,
    ]) {
      expect(spanningHits(withoutHistoricalCitations(line), previousMapPattern), line).toEqual([]);
    }
  });

  it('stays silent on Map names belonging to JavaScript, React, Prisma, and the product', () => {
    for (const line of [
      'const miniMap = <MiniMap />',
      'const flattened = values.flatMap(read)',
      'const lookup: ReadonlyMap<string, string> = new Map()',
      'const weak = new WeakMap<object, string>()',
      'type TypeMaps = Record<string, string>',
      '@@map("resources")',
    ]) {
      expect(previousMapPattern.test(line), line).toBe(false);
      expect(previousMapBare.test(line), line).toBe(false);
    }
  });

  // Mermaid's keyword for one of its chart kinds is the retired noun with a
  // word in front of it, which is the closing compound arm exactly. Recorded
  // as reported rather than masked: no tracked file writes one, so a mask for
  // it would be an exemption earning nothing, and this file's exemptions are
  // each asserted to still be earning themselves. The day a scanned file needs
  // a Mermaid sequence, the mask is written then, with this case to invert.
  it('reports the foreign keyword it cannot tell from a compound', () => {
    expect(previousMapPattern.test(`sequence${PREVIOUS_MAP}`)).toBe(true);
  });
});

describe('a Resource has no retired identifier (ADR 0101)', () => {
  it('reaches source and both live database contracts', () => {
    const scanned = currentVocabularyFiles();
    expect(scanned).toContain('packages/core/src/schema.ts');
    expect(scanned).toContain('src/prisma/contract.prisma');
    expect(scanned).toContain('src/sqlite/contract.prisma');
  });

  it('finds no retired identifier shape', () => {
    expectNoRetiredIdentifier(previousResourcePattern);
  });

  it('finds no retired bare type in implementation source', () => {
    expectNoRetiredBareType(previousResourceBare);
  });

  it('finds no retired name in a tracked file name', () => {
    expectNoRetiredFileName(previousResourceFileName);
  });

  it('keeps each migration-tree exclusion earned', () => {
    expectSchemaExclusionsEarned();
  });
});

describe('the retired Resource noun guard reads every shape it governs', () => {
  it('reports every identifier arm, including both collection-field shapes', () => {
    const lowerName = PREVIOUS_RESOURCE.toLowerCase();
    const upperName = PREVIOUS_RESOURCE.toUpperCase();
    const retired = [
      `type ${PREVIOUS_RESOURCE}Id = string`,
      `type ${PREVIOUS_RESOURCE}sById = Record<string, Resource>`,
      `const selected${PREVIOUS_RESOURCE} = value`,
      `const selected${PREVIOUS_RESOURCE}sById = value`,
      `const ${lowerName}Id = value`,
      `const mode = '${upperName}'`,
      `const modes = '${upperName}S'`,
      `const ${upperName}_ID = value`,
      `const DEFAULT_${upperName}_ID = value`,
      `const SELECTED_${upperName}_ID = value`,
      `const SELECTED_${upperName} = value`,
      `${lowerName}-not-found`,
      `data-${lowerName}-selector`,
      `<div className="canvas-${lowerName}__rail" />`,
      `${lowerName}_id`,
      `selected_${lowerName}_id`,
      `const ${lowerName}like = true`,
      `table: '${lowerName}s'`,
      `{ ${lowerName}s: [] }`,
      `space.${lowerName}s`,
    ];

    for (const line of retired) {
      expect(previousResourcePattern.test(line), line).toBe(true);
    }
    expect(previousResourceBare.test(`type ${PREVIOUS_RESOURCE} = Resource`)).toBe(true);
    expect(previousResourceFileName.test(`packages/ui/src/${lowerName}-card.tsx`)).toBe(true);
    expect(previousResourceFileName.test(`packages/core/src/${PREVIOUS_RESOURCE}Id.ts`)).toBe(true);
  });

  it('reads a live specifier, route and cited module, and forgives a historical citation', () => {
    const lowerName = PREVIOUS_RESOURCE.toLowerCase();
    for (const line of [
      `import { read } from './${lowerName}-lookup';`,
      `app.get('/api/spaces/:spaceId/${lowerName}s', handler)`,
      `  * see \`packages/app/src/${lowerName}-card.tsx\``,
    ]) {
      expect(
        spanningHits(withoutHistoricalCitations(line), previousResourcePattern),
        line,
      ).not.toEqual([]);
    }

    for (const line of [
      `  * see \`.scratch/reference-${lowerName}/issues/02.md\``,
      `  * ADR \`docs/adr/0092-name-a-${lowerName}-once.md\``,
    ]) {
      expect(spanningHits(withoutHistoricalCitations(line), previousResourcePattern), line).toEqual(
        [],
      );
    }
  });

  it('stays silent on the English words that contain it, and on the vocabulary that replaced it', () => {
    const lowerName = PREVIOUS_RESOURCE.toLowerCase();
    const upperName = PREVIOUS_RESOURCE.toUpperCase();
    for (const line of [
      // The English words the retired noun is the tail of, in each shape a
      // name is written in. None of them offers the boundary the arms need.
      `const Some${lowerName} = read()`,
      `if (selected === no${lowerName}) return`,
      `export type Any${lowerName} = unknown`,
      `// every${lowerName} the author placed on the canvas`,
      `const NO${upperName}_SELECTED = 'none'`,
      // ...including after a hyphen, where the widened kebab arm ends on a
      // lookahead: that arm needs the retired word itself directly after the
      // hyphen, and an English word merely ending in it supplies none.
      `<div className="canvas-no${lowerName}__rail" />`,
      // The vocabulary this rename arrived at.
      'const selected = space.resources.find((resource) => resource.id === id)',
      '@@map("resources")',
    ]) {
      expect(previousResourcePattern.test(line), line).toBe(false);
      expect(previousResourceBare.test(line), line).toBe(false);
    }
  });

  // The retired noun's plural is an ordinary English word, and a colon after
  // it is how a document introduces a clause as well as how one declares a
  // collection field. The collection arm cannot tell the two apart, so a
  // document that writes the clause is reported. Recorded as reported rather
  // than narrowed: the arm is the one that reads a fixture and a schema, and
  // the clause is rephrasable where the field is not.
  it('reports the English clause it cannot tell from a collection field', () => {
    const lowerName = PREVIOUS_RESOURCE.toLowerCase();
    expect(previousResourcePattern.test(`A few ${lowerName}s: one`)).toBe(true);
  });
});

/**
 * ADR 0010 makes Space the top-level domain value, minted only by `loadSpace`,
 * and retires the shipping-ledger word that named it before. `CONTEXT.md:9`
 * says so in as many words — "retired from the code, not merely avoided".
 *
 * **The word has a second, foreign sense, and that is what shapes the scan.**
 * A package's `package.json` and the file that lists the packages are manifests
 * in npm's and pnpm's vocabulary, not ours, and the tree writes that sense
 * freely: as prose in `scripts/` and `test/`, and as three identifiers naming
 * a parsed `package.json`. This is the same split
 * the loose-name block above makes for pnpm's own retired word, and it is
 * settled the same way — **by shape, not by file**.
 *
 * So two scopes:
 *
 *  - **Every scannable file** is held to the shapes a domain name is written
 *    in: the PascalCase compound in either direction, the camelCase one, the
 *    screaming constant, the kebab-case refusal code or test id, and the word
 *    capitalised as a noun. None of those has ever named a `package.json` here.
 *  - **Implementation source** is held to the bare word as well, because inside
 *    `src/` and a package's own source tree there is no `package.json` to read
 *    and the only sense left is ours.
 *
 * That leaves bare lowercase prose about a package manifest writable in a
 * comment or a script — deliberately, and for the reason the
 * sibling block above leaves pnpm's bare monorepo prose writable: the arm reads
 * shapes, so the foreign sense needs no exemption to survive and cannot be
 * mistaken for the retired entity.
 *
 * **Masks, no file exemptions.** The three identifiers naming a parsed
 * `package.json` are masked by spelling, in the `withoutForeignSpellings`
 * idiom, so a domain compound added to one of those modules is still reported.
 * The retirement notice — the sentence on `packages/core/src/schema.ts` that
 * exists to say the word is retired — is masked as a quotation, in the
 * `HISTORICAL_QUOTATIONS` idiom. Each mask is asserted below to still be
 * earning itself.
 */
const RETIRED_SPACE = ['man', 'ifest'].join('');
const RETIRED_SPACE_CAPITAL = ['Man', 'ifest'].join('');
const RETIRED_SPACE_UPPER = RETIRED_SPACE.toUpperCase();

const RETIRED_SPACE_NAME = new RegExp(
  [
    // PascalCase compounds opening with it: its id, its schema, its version.
    `${RETIRED_SPACE_CAPITAL}[A-Z]`,
    // Compounds ending in it, singular and plural: the space one, the stored
    // one, the parsed one. This is the arm the three foreign spellings are
    // masked out of.
    `[A-Za-z]${RETIRED_SPACE_CAPITAL}s?\\b`,
    // camelCase compounds opening with it: its id, its resources, its version.
    `\\b${RETIRED_SPACE}[A-Z]`,
    // The screaming-case constants: the bare word, its plural, its fixtures.
    // `\\b` before it would never land in `MONOREPO_${RETIRED_SPACE_UPPER}`, an
    // underscore being a word character — which is the point, that name reads a
    // `package.json` and is the foreign sense.
    `\\b${RETIRED_SPACE_UPPER}S?\\b`,
    `${RETIRED_SPACE_UPPER}_[A-Z]`,
    // ...and the screaming constant the retired word *ends*, which neither arm
    // above can see: the first needs a boundary an underscore never yields, the
    // second a segment after the word. The lookbehind is the one screaming-case
    // name that keeps the foreign sense — pnpm's name for the file that lists
    // the packages — in the idiom `(?<!GROUP)` uses in the Map block above.
    // `\\b` would not do for the ending either, a trailing `_SEGMENT` putting no
    // boundary after the word.
    `(?<!MONOREPO)_${RETIRED_SPACE_UPPER}S?(?![A-Za-z])`,
    // The kebab-case compounds: refusal codes, completion kinds, test ids and
    // CSS blocks. A hyphen is not a word character, so every arm above reads
    // straight past them, which is what the Map and Resource blocks learned.
    `${RETIRED_SPACE}-[a-z]`,
    `[a-z]-${RETIRED_SPACE}s?(?![a-z])`,
    // The word capitalised as a noun, which is how a document names an entity
    // rather than a tool's file. Nothing in the foreign sense is written this
    // way: a compound spells it with a letter before the capital, and prose
    // about a package manifest is lowercase.
    `\\b${RETIRED_SPACE_CAPITAL}s?\\b`,
  ].join('|'),
);

/**
 * The bare word, which only implementation source is held to. A package's own
 * source tree holds no `package.json` to read and no tooling prose about one,
 * so the only sense the word can carry there is the retired entity.
 */
const RETIRED_SPACE_BARE = new RegExp(`\\b${RETIRED_SPACE}s?\\b`);

/**
 * The three identifiers naming a parsed `package.json` or the file that lists
 * the packages, and the two spellings of Tauri's build-time list of the
 * desktop shell's commands (`packages/desktop/src-tauri/build.rs`), and
 * Cargo's environment variable naming a crate's own directory, which the
 * intake conformance corpus's README tells a Rust runner to reach it by
 * (`crates/intake/tests/conformance.rs`). npm's, pnpm's, Tauri's and Cargo's
 * sense, arriving with their file formats and APIs rather
 * than ours to sweep — the same carve-out Lucide's glyph gets above, and masked
 * by spelling for the same reason: a domain compound added to one of these
 * modules is our vocabulary wearing a forgiven name, and stays visible.
 *
 * The predicate that guards the type needs no entry of its own: it contains
 * the type's own spelling and is masked with it.
 */
const FOREIGN_SPACE_SPELLINGS: readonly string[] = [
  `Typechecking${RETIRED_SPACE_CAPITAL}`,
  `app${RETIRED_SPACE_CAPITAL}`,
  `root${RETIRED_SPACE_CAPITAL}`,
  `App${RETIRED_SPACE_CAPITAL}`,
  `app_${RETIRED_SPACE}`,
  `CARGO_${RETIRED_SPACE_UPPER}_DIR`,
];

/**
 * The sentence that exists to say the word is retired, in the doc comment on
 * the space-file schema. It names the retired word because that is the whole
 * content of the notice.
 *
 * Masked rather than exempted by file, so the rest of the file stays governed,
 * and each fragment is asserted below to still be present: a notice that stops
 * being written stops carrying the licence to write it.
 */
const RETIREMENT_NOTICES: readonly string[] = [
  `"${RETIRED_SPACE}" is retired`,
  `not a ${RETIRED_SPACE}.`,
];

const withoutForeignSpaceSpellings = (source: string): string =>
  FOREIGN_SPACE_SPELLINGS.reduce((text, spelling) => text.split(spelling).join('foreign'), source);

const withoutRetirementNotices = (source: string): string =>
  RETIREMENT_NOTICES.reduce((text, notice) => text.split(notice).join('retired'), source);

describe('a Space is named once (ADR 0010)', () => {
  const scanned = scannableFiles();

  it('reaches the kinds of file this retirement governs', () => {
    // The schema whose doc comment carries the notice and the script that
    // writes the foreign sense. A file list that quietly stopped resolving
    // would report nothing forever.
    expect(scanned).toContain('packages/core/src/schema.ts');
    expect(scanned).toContain('scripts/check-typescript-toolchain.ts');
  });

  it('finds no shape of the retired name anywhere it governs', () => {
    const found = scanned.flatMap((file) => {
      const source = readTracked(file);
      if (source === null) return [];
      return hits(
        withoutRetirementNotices(withoutForeignSpaceSpellings(source)),
        RETIRED_SPACE_NAME,
      ).map((hit) => `${file}:${hit}`);
    });

    expect(found).toEqual([]);
  });

  it('finds no bare retired name in implementation source', () => {
    const found = scanned.filter(isImplementationSource).flatMap((file) => {
      const source = readTracked(file);
      return source === null
        ? []
        : hits(withoutRetirementNotices(source), RETIRED_SPACE_BARE).map((hit) => `${file}:${hit}`);
    });

    expect(found).toEqual([]);
  });

  it('keeps no mask that has stopped earning itself', () => {
    const everything = scanned.map((file) => readTracked(file) ?? '').join('\n');

    for (const spelling of FOREIGN_SPACE_SPELLINGS) {
      expect(everything, `nothing tracked still writes ${spelling}`).toContain(spelling);
    }

    for (const notice of RETIREMENT_NOTICES) {
      expect(everything, `no file still carries the notice ${notice}`).toContain(notice);
    }
  });

  it('reports the retired name in every shape it was written in', () => {
    // Composed rather than written out, in this file's usual idiom: spelled
    // literally, each fixture would be a hit this scan reports against its own
    // source.
    const retired = [
      `export type ${RETIRED_SPACE_CAPITAL}Id = string;`,
      `export const ${RETIRED_SPACE}Schema = z.object({});`,
      `const space${RETIRED_SPACE_CAPITAL} = parse(bytes);`,
      `const stored${RETIRED_SPACE_CAPITAL}s = await readAll();`,
      `const ${RETIRED_SPACE_UPPER}_VERSION = 1;`,
      `const ${RETIRED_SPACE_UPPER} = 'space.json';`,
      `const SPACE_${RETIRED_SPACE_UPPER} = 'aggregate.json';`,
      `const DEFAULT_${RETIRED_SPACE_UPPER}S_BY_ID = new Map();`,
      `refusal: { code: '${RETIRED_SPACE}-not-found' },`,
      `return 'space-must-keep-${RETIRED_SPACE}';`,
      `<div data-testid="space-${RETIRED_SPACE}">`,
      `.${RETIRED_SPACE}-header { display: flex; }`,
      `The ${RETIRED_SPACE_CAPITAL} is the top-level value a Space is read from.`,
      `Two ${RETIRED_SPACE_CAPITAL}s cannot describe one Space.`,
    ];

    for (const line of retired) {
      expect(RETIRED_SPACE_NAME.test(line), line).toBe(true);
    }
  });

  it('reports the bare retired name implementation source is held to', () => {
    // Lowercase only: the capital is a shape the arm above already reports, and
    // repeating it here would claim this one covers more than it does.
    for (const line of [
      ` * the ${RETIRED_SPACE} this module parses`,
      `const ${RETIRED_SPACE}s = await readAll();`,
      `type SpaceFile = z.infer<typeof ${RETIRED_SPACE}>;`,
    ]) {
      expect(RETIRED_SPACE_BARE.test(line), line).toBe(true);
    }

    // ...and the shape arm is what reports the capital, in implementation
    // source and everywhere else.
    expect(RETIRED_SPACE_NAME.test(`export type ${RETIRED_SPACE_CAPITAL} = Space;`)).toBe(true);
  });

  it('stays silent on the foreign sense, on its prose, and on the name that replaced it', () => {
    const kept = [
      // The foreign sense as prose: a comment, a script, a test name. Left
      // writable by the shape rule rather than by an exemption, which is the
      // whole design of this block.
      `// A matching directory is only a package if it carries a ${RETIRED_SPACE}.`,
      `Upgrade both consuming ${RETIRED_SPACE}s together and re-run the suite.`,
      `const ${RETIRED_SPACE} = readFileSync(join(root, 'package.json'), 'utf8');`,
      // pnpm's own screaming-case name for the file that lists the packages,
      // which is the trailing-segment shape exactly — so it is the lookbehind
      // that keeps it writable rather than the absent boundary, and this line
      // is the whole reason that arm carries one.
      `const MONOREPO_${RETIRED_SPACE_UPPER} = /^packages\\/[^/]+\\/package\\.json$/;`,
      `const MONOREPO_${RETIRED_SPACE_UPPER}S = [rootPackage, appPackage];`,
      // The vocabulary ADR 0010 arrived at.
      `const space = loadSpace(spaceFileSchema.parse(input), resourceFiles);`,
      `export type SpaceFile = z.infer<typeof spaceFileSchema>;`,
    ];

    for (const line of kept) {
      expect(RETIRED_SPACE_NAME.test(line), line).toBe(false);
    }

    // The three foreign identifiers are forgiven by their spelling, and the
    // arm reads them exactly as it reads a domain compound — which is why they
    // are masked rather than skipped, and why this asserts both ends.
    for (const line of [
      `interface Typechecking${RETIRED_SPACE_CAPITAL} { scripts: { typecheck: string } }`,
      `import app${RETIRED_SPACE_CAPITAL} from '../../packages/app/package.json';`,
      `const requested = root${RETIRED_SPACE_CAPITAL}.scripts['e2e:fixture'];`,
      `PathBuf::from(concat!(env!("CARGO_${RETIRED_SPACE_UPPER}_DIR"), "/../../conformance/intake"))`,
    ]) {
      expect(RETIRED_SPACE_NAME.test(line), line).toBe(true);
      expect(RETIRED_SPACE_NAME.test(withoutForeignSpaceSpellings(line)), line).toBe(false);
    }
  });
});

/**
 * ADR 0088 gives "aggregate" one sense — the complete Meta-rooted collection of
 * every Space — and retires the two others: one Space plus its Resources is a
 * **snapshot**, and the stored Meta identity is a **row**.
 *
 * **This block is not shaped like the ones above, and the difference is the
 * point.** Those retire a word, so they ban it. Sense 1 keeps this word, and
 * widely, so there is nothing to ban, and
 * no regex separates two senses of one spelling. What is bannable is the two
 * **phrases** the retired senses were written in, and the import alias that
 * existed only to dodge the collision between sense 1 and sense 2.
 *
 * So the guard holds three guarantees, and is honest that it holds no more:
 *
 *  - The boundary phrase, in the compound, hyphenated and prose shapes. It
 *    named one Space's own map and resource structure, which is the
 *    snapshot's.
 *  - The root phrase, likewise. It named the `RepositoryState` row, and in DDD
 *    that phrase names an entity rather than the row that names one.
 *  - The import alias that exists only to dodge the collision between sense 1
 *    and sense 2. Its absence is the completion criterion for the rename: the
 *    name it dodged is free, and `@project/graph`'s function is imported under
 *    it.
 *
 * **The verb phrase is untouched and is sense 1 saying what it means.** The
 * aggregate *rooted at* the Meta Space is the rooting rule in words; the verb
 * puts no word boundary after the noun, so no arm reaches it and none should.
 */
const KEPT_AGGREGATE = ['Agg', 'regate'].join('');
const keptAggregate = KEPT_AGGREGATE.toLowerCase();
const keptAggregateTail = KEPT_AGGREGATE.slice(1);
const RETIRED_BOUNDARY = ['ound', 'ar'].join('');
const RETIRED_ROOT = ['ro', 'ot'].join('');

const RETIRED_AGGREGATE_SENSES = new RegExp(
  [
    // The boundary phrase: the PascalCase and camelCase compound, the
    // hyphenated shape and the prose one. Truncated before the noun's own
    // ending so the adjective and the plural are one arm rather than three.
    `[Aa]${keptAggregateTail}[Bb]${RETIRED_BOUNDARY}`,
    `\\b${keptAggregate}[- ]b${RETIRED_BOUNDARY}`,
    // ...and the same phrase in snake_case, screaming and lower. Added for
    // symmetry with the root arms below rather than against a site: the
    // boundary sense named in-code structure and the root sense named a stored
    // row, so snake_case is the likelier shape for the second — but an
    // asymmetric guard is one a reader has to remember the asymmetry of, and
    // the hole is the same hole. No lookahead is needed here, unlike below:
    // this phrase has no kept verb to tell the retired noun from.
    `${KEPT_AGGREGATE.toUpperCase()}_B${RETIRED_BOUNDARY.toUpperCase()}`,
    `${keptAggregate}_b${RETIRED_BOUNDARY}`,
    // The root phrase, in the same shapes. `\\b` after the noun is what keeps
    // the verb phrase out: the participle puts no boundary there.
    `[Aa]${keptAggregateTail}[Rr]${RETIRED_ROOT.slice(1)}s?\\b`,
    `\\b${keptAggregate}[- ]${RETIRED_ROOT}s?\\b`,
    // ...and the root phrase in snake_case, screaming and lower, which is the
    // shape the stored sense would come back in: a column name and the constant
    // that reads it. Deliberately without a leading `\\b`, and with a lookahead
    // rather than a trailing one: `_` is a word character, so no boundary lands
    // either side of a middle segment and both the compound arms' capital and
    // the hyphenated arms' boundary read straight past the whole shape. The
    // lookahead is where the verb phrase's carve-out moves to in this shape —
    // `${keptAggregate}_${RETIRED_ROOT}_id` is the retired row name and reports,
    // `${keptAggregate}_${RETIRED_ROOT}ed_at` is sense 1 and does not.
    `${KEPT_AGGREGATE.toUpperCase()}_${RETIRED_ROOT.toUpperCase()}S?(?![A-Za-z])`,
    `${keptAggregate}_${RETIRED_ROOT}s?(?![a-z])`,
  ].join('|'),
);

/**
 * The alias, banned outright. Unlike the two phrases it is a single identifier
 * and needs no shapes: it was written once, as an import rename, and the whole
 * of what this holds is that it does not come back.
 */
const RETIRED_AGGREGATE_ALIAS = new RegExp(`\\bvalidateSpace${KEPT_AGGREGATE}\\b`);

describe('aggregate has one meaning (ADR 0088)', () => {
  const scanned = scannableFiles();

  it('reaches the kinds of file this rename actually touched', () => {
    // The repository that holds both senses and the schema whose comment
    // called one Space an aggregate.
    expect(scanned).toContain('src/persistence/sql-space-repository.ts');
    expect(scanned).toContain('packages/core/src/schema.ts');
  });

  it('finds neither retired sense in any shape it was written in', () => {
    const found = scanned.flatMap((file) => {
      const source = readTracked(file);
      return source === null
        ? []
        : hits(source, RETIRED_AGGREGATE_SENSES).map((hit) => `${file}:${hit}`);
    });

    expect(found).toEqual([]);
  });

  it('finds no alias standing in for the collision the rename removed', () => {
    const found = scanned.flatMap((file) => {
      const source = readTracked(file);
      return source === null
        ? []
        : hits(source, RETIRED_AGGREGATE_ALIAS).map((hit) => `${file}:${hit}`);
    });

    expect(found).toEqual([]);
  });

  it('reports both retired senses in every shape they were written in', () => {
    const retired = [
      `const preserves${KEPT_AGGREGATE}B${RETIRED_BOUNDARY}y = (current, next) => true;`,
      `// past this point the ${keptAggregate} b${RETIRED_BOUNDARY}y is settled and this commits`,
      `const checked = ${keptAggregate}B${RETIRED_BOUNDARY}ies.length;`,
      `const ${keptAggregate}R${RETIRED_ROOT.slice(1)} = state.singletonId;`,
      `// clear the ${keptAggregate} ${RETIRED_ROOT} before deleting any Space rows`,
      `const ${KEPT_AGGREGATE}R${RETIRED_ROOT.slice(1)} = RepositoryState;`,
      `expect(entries).toContain('${keptAggregate}-${RETIRED_ROOT}');`,
      `const ${KEPT_AGGREGATE.toUpperCase()}_${RETIRED_ROOT.toUpperCase()} = 'singleton';`,
      `const ${KEPT_AGGREGATE.toUpperCase()}_${RETIRED_ROOT.toUpperCase()}_ID = row.id;`,
      `select ${keptAggregate}_${RETIRED_ROOT}_id from repository_state`,
      `const ${keptAggregate}_${RETIRED_ROOT} = await orm.repositoryState.findFirst();`,
      `the ${keptAggregate}-b${RETIRED_BOUNDARY}y check compares two snapshots of one Space`,
      `const ${KEPT_AGGREGATE.toUpperCase()}_B${RETIRED_BOUNDARY.toUpperCase()}Y = 'space';`,
      `const ${keptAggregate}_b${RETIRED_BOUNDARY}y_check = preserves(current, next);`,
    ];

    for (const line of retired) {
      expect(RETIRED_AGGREGATE_SENSES.test(line), line).toBe(true);
    }

    for (const line of [
      `import { loadSpace${KEPT_AGGREGATE} as validateSpace${KEPT_AGGREGATE} } from '@project/graph';`,
      `const intake = validateSpace${KEPT_AGGREGATE}({ metaSpaceId, spaces });`,
    ]) {
      expect(RETIRED_AGGREGATE_ALIAS.test(line), line).toBe(true);
    }
  });

  it('stays silent on the sense that keeps the word, and on the names that replaced the two it lost', () => {
    const kept = [
      // Sense 1, the word's one meaning. The verb phrase is the
      // rooting rule in words, and no arm reaches it.
      `Exported the ${keptAggregate} ${RETIRED_ROOT}ed at \${metaSpaceId} to \${destination}`,
      `it('loads the complete ${keptAggregate} ${RETIRED_ROOT}ed at the explicit Meta Space', () => {`,
      // The verb phrase in the snake_case shape the two underscore arms read:
      // a lowercase letter after the noun is what tells the participle from the
      // retired row name there, as the boundary does in every other shape.
      `const ${keptAggregate}_${RETIRED_ROOT}ed_at = metaSpaceId;`,
      `export interface Loaded${KEPT_AGGREGATE} { metaSpaceId: UUID; spaces: LoadedSpace[] }`,
      `return { kind: '${keptAggregate}-refused', errors };`,
      `await repository.replace${KEPT_AGGREGATE}(input);`,
      `const ${keptAggregate} = loadSpace${KEPT_AGGREGATE}({ metaSpaceId, spaces });`,
      // The names this rename arrived at.
      `const preservesSnapshotB${RETIRED_BOUNDARY}y = (current, next) => true;`,
      `const stored = await loadStoredSpace(orm, id);`,
      `// clear the Meta identity row before deleting any Space rows`,
    ];

    for (const line of kept) {
      expect(RETIRED_AGGREGATE_SENSES.test(line), line).toBe(false);
      expect(RETIRED_AGGREGATE_ALIAS.test(line), line).toBe(false);
    }
  });
});

/**
 * ADR 0092 makes Reference Resource the first-public name for the kind ADR 0009
 * introduced under a retired name, and states the same completion criterion
 * ADR 0041 and ADR 0085 do: a repository scan finds the retired word only in
 * historical records. It does not survive as a synonym, a subtype or a second
 * document key — the stored `kind` is `reference` and nothing reads the old
 * one.
 *
 * Deliberately undescribed below: this comment, like the block itself, never
 * spells the retired word, for the reason the Space block's comment above
 * gives for its own retired word — a literal instance here would be a hit
 * this scan reports against its own source, and unlike that block's, this
 * one's compound regex also reads a bare capitalised noun (see below), which
 * a comment discussing the rename in ordinary prose would trip constantly.
 * Every fixture that needs the literal spelling builds it the way the
 * constants below do — by joining fragments — and no comment anywhere in this
 * block does.
 *
 * The shape rule transfers from the Card→Resource block, plural included: the
 * retired word already ends in `s`, so its plural takes `+es`, not the `+s`
 * every previous rename's noun took — every arm below carries `(?:es)?` where
 * the Card block carried a bare `s?`. Nothing else about the shapes differs:
 * PascalCase compounds, camelCase compounds, screaming-case constants, the
 * quoted kind literal, the kebab shapes a refusal code, a test id and a CSS
 * block are written in, and the verb phrases none of these arms reach —
 * declaration and whole-parameter bindings.
 *
 * **One arm is here that the Card block does not have.** This rename is a
 * product-vocabulary change, not a code-only one, and authors write the retired
 * word as a bare capitalised noun — in running prose, in an accessible name, in
 * a fixture Title. So this block's compound regex also reads the word
 * capitalised as a noun, in the idiom the Space block already uses for the same
 * reason (a `package.json`'s foreign sense forced it there; here it is the
 * prose itself). The English word is still unambiguous without it: nothing this
 * rename governs writes the retired word bare and lowercase except a genuinely
 * foreign sense (below), and the capitalised arm only ever fires on the retired
 * proper noun.
 *
 * **What needs a file exemption is what this ADR's own body predicts.** The
 * retired word already collides with ordinary English for pointing, and with
 * two kinds of foreign contract this rename is not the one to touch:
 *
 *  - a TypeScript type alias, the vocabulary the vendored anti-slop rule set
 *    is written in throughout — none of it ours to sweep;
 *  - a path or import alias — the build-tooling module that names the
 *    `@project/*` path table (see `docs/agents/build-tooling.md`), the five
 *    Vite/Vitest configs that spend `resolve.alias`, and the shadcn CLI's own
 *    generated config and vendored guidance about it — none of it a name our
 *    code chose.
 *
 * Each is a whole-file exemption rather than a masked spelling, because every
 * one of these files is *entirely* the foreign sense — unlike the shadcn
 * registry component the Card block had to mask spelling-by-spelling inside a
 * barrel that also carried domain names, nothing here mixes the two senses in
 * one file. A few structural spellings straddle a file that is not otherwise
 * exempt and are masked by spelling instead: a root tool config cites the
 * anti-slop rule id, and a dictionary-type test names a TypeScript
 * alias-consumer test double. Ordinary lowercase prose
 * about a path alias — "path aliases", "an illegal alias unresolvable", "no
 * alias at all" — needs no exemption at all: every arm below requires either
 * a capital, a hyphen, an underscore or a trailing colon/equals, and bare
 * lowercase prose bounded by spaces offers none of the four.
 */
const RETIRED_ALIAS = ['A', 'lias'].join('');
const retiredAliasLower = RETIRED_ALIAS.toLowerCase();
const RETIRED_ALIAS_UPPER = RETIRED_ALIAS.toUpperCase();

const RETIRED_ALIAS_NAME = new RegExp(
  [
    // PascalCase compounds opening with it: its icon, its option, its mark.
    `${RETIRED_ALIAS}[A-Z]`,
    // Compounds ending in it, singular and plural: the incoming ones, the
    // opening one. `(?:es)?` rather than `s?` — the word already ends `s`.
    `[A-Za-z]${RETIRED_ALIAS}(?:es)?\\b`,
    // camelCase compounds opening with it: its offset, its refusal, its of.
    `\\b${retiredAliasLower}[A-Z]`,
    // The screaming-case constants: the bare word, its plural, its options.
    `\\b${RETIRED_ALIAS_UPPER}(?:ES)?\\b`,
    // Deliberately without a leading `\\b`: `_` is a word character, so a
    // boundary never lands mid-identifier.
    `${RETIRED_ALIAS_UPPER}_[A-Z]`,
    // The retired field or local, in a document, an object literal or a
    // destructure. `(?<!-)` keeps a kebab compound's second half — read by the
    // arms below — from also matching here.
    `(?<!-)\\b${retiredAliasLower}(?:es)?["']?\\s*[:=]`,
    // ...and read back off a value.
    `\\.${retiredAliasLower}(?:es)?\\b`,
    // The retired kind, as a whole quoted string: the schema literal, a JSON
    // fixture, a frontmatter value, a CSS attribute selector.
    `["']${retiredAliasLower}(?:es)?["']`,
    // The kebab-case compounds, which are most of what this rename carried:
    // refusal codes, completion kinds, test ids, CSS blocks and every `data-`
    // attribute. A hyphen is not a word character, so every arm above reads
    // straight past a retired-target refusal code, a retired creation kind
    // and a retired CSS block.
    `${retiredAliasLower}-[a-z]`,
    `[a-z]-${retiredAliasLower}(?:es)?(?![a-z])`,
    // The optional field, which the key arm cannot cross the `?` to reach.
    `\\b${retiredAliasLower}(?:es)?\\?\\s*:`,
    // The binding written as a whole parameter, where no capital follows to
    // end a compound.
    `\\(\\s*${retiredAliasLower}(?:es)?\\s*[,)]`,
    // The declaration binding: a local minted straight off the retired word.
    `\\b(?:const|let|var)\\s+${retiredAliasLower}(?:es)?\\b`,
    // The word capitalised as a noun — how the rename is mostly written, in
    // prose, a JSX string, an accessible name or a fixture Title. Plural and
    // possessive both close a compound as surely as a capital does, so this
    // arm carries both suffixes the others don't need to.
    `\\b${RETIRED_ALIAS}(?:es|'s)?\\b`,
  ].join('|'),
);

/**
 * A bare lowercase retired name, standing alone. Scoped to implementation
 * source for the same reason the Route, Map and Resource bare arms are: the
 * capitalised arm above already reads prose everywhere, and a lowercase local
 * or parameter left unrenamed only ever survives inside the code that binds
 * it.
 */
const RETIRED_ALIAS_BARE = new RegExp(`\\b${retiredAliasLower}(?:es)?\\b`);

/**
 * The path-alias module's own name, composed rather than written out: that
 * word is itself retired, under this file's own loose-name guard above, and a
 * bare literal spelling in this authored tree would be a hit against that
 * scan.
 */
const PATH_ALIAS_MODULE = ['work', 'space-aliases'].join('');

/**
 * Files that are the foreign sense of the word *entirely*, so a whole-file
 * exemption forgives nothing else, plus this block's own file — see the
 * block comment above for what each one is and why.
 */
const FOREIGN_ALIAS_FILES: readonly string[] = [
  'tools/oxlint/anti-slop/index.ts',
  'tools/oxlint/anti-slop/shared/dictionary-types.ts',
  'tools/oxlint/anti-slop/shared/lexical-type-parameters.ts',
  'tools/oxlint/anti-slop/rules/no-unknown-type-aliases.ts',
  'tools/oxlint/anti-slop/rules/no-unknown-returns.ts',
  'tools/oxlint/anti-slop/rules/no-object-parameters.ts',
  'tools/oxlint/anti-slop/rules/no-unsafe-dictionary-type.ts',
  `packages/app/${PATH_ALIAS_MODULE}.ts`,
  'packages/app/database-vite-config.ts',
  'packages/app/vite.mount.config.ts',
  'packages/app/http-server-build.config.ts',
  'packages/app/desktop-sidecar-build.config.ts',
  'packages/app/e2e/space-resource-drag-benchmark-vite.config.ts',
  'vitest.config.ts',
  'vitest.integration.config.ts',
  'packages/app/components.json',
  'packages/ui/components.json',
  'test/unit/current-domain-vocabulary.test.ts',
  // Read the path-alias configs' real `resolve.alias` output, parse it and
  // resolve every plugin through it — path aliases throughout, in more shapes
  // than a mask reaches.
  'test/unit/http-server-build-config.test.ts',
  'test/unit/plugin-aliases.test.ts',
  'test/support/plugin-packages.ts',
  // The plugin specifier patterns every path-alias list above shares.
  'packages/app/plugin-specifiers.ts',
];

/**
 * Structural spellings the kebab, key-value and dotted-read arms above would
 * otherwise report, inside a file that is not otherwise exempt: a root tool
 * config cites the anti-slop rule id, and a dictionary-type test names a
 * TypeScript alias-consumer test double. Masked rather than exempted by file,
 * because each of these files also carries — or will carry — the domain rename
 * in the same breath.
 *
 * Historical-tree citations are masked here too, for the same reason the
 * Map and Resource blocks forgive a cited foreign path: a source comment may
 * name a `.scratch/` issue, and `HISTORICAL` excludes that tree's *contents*,
 * not a live file pointing into it. The mask is those three prefixes only —
 * not `CITED_PATH` — because that pattern also swallows a live relative import
 * whose last segment is a PascalCase compound of the retired name, which this
 * rename's scan still has to report.
 */
const QUALIFIED_ALIAS_SPELLINGS: readonly string[] = [
  'no-unknown-type-aliases',
  'plain-alias-consumer',
  // The real `typescript` compiler API two tests call by name to find a type
  // alias declaration's AST shape.
  'isTypeAliasDeclaration',
  // A TypeScript type alias and a local binding, named in two source comments.
  'Kept as a type alias',
  'narrowing the alias above',
];

const CITED_HISTORICAL_PATH = /(?:docs\/adr\/|docs\/superpowers\/|\.scratch\/)\S*/g;

const withoutQualifiedAliasSpellings = (source: string): string =>
  QUALIFIED_ALIAS_SPELLINGS.reduce(
    (text, spelling) => text.split(spelling).join('qualified'),
    source.replace(CITED_HISTORICAL_PATH, 'path'),
  );

describe('a Reference Resource is named once (ADR 0092)', () => {
  const scanned = scannableFiles().filter((file) => !FOREIGN_ALIAS_FILES.includes(file));

  it('reaches the kinds of file this rename actually touched', () => {
    // The domain schema, the vocabulary-bearing accessible-name module, and the
    // fixture Resource files whose Titles carried the retired noun. A file list
    // that quietly stopped resolving would report nothing forever.
    expect(scanned).toContain('packages/core/src/schema.ts');
    expect(scanned).toContain('packages/ui/src/ResourceKindIcon.tsx');
    expect(scanned.filter((file) => file.endsWith('.md')).length).toBeGreaterThan(0);
  });

  it('finds no compound of the retired name anywhere it still governs', () => {
    const found = scanned.flatMap((file) => {
      const source = readTracked(file);
      if (source === null) return [];
      return hits(withoutQualifiedAliasSpellings(source), RETIRED_ALIAS_NAME).map(
        (hit) => `${file}:${hit}`,
      );
    });

    expect(found).toEqual([]);
  });

  it('finds no bare retired local or parameter in implementation source', () => {
    const found = scanned.filter(isImplementationSource).flatMap((file) => {
      const source = readTracked(file);
      return source === null
        ? []
        : hits(withoutQualifiedAliasSpellings(source), RETIRED_ALIAS_BARE).map(
            (hit) => `${file}:${hit}`,
          );
    });

    expect(found).toEqual([]);
  });

  it('keeps no exemption that has stopped earning itself', () => {
    // A loose, case-insensitive check rather than either structural pattern:
    // some of these files carry the word only as free-form prose (a doc
    // table cell, a Tip paragraph), which neither the compound nor the bare
    // arm can see, and the exemption is earned by the file still needing to
    // say the word at all — in whatever shape.
    expectEachExemptionEarned(FOREIGN_ALIAS_FILES, /alias/i);

    for (const spelling of QUALIFIED_ALIAS_SPELLINGS) {
      const stillWritten = scannableFiles().some((file) => readTracked(file)?.includes(spelling));
      expect(stillWritten, `${spelling} is masked but no longer written anywhere`).toBe(true);
    }
  });

  it('reports the retired name in every shape it was written in', () => {
    // Composed rather than written out, in this file's usual idiom: spelled
    // literally, each fixture would be a hit this scan reports against its own
    // source.
    const retired = [
      `export const ${RETIRED_ALIAS}Icon = () => null;`,
      `readonly ${retiredAliasLower}Of?: ResourceBaseKind;`,
      `const canvas${RETIRED_ALIAS} = space.resources[0];`,
      `const ${retiredAliasLower}Kind = resource.kind;`,
      `const ${RETIRED_ALIAS_UPPER}_ID = uuidSchema.parse('...');`,
      `const ${RETIRED_ALIAS_UPPER}_OFFSET_RATIO = 0.75;`,
      `{ "kind": "${retiredAliasLower}" }`,
      `kind: z.literal('${retiredAliasLower}'),`,
      `const chosen = map.selected${RETIRED_ALIAS};`,
      // The kebab-case shapes: refusal codes, completion kinds, test ids and
      // CSS blocks.
      `refusal.code = '${retiredAliasLower}-target-immutable';`,
      `case 'created-${retiredAliasLower}':`,
      `<article data-testid="canvas-${retiredAliasLower}">`,
      `.icons__${retiredAliasLower}-mark { display: flex; }`,
      `'resource-has-${retiredAliasLower}es',`,
      // The optional field, and the whole-parameter binding.
      `readonly ${retiredAliasLower}?: ${RETIRED_ALIAS}Target;`,
      `space.resources.map((${retiredAliasLower}) => ${retiredAliasLower}.id)`,
      `const ${retiredAliasLower} = nodeByTitle(page, 'A′').first();`,
      // The bare capitalised noun, singular, plural and possessive: prose, an
      // accessible name, a fixture Title, a button label.
      `An ${RETIRED_ALIAS} chooses its Target once at creation.`,
      `screen.getByRole('img', { name: '${RETIRED_ALIAS}' });`,
      `expect(screen.getByRole('button', { name: '${RETIRED_ALIAS}es, 0' }));`,
      `the ${RETIRED_ALIAS}'s centre lands on the Target's bottom-right corner`,
    ];

    for (const line of retired) {
      expect(RETIRED_ALIAS_NAME.test(line), line).toBe(true);
    }
  });

  it('reports the bare retired local standing alone', () => {
    for (const line of [
      `const ${retiredAliasLower} = resourceNode('A again', ID);`,
      `expect(${retiredAliasLower}.data.kind).toBe('reference');`,
    ]) {
      expect(RETIRED_ALIAS_BARE.test(line), line).toBe(true);
    }
  });

  it('stays silent on the foreign sense and on the vocabulary that replaced it', () => {
    const kept = [
      // The genuinely foreign sense, bare and lowercase, bounded by spaces
      // rather than by any of the shapes above — no capital, no hyphen, no
      // underscore.
      `makes an illegal ${retiredAliasLower} unresolvable`,
      `Vite needs no ${retiredAliasLower} at all`,
      // The vocabulary this rename arrived at.
      `const selectedReference = space.resources.find((resource) => resource.id === id);`,
      `export type ReferenceResourceId = z.infer<typeof uuidSchema>;`,
      `kind: z.literal('reference'),`,
      `A Reference Resource is a reference to another Resource.`,
    ];

    for (const line of kept) {
      expect(RETIRED_ALIAS_NAME.test(withoutQualifiedAliasSpellings(line)), line).toBe(false);
    }
  });

  it('does not forgive a live path that still spells the retired name', () => {
    const livePath = `./${RETIRED_ALIAS}Resource`;
    expect(RETIRED_ALIAS_NAME.test(livePath), livePath).toBe(true);
    expect(RETIRED_ALIAS_NAME.test(withoutQualifiedAliasSpellings(livePath)), livePath).toBe(true);

    const historical = `.scratch/${retiredAliasLower}-cards/issues/05-jump-to-${retiredAliasLower}-target.md`;
    expect(RETIRED_ALIAS_NAME.test(historical), historical).toBe(true);
    expect(RETIRED_ALIAS_NAME.test(withoutQualifiedAliasSpellings(historical)), historical).toBe(
      false,
    );
  });
});

/**
 * Both patterns above are only as sharp as what they match, and one that
 * silently stopped matching would pass every file forever.
 */
describe('the vocabulary the Reference Resource guard reads', () => {
  it('reports the retired name in every shape it was written in, and stays silent on the foreign one', () => {
    expect(RETIRED_ALIAS_NAME.test(`export const ${RETIRED_ALIAS}Icon = () => null;`)).toBe(true);
    expect(RETIRED_ALIAS_NAME.test(`\`no-unknown-type-${retiredAliasLower}es\``)).toBe(true);
    expect(
      RETIRED_ALIAS_NAME.test(
        withoutQualifiedAliasSpellings(`\`no-unknown-type-${retiredAliasLower}es\``),
      ),
    ).toBe(false);
    expect(RETIRED_ALIAS_NAME.test(`the path ${retiredAliasLower}es Vite resolves through`)).toBe(
      false,
    );
  });
});

/**
 * `CONTEXT.md`'s Open entry avoids two words for the state a Map authors when it
 * Opens a Resource. The domain, the schema and Space Authoring say Open; the
 * render layer, the DOM attribute tests read and a refusal code said otherwise
 * until they were brought into line, and nothing read for them to drift back.
 *
 * One case-insensitive stem arm rather than a family of shapes, because the two
 * words have no sense this repository means other than the retired one: a field,
 * a `data-` attribute, a kebab refusal code, a capitalised noun in prose and a
 * compound local all contain the stem, and no domain word does. The senses that
 * are not ours are masked by spelling, each asserted below to still be written
 * somewhere:
 *
 *  - the platform's disclosure attribute, which a Menu trigger states and
 *    `Button`'s variant reads — the ticket that retired the words left it alone;
 *  - the npm package minimatch depends on, named in the lockfile;
 *  - the shell's sense, in the ESLint config's warning about glob braces.
 *
 * React Flow's `expandParent` is a different word and the arm never reads it.
 * The words are composed from fragments, in this file's usual idiom, so the file
 * holds none of them literally.
 */
const RETIRED_OPEN_STEM = ['ex', 'pan'].join('');
const RETIRED_OPEN_STATE = new RegExp(`${RETIRED_OPEN_STEM}(?:ded|sion)`, 'i');
const RETIRED_OPEN_ADJECTIVE = `${RETIRED_OPEN_STEM}ded`;
const RETIRED_OPEN_NOUN = `${RETIRED_OPEN_STEM}sion`;

const FOREIGN_OPEN_SPELLINGS: readonly string[] = [
  `aria-${RETIRED_OPEN_ADJECTIVE}`,
  `brace-${RETIRED_OPEN_NOUN}`,
  `brace ${RETIRED_OPEN_NOUN}`,
];

const withoutForeignOpenSpellings = (source: string): string =>
  FOREIGN_OPEN_SPELLINGS.reduce((text, spelling) => text.split(spelling).join('foreign'), source);

describe('the Open state is named once (CONTEXT.md, Open)', () => {
  const scanned = scannableFiles();

  it('reaches the kinds of file the rename actually touched', () => {
    expect(scanned).toContain('packages/react-flow-adapter/src/projection.ts');
    expect(scanned).toContain('packages/ui/src/canvas-resource.css');
    expect(scanned).toContain('packages/graph/src/snapshot-edits.ts');
    expect(scanned).toContain('packages/app/ladle-e2e/resource.spec.ts');
    expect(scanned).toContain('test/e2e/postgres-persistence.spec.ts');
  });

  it('finds neither retired word anywhere it governs', () => {
    const found = scanned.flatMap((file) => {
      const source = readTracked(file);
      if (source === null) return [];
      return hits(withoutForeignOpenSpellings(source), RETIRED_OPEN_STATE).map(
        (hit) => `${file}:${hit}`,
      );
    });

    expect(found).toEqual([]);
  });

  it('keeps no mask that has stopped earning itself', () => {
    for (const spelling of FOREIGN_OPEN_SPELLINGS) {
      const stillWritten = scanned.some((file) => readTracked(file)?.includes(spelling));
      expect(stillWritten, `${spelling} is masked but no longer written anywhere`).toBe(true);
    }
  });

  it('reports the retired words in every shape they were written in', () => {
    const capitalised = `E${RETIRED_OPEN_ADJECTIVE.slice(1)}`;
    const retired = [
      `  ${RETIRED_OPEN_ADJECTIVE}?: boolean;`,
      `if (node.data.${RETIRED_OPEN_ADJECTIVE} === true) return;`,
      `<div data-${RETIRED_OPEN_ADJECTIVE}={open} />`,
      `.canvas-resource[data-${RETIRED_OPEN_ADJECTIVE}='false'] > .canvas-resource__body {`,
      `refused({ code: 'resource-not-${RETIRED_OPEN_ADJECTIVE}' })`,
      `// An ${capitalised} Resource draws its content on the Resource.`,
      `const ${RETIRED_OPEN_ADJECTIVE}Snapshot: SpaceSnapshot = {`,
      `// E${RETIRED_OPEN_NOUN.slice(1)} is what the Map authored.`,
      `test('persists source while ${RETIRED_OPEN_NOUN} displaces Resources', () => {});`,
    ];

    for (const line of retired) {
      expect(RETIRED_OPEN_STATE.test(withoutForeignOpenSpellings(line)), line).toBe(true);
    }
  });

  it("stays silent on the platform's, React Flow's and npm's words, and on the vocabulary that replaced them", () => {
    const kept = [
      `expect(trigger).toHaveAttribute('aria-${RETIRED_OPEN_ADJECTIVE}', 'true');`,
      `aria-${RETIRED_OPEN_ADJECTIVE}:bg-secondary`,
      `  brace-${RETIRED_OPEN_NOUN}@2.1.2:`,
      `// \`{a,b}\` brace ${RETIRED_OPEN_NOUN} silently matches nothing.`,
      `node.expandParent = true;`,
      `if (node.data.open === true) return;`,
      `.canvas-resource[data-open='false'] > .canvas-resource__body {`,
      `refused({ code: 'resource-not-open' })`,
      `// An Open Resource draws its content on the Resource.`,
    ];

    for (const line of kept) {
      expect(RETIRED_OPEN_STATE.test(withoutForeignOpenSpellings(line)), line).toBe(false);
    }
  });
});

/**
 * ADR 0125 retires the card prototype's word for a Resource as drawn. A Resource
 * on a Map is Closed or Open; what a kind offers is `KindOperations`; nothing is
 * its front.
 *
 * The bare English word stays legal — a position, as in "the verb in ___ of
 * it" — so the arms read the shapes the domain sense was written in: a compound
 * in either direction, the screaming constant, the capitalised noun, a
 * kebab-case id or story slug, the word after a Resource kind or state, and the
 * prop, local and member spellings the codemod renamed. Each arm is shown by an
 * example below.
 *
 * `frontmatter` is the one compound that is not ours: it is the Markdown fence a
 * Resource file opens with, and `core` and `graph` name their schemas after it.
 * It is masked by spelling, and asserted below to still be written somewhere.
 * The word is composed from fragments, so this file holds none of its shapes
 * literally.
 */
const RETIRED_SIDE = ['fr', 'ont'].join('');
const RETIRED_SIDE_CAPITAL = `F${RETIRED_SIDE.slice(1)}`;
const RETIRED_SIDE_SCREAMING = RETIRED_SIDE.toUpperCase();
const RETIRED_SIDE_SPELLINGS = new RegExp(
  [
    `[A-Za-z]${RETIRED_SIDE_CAPITAL}`,
    `${RETIRED_SIDE_CAPITAL}[A-Z]`,
    `${RETIRED_SIDE}[A-Z]`,
    `\\b${RETIRED_SIDE_CAPITAL}s?\\b`,
    RETIRED_SIDE_SCREAMING,
    `-${RETIRED_SIDE}s?\\b`,
    `\\b${RETIRED_SIDE}-`,
    `\\b(?:[Rr]esource|[Cc]losed|[Oo]pen|[Mm]arkdown|[Ii]mage|[Ss]pace|[Uu]r|[Rr]eference)(?:'s|’s)? ${RETIRED_SIDE}s?\\b`,
    `\\b${RETIRED_SIDE}=\\{`,
    `\\b${RETIRED_SIDE}s?: \\{`,
    `\\b(?:const|let) ${RETIRED_SIDE}s?\\b`,
    `\\b${RETIRED_SIDE}s?\\.kind\\b`,
  ].join('|'),
);
const FENCE_WORD = new RegExp(`${RETIRED_SIDE}matter`, 'gi');
const withoutFenceWord = (source: string): string => source.replace(FENCE_WORD, 'fence');

describe('the Resource has no front (ADR 0125)', () => {
  const scanned = scannableFiles();

  it('reaches the kinds of file the rename actually touched', () => {
    expect(scanned).toContain('packages/ui/src/PluginResource.tsx');
    expect(scanned).toContain('packages/react-flow-adapter/src/ResourceNode.tsx');
    expect(scanned).toContain('packages/app/stories/parity-claims.ts');
    expect(scanned).toContain('packages/app/ladle-e2e/resource.spec.ts');
    expect(scanned).toContain('packages/ui/src/canvas-resource.css');
  });

  it('finds no shape of the retired word anywhere it governs', () => {
    const found = scanned.flatMap((file) => {
      const source = readTracked(file);
      if (source === null) return [];
      return hits(withoutFenceWord(source), RETIRED_SIDE_SPELLINGS).map((hit) => `${file}:${hit}`);
    });

    expect(found).toEqual([]);
  });

  it("masks the requirements lock's ADR paths only while one of them carries the retired word", () => {
    const raw = readFileSync(join(repoRoot, REQUIREMENTS_LOCK), 'utf8');
    expect(hits(withoutFenceWord(raw), RETIRED_SIDE_SPELLINGS)).not.toEqual([]);
    expect(
      hits(withoutFenceWord(readTracked(REQUIREMENTS_LOCK) ?? ''), RETIRED_SIDE_SPELLINGS),
    ).toEqual([]);
  });

  it('keeps no mask that has stopped earning itself', () => {
    const stillWritten = scanned.some((file) => FENCE_WORD.test(readTracked(file) ?? ''));
    expect(stillWritten, 'the fence word is masked but no longer written anywhere').toBe(true);
  });

  it('reports the retired word in every shape it was written in', () => {
    const retired = [
      `export type CanvasResource${RETIRED_SIDE_CAPITAL} =`,
      `export type ${RETIRED_SIDE_CAPITAL}Display = Exclude<ResourceDisplay, never>;`,
      `function kind${RETIRED_SIDE_CAPITAL}Of(data: Data) {}`,
      `function ${RETIRED_SIDE}Of(data: Data) {}`,
      `const ${RETIRED_SIDE_SCREAMING}S = [] as const;`,
      `export const ${RETIRED_SIDE_CAPITAL}: Story = () => null;`,
      `await page.goto('/?story=components--resource--${RETIRED_SIDE}&mode=preview');`,
      `{ tag: '@parity:canvas-resource-${RETIRED_SIDE}-draws-only-its-title-lines' },`,
      `// A Closed ${RETIRED_SIDE} draws its kind glyph.`,
      `// The Resource ${RETIRED_SIDE} names nothing outside itself.`,
      `// An Open Image Resource is the Open Markdown ${RETIRED_SIDE}.`,
      `// A Reference Resource's ${RETIRED_SIDE} draws a dotted border.`,
      `<CanvasResource ${RETIRED_SIDE}={{ kind: 'markdown' }} />`,
      `const props = { ${RETIRED_SIDE}: { kind: 'reference' as const } };`,
      `const ${RETIRED_SIDE}: Operations = { kind: 'image' };`,
      `const visualKind = ${RETIRED_SIDE}.kind;`,
    ];

    for (const line of retired) {
      expect(RETIRED_SIDE_SPELLINGS.test(withoutFenceWord(line)), line).toBe(true);
    }
  });

  it('stays silent on the English word, on the fence, and on the vocabulary that replaced it', () => {
    const kept = [
      `// the name is that title with the verb in ${RETIRED_SIDE} of it`,
      `// presenting stands on it rather than carrying it at the ${RETIRED_SIDE}.`,
      `// so the launcher can run without pnpm in ${RETIRED_SIDE} of it.`,
      `export const resource${RETIRED_SIDE_CAPITAL}matterSchema = z.object({`,
      `export function split${RETIRED_SIDE_CAPITAL}matter(text: string) {}`,
      `await writeFile(path, 'No ${RETIRED_SIDE}matter here.\\n');`,
      `export type KindOperations =`,
      `export type CanvasResourceDisplay = Exclude<ResourceDisplay, never>;`,
      `<CanvasResource kindOperations={{ kind: 'markdown' }} />`,
      `// A Closed Resource draws its kind glyph.`,
    ];

    for (const line of kept) {
      expect(RETIRED_SIDE_SPELLINGS.test(withoutFenceWord(line)), line).toBe(false);
    }
  });
});

/**
 * The application's earlier name. Unlike the domain words above, a product
 * name is written in prose as much as in code, so this scan reads Markdown too:
 * the README, `CONTEXT.md`, the guides under `docs/agents/` and the skills.
 *
 * Composed from fragments, as every retired word in this file is.
 */
const RETIRED_PRODUCT = ['h', 'yper'].join('');
const RETIRED_PRODUCT_NAME = new RegExp(RETIRED_PRODUCT, 'i');

/**
 * The spellings that keep the earlier name, each for a reason outside this
 * repository's text. Each is removed from a line before the line is read, so a
 * second use of the name on the same line is still reported.
 *
 * - An ADR's file name is its permanent address, and ADR bodies are history.
 * - A `.scratch/` path cites a historical tree by its directory.
 * - A checkout on the author's machine is named by that machine.
 * - The Cloudflare Worker's name is the deployed Worker's identity: changing it
 *   deploys a second Worker beside the first.
 * - The root file ADR 0136 renamed is named where an author or operator is
 *   told to move a directory that still holds it.
 * - A Rust HTTP crate the desktop shell's Tauri runtime depends on shares the
 *   earlier name, and Cargo's lockfile names it, its utility crate and the TLS
 *   connector the desktop shell's updater fetches through; the crates' names
 *   are their publisher's.
 * - The Rust CLI (`crates/cli`) serves HTTP through those same two crates,
 *   named as its dependencies in its manifest and, in Rust source alone
 *   (`PRODUCT_KEPT_IN_RUST`), by path.
 */
const PRODUCT_KEPT_SPELLINGS: readonly RegExp[] = [
  /\b\d{4}-[a-z0-9-]+\.md\b/g,
  /\.scratch\/[A-Za-z0-9._/-]+/g,
  new RegExp(`/Users/tobyhede/psrc/${RETIRED_PRODUCT}\\b`, 'g'),
  new RegExp(`"name": "${RETIRED_PRODUCT}"`, 'g'),
  new RegExp(`\`wrangler\\.jsonc\`'s \`${RETIRED_PRODUCT}\``, 'g'),
  new RegExp(`\\b${RETIRED_PRODUCT}\\.json\\b`, 'g'),
  new RegExp(`(?:name = |(?<=^|\\n) )"${RETIRED_PRODUCT}(?:-util|-rustls)?"`, 'g'),
  new RegExp(`(?<=^|\\n)${RETIRED_PRODUCT}(?:-util)? = \\{`, 'g'),
];

/** The spellings kept only in a Rust source file: the two crates by path. */
const PRODUCT_KEPT_IN_RUST: readonly RegExp[] = [
  new RegExp(`(?<![\\w:])${RETIRED_PRODUCT}(?:_util)?::(?=[a-z_{])`, 'g'),
];

const isRustSource = (file: string): boolean => file.endsWith('.rs');

const withoutKeptProductSpellings = (line: string, file: string): string =>
  [...PRODUCT_KEPT_SPELLINGS, ...(isRustSource(file) ? PRODUCT_KEPT_IN_RUST : [])].reduce(
    (kept, spelling) => kept.replace(spelling, ''),
    line,
  );

const productHits = (source: string, file = ''): string[] =>
  source
    .split('\n')
    .flatMap((line, index) =>
      RETIRED_PRODUCT_NAME.test(withoutKeptProductSpellings(line, file))
        ? [`${index + 1}: ${line.trim()}`]
        : [],
    );

describe('the application is named InfinityCube', () => {
  const scanned = trackedFiles().filter(
    (file) =>
      !HISTORICAL_TREES.some((tree) => file.startsWith(tree)) &&
      !/\.(png|jpe?g|gif|ico|icns|woff2?|pdf|webp)$/i.test(file),
  );

  it('reaches the kinds of file the rename actually touched', () => {
    expect(scanned).toContain('README.md');
    expect(scanned).toContain('package.json');
    expect(scanned).toContain('packages/persistence/src/http-protocol.ts');
    expect(scanned).toContain('plugins/infinity-cube/skills/infinity-cube-authoring/SKILL.md');
    expect(scanned).toContain('compose.yaml');
    expect(scanned).toContain('migrations-sql/postgres/202607281242_initial.sql');
  });

  it('finds the earlier name nowhere it is not kept on purpose', () => {
    const found = scanned.flatMap((file) => {
      const source = readTracked(file);
      return source === null ? [] : productHits(source, file).map((hit) => `${file}:${hit}`);
    });

    expect(found).toEqual([]);
  });

  it('keeps no spelling that has stopped earning itself', () => {
    const sources = scanned.map((file) => readTracked(file) ?? '');
    for (const spelling of PRODUCT_KEPT_SPELLINGS) {
      expect(
        sources.some((source) => new RegExp(spelling.source).test(source)),
        `${spelling.source} is kept but nothing uses it`,
      ).toBe(true);
    }
    const rustSources = scanned.filter(isRustSource).map((file) => readTracked(file) ?? '');
    for (const spelling of PRODUCT_KEPT_IN_RUST) {
      expect(
        rustSources.some((source) => new RegExp(spelling.source).test(source)),
        `${spelling.source} is kept in Rust source but nothing there uses it`,
      ).toBe(true);
    }
  });

  it('reports the earlier name in every shape it was written in', () => {
    const capital = RETIRED_PRODUCT.replace('h', 'H');
    const upper = RETIRED_PRODUCT.toUpperCase();
    const retired = [
      `# ${capital}`,
      `export type ${capital}ProblemCode = string;`,
      `const ${RETIRED_PRODUCT}HistoryIndex = 0;`,
      `export const run${capital} = async () => 0;`,
      `const ${upper}_DIR = process.env['${upper}_DIR'];`,
      `pnpm ${RETIRED_PRODUCT} run ~/spaces/rust-async`,
      `type: 'https://${RETIRED_PRODUCT}.dev/problems/not-found',`,
      `export const RESOURCE_DRAG_TYPE = 'application/x-${RETIRED_PRODUCT}-resource-id';`,
      `import { clear } from '../support/clear-${RETIRED_PRODUCT}-content';`,
      `POSTGRES_DB=${RETIRED_PRODUCT}_ci`,
      `git clone https://github.com/tobyhede/${RETIRED_PRODUCT}.git`,
      `(window as { __${RETIRED_PRODUCT}OverviewTransforms?: string[] })`,
      // A kept spelling forgives only itself, not the rest of its line.
      `see docs/adr/0124-one-${RETIRED_PRODUCT}-cli.md, then run pnpm ${RETIRED_PRODUCT} init`,
    ];

    for (const line of retired) {
      expect(productHits(line), line).not.toEqual([]);
    }
  });

  it('forgives the Rust crates by path only in Rust source', () => {
    const line = `use ${RETIRED_PRODUCT}_util::rt::{TokioIo, TokioTimer};`;
    const prose = `The listener serves through ${RETIRED_PRODUCT}::server.`;

    expect(productHits(line, 'crates/cli/src/listener.rs')).toEqual([]);
    expect(productHits(line, 'docs/requirements/storage.md')).not.toEqual([]);
    expect(productHits(prose, 'README.md')).not.toEqual([]);
  });

  it('stays silent on the spellings kept on purpose', () => {
    const kept = [
      `([ADR 0124](docs/adr/0124-one-${RETIRED_PRODUCT}-cli.md))`,
      `see \`.scratch/${RETIRED_PRODUCT}-cli/spec.md\``,
      `"/Users/tobyhede/psrc/${RETIRED_PRODUCT}/.worktrees",`,
      `  "name": "${RETIRED_PRODUCT}",`,
      `The Worker's name may differ from \`wrangler.jsonc\`'s \`${RETIRED_PRODUCT}\`.`,
      `rename it with \`git -C <dir> mv ${RETIRED_PRODUCT}.json aggregate.json\``,
      `${RETIRED_PRODUCT}-util = { version = "0.1", features = ["http1"] }`,
    ];

    for (const line of kept) {
      expect(productHits(line), line).toEqual([]);
    }
  });
});

/**
 * ADR 0164: the word below names nothing. A person is shown a Space, the
 * desktop application's window is a Space window, source says Aggregate for the
 * directory and its run, and what is presented is a presented Graph.
 *
 * The pattern is the bare letters in any casing, so it reads a type's prefix, a
 * snake-case and a camel-case compound, a permission's kebab-case, a fixture's
 * directory and a Title. It also reports the English verb, which this source
 * therefore does not use.
 *
 * Composed from fragments because this file is scanned.
 */
const RETIRED_OPENED = ['ta', 'lk'].join('');
const RETIRED_OPENED_NAME = new RegExp(RETIRED_OPENED, 'i');

const RETIRED_OPENED_TREES = ['plugins/', '.claude-plugin/'] as const;
const RETIRED_OPENED_LOCKFILES: readonly string[] = [
  'pnpm-lock.yaml',
  'Cargo.lock',
  'skills-lock.json',
];

describe('the word for what a person opens is gone (ADR 0164)', () => {
  // Wider than `isAuthoredSource`: the rename also crossed the plugin manifests
  // and the root configuration, which are read by people. The lockfiles hold
  // other publishers' package names.
  const authored = scannableFiles().filter(
    (file) =>
      isAuthoredSource(file) ||
      RETIRED_OPENED_TREES.some((tree) => file.startsWith(tree)) ||
      (!file.includes('/') && !RETIRED_OPENED_LOCKFILES.includes(file)),
  );

  it('reaches the kinds of file the rename actually touched', () => {
    expect(authored).toContain('wrangler.jsonc');
    expect(authored).toContain('plugins/infinity-cube/.codex-plugin/plugin.json');
    expect(authored).toContain('.claude-plugin/marketplace.json');
    expect(authored).not.toContain('pnpm-lock.yaml');
    expect(authored).toContain('packages/desktop/src-tauri/src/aggregates.rs');
    expect(authored).toContain('packages/desktop/src-tauri/capabilities/closing.json');
    expect(authored).toContain('packages/desktop/ui/closing.html');
    expect(authored).toContain('packages/app/src/components/NotesWindow.tsx');
    expect(authored).toContain('packages/app/src/components/notes-window.css');
    expect(authored).toContain('packages/graph/src/presentation-notes.ts');
    expect(authored).toContain('crates/cli/src/arguments.rs');
    expect(authored).toContain('src/desktop/desktop-process.ts');
    expect(authored).toContain('test/unit/run.test.ts');
    expect(
      authored.filter((file) => file.startsWith('conformance/intake/directory/')).length,
    ).toBeGreaterThan(0);
  });

  it('finds the retired word nowhere in the source the repo authors', () => {
    const found = authored.flatMap((file) => {
      const source = readTracked(file);
      return source === null
        ? []
        : hits(source, RETIRED_OPENED_NAME).map((hit) => `${file}:${hit}`);
    });

    expect(found).toEqual([]);
  });

  it('reads the shapes the word was actually written in', () => {
    const capital = capitalised(RETIRED_OPENED);
    const retired = [
      `pub struct ${capital}Key(String);`,
      `let open_${RETIRED_OPENED}s = Arc::clone(open_${RETIRED_OPENED}s);`,
      `const ${RETIRED_OPENED}Directory = join(temporaryDirectory, '${RETIRED_OPENED}');`,
      `"permissions": ["allow-open-${RETIRED_OPENED}"]`,
      `pub const ${RETIRED_OPENED.toUpperCase()}_WINDOW_PREFIX: &str = "${RETIRED_OPENED}-";`,
      `"title": "${capital}",`,
      `.notes-window__${RETIRED_OPENED} {`,
      `Open a ${RETIRED_OPENED} to present or edit it.`,
    ];
    for (const line of retired) {
      expect(hits(line, RETIRED_OPENED_NAME), line).not.toEqual([]);
    }
  });

  it('stays silent on the names that replaced it', () => {
    const kept = [
      'pub struct AggregateKey(String);',
      'pub const SPACE_WINDOW_PREFIX: &str = "space-";',
      '"permissions": ["allow-open-aggregate"]',
      'readonly presentedGraph: string;',
      'Open a Space to present or edit it.',
    ];
    for (const line of kept) {
      expect(hits(line, RETIRED_OPENED_NAME), line).toEqual([]);
    }
  });
});

/**
 * The Editor Pane replaced a surface named for another kind of furniture. The
 * bare noun is not retired: it names a panel at the edge of the screen, shadcn's
 * component, and the thing that draws a Resource's content. So the guard reads
 * the name in full and the compounds the code wrote without "editor".
 */
describe('the Editor Pane is named once (ADR 0198)', () => {
  const RETIRED_SURFACE = ['draw', 'er'].join('');
  const RetiredSurface = capitalised(RETIRED_SURFACE);
  const anySurface = `(?:${RETIRED_SURFACE}|${RetiredSurface})`;
  const retiredEditorSurface = new RegExp(
    [
      // The full name, or "edit" for "editor", in any case and across a wrapped comment.
      `[Ee]dit(?:or)?[\\s*/_-]*${anySurface}`,
      `EDIT(?:OR)?_${RETIRED_SURFACE.toUpperCase()}`,
      // The compounds, in camel, Pascal and kebab case.
      `${anySurface}(?:Source|Outlet|Tab|Resume|Edit|Names|Focus|Frame|Dimension)`,
      `${RETIRED_SURFACE}-(?:source|outlet|tab|resume|edit)`,
      `\\b(?:in|With)${RetiredSurface}\\b`,
    ].join('|'),
  );

  it('finds the retired name in no code and no file name', () => {
    expectNoRetiredFileName(retiredEditorSurface);
    expectNoRetiredIdentifier(retiredEditorSurface);
  });

  it.each([
    `Editor ${RetiredSurface}`,
    `the editor ${RETIRED_SURFACE}s`,
    ` * the Editor\n * ${RetiredSurface} after them`,
    `editor${RetiredSurface}.closeEdit`,
    `Editor${RetiredSurface}Frame`,
    `SourceEditor${RetiredSurface}Store`,
    `reveal-clear-of-editor-${RETIRED_SURFACE}.ts`,
    `infinity-cube.editor-${RETIRED_SURFACE}.side`,
    `EDITOR_${RETIRED_SURFACE.toUpperCase()}_KEYS`,
    `SourceEdit${RetiredSurface}`,
    `source-edit-${RETIRED_SURFACE}.ts`,
    `${RetiredSurface}SourceEdit`,
    `${RetiredSurface}SourceEditor`,
    `${RetiredSurface}OutletEditor`,
    `use${RetiredSurface}TabClose`,
    `use-${RETIRED_SURFACE}-tab-close.ts`,
    `use${RetiredSurface}ResumeCommands`,
    `end${RetiredSurface}Edit`,
    `${RETIRED_SURFACE}Edits`,
    `${RETIRED_SURFACE}Names`,
    `keep${RetiredSurface}Focus`,
    `report${RetiredSurface}Frame`,
    `${RETIRED_SURFACE}Dimension`,
    `in${RetiredSurface}(editor())`,
    `<With${RetiredSurface}>`,
  ])('reads the retired name in %j', (written) => {
    expect(spanningHits(written, retiredEditorSurface)).not.toEqual([]);
  });

  it.each([
    'EditorPaneFrame',
    'use-editor-pane-tab-close.ts',
    `a ${RetiredSurface} from the screen edge`,
    `a screen-edge ${RETIRED_SURFACE}`,
    `interface ${RetiredSurface}<D> {`,
    `const { draw } = ${RETIRED_SURFACE};`,
    `<${RetiredSurface}Title>`,
  ])('stays silent on %j', (written) => {
    expect(spanningHits(written, retiredEditorSurface)).toEqual([]);
  });
});
