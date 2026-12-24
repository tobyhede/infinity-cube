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

/** The TypeScript server, which holds the store, Export and ORM code, and the packages it shares. */
const FORBIDDEN_MODULES = ['src/', 'packages/aggregate/', 'packages/persistence/'];

/** The ORM's packages, and Node's own SQLite driver. */
const FORBIDDEN_PACKAGES = [/^@prisma-next\//u, /^node:sqlite$/u];

/** The names that load a module by a route the walk does not follow. */
const UNFOLLOWED_LOADERS = new Set(['require', 'createRequire', 'getBuiltinModule']);

/**
 * Every module specifier the source `text` of `file` loads at run time: a
 * static or dynamic import or re-export. A dynamic import whose argument is not
 * a string literal, or a template literal with no substitution, throws, so a
 * module the walk cannot name is never skipped. So does any use of a name in
 * {@link UNFOLLOWED_LOADERS}, however it is used: no module the proof loads
 * needs one, and banning the name leaves no alias to trace.
 */
const specifiersIn = (file: string, text: string): readonly string[] => {
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true);
  const specifiers: string[] = [];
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
      if (argument === undefined || !ts.isStringLiteralLike(argument)) {
        throw new Error(
          `${file} loads a module it does not name literally: ${node.getText(source)}`,
        );
      }
      specifiers.push(argument.text);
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
