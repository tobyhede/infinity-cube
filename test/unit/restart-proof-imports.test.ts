import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';

/**
 * The SQLite restart proof seeds and checks its store through the Rust CLI
 * alone, so nothing it loads, however indirectly, reaches the TypeScript
 * store, repository, Export or ORM code. This walks the modules the proof
 * loads from its own source: a type-only import loads nothing, so it is not
 * followed.
 */

const repoRoot = fileURLToPath(new URL('../../', import.meta.url));

/** The proof, repo-root-relative. */
const SQLITE_PROOF = 'test/e2e/sqlite-persistence.spec.ts';

/** The repository's TypeScript store, repository, Export and ORM code. */
const FORBIDDEN_MODULES = [
  'src/persistence/',
  'src/sqlite/',
  'src/prisma/',
  'src/export/',
  'src/database/',
  'packages/aggregate/',
  'packages/persistence/',
];

/** The ORM's packages, and Node's own SQLite driver. */
const FORBIDDEN_PACKAGES = [/^@prisma-next\//u, /^node:sqlite$/u];

/** Whether `callee` is `createRequire`, which answers a `require` function. */
const isCreateRequire = (callee: ts.Expression): boolean =>
  ts.isIdentifier(callee) && callee.text === 'createRequire';

/**
 * Whether `node` is handed on as a value rather than called: bound to a name,
 * assigned, passed as an argument, returned, or put in an array or object.
 */
const isHandedOn = (node: ts.Expression): boolean => {
  const { parent } = node;
  return (
    (ts.isVariableDeclaration(parent) && parent.initializer === node) ||
    (ts.isBinaryExpression(parent) &&
      parent.operatorToken.kind === ts.SyntaxKind.EqualsToken &&
      parent.right === node) ||
    ((ts.isCallExpression(parent) || ts.isNewExpression(parent)) &&
      parent.arguments?.includes(node) === true) ||
    (ts.isPropertyAssignment(parent) && parent.initializer === node) ||
    ts.isShorthandPropertyAssignment(parent) ||
    ts.isReturnStatement(parent) ||
    ts.isArrayLiteralExpression(parent)
  );
};

/**
 * Every module specifier the source `text` of `file` loads at run time: a
 * static or dynamic import or re-export, or the argument to `require`, a
 * function `createRequire` answered, or `getBuiltinModule`. A load whose
 * argument is not a string literal, or a template literal with no
 * substitution, throws, so a module the walk cannot name is never skipped.
 * So does a load function handed on rather than called, such as an alias of
 * `require`, since the walk does not follow it to its calls.
 */
const specifiersIn = (file: string, text: string): readonly string[] => {
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true);
  const specifiers: string[] = [];
  // The bare names that load a module, those bound to a function
  // `createRequire` answered among them, and the calls of a bare name, kept
  // until every such binding is known.
  const requireNames = new Set(['require', 'getBuiltinModule']);
  const namedCalls: { readonly name: string; readonly call: ts.CallExpression }[] = [];
  const handedOnNames: ts.Identifier[] = [];
  const specifierOf = (call: ts.CallExpression): string => {
    const [argument] = call.arguments;
    if (argument !== undefined && ts.isStringLiteralLike(argument)) return argument.text;
    throw new Error(`${file} loads a module it does not name literally: ${call.getText(source)}`);
  };
  const handedOn = (node: ts.Node): Error =>
    new Error(
      `${file} hands a module-loading function on without calling it: ${node.parent.getText(source)}`,
    );
  const visit = (node: ts.Node): void => {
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
    } else if (
      ts.isVariableDeclaration(node) &&
      ts.isIdentifier(node.name) &&
      node.initializer !== undefined &&
      ts.isCallExpression(node.initializer) &&
      isCreateRequire(node.initializer.expression)
    ) {
      requireNames.add(node.name.text);
    } else if (ts.isIdentifier(node) && isHandedOn(node)) {
      handedOnNames.push(node);
    } else if (
      ts.isPropertyAccessExpression(node) &&
      node.name.text === 'getBuiltinModule' &&
      isHandedOn(node)
    ) {
      throw handedOn(node);
    } else if (ts.isCallExpression(node)) {
      const callee = node.expression;
      if (
        isCreateRequire(callee) &&
        isHandedOn(node) &&
        !(ts.isVariableDeclaration(node.parent) && ts.isIdentifier(node.parent.name))
      ) {
        throw handedOn(node);
      }
      if (
        callee.kind === ts.SyntaxKind.ImportKeyword ||
        (ts.isPropertyAccessExpression(callee) && callee.name.text === 'getBuiltinModule') ||
        (ts.isCallExpression(callee) && isCreateRequire(callee.expression))
      ) {
        specifiers.push(specifierOf(node));
      } else if (ts.isIdentifier(callee)) {
        namedCalls.push({ name: callee.text, call: node });
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  const handedOnLoad = handedOnNames.find((name) => requireNames.has(name.text));
  if (handedOnLoad !== undefined) throw handedOn(handedOnLoad);
  for (const { name, call } of namedCalls) {
    if (requireNames.has(name)) specifiers.push(specifierOf(call));
  }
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
  return join(packageDirectory, target);
};

/**
 * The repository file `specifier`, loaded from `file`, names, or `undefined`
 * for a package outside the repository. A relative specifier naming no file
 * throws.
 */
const repositorySource = (file: string, specifier: string): string | undefined => {
  if (!specifier.startsWith('.')) return projectPackageSource(specifier);
  const resolved = sourceFileAt(relative(repoRoot, join(repoRoot, dirname(file), specifier)));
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
    [
      'a built-in module loaded by `process.getBuiltinModule`',
      "const run = () => process.getBuiltinModule('node:sqlite');",
      ['node:sqlite'],
    ],
    [
      'a built-in module loaded by a bare `getBuiltinModule`',
      "const { getBuiltinModule } = process; getBuiltinModule('node:sqlite');",
      ['node:sqlite'],
    ],
    ['a module loaded by `require`', "const a = require('required');", ['required']],
    [
      'a module loaded through `createRequire`',
      "import { createRequire } from 'node:module';\nconst load = createRequire(import.meta.url);\nload('created');\ncreateRequire(import.meta.url)('inline');",
      ['node:module', 'created', 'inline'],
    ],
  ])('reads %s', (_name, text, specifiers) => {
    expect([...specifiersIn('module.ts', text)].sort()).toEqual([...specifiers].sort());
  });

  it.each([
    ['a dynamic import of a substituted template literal', 'await import(`../${name}`);'],
    ['a dynamic import of a variable', 'await import(path);'],
    ['a `require` of a variable', 'require(path);'],
    [
      'a function `createRequire` answered, called with a variable',
      'const load = createRequire(import.meta.url);\nload(path);',
    ],
    ['`getBuiltinModule` called with a variable', 'process.getBuiltinModule(name);'],
  ])('fails on %s, which it cannot follow', (_name, text) => {
    expect(() => specifiersIn('module.ts', text)).toThrow(
      /^module\.ts loads a module it does not name literally: /u,
    );
  });

  it.each([
    ['an alias of `require`', "const load = require;\nload('../../src/sqlite/db');"],
    ['an alias of `getBuiltinModule`', 'const load = process.getBuiltinModule;'],
    [
      'an alias of a function `createRequire` answered',
      'const load = createRequire(import.meta.url);\nconst again = load;',
    ],
    ['`require` passed as an argument', 'wrap(require);'],
    [
      'a function `createRequire` answered, passed as an argument',
      'wrap(createRequire(import.meta.url));',
    ],
  ])('fails on %s, which it does not follow', (_name, text) => {
    expect(() => specifiersIn('module.ts', text)).toThrow(
      /^module\.ts hands a module-loading function on without calling it: /u,
    );
  });

  it.each([
    ['a wildcard export it does not resolve', '@project/ui/components/button'],
    ['a package with no exports', '@project/app'],
    ['a subpath the package does not export', '@project/core/not-exported'],
  ])('fails on an `@project/` specifier naming %s', (_name, specifier) => {
    expect(() => repositorySource('test/e2e/module.ts', specifier)).toThrow(specifier);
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

describe('the SQLite restart proof', () => {
  it('loads no TypeScript store, repository, Export or ORM code', () => {
    const { modules, packages } = loadedFrom(SQLITE_PROOF);

    expect(
      [...modules].filter((module) =>
        FORBIDDEN_MODULES.some((prefix) => module.startsWith(prefix)),
      ),
    ).toEqual([]);
    expect(
      [...packages].filter((name) => FORBIDDEN_PACKAGES.some((pattern) => pattern.test(name))),
    ).toEqual([]);
    // The walk reaches the helpers the proof seeds and checks through, so an
    // empty answer above is not a walk that stopped at the proof itself.
    expect(modules).toContain('test/support/restart-proof-cli.ts');
  });
});
