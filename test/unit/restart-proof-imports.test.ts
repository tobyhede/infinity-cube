import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';

/**
 * Walks runtime imports and re-exports from each browser suite's source
 * (Storage ST-132) and from the development scripts (ST-133). Type-only imports, Playwright configs and the Ladle
 * story server are outside this walk.
 */

const repoRoot = fileURLToPath(new URL('../../', import.meta.url));

const repositoryPath = (path: string): string => path.split(sep).join('/');

/** The proofs, repo-root-relative. */
const SQLITE_PROOF = 'test/e2e/sqlite-persistence.spec.ts';
const POSTGRES_PROOF = 'test/e2e/postgres-persistence.spec.ts';

/**
 * Where the browser suites live: every `*.spec.ts` under these is one. The
 * first two hold the `pnpm e2e` suites and the proofs, the last the story
 * suites `pnpm e2e:ladle` runs.
 */
const BROWSER_SUITE_DIRECTORIES = ['test/e2e', 'packages/app/e2e', 'packages/app/ladle-e2e'];

/**
 * The one load by path the walk lets pass: {@link PATH_LOAD}, once, in this
 * module. The Vite plugin that
 * hosts a TypeScript HTTP application loads its preview module by a path it
 * is handed, and the `pnpm e2e` suites reach that plugin's module through the
 * shared Vite config module, though their own config never builds the plugin
 * (`test/unit/e2e-vite-server.test.ts`, "hosts no TypeScript HTTP application,
 * passing server requests to the Rust host instead").
 */
const PATH_LOADING_PLUGIN = 'packages/app/vite-space-http-plugin.ts';

/** The plugin's load by path, as its source writes it. */
const PATH_LOAD = 'import(pathToFileURL(modulePath).href)';

/**
 * What no browser suite loads: the TypeScript server under `src/`, which
 * holds the hosts and the store, repository, Export and ORM code, and
 * `@project/aggregate`, which holds `MemorySpaceRepository` and
 * `createSpaceHost`.
 */
const SUITE_FORBIDDEN_MODULES = ['src/', 'packages/aggregate/'];

/**
 * What a restart proof must not load: what no suite loads, and
 * `@project/persistence`, which the proofs have no use for.
 */
const PROOF_FORBIDDEN_MODULES = [...SUITE_FORBIDDEN_MODULES, 'packages/persistence/'];

/** Every development script, whatever its store (Storage ST-133). */
const DEVELOPMENT_SCRIPTS_ENTRY = 'scripts/dev.ts';

/**
 * The two modules under `src/` the development scripts share with the
 * TypeScript server: which file `SQLITE_PATH` names, and the error that
 * refuses one. Neither opens a store.
 */
const DEVELOPMENT_SHARED_MODULES: readonly string[] = [
  'src/sqlite/path.ts',
  'src/database/database-target.ts',
];

