# mise pins Node and pnpm

Status: proposed
Date: 2026-11-30
Related: 0071, 0174, 0179

Node was pinned in `.node-version` and `engines.node`, and pnpm in `packageManager`, in the root `package.json`. Every CI job installed them with `pnpm/action-setup` and `actions/setup-node`. Nothing put the pinned Node on a contributor's or an agent's `PATH`: an agent runs commands in a shell that reads no interactive rc file, so on a machine with nvm it got nvm's default Node. On 2026-11-29 an agent session ran Node 24 instead of the pinned 26.8.1. Commands with no `package.json` script, such as the `rust` job's Rust checks and the HTTP conformance run against the Rust CLI, were spelled out in `AGENTS.md` and the workflow files.

## The decision

- **[mise](https://mise.jdx.dev/) pins Node and pnpm.** `mise.toml` at the repository root is the one place their versions are changed. It holds only `[tools]` versions and `[tasks]`, so it needs no `mise trust`.
- **Three files repeat the pins**, because tools that cannot read `mise.toml` read them: `packageManager` (pnpm, Cloudflare Workers Builds), `engines.node` (pnpm's `engine-strict`), and `.node-version` (Cloudflare Workers Builds, `release/build.sh`, and `requirePinnedNode()`). `test/unit/toolchain-pins.test.ts` fails when any of them disagrees with `mise.toml`.
- **A committed `mise.lock` records each tool's download and checksum** for linux-x64, linux-arm64, macos-x64 and macos-arm64. `jdx/mise-action` installs with `--locked` because the lock exists.
- **Commands with no `package.json` script are mise tasks**: `migrate`, which takes `postgres` or `sqlite` and runs `infinity-cube migrate --store` (ADR 0174), the `rust` job's four Rust checks, and the HTTP conformance run against the Rust CLI. A command with a script stays a script, `verify` among them, and no task repeats one.
- **CI and release jobs get Node and pnpm through `jdx/mise-action`**, pinned by commit, with the mise version pinned in each workflow's `MISE_VERSION`. The pnpm store is cached by `actions/cache`, keyed on the lockfile. The release jobs turn `mise-action`'s cache off, as its README advises for jobs that publish artifacts.
- **The two Playwright container jobs, `e2e` and `ladle-mount`, keep `actions/setup-node` and `pnpm/action-setup`**, as ADR 0071 decides. `setup-node` v7.1.0 and later reads `node-version-file: mise.toml`.
- **A contributor puts mise's shims directory on `PATH` in a file every shell reads**, interactive or not: `~/.zshenv` in zsh, the file `$BASH_ENV` names in bash. A shim runs the version `mise.toml` pins, so every agent that runs a shell gets the pinned tools with no hook.
- **`release/build.sh` and the install script do not need mise.** A person who builds needs only the pinned tools, however installed; a tester who installs a preview build needs nothing.
- **Rust stays pinned by `rust-toolchain.toml`** (ADR 0179), which rustup and cargo read wherever they run, under mise too. `mise.toml` does not pin a second Rust version.

## Why

One tool both pins the toolchains and runs the tasks, for a person, an agent and CI alike, so the version a laptop runs and the version CI runs come from one file. Shims work in any shell that reads `~/.zshenv` or `$BASH_ENV`, which covers non-interactive agent shells, where `mise activate` in an interactive rc file does not run. The lock makes every runner download the same bytes, checked.

## Rejected

- **pnpm installing Node itself (`devEngines.runtime`).** It needs pnpm 10.14 or later, and the repository pins pnpm 9.15.0. It also does not pin a bare `node`, Cloudflare, or the Rust tasks: only what runs through `pnpm`.
- **`just`.** It runs tasks, but pins no toolchain, so the Node problem would remain.
- **Nix or devbox.** Each pins toolchains and runs tasks, but is a much heavier install and model for contributors than one binary that reads one TOML file.
- **A Claude Code SessionStart hook writing `mise hook-env` to `$CLAUDE_ENV_FILE`.** It covers Claude Code only, not Codex or a plain shell, and bug reports say a resumed session loses what the hook wrote. Shims need no hook.
- **Deleting `.node-version`.** Cloudflare Workers Builds reads Node only from `.nvmrc`, `.node-version` or a `NODE_VERSION` build variable, and cannot read `mise.toml`.
- **`mise-action` in the Playwright container jobs.** ADR 0071 has `setup-node` overlay the pinned Node there; whether `mise-action` works in that container is untested, and `setup-node` reads `mise.toml` itself.

## Consequences

A Node or pnpm bump changes `mise.toml`, the three files that repeat it, and `mise.lock` (`mise lock --platform linux-x64,linux-arm64,macos-x64,macos-arm64`), in one change. Accepting this ADR lets the next requirements refresh fold it into Storage and hosts.
