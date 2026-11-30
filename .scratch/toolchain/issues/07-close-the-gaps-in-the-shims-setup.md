# 07 — Close the gaps in the shims setup

**Status:** resolved

**Category:** bug

**Blocked by:** None (can start immediately). [01](01-adopt-mise.md) has merged.

**What to build:** Fix the instructions for putting mise's shims on `PATH`, so that every shell a person or agent uses finds the pinned `node` and `pnpm` ahead of any other. On `main`, `AGENTS.md`, `README.md`, `packages/desktop/README.md`, `docs/agents/build-tooling.md` and the `infinity-cube-getting-started` and `infinity-cube-authoring` skills say to add the shims line to `~/.zshenv` in zsh and to the file `$BASH_ENV` names in bash, and to repeat it at the end of an rc file that loads nvm. Review found three gaps:

- **Interactive bash gets no shims.** Bash reads `$BASH_ENV` only in non-interactive shells. An interactive bash reads `~/.bashrc`, or `~/.bash_profile` or `~/.profile` as a login shell. Say where the line goes for interactive bash. Say too that a non-interactive bash reads `$BASH_ENV` only if the variable is already in its environment, so it must be exported from the login environment (for example `~/.profile`) or set by whatever starts the shell.
- **zsh reads `~/.zshenv` first.** An nvm loaded in `~/.zshrc` then puts its own Node first. `AGENTS.md` on `main` covers this with the "repeat the line at the end of that file" bullet. Check that every file listed above says the same.
- **macOS login shells reorder `PATH`.** `path_helper` in `/etc/zprofile` and `brew shellenv` in `~/.zprofile` run after `~/.zshenv` and put `/usr/local/bin` or `/opt/homebrew/bin` first. `README.md` and the getting-started skill say to repeat the line at the end of `~/.zprofile`, after any `brew shellenv` line. `AGENTS.md` does not. Add it there, and to any other file above that lacks it.

The text should say the same thing in every file. Where a file gives a short form, it should point at `AGENTS.md` or `README.md` rather than give a different rule. A change to a plugin skill needs the version bump in all three plugin manifests.

**Why:** The shims are how 01 gets the pinned Node to agents and people with no hook. Each gap leaves a shell running nvm's or Homebrew's Node, which is what happened on 2026-11-29. Found by review of [PR #608](https://github.com/tobyhede/infinity-cube/pull/608) (`README.md:39`) and of PR #599 (two threads on 01's brief), and by finding F2 in the implement-tickets run.

## Acceptance criteria

- [x] Each file listed above gives a rule for zsh, for interactive bash and for non-interactive bash, and covers nvm in an rc file and macOS `~/.zprofile`. Or it points at the file that does.
- [x] Interactive bash is covered, and the bash text says where `BASH_ENV` must be exported.
- [x] `AGENTS.md` has the macOS `~/.zprofile` line.
- [x] Each rule is checked in a real shell: zsh and bash, interactive and not (`zsh -c`, `bash -c`), on a machine with nvm, with `command -v node` printing a path under `mise/shims`. The PR names the machine and OS. Any macOS check that needs the maintainer is listed as such.
- [x] The plugin manifests are bumped if a skill changed.
- [x] `CI passed` is green.

## Out of scope

- 01's Claude Code session criterion (fresh and `--continue`, on Linux and macOS). It stays with the maintainer, though this ticket's shell checks are a step towards it.
- `mise activate`, which stays optional.
- The pnpm store cache growing without `pnpm store prune` (a nit on #608).

## Comments

[PR #611](https://github.com/tobyhede/infinity-cube/pull/611) implements the setup. On an Apple M2 MacBook Air (Mac14,15), macOS 26.4.1, temporary profiles loaded nvm 0.40.3 and Homebrew. Both tools resolved under `mise/shims` in interactive and non-interactive zsh and bash. The worktree reported Node 26.13.1 and pnpm 9.15.0. No maintainer-only macOS check remains for this ticket.

[CI passed](https://github.com/tobyhede/infinity-cube/actions/runs/46366512309/job/141680593600) at the first reviewed head, `747ed9e9`. The Rust coverage job passed on retry after a PostgreSQL connection-pool timeout.

The review follow-up also tested system Bash 3.2.57 and Homebrew Bash 5.3.3 on that Mac. With an interactive-only guard in `~/.bashrc`, `bash -lc` still found the shims when the active login file or launcher supplied `BASH_ENV`. POSIX Bash and `sh` ignored that file. Running `nvm use` after startup displaced the shim, and repeating the PATH line restored it.