/** The ORM's packages, and Node's own SQLite driver. */
const FORBIDDEN_PACKAGES = [/^@prisma-next\//u, /^node:sqlite$/u];

/** The names that load a module by a route the walk does not follow. */
const UNFOLLOWED_LOADERS = new Set(['require', 'createRequire', 'getBuiltinModule']);

/**
 * Every module specifier the source `text` of `file` loads at run time: a
 * static or dynamic import or re-export. A dynamic import whose argument is not
 * a string literal, or a template literal with no substitution, throws unless
 * it is the first {@link PATH_LOAD} in {@link PATH_LOADING_PLUGIN}, so a module
 * the walk cannot name is skipped nowhere else. So does any use of a name in
 * {@link UNFOLLOWED_LOADERS}, however it is used: no module the proof loads
 * needs one, and banning the name leaves no alias to trace.
 */
const specifiersIn = (file: string, text: string): readonly string[] => {
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true);
  const specifiers: string[] = [];
  let pathLoads = 0;
  const visit = (node: ts.Node): void => {
    if (ts.isIdentifier(node) && UNFOLLOWED_LOADERS.has(node.text)) {
      throw new Error(
        `${file} uses a module loader the walk does not follow: ${node.parent.getText(source)}`,
      );
    }
    if (
      ts.isImportDeclaration(node) &&
      ts.isStringLiteral(node.moduleSpecifier) &&
      node.importClause?.phaseModifier !== ts.SyntaxKind.TypeKeyword
    ) {
      specifiers.push(node.moduleSpecifier.text);
    } else if (
      ts.isExportDeclaration(node) &&
      node.moduleSpecifier !== undefined &&
      ts.isStringLiteral(node.moduleSpecifier) &&
      !node.isTypeOnly
    ) {
      specifiers.push(node.moduleSpecifier.text);
    } else if (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword) {
      const [argument] = node.arguments;
      if (argument !== undefined && ts.isStringLiteralLike(argument)) {
        specifiers.push(argument.text);
      } else if (
        file !== PATH_LOADING_PLUGIN ||
        node.getText(source) !== PATH_LOAD ||
        ++pathLoads > 1
      ) {
        throw new Error(
          `${file} loads a module it does not name literally: ${node.getText(source)}`,
        );
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return specifiers;
};

/** The repository file a path without its extension names, if any. */
const sourceFileAt = (path: string): string | undefined =>
  [path, `${path}.ts`, `${path}.tsx`, `${path}/index.ts`, `${path}/index.tsx`].find(
    (candidate) => existsSync(join(repoRoot, candidate)) && /\.(?:tsx?|json)$/u.test(candidate),
  );

/**
 * The source a `@project/<name>[/<subpath>]` specifier names, through the
 * package's `exports`, or `undefined` for any other specifier. An `@project/`
 * specifier no `exports` entry names exactly throws, so a module behind it is
 * never left unwalked.
 */
const projectPackageSource = (specifier: string): string | undefined => {
  const match = /^@project\/([^/]+)(\/.*)?$/u.exec(specifier);
  if (match?.[1] === undefined) return undefined;
  const packageDirectory = `packages/${match[1]}`;
  const manifest = z
    .object({ exports: z.record(z.string()).optional() })
    .parse(JSON.parse(readFileSync(join(repoRoot, packageDirectory, 'package.json'), 'utf8')));
  const target = manifest.exports?.[`.${match[2] ?? ''}`];
  if (target === undefined) {
    throw new Error(`${specifier} names no entry in ${packageDirectory}/package.json's exports`);
  }
  return repositoryPath(join(packageDirectory, target));
};

/**
 * The repository file `specifier`, loaded from `file`, names, or `undefined`
 * for a package outside the repository. A relative specifier naming no file
 * throws.
 */
const repositorySource = (file: string, specifier: string): string | undefined => {
  if (!specifier.startsWith('.')) return projectPackageSource(specifier);
  const resolved = sourceFileAt(
    repositoryPath(relative(repoRoot, join(repoRoot, dirname(file), specifier))),
  );
  if (resolved === undefined) {
    throw new Error(`${file} imports ${specifier}, which names no source file`);
  }
  return resolved;
};

/** The repository modules, by repo-root-relative path, and the packages a module loads. */
interface LoadedModules {
  readonly modules: ReadonlySet<string>;
  readonly packages: ReadonlySet<string>;
}

/** Every repository module and package `entry` loads at run time, transitively. */
const loadedFrom = (entry: string): LoadedModules => {
  const modules = new Set<string>();
  const packages = new Set<string>();
  const pending = [entry];
  for (let file = pending.pop(); file !== undefined; file = pending.pop()) {
    if (modules.has(file)) continue;
    modules.add(file);
    if (file.endsWith('.json')) continue;
    for (const specifier of specifiersIn(file, readFileSync(join(repoRoot, file), 'utf8'))) {
      const resolved = repositorySource(file, specifier);
      if (resolved === undefined) packages.add(specifier);
      else pending.push(resolved);
    }
  }
  return { modules, packages };
};

describe('the module walk', () => {
  it.each([
    ['a static import', "import { a } from 'static';", ['static']],
    ['a re-export', "export { a } from 'reexported';", ['reexported']],
    ['a dynamic import', "await import('dynamic');", ['dynamic']],
    [
      'a dynamic import of a template literal with no substitution',
      'await import(`template`);',
      ['template'],
    ],
    ['a type-only import, which it skips', "import type { A } from 'types';", []],
    ['a type-only re-export, which it skips', "export type { A } from 'types';", []],
  ])('reads %s', (_name, text, specifiers) => {
    expect([...specifiersIn('module.ts', text)].sort()).toEqual([...specifiers].sort());
  });

  it.each([
    ['a dynamic import of a substituted template literal', 'await import(`../${name}`);'],
    ['a dynamic import of a variable', 'await import(path);'],
  ])('fails on %s, which it cannot follow', (_name, text) => {
    expect(() => specifiersIn('module.ts', text)).toThrow(
      /^module\.ts loads a module it does not name literally: /u,
    );
  });

  it.each([
    ['a `require` call', "const a = require('required');"],
    ['an alias of `require`', "const load = require;\nload('../../src/sqlite/db');"],
    ['`process.getBuiltinModule`', "process.getBuiltinModule('node:sqlite');"],
    ['a renamed `getBuiltinModule`', 'const { getBuiltinModule: load } = process;'],
    ['an import of `createRequire`', "import { createRequire as make } from 'node:module';"],
  ])('fails on %s, a loader it does not follow', (_name, text) => {
    expect(() => specifiersIn('module.ts', text)).toThrow(
      /^module\.ts uses a module loader the walk does not follow: /u,
    );
  });

  it.each([
    ['a wildcard export it does not resolve', '@project/ui/components/button'],
    ['a package with no exports', '@project/app'],
    ['a subpath the package does not export', '@project/core/not-exported'],
  ])('fails on an `@project/` specifier naming %s', (_name, specifier) => {
    expect(() => repositorySource('test/e2e/module.ts', specifier)).toThrow(specifier);
  });

  it('lets pass only the one load by path of the plugin the suites never build', () => {
    expect(specifiersIn(PATH_LOADING_PLUGIN, `import 'named';\nawait ${PATH_LOAD};`)).toEqual([
      'named',
    ]);
    expect(() => specifiersIn(PATH_LOADING_PLUGIN, 'await import(path);')).toThrow(
      /vite-space-http-plugin\.ts loads a module it does not name literally: import\(path\)$/u,
    );
    expect(() =>
      specifiersIn(PATH_LOADING_PLUGIN, `await ${PATH_LOAD};\nawait ${PATH_LOAD};`),
    ).toThrow(/vite-space-http-plugin\.ts loads a module it does not name literally: /u);
    // Still reached by a `pnpm e2e` suite, and still loading by path: when
    // either stops being so, the exception has no reason left.
    expect(loadedFrom('packages/app/e2e/editing.spec.ts').modules).toContain(PATH_LOADING_PLUGIN);
    expect(() =>
      specifiersIn('module.ts', readFileSync(join(repoRoot, PATH_LOADING_PLUGIN), 'utf8')),
    ).toThrow(`module.ts loads a module it does not name literally: ${PATH_LOAD}`);
  });

  it('names a package outside the repository as a package', () => {
    expect(repositorySource('test/e2e/module.ts', 'node:fs')).toBeUndefined();
  });

  it('follows an `@project/` specifier to the source its package exports', () => {
    expect(repositorySource('test/e2e/module.ts', '@project/core')).toBe(
      'packages/core/src/index.ts',
    );
  });
});

/** The modules under `forbidden`, and the forbidden packages, the walk reached. */
const forbiddenLoads = (
  { modules, packages }: LoadedModules,
  forbidden: readonly string[],
): readonly string[] => [
  ...[...modules].filter((module) => forbidden.some((prefix) => module.startsWith(prefix))),
  ...[...packages].filter((name) => FORBIDDEN_PACKAGES.some((pattern) => pattern.test(name))),
];

describe.each([
  ['SQLite', SQLITE_PROOF],
  ['PostgreSQL', POSTGRES_PROOF],
])('the %s restart proof', (_name, proof) => {
  it('loads no TypeScript store, repository, Export or ORM code', () => {
    const loaded = loadedFrom(proof);

    expect(forbiddenLoads(loaded, PROOF_FORBIDDEN_MODULES)).toEqual([]);
    // The walk reaches the helpers the proof seeds and checks through, so an
    // empty answer above is not a walk that stopped at the proof itself.
    expect(loaded.modules).toContain('test/support/restart-proof-cli.ts');
  });
});

describe('the browser suites', () => {
  const suites = BROWSER_SUITE_DIRECTORIES.flatMap((directory) =>
    readdirSync(join(repoRoot, directory), { recursive: true, encoding: 'utf8' })
      .filter((file) => file.endsWith('.spec.ts'))
      .map((file) => repositoryPath(join(directory, file))),
  ).sort();

  it('are found under each directory', () => {
    expect(suites).toContain(SQLITE_PROOF);
    expect(suites).toContain(POSTGRES_PROOF);
    expect(suites).toContain('packages/app/e2e/http-persistence.spec.ts');
    expect(suites).toContain('packages/app/ladle-e2e/stage.spec.ts');
  });

  it.each(suites)('%s loads no TypeScript server, aggregate package or ORM code', (suite) => {
    expect(forbiddenLoads(loadedFrom(suite), SUITE_FORBIDDEN_MODULES)).toEqual([]);
  });
});

describe('the development scripts', () => {
  it('load no TypeScript HTTP application, store or ORM code', () => {
    const loaded = loadedFrom(DEVELOPMENT_SCRIPTS_ENTRY);

    expect(
      forbiddenLoads(loaded, SUITE_FORBIDDEN_MODULES).filter(
        (module) => !DEVELOPMENT_SHARED_MODULES.includes(module),
      ),
    ).toEqual([]);
    expect(loaded.modules).toContain('packages/app/rust-host.ts');
  });
});
