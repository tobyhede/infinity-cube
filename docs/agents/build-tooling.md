# Build & Tooling

The TypeScript 7 compiler and its TypeScript 6 bridge, Vite config gotchas, Prettier scope, and the spike-harness rule. Read before touching a root `*.config.ts`, `packages/app/vite*.ts`, the TypeScript entries in `package.json`, or leaving a throwaway harness behind.

## TypeScript compiler

- **TypeScript 7 is the compiler and TypeScript 6 is a bridge (ADR 0061).** `@typescript/typescript7` owns the `tsc` binary, and `tsc` is the only type-checking truth here. The package name `typescript` deliberately resolves to `@typescript/typescript6`, which owns `tsc6` and the `createProgram` API `typescript-eslint` consumes. So `package.json`'s TypeScript entries look wrong and are not: a TypeScript 6 diagnostic is not a defect to fix, `tsc6` is a migration aid rather than a gate, and no TypeScript 6 typecheck is added. Keep the two names apart: pointing `typescript` at 7 breaks typed linting. `pnpm typecheck:toolchain` asserts the arrangement and runs first in `verify`, because a typecheck against the wrong compiler still passes. The ADR states when the bridge is removed: a stable release exposing the replacement compiler API, `typescript-eslint` and the other programmatic consumers supporting it, and `verify` green with `typescript` pointing at 7. The one known casualty is the `pnpm` patch on `@ladle/react` (`patches/`): its bundled `.tsx` carries a `//@ts-ignore` that TypeScript 7's relocated diagnostic no longer sits under.

## Toolchain pins

