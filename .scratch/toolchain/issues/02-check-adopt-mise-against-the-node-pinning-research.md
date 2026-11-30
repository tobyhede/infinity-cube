# 02 — Check "Adopt mise" against the Node-pinning research

**Status:** resolved

**Category:** enhancement

**Blocked by:** None (can start immediately). This ticket changes no code; it proposes amendments to [01](01-adopt-mise.md) for the maintainer to confirm.

**What to build:** A short, evidence-backed list of what [01](01-adopt-mise.md)'s Agent Brief should change, or a statement that it needs none. Start from the maintainer's decision for mise (2026-11-24) and test it. Don't re-open the choice of tool.

Two findings stop short of an amendment and go to the maintainer instead:

- **mise cannot meet one of 01's acceptance criteria.** Reversing the choice of tool is the maintainer's call and would start with an ADR.
- **One of 01's acceptance criteria contradicts an accepted ADR.** 01 cannot change what an ADR decides. The options are a new ADR or a change to 01, and choosing between them is the maintainer's call.

For either, record the finding with its evidence, mark it for the maintainer, and finish the other questions. Do not stop the ticket.

**Where the results go:** Append one comment to 01 under `## Comments`, marked as awaiting the maintainer's confirmation. It holds, in this order:

1. any finding for the maintainer, from the two cases above;
2. the answer to each question below, with its sources;
3. the files 01 must change;
4. the proposed amendment to 01's Agent Brief;
5. the proposed follow-up tickets.

**Why:** On 2026-11-29 an agent session in this repository ran Node 24 instead of the pinned 26.8.1. The machine's nvm had no Node 26, nvm reads only `.nvmrc` (the repository pins `.node-version`), and non-interactive agent shells run no version-manager hooks. pnpm 9 warned "Unsupported engine" and carried on, and Playwright and part of the unit suite failed for environmental reasons, so CI had to verify the change instead. 01 is the planned fix. The same session then ran web research on current practice ([research-node-pinning-2026-11.md](../research-node-pinning-2026-11.md)) without reading the codebase first. That research is still useful evidence about the tools, but nobody has checked it against 01. Its claims are only reports until a primary source confirms them, including the claims the questions below repeat.

## Questions to answer, each with a primary source

1. **mise's version files.** The research reports that mise reads `.nvmrc`, `.node-version` and `package.json` `devEngines` only when opted in, and that this has been off by default since 2025-10. Does anything in 01's plan rely on mise reading `.node-version` during the move, before the file is deleted?
2. **Locking.** The research reports that `mise-action` v5 runs `mise install --locked` when a `mise.lock` exists, which installs exactly the pinned Node and pnpm, with checksums. Confirm that. Should 01 commit a `mise.lock`? 01 names only "`jdx/mise-action`, pinned by commit".
3. **The agent hook, in Claude Code's documentation.** 01's SessionStart hook writes to `$CLAUDE_ENV_FILE`. The research cites community reports of that file misbehaving on resumed sessions (`--continue`, `--resume`). Do the Claude Code docs at the current version confirm or rule this out? Does 01's acceptance criterion for agents need a resumed-session case?
4. **The agent hook, on a machine.** These are checked on a machine, not from documentation. Claude Code sources `$CLAUDE_ENV_FILE` only for its own Bash tool, so run each check through that tool in a Claude Code session. A `zsh -c` run from a terminal never sources the file and would show no difference. Say which machine and operating system each result came from: the incident was on the maintainer's Linux machine, and the tracked `.claude/settings.json` shows the maintainer also works on macOS.
   - **Which Node wins.** On a machine that also has nvm, run `command -v node; node -v; command -v npx` from the repository. Run it in a fresh session and in a resumed one (`--continue`), both before the hook is added and after. Does mise's Node come ahead of nvm's?
   - **Which shell.** 01 writes `eval "$(mise hook-env -s bash)"`, but Claude Code's Bash tool runs the user's shell, which is zsh on the maintainer's machine. Is bash-flavoured output correct when zsh sources it, or should the hook pick the flag from the running shell?
   - **No mise installed.** 01 says the hook "does nothing, and fails nothing, where mise is not installed". Once that line is in `$CLAUDE_ENV_FILE`, it runs before every Bash command. With mise off PATH, does any Bash command print an error or fail? What guard does the hook need?
5. **Failing fast.** 01 makes the right Node available but says nothing about a wrong one. Should 01 also make a wrong Node fail rather than warn: `engine-strict` in `.npmrc`, or a check in Vitest's and Playwright's global setup? The research reports that pnpm checks `engines` only on install, add, remove and update, never on a plain `pnpm test`. Confirm that for the pinned pnpm version.
6. **Which Node.** The research reports that Node 26 has been Active LTS since 2026-10-28, that its LTS releases start at 26.13.0, and that 26.8.1 came out while Node 26 was Current. Confirm each against Node's release schedule. Should bumping the pin be a separate ticket? ADR 0071 says "Future upgrades are explicit maintenance".
7. **pnpm.** The research reports that pnpm 9 has been out of support since 9.15.9 (2025-03-10), and that pnpm 11 needs Node 22 or later to run. Confirm both. 01 pins pnpm in `mise.toml` and keeps `packageManager`. Should the pnpm upgrade happen before 01, with 01 or after it? The research covers the breaking changes in 10.0, 11.0 and 12.0.
8. **The Playwright-container jobs.** Answer the ADR question before the mechanics.
   - **ADR 0071.** Its text names the mechanism: the E2E and Ladle jobs keep the Playwright image "while `actions/setup-node` overlays the repository's pinned Node". 01's criterion that "No CI job … uses `actions/setup-node`" therefore contradicts an accepted ADR. That is a finding for the maintainer (see **What to build**). Propose both options: a new ADR that lets `mise-action` overlay Node, or a change to 01 that keeps `setup-node` in the two container jobs.
   - **Mechanics.** Does `mise-action` work inside the `mcr.microsoft.com/playwright` container under `HOME=/github/home`, and with the separate pnpm-store cache keys those jobs use?
   - **The guard test.** `test/unit/ci-container-image-pin.test.ts` counts `node-version-file: .node-version` steps. What must it hold once `.node-version` is gone?
