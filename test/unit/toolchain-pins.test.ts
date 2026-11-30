import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { judgeNodePins } from '../../scripts/toolchain-pins';

/*
 * `mise.toml` pins Node and pnpm. Three other files repeat the pins for tools
 * that cannot read it: `package.json` `packageManager` (pnpm, Cloudflare
 * Workers Builds), `engines.node` (pnpm's `engine-strict`) and `.node-version`
 * (Cloudflare Workers Builds, `release/build.sh` and `requirePinnedNode`).
 */

const read = (path: string) => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8');

const miseFile = (node: string, pnpm: string) =>
  [
    '[tools]',
    `node = "${node}"`,
    `pnpm = "${pnpm}"`,
    '',
    '[tasks."rust:fmt"]',
    'run = "cargo fmt --all --check"',
    '',
  ].join('\n');

const packageFile = (packageManager: string, engine: string) =>
  JSON.stringify({ name: 'x', packageManager, engines: { node: engine } }, null, 2);

const agreeing = {
  mise: miseFile('26.8.1', '9.15.0'),
  packageJson: packageFile('pnpm@9.15.0', '>=26.8.1'),
  nodeVersion: '26.8.1\n',
};

describe('the Node and pnpm pins', () => {
  it('agree in the repository', () => {
    expect(
      judgeNodePins({
        mise: read('mise.toml'),
        packageJson: read('package.json'),
        nodeVersion: read('.node-version'),
      }),
    ).toEqual([]);
  });

  it('agree when every file repeats mise.toml', () => {
    expect(judgeNodePins(agreeing)).toEqual([]);
  });

  it('accept a packageManager that carries its hash', () => {
    const packageJson = packageFile('pnpm@9.15.0+sha512.abc123', '>=26.8.1');
    expect(judgeNodePins({ ...agreeing, packageJson })).toEqual([]);
  });

  it('disagree when packageManager names another pnpm', () => {
    const packageJson = packageFile('pnpm@9.14.0', '>=26.8.1');
    expect(judgeNodePins({ ...agreeing, packageJson })).toEqual([
      'package.json packageManager is "pnpm@9.14.0", but mise.toml pins pnpm 9.15.0: set it to "pnpm@9.15.0".',
    ]);
  });

  it('disagree when engines.node names another Node', () => {
    const packageJson = packageFile('pnpm@9.15.0', '>=24.0.0');
    expect(judgeNodePins({ ...agreeing, packageJson })).toEqual([
      'package.json engines.node is ">=24.0.0", but mise.toml pins node 26.8.1: set it to ">=26.8.1".',
    ]);
  });

  it('disagree when .node-version names another Node', () => {
    expect(judgeNodePins({ ...agreeing, nodeVersion: '24.15.0\n' })).toEqual([
      '.node-version is "24.15.0", but mise.toml pins node 26.8.1: set it to "26.8.1".',
    ]);
  });

  it('report every disagreement at once', () => {
    const packageJson = packageFile('pnpm@10.0.0', '>=26');
    expect(judgeNodePins({ ...agreeing, packageJson, nodeVersion: 'lts/*' })).toHaveLength(3);
  });

  it('fail when mise.toml pins no exact Node or pnpm', () => {
    expect(judgeNodePins({ ...agreeing, mise: miseFile('26', 'latest') })).toEqual([
      'mise.toml must pin node to an exact version such as 26.8.1 under [tools], but it reads "26".',
      'mise.toml must pin pnpm to an exact version such as 26.8.1 under [tools], but it reads "latest".',
    ]);
    expect(judgeNodePins({ ...agreeing, mise: '[tasks.x]\nrun = "true"\n' })).toEqual([
      'mise.toml must pin node to an exact version such as 26.8.1 under [tools], but it names none.',
      'mise.toml must pin pnpm to an exact version such as 26.8.1 under [tools], but it names none.',
    ]);
  });

  it('read only the [tools] table', () => {
    const mise = `[tasks.node]\nnode = "1.0.0"\n\n${miseFile('26.8.1', '9.15.0')}`;
    expect(judgeNodePins({ ...agreeing, mise })).toEqual([]);
  });

  it('fail when package.json leaves out packageManager or engines.node', () => {
    expect(judgeNodePins({ ...agreeing, packageJson: '{"name":"x"}' })).toEqual([
      'package.json packageManager is missing, but mise.toml pins pnpm 9.15.0: set it to "pnpm@9.15.0".',
      'package.json engines.node is missing, but mise.toml pins node 26.8.1: set it to ">=26.8.1".',
    ]);
  });
});
