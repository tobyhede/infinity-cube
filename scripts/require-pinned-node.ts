/**
 * Refuses to run a test runner on a Node older than the repository pins.
 *
 * It guards the test runners that `engine-strict=true` in `.npmrc` does not
 * reach, such as a run through `pnpm exec` or `npx`. See the measurement linked
 * from docs/agents/build-tooling.md.
 * Every Vitest and Playwright config imports `scripts/check-pinned-node` first,
 * which calls `requirePinnedNode()` as it loads.
 * `test/unit/require-pinned-node.test.ts` fails a config that does not.
 *
 * `mise.toml` pins Node (ADR 0185); the check reads the copy in
 * `.node-version`, which `test/unit/toolchain-pins.test.ts` holds equal to
 * it, so a config needs no TOML parser. The pin must be a release. The check
 * accepts newer version numbers, including a newer major, but refuses a
 * pre-release with the same version numbers as the pin.
 *
 * Imported by Vite and Playwright configs, so it imports only Node built-ins.
 */
import { readFileSync } from 'node:fs';

/** The file that names the pinned Node, at the repository root. */
export const NODE_VERSION_FILE = '.node-version';

// Keep each component to nine digits for exact integer comparisons.
// A `+build` suffix does not affect version order.
const VERSION = /^v?(\d{1,9})(?:\.(\d{1,9}))?(?:\.(\d{1,9}))?(?:([-+])\S*)?$/;

interface Version {
  readonly numbers: readonly [number, number, number];
  readonly preRelease: boolean;
}

const parse = (version: string): Version | null => {
  const match = VERSION.exec(version.trim());
  if (match === null) return null;
  return {
    numbers: [Number(match[1]), Number(match[2] ?? 0), Number(match[3] ?? 0)],
    preRelease: match[4] === '-',
  };
};

const isOlder = (running: Version, pinned: Version): boolean => {
  for (let index = 0; index < 3; index += 1) {
    const have = running.numbers[index] ?? 0;
    const want = pinned.numbers[index] ?? 0;
    if (have !== want) return have < want;
  }
  return running.preRelease;
};

/**
 * Why `running` cannot run this repository's tooling, or null when it can.
 *
 * Throws when `pinned` (the text of `.node-version`) is not a stable version.
 */
export const pinnedNodeFailure = (running: string, pinned: string): string | null => {
  const want = parse(pinned);
  if (want === null || want.preRelease) {
    throw new Error(
      `${NODE_VERSION_FILE} must name a stable Node version such as 26.8.1, but it reads ${JSON.stringify(pinned.trim())}.`,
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
