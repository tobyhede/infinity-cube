# 05 — Upgrade pnpm from 9

**Status:** needs-triage

**Category:** enhancement

**Blocked by:** [01](01-adopt-mise.md).

**What to build:** Move the pnpm pin off 9.15.0 to a supported release, in `mise.toml`, `mise.lock` and `packageManager`, with `pnpm-lock.yaml` regenerated. Which major to move to is the first decision, so the ticket starts at triage.

What is known (from 02, 2026-11-29):

- pnpm 9 is out of support. Its last release is 9.15.9 (2025-03-10), and the [compatibility table](https://pnpm.io/installation#compatibility) lists only 10, 11 and 12.
- pnpm 11.0.0 declares `engines.node` `>=22.13`. pnpm 11.29.0 ships no `darwin-x64` binary, and mise installs pnpm from its GitHub release binaries first, so pnpm 11 on the `macos-15-intel` release runner needs checking. 10.34.9 and 12.23.0 ship that binary.
- pnpm 10.0, 11.0 and 12.0 each have breaking changes. pnpm 11 removed `use-node-version` and the `managePackageManagerVersions` family. pnpm 12 is a rewrite in Rust.
- `.npmrc`'s `auto-install-peers`, `strict-peer-dependencies` and `engine-strict` (from [03](03-make-a-wrong-node-fail.md)) need checking against the new major.
- The `ci.yml` comment that says `pnpm/setup` needs pnpm 11 or later "and this repo pins pnpm 9.15.0" goes out of date. 01 may have removed it.
- `release/build.sh`'s "install pnpm 9" hint, `README.md` and the plugin skills name pnpm 9, unless 01 has pointed them at `mise.toml`.

**Why:** The repository pins a pnpm with no support and no security fixes. The upgrade is the riskiest of the toolchain changes, so it is kept apart from 01 and from the Node bump ([04](04-bump-node-to-the-current-26-lts-release.md)), as the maintainer decided (2026-11-29).

## Acceptance criteria

To be confirmed at triage. At least:

- [ ] The chosen major and release, and the reason, are recorded in the PR.
- [ ] The pin-equality test from 01 passes with `packageManager` moved.
- [ ] `mise.lock` has a pnpm entry for all four platforms, and the release workflow's dry run passes on `macos-15-intel`.
- [ ] `CI passed` is green.