Follow [Set up mise shims](../../AGENTS.md#set-up-mise-shims) before running Node or pnpm locally.

- **`mise.toml` wins for Node and pnpm (ADR 0185).** It is the one place their versions are changed. Each other file that names them repeats it for a reader that cannot read `mise.toml`, and `test/unit/toolchain-pins.test.ts` fails when one disagrees:

  | File | Pins | Read by |
  | --- | --- | --- |
  | `mise.toml` `[tools]` | Node and pnpm, exactly | mise and its shims on a laptop or in an agent's shell; `jdx/mise-action` in CI and release jobs; `actions/setup-node` (`node-version-file: mise.toml`) in the `e2e` and `ladle-mount` container jobs |
  | `mise.lock` | each tool's download URL and checksum for linux-x64, linux-arm64, macos-x64 and macos-arm64 | `mise install --locked`, which `mise-action` runs because the lock exists |
  | `package.json` `packageManager` | `pnpm@<version>` | pnpm itself, `pnpm/action-setup` in the container jobs, Cloudflare Workers Builds |
  | `package.json` `engines.node` | `>=<version>` | `pnpm install`, which refuses an older Node when `engineStrict` is on |
  | `.node-version` | Node | Cloudflare Workers Builds, which cannot read `mise.toml`; `release/build.sh`, so a build needs no mise; `requirePinnedNode()` |
  | `rust-toolchain.toml` | Rust | rustup and cargo, wherever they run, under mise too; `mise.toml` pins no Rust (ADR 0179 holds this pin) |

- **A bump** changes `mise.toml` and the three files that repeat it in one change, then refreshes the lock with `mise lock --platform linux-x64,linux-arm64,macos-x64,macos-arm64`. CI installs with `--locked`, so a lock without the new version fails the install.
- **The mise version** CI installs is `MISE_VERSION` at the top of each workflow that runs `jdx/mise-action`.
- **The pnpm store cache uses an exact lockfile key.** The first run with a changed lockfile misses the cache. Restoring the previous store would save old packages along with the new ones under each new key. `test/unit/ci-mise-setup.test.ts` checks the workflow jobs' store caches.

## Platform APIs and formatting

- **Native `Uint8Array` codecs set the platform floor (ADR 0071).** `mise.toml` names the exact Node to install (`.node-version` repeats it, as [Toolchain pins](#toolchain-pins) describes), `engines.node` in `package.json` sets it as a minimum, and the browser floor is any current evergreen browser that implements `Uint8Array.fromBase64`, `toBase64`, `fromHex` and `toHex` natively, or, for the desktop application, its declared minimum system: macOS 15.2 and WebKitGTK 2.46.1, set in `packages/desktop/src-tauri/tauri.conf.json` (ADR 0157; [UI-110](../requirements/ui.md)). `test/unit/desktop-minimum-systems.test.ts` holds this rule, UI-110 and the configuration to the same two versions. Code uses those codecs directly, with no fallback, polyfill, string round-trip or Node `Buffer` in browser-safe code (`packages/core/src/compact-uuid.ts`, `packages/persistence/src/assets.ts`). `tsconfig.base.json` therefore checks against the `ES2025` library plus `ESNext.TypedArrays`, while `target` stays `ES2024`. `ESNext.TypedArrays` is a deliberate, narrow exception: do not widen `lib` to all of `ESNext`, and another newer platform API needs its own decision before code relies on it.
- **A Node older than `.node-version` fails, by name, instead of warning.** Two checks cover it, and neither installs the right Node; `mise install`, with mise's shims on `PATH`, does.
  - `engineStrict: true` in `pnpm-workspace.yaml` makes `pnpm install` refuse a Node that does not satisfy `engines.node` in `package.json`. It also rejects dependencies whose own engines do not match.
  - Do not rely on an earlier install to check the Node version at runner startup. See the [pnpm 12.25.1 Node version checks](../../.scratch/toolchain/issues/05-upgrade-pnpm-from-9.md#node-version-checks).
  - Every Vitest and Playwright config, including the drag benchmark, imports `scripts/check-pinned-node.ts` first. That module calls `requirePinnedNode()` before the other imports load. The check also runs when `pnpm exec` or `npx` starts a test runner. The [toolchain ticket](../../.scratch/toolchain/issues/03-make-a-wrong-node-fail.md#comments) records the commands and results from 30 November 2026.
  - The runner check and `release/build.sh` expect a stable Node pin. Both ignore outer whitespace, a leading `v`, and build metadata. Both refuse a pre-release with the same version numbers as the pin. The release script warns only when the version numbers are newer. The runner and release script tests cover their checks.
  - New runner configs must import the check first. `test/unit/require-pinned-node.test.ts` fails if a config does not. A bare `node` or `tsx` that starts no test runner is not checked.
- **Markdown is excluded from Prettier** (`.prettierignore`) — don't rely on `format` to touch `*.md`.

## Vite configuration and hosts

- **Use relative paths for project imports bundled into a Vite config.** Vite externalises bare specifiers, so a bare `@project/*` import hands Node the package’s TypeScript source and its extensionless imports. Relative imports let esbuild bundle that source. Keep the usual extensionless spelling.
- **Vite serves the browser application and never answers a server request.** The development scripts (`packages/app/development-host.ts`, [Storage ST-133](../requirements/storage.md#running)) and the browser suites run `rustHostViteConfig`, whose plugin (`packages/app/vite-rust-host-proxy.ts`) passes server requests to an `infinity-cube` process and loads no server code. The one server written in TypeScript is the Fetch application a mounted page runs in the browser ([ADR 0202](../adr/0202-infinity-cube-is-the-one-command-and-the-one-server.md)).
- **Changing the Vite config needs a dev server restart** — the scripts pass it to Vite inline, and neither HMR nor Vite's own restart picks it up. That server is the human's; say it needs restarting rather than restarting it.

## Resource plugin builds

- **A Resource plugin is aliased by pattern** in all three kinds of alias list, so a new `packages/plugin-*` package needs none edited. In tsconfig, one `"@project/plugin-*/domain": ["../plugin-*/src/domain.ts"]` entry, and its `view` counterpart only in a package that may reach views: a package without the view entry cannot resolve `@project/plugin-<name>/view`, so the narrowing holds per package. In `vitest.config.ts` and `packages/app/workspace-aliases.ts` the entry is one of the two regular expressions `packages/app/plugin-specifiers.ts` exports, with `$1` in its replacement, which is why both lists are arrays of `{ find, replacement }`: Vite takes either an object or an array, and only the array holds a pattern. `test/unit/plugin-aliases.test.ts` resolves every plugin through both lists, pins which tsconfigs carry each pattern, and fails a list that names a single plugin; that a package lacking the view entry is refused is the compiler's behaviour, which no test probes.
- **The drawn packages declare only their CSS as having side effects.** `ui`, `core`, `plugins`, `resource-api` and every `plugin-*` carry `"sideEffects": ["*.css"]` in their `package.json`, and a new `plugin-*` package carries it too. The desktop shell's own build (`packages/app/desktop-shell-build.config.ts`, ADR 0172) draws its Start page from `@project/ui`, whose plugin catalogue reaches every plugin; Rollup drops what the page does not use only from a package that declares this. Without it, a plugin's code, and its lazy chunks (Mermaid, KaTeX, CodeMirror), land in the shell's build. `test/unit/plugin-aliases.test.ts` fails a plugin package without the declaration, and `packages/app/test/desktop-shell-build.test.ts` holds the shell's build to one script and one stylesheet with no lazy chunk.

## Mutation campaigns and spike harnesses

- **`stryker.conf.mjs` is a kept tool, not a spike harness left behind.** The rule below is about throwaway harnesses; this one is a deliberate diagnostic with two `pnpm mutate:*` commands in `package.json` and its rationale in `.scratch/mutation-testing/engine.md`. Keep mutation scores out of CI and `verify`, with `thresholds.break` set to `null`. Pair each `--mutate` target with the `--testFiles` that exercise it. Whole-suite repository scans using `git ls-files` see an empty list in the mutation sandbox. `verify` does **not** typecheck it — the root program's `include` is `"*.config.ts"` and this is `.mjs`, so the `@stryker-mutator/api` annotation buys editor completion and nothing more. Its sandbox is a plain `fs.copyFile` copy of the repository, which is why `ignorePatterns` names `.claude/**` (tracked directory symlinks fail with `ENOTSUP` on macOS) and `.worktrees/**` (a worktree is a full checkout and would be copied whole). And that sandbox is a complete repo copy carrying its own `tsconfig.json`, so a leftover one makes `eslint` see several candidate TSConfig roots and report a parse error for every file in the repository — the same failure the `.worktrees/` entry in `eslint.config.js` exists to prevent. `cleanTempDir: 'always'` plus `.stryker-tmp/**` in both `eslint.config.js` and `.oxlintrc.json` is what stops a crashed campaign breaking the next `pnpm verify`.
- **Delete a spike harness when you write it up; ignoring it is not enough.** `packages/app/spike.html` sat gitignored, went stale against the `elkLayout` → `elkStrategy` rename, and broke `pnpm dev` — Vite's dependency scanner treats every root `.html` as an entry and does not read `.gitignore`, while tsc and eslint both skip `.scratch/`, so `pnpm verify` stayed green and only the dev server saw it.

## Rust toolchain

Rust is pinned in two places that name one release: the channel in `rust-toolchain.toml`, exact, which rustup, cargo and every CI job that builds Rust read; and `rust-version` under `[workspace.package]` in the root `Cargo.toml`, as `major.minor`, which every crate inherits. ADR 0179, proposed and so not yet binding, would set the rule: the pin is the latest stable release when it is set or bumped, read from Rust's stable channel manifest and never from the `rustc` a machine has installed, and it may lag stable by one minor release. `pnpm toolchain:rust:check` checks the two agree, and `test/unit/check-rust-toolchain.test.ts` runs that check in `verify`. `pnpm toolchain:rust:stale` fetches the manifest and fails at two or more minor releases behind; `.github/workflows/rust-toolchain.yml` runs it weekly and on demand, outside `CI passed`.

To bump:

1. Run `pnpm toolchain:rust:stale` and take the stable release it names.
2. Set the `rust-toolchain.toml` channel to it and `rust-version` to its `major.minor`, in one change.
3. Run `mise run rust:fmt` and `mise run rust:clippy`, the tasks CI's `rust` job runs, on the new release, and fix what they raise; do not allow a new lint or stay on the older release to avoid it.
4. Open the pull request with the bump alone. CI's Cargo caches are keyed on `rust-toolchain.toml`, so its first run starts cold and is slower than usual.

## Database contracts

`sqlx` is the only migrator ([ADR 0174](../adr/0174-sqlx-is-the-only-migrator-once-postgresql-moves-to-rust.md), Storage ST-125): a relational schema change is a new plain-SQL file in each of `migrations-sql/postgres/` and `migrations-sql/sqlite/`, applied by `infinity-cube migrate --store <postgres|sqlite>`; `migrations-sql/README.md` says what a file holds and how it is named. Document-format roll-forward does not remove relational migrations. Keep the PostgreSQL store under the same repository contract as SQLite and memory (`crates/host/tests/repository_contract/`). A new `SqlStore` member needs a concrete database operation that the shared repository cannot express through its existing surface.

## UI dependency changes

Before changing React Flow, read its full documentation at `https://reactflow.dev/llms-full.txt` and the specific mechanism's page; the combined document can omit pages. Update both consuming manifests together. Revalidate handle resolution, consecutive connections, warning #008 and the camera-Promise contract in [Rendering](../requirements/rendering.md#camera) in a real browser, and run the complete Playwright suite in CI. Re-read the pinned implementation of `setTransform`, `scaleTo`, `scaleBy`, `resolveFitView` and `getD3Transition` when upgrading. Keep the exact pin until that evidence passes.

Pin UI primitives and revalidate keyboard, focus, dismissal and accessibility when upgrading them. Preserve recorded extensions in existing registry components, including `Kbd`'s `keyName="modifier"`, and the component comments that name them. A new runtime is supported only after its adapter passes the shared contract tests.

## Styling and structural checks

Tailwind's scan roots include `app`, `ui/src` and `react-flow-adapter/src`; a new production root using utilities must be scanned. React Flow placement and portal layers live in `packages/app/src/styles.css`; product appearance belongs beside the component that draws it. Everything inside a Resource's rect is its plugin's, and the host keys no style on a kind: a Resource whose plugin declares a content Target is drawn dotted by `packages/ui/src/target-canvas.css`, which selects `[data-shows-target]`. App-owned colour tokens remain in `tailwind.css`. The app reaches Markdown editing through `@project/ui` and does not style CodeMirror's `.cm-*` classes.

Use the chrome and Resource's respective named scales for radius, border width, weight and shadow. Register a new class-generating chrome utility with `extendTailwindMerge` beside `cn()` in the same change, so it replaces the conflicting built-in utility. Keep shadows theme-derived, including the theme's definitions of Tailwind's named shadow steps. The structural scans enforce these conventions across production TypeScript and CSS; TSX style objects and CodeMirror themes are outside their CSS-declaration scan. Keep an exemption only while its reason and matching declaration remain, and use computed-style browser assertions for cases the source scan cannot see.

`handRolledStyles` in `packages/app/stories/design-system-inventory.ts` records every block of `styles.css` with its reason. Colocated stylesheets need no inventory entry, but the dead-rule check still covers them. Catalogue-support styles declare only `inv-*` classes and do not reconstruct production surfaces. The inventory is a ratchet, not a backlog: remove entries when the exception ends, and retain justified permanent exceptions.
