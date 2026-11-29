# 03 — Make a wrong Node fail

**Status:** ready-for-agent

**Category:** enhancement

**Blocked by:** None (can start immediately).

**What to build:** Make running the repository's JavaScript tooling on a Node older than the pin fail with a clear message, instead of warning and carrying on.

- **`engine-strict=true` in `.npmrc`.** On the pinned pnpm 9.15.0, `pnpm install`, `pnpm run <script>` and `pnpm test` then fail when the running Node does not satisfy `engines.node` (`>=26.8.1`). 02 confirmed this from pnpm v9.15.0's source: `cli/cli-utils/src/packageIsInstallable.ts` and `exec/plugin-commands-script-runners/src/run.ts:199`. The setting also turns a dependency's own `engines` mismatch into an install error, so the PR's CI install is the check that no dependency trips it.
- **A Node check in the test runners' startup.** `engine-strict` does not cover `npx`, a bare `node`, or (unconfirmed) `pnpm exec`, and `AGENTS.md` tells agents to run `pnpm exec vitest run <files>` and `pnpm exec playwright test <spec>`. So every Vitest config (`vitest.config.ts`, `vitest.integration.config.ts`, `vitest.sqlite.config.ts`) and every Playwright config (`playwright*.config.ts`) runs a shared check before any test. The check throws when `process.versions.node` is older than the version `.node-version` names, with a message naming both versions and the file. One small module holds the comparison, and each config calls it, through `globalSetup` or the config itself, whichever runs first and once.

`.node-version` is the pin this check reads. [01](01-adopt-mise.md) keeps that file, held equal to `mise.toml`, so the check needs no change when 01 lands.

**Why:** On 2026-11-29 an agent session ran Node 24 instead of the pinned 26.8.1. pnpm warned "Unsupported engine" and carried on, and Playwright and part of the unit suite then failed with errors that did not name the cause. A failure that names the wrong Node would have said what was wrong straight away. 01 makes the right Node available. This ticket makes a wrong one fail loudly, whatever installed it. It lands before 01, as the maintainer decided (2026-11-29).

## Acceptance criteria

- [ ] `.npmrc` has `engine-strict=true`, and `pnpm install --frozen-lockfile` passes in every CI job and in the Cloudflare Workers Builds preview on the PR.
- [ ] A unit test holds the comparison: a running Node older than the pin fails, and the same or a newer one passes, including a newer major. It covers a pin with a different patch, minor and major.
- [ ] Every Vitest and Playwright config runs the check before any test, and a test (or a check over the config files) fails when a config is added without it.
- [ ] The failure message names the running Node, the pinned Node and `.node-version`.
- [ ] Which commands the change covers is recorded in `docs/agents/build-tooling.md`: `pnpm install`, `pnpm run`, `pnpm test`, and anything that starts Vitest or Playwright, including through `pnpm exec` or `npx`. Say whether `pnpm exec` itself checks `engines`, and how you found out.
- [ ] `CI passed` is green.

## Out of scope

- Installing the right Node: [01](01-adopt-mise.md).
- Checking a bare `node` that runs no test runner.
- Pinning `engines.node` exactly rather than as a minimum.
