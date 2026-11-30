import { globSync, readFileSync } from 'node:fs';
import { basename, dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  NODE_VERSION_FILE,
  pinnedNodeFailure,
  requirePinnedNode,
} from '../../scripts/require-pinned-node';

/*
 * A Node older than the version `.node-version` names fails before any test
 * runs, and the same or a newer one passes. `engines.node` is a minimum (`>=`),
 * so a newer major passes too.
 */
describe('pinnedNodeFailure', () => {
  it.each([
    ['an older patch', '26.8.0', '26.8.1'],
    ['an older minor', '26.7.9', '26.8.1'],
    ['an older major', '24.15.0', '26.8.1'],
    ['an older major with a higher minor and patch', '25.99.99', '26.0.0'],
    ['an older minor with a higher patch', '26.7.30', '26.8.1'],
  ])('refuses %s', (_case, running, pinned) => {
    expect(pinnedNodeFailure(running, pinned)).not.toBeNull();
  });

  it.each([
    ['the pinned version', '26.8.1', '26.8.1'],
    ['a newer patch', '26.8.2', '26.8.1'],
    ['a newer minor', '26.9.0', '26.8.1'],
    ['a newer minor with a lower patch', '26.9.0', '26.8.5'],
    ['a newer major', '27.0.0', '26.8.1'],
    ['a newer major with a lower minor and patch', '27.0.0', '26.99.99'],
  ])('accepts %s', (_case, running, pinned) => {
    expect(pinnedNodeFailure(running, pinned)).toBeNull();
  });

  it('compares numerically, not as text', () => {
    expect(pinnedNodeFailure('26.10.0', '26.9.0')).toBeNull();
    expect(pinnedNodeFailure('9.0.0', '26.8.1')).not.toBeNull();
  });

  it('reads a pin written with a leading v and a trailing newline', () => {
    expect(pinnedNodeFailure('26.8.0', 'v26.8.1\n')).not.toBeNull();
    expect(pinnedNodeFailure('26.8.1', 'v26.8.1\n')).toBeNull();
  });

  it('reads a running Node with a pre-release or build suffix by its numbers', () => {
    expect(pinnedNodeFailure('27.0.0-nightly20261130abcdef', '26.8.1')).toBeNull();
    expect(pinnedNodeFailure('26.8.0-rc.1', '26.8.1')).not.toBeNull();
  });

  it('names the running Node, the pinned Node, the file it read and how to install the pin', () => {
    const message = pinnedNodeFailure('24.15.0', '26.8.1\n');

    expect(message).toContain('24.15.0');
    expect(message).toContain('26.8.1');
    expect(message).toContain('.node-version');
    // ADR 0185: mise.toml is where the pin is changed, and `mise install` installs it.
    expect(message).toContain('mise.toml');
    expect(message).toContain('mise install');
  });

  it('refuses a pin it cannot read as a version, naming the file', () => {
    expect(() => pinnedNodeFailure('26.8.1', 'lts/*')).toThrow(/\.node-version.*lts\/\*/);
    expect(() => pinnedNodeFailure('26.8.1', '')).toThrow(/\.node-version/);
  });
});

describe('requirePinnedNode', () => {
  // Read here, independently, rather than imported: the check must read this file.
  const pinned = readFileSync(
    new URL(`../../${NODE_VERSION_FILE}`, import.meta.url),
    'utf8',
  ).trim();

  it('throws for a Node older than the repository pin, naming both versions and the file', () => {
    expect(() => requirePinnedNode('1.0.0')).toThrow('Node 1.0.0');
    expect(() => requirePinnedNode('1.0.0')).toThrow(`Node ${pinned} or newer`);
    expect(() => requirePinnedNode('1.0.0')).toThrow('.node-version');
  });

  it('passes for the pinned Node itself', () => {
    expect(() => requirePinnedNode(pinned)).not.toThrow();
  });
});

describe('scripts/check-pinned-node', () => {
  it('runs the check as it loads', () => {
    const source = readFileSync(
      new URL('../../scripts/check-pinned-node.ts', import.meta.url),
      'utf8',
    );

    expect(source).toContain(`import { requirePinnedNode } from './require-pinned-node';`);
    expect(source).toMatch(/^requirePinnedNode\(\);$/m);
  });
});

/*
 * `engine-strict` does not reach `pnpm exec` or `npx`, so the configs are the
 * one place every Vitest and Playwright run passes through. Each config's first
 * import is `scripts/check-pinned-node`, which runs the check as it loads, so a
 * wrong Node fails before any other module the config imports is evaluated. A
 * config added without that import, or with it after another, fails here.
 */
describe('every Vitest and Playwright config', () => {
  const root = fileURLToPath(new URL('../..', import.meta.url));
  const skipped = new Set([
    'node_modules',
    '.git',
    '.claude',
    '.scratch',
    '.worktrees',
    '.stryker-tmp',
    'target',
    'dist',
  ]);
  const configs = globSync('**/{vitest,playwright}*.config.{ts,mts,cts,js,mjs,cjs}', {
    cwd: root,
    exclude: (path) => skipped.has(basename(path)),
  }).sort();

  it('are all found', () => {
    // A literal floor, so a glob that silently matched nothing cannot pass the check below.
    expect(configs).toEqual(
      expect.arrayContaining([
        'playwright.config.ts',
        'playwright.ladle.config.ts',
        'playwright.mount.config.ts',
        'playwright.postgres.config.ts',
        'playwright.sqlite.config.ts',
        'scripts/space-resource-drag-benchmark/playwright.config.ts',
        'vitest.config.ts',
        'vitest.integration.config.ts',
        'vitest.sqlite.config.ts',
      ]),
    );
  });

  it.each(configs)('%s requires the pinned Node before importing anything else', (config) => {
    const source = readFileSync(join(root, config), 'utf8');
    const specifier = relative(
      dirname(join(root, config)),
      join(root, 'scripts/check-pinned-node'),
    );
    const expected = specifier.startsWith('.') ? specifier : `./${specifier}`;
    const firstImport = /^import\b.*$/m.exec(source)?.[0];

    expect(firstImport).toBe(`import '${expected}';`);
  });
});
