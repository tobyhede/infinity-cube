/**
 * Refuses to run a test runner on a Node older than the repository pins.
 *
 * `engine-strict=true` in `.npmrc` stops `pnpm install`, `pnpm run` and
 * `pnpm test`, but not `pnpm exec`, `npx` or a bare `node`, so every Vitest and
 * Playwright config imports `scripts/check-pinned-node` first, which calls
 * `requirePinnedNode()` as it loads. `test/unit/require-pinned-node.test.ts`
 * fails a config that does not.
 *
 * `mise.toml` pins Node (ADR 0185); the check reads the copy in
 * `.node-version`, which `test/unit/toolchain-pins.test.ts` holds equal to
 * it, so a config needs no TOML parser. Like `engines.node` (`>=`), the check refuses
 * only an older Node: the pinned one or a newer one passes, including a newer
 * major.
 *
 * Imported by Vite and Playwright configs, so it imports only Node built-ins.
 */
import { readFileSync } from 'node:fs';

/** The file that names the pinned Node, at the repository root. */
export const NODE_VERSION_FILE = '.node-version';

// A nightly or release-candidate Node reports a suffix (`27.0.0-nightly…`);
// only the numbers are compared.
const VERSION = /^v?(\d+)(?:\.(\d+))?(?:\.(\d+))?(?:[-+]\S*)?$/;

const parse = (version: string): readonly [number, number, number] | null => {
  const match = VERSION.exec(version.trim());
  if (match === null) return null;
  return [Number(match[1]), Number(match[2] ?? 0), Number(match[3] ?? 0)];
};

const isOlder = (
  running: readonly [number, number, number],
  pinned: readonly [number, number, number],
): boolean => {
  for (let index = 0; index < 3; index += 1) {
    const have = running[index] ?? 0;
    const want = pinned[index] ?? 0;
    if (have !== want) return have < want;
  }
  return false;
};

/**
 * Why `running` cannot run this repository's tooling, or null when it can.
 *
 * Throws when `pinned` (the text of `.node-version`) is not a version, since a
 * pin that cannot be read would otherwise pass every Node.
 */
export const pinnedNodeFailure = (running: string, pinned: string): string | null => {
  const want = parse(pinned);
  if (want === null) {
    throw new Error(
      `${NODE_VERSION_FILE} must name a Node version such as 26.8.1, but it reads ${JSON.stringify(pinned.trim())}.`,
    );
  }
  const have = parse(running);
  if (have !== null && !isOlder(have, want)) return null;
  return (
    `This is Node ${running.trim()}, but this repository needs Node ${pinned.trim()} or newer ` +
    `(pinned in mise.toml, and read here from ${NODE_VERSION_FILE}). Run \`mise install\` with ` +
    `mise's shims on PATH, or otherwise switch to the pinned Node, and run the command again.`
  );
};

/**
 * Throws when the running Node is older than `.node-version` names.
 *
 * `running` defaults to this process's Node; a test passes another.
 */
export const requirePinnedNode = (running: string = process.versions.node): void => {
  const pinned = readFileSync(new URL(`../${NODE_VERSION_FILE}`, import.meta.url), 'utf8');
  const failure = pinnedNodeFailure(running, pinned);
  if (failure !== null) throw new Error(failure);
};
