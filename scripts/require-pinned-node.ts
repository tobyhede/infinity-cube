/**
 * Refuses to run a test runner on a Node older than the repository pins.
 *
 * It guards the test runners that `engine-strict=true` in `.npmrc` does not
 * reach, such as a run through `pnpm exec` or `npx`; docs/agents/build-tooling.md
 * records which commands pnpm checked, measured with the pnpm and Node it names.
 * Every Vitest and Playwright config imports `scripts/check-pinned-node` first,
 * which calls `requirePinnedNode()` as it loads.
 * `test/unit/require-pinned-node.test.ts` fails a config that does not.
 *
 * `mise.toml` pins Node (ADR 0185); the check reads the copy in
 * `.node-version`, which `test/unit/toolchain-pins.test.ts` holds equal to
 * it, so a config needs no TOML parser. Like `engines.node` (`>=`), the check refuses
 * only an older Node, counting a pre-release of the pinned version as older: the
 * pinned one or a newer one passes, including a newer major.
 *
 * Imported by Vite and Playwright configs, so it imports only Node built-ins.
 */
import { readFileSync } from 'node:fs';

/** The file that names the pinned Node, at the repository root. */
export const NODE_VERSION_FILE = '.node-version';

// A nightly or release-candidate Node reports a pre-release suffix
// (`27.0.0-nightly…`, `26.13.1-rc.1`), and a build may report a `+…` suffix.
// The numbers are compared first; when they are equal, a pre-release ranks
// below its release, as semver and so `engines.node` rank it. A `+` build
// suffix is not a pre-release and does not change the order.
const VERSION = /^v?(\d+)(?:\.(\d+))?(?:\.(\d+))?(?:([-+])\S*)?$/;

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
  return running.preRelease && !pinned.preRelease;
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
