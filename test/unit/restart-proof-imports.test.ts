import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';

/**
 * #794: the SQLite restart proof seeds and checks its store through the Rust
 * CLI alone, so nothing it loads, however indirectly, reaches the TypeScript
 * store, repository, Export or ORM code. This walks the modules the proof
 * loads from its own source, as `aggregate-package-browser-safe.test.ts` reads
 * a package's: a type-only import loads nothing, so it is not followed.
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

/** Every module specifier `file` loads at run time. */
const runtimeSpecifiers = (file: string): readonly string[] => {
  const source = ts.createSourceFile(
    file,
    readFileSync(join(repoRoot, file), 'utf8'),
    ts.ScriptTarget.Latest,
  );
  const specifiers: string[] = [];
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
      ts.isCallExpression(node) &&
      node.expression.kind === ts.SyntaxKind.ImportKeyword &&
      node.arguments[0] !== undefined &&
      ts.isStringLiteral(node.arguments[0])
    ) {
      specifiers.push(node.arguments[0].text);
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

/** The source a `@project/<name>[/<subpath>]` specifier names, through the package's `exports`. */
const workspaceSource = (specifier: string): string | undefined => {
  const match = /^@project\/([^/]+)(\/.*)?$/u.exec(specifier);
  if (match?.[1] === undefined) return undefined;
  const packageDirectory = `packages/${match[1]}`;
  const manifest = z
    .object({ exports: z.record(z.string()).optional() })
    .parse(JSON.parse(readFileSync(join(repoRoot, packageDirectory, 'package.json'), 'utf8')));
  const target = manifest.exports?.[`.${match[2] ?? ''}`];
  return target === undefined ? undefined : join(packageDirectory, target);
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
    for (const specifier of runtimeSpecifiers(file)) {
      const resolved = specifier.startsWith('.')
        ? sourceFileAt(relative(repoRoot, join(repoRoot, dirname(file), specifier)))
        : workspaceSource(specifier);
      if (resolved !== undefined) pending.push(resolved);
      else if (!specifier.startsWith('.')) packages.add(specifier);
      else throw new Error(`${file} imports ${specifier}, which names no source file`);
    }
  }
  return { modules, packages };
};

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
