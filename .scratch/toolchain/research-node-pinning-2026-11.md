# Node version pinning: web research, November 2026

> **Corrections, 2026-11-29 ([issue 02](issues/02-check-adopt-mise-against-the-node-pinning-research.md), AI-generated).** Checked against `origin/main` at `f681841c` and the primary sources cited in [toolchain/01's comment](issues/01-adopt-mise.md). These claims below are wrong:
>
> 1. **`AGENTS.md` has no line "Install: `pnpm install` (Node >= 26.8.1, pnpm 9)".** It points to the README for setup (section 3e).
> 2. **The `ci.yml` comment near line 464 does not name a `.node-version` check that exists.** No workflow step compares Node versions. The comment, and the header of `test/unit/ci-container-image-pin.test.ts`, describe the guard step "The image's Node must satisfy .node-version", which commit `2bbbc0ba` (2026-08-27, ADR 0071) replaced with `actions/setup-node`. The test asserts that the step's text is gone (sections 3b and 4).
> 3. **The Playwright container jobs do not get Node from the container image.** Since `2bbbc0ba`, `actions/setup-node` installs the pinned Node from `.node-version` over the image's Node 24 in `e2e` and `ladle-mount`, as ADR 0071 decides. There is no "existing major-version check" (section 4).
> 4. **On the pinned pnpm 9.15.0, a plain `pnpm test` or `pnpm run` does check `engines`.** It reads the root `package.json` through `readProjectManifestOnly`, which warns on a mismatch and throws when `engine-strict` is on (pnpm v9.15.0: `cli/cli-utils/src/packageIsInstallable.ts`, `exec/plugin-commands-script-runners/src/run.ts:199`). So the "unconfirmed" pnpm 9.15 `engine-strict` question is answered: the root project fails (section 3c).
>
> Refinement, not an error: pnpm 11 needs Node `>=22.13`, not just 22 (pnpm 11.0.0's `engines` in the npm registry).

Written on 2026-11-29 by a multi-agent web-research run. **It was written without reading the codebase.** It does not know about [toolchain/01](issues/01-adopt-mise.md), so it compares the options from scratch instead of checking the maintainer's choice of mise. Its brief also wrongly said the repository pins Node in `.nvmrc`; the pin is `.node-version`, which the final writer noticed. Read it as evidence about the tools, not as a recommendation for this repository. [Issue 02](issues/02-check-adopt-mise-against-the-node-pinning-research.md) checks toolchain/01 against it.

---

# Giving this repo a consistent Node version (November 2026)

One correction to the brief: this repository has no `.nvmrc`. It pins Node in **`.node-version`**, which contains `26.8.1`. `package.json` has `"packageManager": "pnpm@9.15.0"` and `"engines": {"node": ">=26.8.1"}`. nvm reads only `.nvmrc`, so `nvm use` has never picked up this repo's pin. That is part of why the agent's shell stayed on Node 24.

## 1. Short answer

**Recommended: let pnpm supply Node.**

1. Move the pnpm pin from 9.15.0 to **pnpm 12.23.0**. That is npm's `latest` tag; 12.24.0 is published, but only under `next-12`.
2. In `package.json`, declare `devEngines.runtime` with `onFail: "download"`.
3. On `pnpm install`, pnpm resolves that Node version, records it and its checksum in `pnpm-lock.yaml`, and installs it for the project.
4. `pnpm run …` scripts, and `pnpm test`, `pnpm verify` and the rest, then run on that Node. This holds even when nvm's Node 24 started pnpm.

This is the closest thing Node has to `rust-toolchain.toml` plus rustup. It needs no shell hook, so it works in a non-interactive agent shell. CI can read the same field.

- **Conservative version:** pnpm **11.29.0** gives the same mechanism. You lose pnpm 12's project-aware global `node` shim.
- **Fallback if you cannot upgrade pnpm yet:** add `use-node-version=26.8.1` to `.npmrc`. pnpm 9 supports this setting. It downloads that exact Node and uses it for `pnpm run` and `pnpm node`. It does not cover a bare `node`, and pnpm 11 removed it, so treat it as temporary.
- **Fallback if you want a bare `node` pinned without pnpm:** use **mise**, with a committed `mise.toml` and mise's shims directory on PATH in `~/.zshenv`.

## 2. Current practice in November 2026

There is no single file that every tool reads. Two patterns are common:

- **`.nvmrc` plus `packageManager`.** This is the most common exact pin in large repos: vscode, react, angular, astro, storybook, electron, react-router. *That survey was not re-checked.*
- **`devEngines.runtime`.** This is the standards-track field. pnpm/pnpm itself uses it: Node 26.13.1, `onFail: download`, with the repo pinned to `pnpm@12.24.0`.

Corepack no longer ships with Node from 25.0.0, so it is not a way to pin pnpm on Node 26. pnpm's own `packageManager` and `devEngines.packageManager` handling replaces it.

| Option | Status, Nov 2026 | Works with no shell hook (agent shells)? | Notes |
| --- | --- | --- | --- |
| **pnpm `devEngines.runtime`** | Added in pnpm 10.14.0 (2025-07-31). Strict `error`/`warn` checks since 11.4.0. Global `node` shims since 12.0.0. | Yes, for anything run through pnpm. With pnpm 12 global shims, also for a bare `node`. | Still young: many runtime fixes shipped through 11.x and 12.x up to Nov 2026, so pin a recent patch. |
| pnpm `use-node-version` | pnpm 9 and 10 only. Removed in 11.0.0. | Yes, for `pnpm run` and `pnpm node` | Exact version only. |
| npm `devEngines` | Checks only; never downloads (npm 10.9.0 to 12.2.x) | Not applicable | `onFail` values: `warn`, `error`, `ignore`. |
| **mise** | Very active (v2026.11.14, 2026-11-24) | Yes, through shims, which install a missing version by default | Reads `mise.toml` and `.tool-versions` by default. Reads `.nvmrc`, `.node-version` and `devEngines` only if you opt in (default off since 2025-10). Never reads `engines.node`. |
| proto | Active (v0.64.1) | Yes, through shims | Auto-install is off by default. *Not re-checked.* |
| Volta | **Unmaintained.** Its maintainers recommend mise (issue #2080, 2025-11-14). | Yes | Do not adopt. |
| nvm | Active (v0.41.0, 2026-11-04) | **No.** The auto-switch hooks are user-contributed and unsupported, and they do not run in non-interactive shells. | Reads `.nvmrc` only. |
| fnm | Slow (v1.39.0, 2026-03-06) | **No.** It needs `eval "$(fnm env)"` and hooks, and has no shims. | Reads `.node-version`, `.nvmrc` and `engines.node` (on by default since 1.38.0). |
| asdf, n | Maintained | asdf: shims but no auto-install. n: never switches by itself. | *Not re-checked.* |
| Dev container / Nix / Docker | Available | Only for shells that run inside them | The devcontainer Node feature defaults to `lts` and does not read `.nvmrc`. |

**Node release lines on 2026-11-29:**

- Node 26 is Active LTS (since 2026-10-28; end of life 2029-04-30). The newest release is v26.13.1 (2026-11-10).
- Node 24 has been Maintenance LTS since 2026-10-20.
- There is no Current line. Node 27 is in alpha and becomes Current on 2027-04-22.
- Node now makes one major release a year, and every line becomes LTS.

**26.8.1 (2026-08-26) came out while Node 26 was still Current.** The first LTS release of the line was 26.13.0.

## 3. Concrete changes for this repo

### 3a. `package.json`

```jsonc
{
  "packageManager": "pnpm@12.23.0",
  "engines": { "node": ">=26.8.1" },
  "devEngines": {
    "runtime": {
      "name": "node",
      "version": "26.8.1",   // exact; consider 26.13.1 (first LTS releases are 26.13.x)
      "onFail": "download"
    }
  }
}
```

- **Use an exact version, not a range.** pnpm records the exact version in the lockfile either way. But `actions/setup-node` reads this field too, and given a range it would pick the newest 26.x, so CI could drift from the lockfile.
- **Bump the pin itself.** While `packageManager` says pnpm 9, a newer global pnpm switches back down to 9. That switching is on by default from pnpm 10. Bumping the pin is what turns the feature on.
- **Regenerate `pnpm-lock.yaml`.** Read the 10.0, 11.0 and 12.0 breaking changes before you do. pnpm 11 removed `useNodeVersion` and `executionEnv.nodeVersion`, and replaced `managePackageManagerVersions`, `packageManagerStrict` and `packageManagerStrictVersion` with `pmOnFail`. pnpm 11 needs Node 22+ to run; pnpm 12 from npm supports Node 18–26 and also ships as a standalone binary that needs no Node.
- **Your existing `.npmrc` settings** (`auto-install-peers`, `strict-peer-dependencies`) were not checked against pnpm 12. Confirm them during the upgrade.

### 3b. `.node-version`: keep one source of truth

From pnpm 12.7.0, the global shim reads `.node-version` and `.nvmrc`. Within one directory, `package.json` wins over `.node-version`, which wins over `.nvmrc`.

- **Preferred:** delete `.node-version` and point every consumer at `package.json`.
- **If you keep it:** add a unit test that holds it equal to `devEngines.runtime.version`, in the same way the repo already guards other pins.

One existing consumer to move: the Playwright-container job's ".node-version check" comment in `.github/workflows/ci.yml`, around line 464.

### 3c. Fail fast instead of warn: `.npmrc`

```ini
engine-strict=true
```

What this setting does and does not do:

- **It only detects a wrong Node; it does not supply the right one.** `devEngines.runtime` is what supplies it.
- **When it is checked:** pnpm checks `engines` on install, add, remove and update. From 12.19.0 it also checks before `pnpm run -r` and `pnpm exec -r`. **A plain `pnpm test` never checks `engines`.**
- **pnpm 12 versions:** up to 12.18, a project's own incompatible `engines.node` did not fail, or even warn, on a plain install. 12.0–12.5 ignored it even with `engineStrict` on. Fixed in 12.19.0 (issue #17751).
- **Which Node is checked:** from 12.19.0, 12.22.0 and 11.28.13, pnpm checks `engines.node` against the **pinned** runtime rather than the system Node. A stale nvm Node 24 no longer causes a false "Unsupported engine".
- **On pnpm 9.15**, whether `engine-strict=true` makes the root project fail is **unconfirmed**. It probably does, but it was not tested.

Belt and braces (my inference, not a published recommendation): a check at install time does not protect a test run on an existing `node_modules`. You can add a tiny guard in a Vitest and Playwright `globalSetup` that compares `process.versions.node` with `devEngines.runtime.version` and throws. This catches a stray `npx vitest` or bare `node` run on nvm's Node 24.

### 3d. CI (`.github/workflows/ci.yml`, `release.yml`, `rust-toolchain.yml`, `persistence-cost.yml`)

Smallest change: keep the current pinned actions and change only the version file.

```yaml
- uses: pnpm/action-setup@<sha> # v6.1.1 — reads packageManager; installs no Node
- uses: actions/setup-node@<sha> # v7.x
  with:
    node-version-file: package.json   # reads devEngines.runtime (node) before engines.node
    cache: pnpm
- run: pnpm install --frozen-lockfile  # also fetches the locked runtime
```

- **How setup-node reads it:** `node-version-file: package.json` has read `devEngines.runtime` since setup-node v6.3.0. For `package.json` the order is `volta.node`, then `devEngines.runtime`, then `engines.node`.
- **Avoiding the double download:** pnpm will also download the locked runtime. To skip that, use `pnpm install --frozen-lockfile --no-runtime` (from 11.1.0). The simpler choice is to let it run, so that CI uses the same path as laptops.
- **Alternative action:** `pnpm/setup` v3 (v3.2.0, 2026-11-12) installs pnpm 11+ *and* the `devEngines.runtime` Node in one step. pnpm/pnpm's own CI uses it. Caveat: it cannot install pnpm 11 on **Intel macOS**, which matters for `release.yml`'s macOS x86_64 build.
- **Comment to update:** the `ci.yml` comment saying "`pnpm/setup` requires pnpm v11 … this repo pins pnpm 9.15.0" becomes out of date.
- **Interop hazard:** a `devEngines.packageManager` that names a non-npm manager can break setup-node's `npm config get cache` step (setup-node#1553; fix PR #1663 still open). The plan above sets only `devEngines.runtime` and keeps `packageManager`, so it avoids this.

### 3e. How each kind of shell gets the right Node

**A human using nvm (interactive zsh):**

- Install pnpm 10 or newer globally, ideally the standalone pnpm 12. It switches to the pinned 12.23.0 automatically.
- Then `pnpm install` and `pnpm <script>` use the pinned Node. nvm is no longer involved.
- Optional, to make a bare `node` follow the pin too (pnpm 12 global shims):
  1. Run `pnpm runtime set node <version> -g`, or `pnpm add -g node`, to install Node globally through pnpm.
  2. Run `pnpm setup`, which puts `$PNPM_HOME/bin` on PATH.
  3. Make sure `$PNPM_HOME/bin` comes **before** nvm's entries on PATH.
- Under the default `auto` policy, a stable Node release is checked against the Node release team's signatures and switches with no prompt. Set `PNPM_SHIM_BYPASS=1` to bypass the shim.

**An AI agent in a non-interactive zsh:**

- **Anything run as `pnpm …` gets the pinned Node with no setup.** The fix comes from pnpm, not from shell startup files.
- From reading pnpm's cmd-shim source, the `node_modules/.bin` wrappers prefer `$basedir/node`, which is the pinned Node pnpm links there. So `pnpm exec vitest` and similar commands should also get it. *This was not tested end to end.* When pnpm passes `nodeExecPath`, the shim instead embeds that Node's absolute path, and whether pnpm 12 passes it is unconfirmed.
- **A bare `node` or `npx`** in the agent shell is still nvm's Node 24, unless one of the following applies:
  - **pnpm 12 global shims, with `$PNPM_HOME/bin` set early in `~/.zshenv`.** zsh reads `~/.zshenv` for non-interactive shells too. Whether it lands ahead of nvm on your PATH is **unconfirmed**. Check with `zsh -c 'command -v node; node -v'` from the repo.
  - **A Claude Code `SessionStart` hook that writes `export PATH=…` to `$CLAUDE_ENV_FILE`.** Claude Code runs that file before every Bash command. The hooks docs' own example sources nvm and runs `nvm use`. Community reports describe bugs with resumed sessions (`--continue` / `--resume`).
  - **Codex and Cursor:** community write-ups, not vendor docs, report that they run non-interactive shells, and that shims on PATH in `~/.zshenv` work where `.zshrc` hooks do not. I found no official Codex docs on how its shell is built.
- **Update `AGENTS.md`/`CLAUDE.md`.** "Install: `pnpm install` (Node >= 26.8.1, pnpm 9)" should say pnpm supplies Node, and that agents should run Node tools through `pnpm`/`pnpm exec`, not bare `node`/`npx`.

**Fallback with mise (bare `node` everywhere, no pnpm upgrade needed):**

```toml
# mise.toml
[tools]
node = "26.8.1"
```

- **Shims:** put `~/.local/share/mise/shims` on PATH in `~/.zshenv`. Shims resolve the version on each call and install a missing version by default (`not_found_auto_install = true`).
- **Trust:** a `mise.toml` with only plain `[tools]` entries needs no trust prompt.
- **CI:** use `jdx/mise-action@v5` (runs `mise install --locked` when a `mise.lock` exists), or setup-node with `node-version-file: mise.toml` (v7.1.0+).
- **Cost:** a second tool for every contributor to install.

## 4. Trade-offs and open questions

- **Jumping pnpm 9 → 12 is large.** pnpm 12 is a Rust rewrite (12.0.0, 2026-08-26), and its runtime handling had many fixes through November 2026: Windows script breakage, an OOM or hang on install, lockfile churn on add and dedupe, and the runtime not being reinstalled after a `runtimeOnFail` change. pnpm 11.29.0 is the more conservative target. *The individual fixes were not re-checked.* Either way, pnpm 9 is out of support: its last release was 9.15.9 (2025-03-10), and it is gone from pnpm's compatibility table. Its docs survive only in pnpm.io's archived docs.
- **Which Node to pin.** 26.8.1 is a release from the Current phase of a line that is now LTS. Bumping to 26.13.1 is low-risk and moves you onto LTS releases. It is a separate change.
- **The Playwright container jobs** get Node from the container image. With `devEngines.runtime`, `pnpm install` inside the container would fetch the pinned Node, which may make the existing major-version check redundant or change behaviour. **Not tested.**
- **npm interaction:** an open npm bug (npm/cli#10301) makes npm check `devEngines` before *every* command, including `npx`. That report concerns `devEngines.packageManager`. Whether a `runtime` mismatch breaks `npx` the same way under nvm's Node 24 is **unconfirmed**.
- **Bonus, tangential:** pnpm 12.11.0+ can also install the Rust toolchain that a toolchain file names, controlled by `runtimeOnFail`. That overlaps with rustup and `rust-toolchain.toml`. I would not adopt it here without a reason.
- **Unconfirmed:**
  - PATH precedence of `$PNPM_HOME/bin` against nvm in your non-interactive zsh.
  - The exact pnpm release where the root runtime pin first counted for `engines` checks.
  - Whether `pnpm exec` uses the pinned Node end to end.
  - pnpm 9.15's `engine-strict` behaviour for the root project.
  - How Codex builds its shell.

## 5. Sources

**pnpm**
- https://github.com/pnpm/pnpm/releases/tag/v10.14.0
- https://pnpm.io/blog/releases/10.14
- https://github.com/pnpm/pnpm/releases/tag/v9.7.0
- https://github.com/pnpm/pnpm/releases/tag/v9.15.9
- https://github.com/pnpm/pnpm/releases/tag/v11.0.0
- https://pnpm.io/blog/releases/11.0
- https://github.com/pnpm/pnpm/releases/tag/v11.1.0
- https://github.com/pnpm/pnpm/releases/tag/v11.4.0
- https://pnpm.io/blog/releases/11.4
- https://github.com/pnpm/pnpm/releases/tag/v11.28.13
- https://github.com/pnpm/pnpm/releases/tag/v12.0.0
- https://github.com/pnpm/pnpm/releases/tag/v12.6.0
- https://github.com/pnpm/pnpm/releases/tag/v12.7.0
- https://github.com/pnpm/pnpm/releases/tag/v12.16.0
- https://github.com/pnpm/pnpm/releases/tag/v12.19.0
- https://github.com/pnpm/pnpm/releases/tag/v12.22.0
- https://github.com/pnpm/pnpm/issues/17751
- https://github.com/pnpm/pnpm/issues/14817
- https://github.com/pnpm/pnpm/issues/14667
- https://github.com/pnpm/pnpm.io/blob/main/docs/global-packages.md
- https://github.com/pnpm/pnpm.io/blob/main/docs/installation.md
- https://github.com/pnpm/pnpm.io/blob/main/versioned_docs_archived/version-9.x/npmrc.md
- https://pnpm.io/installation#compatibility
- https://pnpm.io/settings/cli#enginestrict
- https://pnpm.io/package_json
- https://github.com/pnpm/cmd-shim/blob/main/src/index.ts
- https://registry.npmjs.org/pnpm
- https://raw.githubusercontent.com/pnpm/pnpm/main/package.json
- https://raw.githubusercontent.com/pnpm/pnpm/main/.github/workflows/ci.yml

**npm and Corepack**
- https://docs.npmjs.com/cli/v11/configuring-npm/package-json
- https://github.com/npm/cli/issues/10301
- https://github.com/npm/cli/issues/8004
- https://github.com/nodejs/node/blob/main/doc/changelogs/CHANGELOG_V25.md
- https://github.com/nodejs/node/pull/57617
- https://nodejs.org/dist/v26.13.1/
- https://github.com/nodejs/corepack/releases
- https://socket.dev/blog/node-js-tsc-votes-to-stop-distributing-corepack

**Node releases**
- https://raw.githubusercontent.com/nodejs/Release/main/schedule.json
- https://nodejs.org/dist/index.json
- https://nodejs.org/en/blog/announcements/evolving-the-nodejs-release-schedule

**Version managers**
- https://github.com/volta-cli/volta/issues/2080
- https://mise.jdx.dev/lang/node.html
- https://mise.jdx.dev/dev-tools/shims.html
- https://mise.jdx.dev/cli/trust.html
- https://mise.jdx.dev/continuous-integration.html
- https://raw.githubusercontent.com/jdx/mise/main/settings.toml
- https://github.com/jdx/mise/pull/6501
- https://github.com/jdx/mise/releases
- https://raw.githubusercontent.com/nvm-sh/nvm/master/README.md
- https://github.com/nvm-sh/nvm/releases/tag/v0.41.0
- https://github.com/Schniz/fnm/releases/tag/v1.38.0
- https://github.com/Schniz/fnm/blob/master/docs/configuration.md
- https://moonrepo.dev/docs/proto/detection

**CI actions**
- https://github.com/actions/setup-node/blob/main/docs/advanced-usage.md
- https://github.com/actions/setup-node/releases
- https://github.com/actions/setup-node/issues/1553
- https://github.com/actions/setup-node/pull/1663
- https://github.com/pnpm/setup
- https://github.com/pnpm/action-setup
- https://github.com/jdx/mise-action

**Agents, dev containers and community reports**
- https://code.claude.com/docs/en/hooks.md
- https://code.claude.com/docs/en/env-vars.md
- https://dev.to/masutaka/making-codex-cli-and-codexapp-use-mise-managed-ruby-and-nodejs-4fm6 (community)
- https://forum.cursor.com/t/cursor-doesnt-work-reliably-when-using-mise/163877 (community)
- https://github.com/devcontainers/features/tree/main/src/node

**Large-repo survey (not re-checked)**
- https://raw.githubusercontent.com/microsoft/vscode/main/.nvmrc
- https://raw.githubusercontent.com/facebook/react/main/.nvmrc
- https://raw.githubusercontent.com/vuejs/core/main/.node-version
- https://raw.githubusercontent.com/microsoft/TypeScript/main/package.json

**Repo files read for this answer:** `package.json`, `.node-version`, `.npmrc`, `.github/workflows/ci.yml`, `release.yml`, `rust-toolchain.yml` and `persistence-cost.yml` under `/home/toby/orca/workspaces/infinity-cube/cover-edit-size-when-editing-a-closed-markdown-r/`.