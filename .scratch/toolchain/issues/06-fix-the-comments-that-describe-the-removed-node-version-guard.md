# 06 — Fix the comments that describe the removed `.node-version` guard

**Status:** ready-for-agent

**Category:** enhancement

**Blocked by:** [01](01-adopt-mise.md), which may rewrite these comments. If it has, mark this ticket resolved with a note naming 01's PR.

**What to build:** Correct the comments that still describe a CI guard step that no longer exists:

- `.github/workflows/ci.yml`, near line 464: "the `.node-version` check will not catch it, since it compares the Node major".
- The header comment of `test/unit/ci-container-image-pin.test.ts` (line 7): "`.node-version` guard cannot: it compares the Node major".

The guard step, "The image's Node must satisfy .node-version", was replaced by `actions/setup-node` in commit `2bbbc0ba` (2026-08-27, ADR 0071). The test still asserts that the step's text is gone. Each comment should say what holds today: `setup-node` installs the pinned Node in the container jobs, so a forgotten Playwright image bump surfaces as `pnpm e2e:ladle` failing on the version the lockfile requires.

**Why:** 02 found these while checking 01 (2026-11-29). A reader is told to rely on a check that does not run.

## Acceptance criteria

- [ ] Neither file describes a step that compares the Node major.
- [ ] `git grep` finds no other comment describing that step outside `.scratch/` and `docs/adr/`.
- [ ] `CI passed` is green.
