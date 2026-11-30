/**
 * Holds the Node and pnpm pins to `mise.toml` (ADR 0185).
 *
 * `mise.toml` is where a version is changed. Three files repeat it for tools
 * that cannot read `mise.toml`, and each must say the same:
 *
 * - `package.json` `packageManager`, `pnpm@<pnpm>`: pnpm and Cloudflare
 *   Workers Builds read it.
 * - `package.json` `engines.node`, `>=<node>`: pnpm's `engine-strict` reads it.
 * - `.node-version`, `<node>`: Cloudflare Workers Builds, `release/build.sh`
 *   and `requirePinnedNode()` read it.
 *
 * `test/unit/toolchain-pins.test.ts` runs the check over the repository.
 */
import { z } from 'zod';
import { readTableValue } from './check-rust-toolchain';

const MISE_FILE = 'mise.toml';
const EXACT = /^\d+\.\d+\.\d+$/;

/** As much of `package.json` as the check reads; anything else in it is ignored. */
const packageJsonSchema = z.object({
  packageManager: z.string().optional(),
  engines: z.object({ node: z.string().optional() }).optional(),
});

/** The exact version `mise.toml` pins `tool` to, or the problem that stops it being read. */
const readMisePin = (
  mise: string,
  tool: 'node' | 'pnpm',
): { readonly version: string } | { readonly problem: string } => {
  const value = readTableValue(mise, 'tools', tool);
  if (value !== null && EXACT.test(value)) return { version: value };
  const reads = value === null ? 'it names none' : `it reads ${JSON.stringify(value)}`;
  return {
    problem: `${MISE_FILE} must pin ${tool} to an exact version such as 26.8.1 under [tools], but ${reads}.`,
  };
};

const disagreement = (
  where: string,
  found: string | undefined,
  tool: string,
  version: string,
  wanted: string,
): string =>
  `${where} is ${found === undefined ? 'missing' : JSON.stringify(found)}, but ${MISE_FILE} pins ` +
  `${tool} ${version}: set it to ${JSON.stringify(wanted)}.`;

/**
 * Every way the files disagree with `mise.toml`, empty when they agree.
 *
 * `packageManager` may carry pnpm's `+sha512.…` hash after the version.
 */
export const judgeNodePins = (files: {
  readonly mise: string;
  readonly packageJson: string;
  readonly nodeVersion: string;
}): readonly string[] => {
  const problems: string[] = [];
  const declared = packageJsonSchema.parse(JSON.parse(files.packageJson));

  const pnpm = readMisePin(files.mise, 'pnpm');
  const node = readMisePin(files.mise, 'node');
  if ('problem' in node) problems.push(node.problem);
  if ('problem' in pnpm) problems.push(pnpm.problem);

  if ('version' in pnpm) {
    const wanted = `pnpm@${pnpm.version}`;
    const found = declared.packageManager;
    if (found !== wanted && !found?.startsWith(`${wanted}+`)) {
      problems.push(
        disagreement('package.json packageManager', found, 'pnpm', pnpm.version, wanted),
      );
    }
  }

  if ('version' in node) {
    const wantedEngine = `>=${node.version}`;
    const engine = declared.engines?.node;
    if (engine !== wantedEngine) {
      problems.push(
        disagreement('package.json engines.node', engine, 'node', node.version, wantedEngine),
      );
    }
    const pinned = files.nodeVersion.trim();
    if (pinned !== node.version) {
      problems.push(disagreement('.node-version', pinned, 'node', node.version, node.version));
    }
  }

  return problems;
};