9. **The other readers of `.node-version`.** Twelve workflow steps read it: 8 in `ci.yml`, 2 in `release.yml`, 1 each in `rust-toolchain.yml` and `persistence-cost.yml`. So do `release/build.sh`, `crates/cli/tests/run.rs`, `test/unit/release-build-script.test.ts`, `test/unit/ci-container-image-pin.test.ts`, `README.md`, `docs/agents/build-tooling.md`, `docs/deploy-cloudflare.md` and both plugin skills. Some files name the pnpm 9 pin instead and change if pnpm moves: `README.md`, `packages/desktop/README.md` and `release/build.sh`. Does 01's "pointed at `mise.toml`" cover them all? This list is a starting point, not the search the acceptance criteria require.
   - **Cloudflare Workers Builds.** `docs/deploy-cloudflare.md` says Workers Builds installs "the Node that `.node-version` names". That reader is a deploy, outside this repository, so pointing a doc at `mise.toml` does not move it. Does Workers Builds read `mise.toml`? Cite Cloudflare's build-image docs. If it doesn't, 01 cannot delete `.node-version` as written: propose keeping it, with a unit test that holds it equal to `mise.toml`, or another source that Workers Builds reads.
   - **The release build.** 01 also requires that `sh release/build.sh` work without mise. What does the build read the Node version from once `.node-version` is gone?
10. **The release runners.** The release jobs run on `ubuntu-latest`, `ubuntu-24.04-arm`, `macos-latest` and `macos-15-intel`, and the desktop job on `macos-latest`. Does `mise-action`, at the version 01 would pin, install Node and pnpm on each of them? The research found that `pnpm/setup` cannot install pnpm 11 on Intel macOS, so do not assume every runner is supported.
11. **pnpm's own runtime pinning.** pnpm 10.14 and later can install Node itself through `devEngines.runtime`. The research recommended it, without knowing about 01. Is there a part of 01 it would cover better, such as the `release/build.sh` case above, or a contributor without mise? Record what it covers better, if anything, and nothing more: the choice of tool stands unless mise is shown unable to meet one of 01's acceptance criteria.

## Acceptance criteria

- [x] Each question above has an answer that cites a primary source (tool docs, release notes, source code) at a stated version, or the output of a command run on a named machine. Anything that could not be confirmed says so.
- [x] Every research claim that a question repeats is confirmed or corrected against a primary source, not taken from the research.
- [x] The answers name every file in the repository that 01 must change, found by searching the tree (not only the files listed here). They also name every reader outside the repository, such as Cloudflare Workers Builds.
- [x] The comment on 01 described under **Where the results go** exists and is marked as awaiting the maintainer's confirmation. Any conflict with an accepted ADR or with 01's acceptance criteria comes first in it. 01's Agent Brief itself is not edited.
- [x] The amendment is a diff of the bullet points and acceptance criteria in 01's Agent Brief.
- [x] Any work that belongs outside 01 (a Node bump, a pnpm upgrade, the fail-fast check, a new ADR) is listed as proposed follow-up tickets, not written as tickets.
- [x] The research file gets a note at its top for each of its claims that this ticket found wrong. Two are already known:
  - It says `AGENTS.md` has the line "Install: `pnpm install` (Node >= 26.8.1, pnpm 9)". It doesn't; `AGENTS.md` points to the README for setup.
  - It calls the `ci.yml` comment near line 464 "the `.node-version` check". No workflow step compares Node versions, and `ci-container-image-pin.test.ts` asserts that the old guard step's text is gone. Find out whether that comment describes a step that has been removed, and if it does, list fixing the comment as a follow-up.

## Comments

### Resolved (2026-11-29)

All criteria were met as written while the work was open. Two then changed by design when the maintainer settled the findings the same day: 01's Agent Brief was revised, and the comment on 01 was retitled from awaiting confirmation to settled.

The findings are in [01's comments](01-adopt-mise.md), and the maintainer settled them the same day. 01's Agent Brief is revised to match. The proposed follow-ups are tickets [03](03-make-a-wrong-node-fail.md), [04](04-bump-node-to-the-current-26-lts-release.md), [05](05-upgrade-pnpm-from-9.md) and [06](06-fix-the-comments-that-describe-the-removed-node-version-guard.md). No ADR refining 0071 is needed, because the container jobs keep `setup-node`.
