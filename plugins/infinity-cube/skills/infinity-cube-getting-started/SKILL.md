---
name: infinity-cube-getting-started
description: Set a person up to run InfinityCube on their own content from a clone of this repository — tools, install, a content directory in its own git repository, `pnpm cube init` and `pnpm cube run`. Use when someone wants to set up, try or run InfinityCube, or open a Space's directory in it; writing or changing the directory's files by hand is `infinity-cube-authoring`.
---

# Getting started with InfinityCube

InfinityCube runs from a clone of this repository. `pnpm cube init <dir>` creates an Aggregate directory, and `pnpm cube run <dir>` **runs** one: it reads `<dir>`, serves the application, and writes every edit back into `<dir>`. The person's work is that directory, kept in its own git repository; git is their undo and their history.

Work from the root of the InfinityCube clone. With no clone at hand, as when this skill is installed from the `infinity-cube` plugin, make one where the person agrees to: `git clone https://github.com/tobyhede/infinity-cube`. Each step ends on its completion criterion.

## Steps

1. **Tools.** For Node and pnpm, mise is the only tool the person needs to install. It installs the versions pinned in `mise.toml`. Run `mise --version` and check that the mise shims directory comes first on the `PATH` your commands use.
   - If mise is missing, ask the person to [install mise](https://mise.jdx.dev/getting-started.html).
   - If shims are not first on `PATH`, ask the person to update the startup files or launcher for the shell your commands use. Point them to **Set up mise shims** in the clone's `AGENTS.md`. If that section is missing, use [Set up mise shims on GitHub](https://github.com/tobyhede/infinity-cube/blob/main/AGENTS.md#set-up-mise-shims). The person makes the shell changes and starts a fresh shell or agent session.

   If you asked the person to make a change, wait for them to finish. Recheck mise and `PATH` in the fresh shell or session.

   Once mise is available and its shims come first, run `mise install` in the clone.

   Done when `command -v node` and `command -v pnpm` print paths under `mise/shims`, and `node --version` and `pnpm --version` match `mise.toml`. If a check fails, report it and stop before installing dependencies.

2. **Install.** Run `pnpm install`.
   Done when it exits zero.

3. **Content directory.** Ask the person where their work lives, or should live. It is any path outside the InfinityCube clone, for example `~/spaces/rust-async`.
   - **New work:** run `pnpm cube init <dir>`. The directory must be missing or empty; dot-entries such as `.git` and `.DS_Store` do not count, so a fresh `git init` directory is empty. It writes a new aggregate, prints `Created a new aggregate; run it with: pnpm cube run <dir>` and exits zero without serving. A directory that is not empty is refused and nothing is written: ask the person whether they meant existing work there, or another path.
   - **Existing work:** the directory must hold `aggregate.json` at its top. A directory holding only `space.json` is one Space, not an Aggregate directory, and is refused. One holding `hyper.json` instead of `aggregate.json` is refused too: rename the file with `mv <dir>/hyper.json <dir>/aggregate.json`, which works whether or not the directory is a git repository yet; step 4 then commits the rename before the first run.
   - **A database:** a migrated PostgreSQL database or SQLite file is filled from the directory with `pnpm cube import <dir> --store <postgres|sqlite>`, or the Rust CLI's `infinity-cube import <dir> --store <postgres|sqlite>`, and written back out with `pnpm cube export` or `infinity-cube export` and the same arguments. Import replaces what a database holds only with `--dangerous-replace`. A run needs neither: it serves the directory itself.

   Done when you know the absolute path and `<dir>/aggregate.json` exists.

4. **Git.** Make the directory a git repository if it is not in one: `git -C <dir> init`; it can also be done before `init`. Keep the run's lock file out of git: if `<dir>/.gitignore` does not list `.infinity-cube.lock`, add it (`printf '\n.infinity-cube.lock\n' >> <dir>/.gitignore`, whose leading newline keeps the entry off an existing last line). Then commit what is there before the first run: `git -C <dir> add -A && git -C <dir> commit -m "Before InfinityCube"`. A repository with no commit has nothing to restore, and the first write rewrites existing files into InfinityCube's own form (every Resource becomes `resources/<id>.json`, with a Markdown Resource's text in `assets/<hash>.md`), so the commit is what makes git the undo for that first edit. If `git -C <dir> status --porcelain` already prints nothing, there is nothing to commit.
   Done when `git -C <dir> rev-parse --show-toplevel` succeeds and `git -C <dir> status --porcelain` prints nothing.

5. **Start.** For the person, in their terminal: `pnpm cube run <dir>`. It prints the address it serves (port 4173, or the next free port) and opens their browser. Add `--port <port>` to choose the port, which fails if that port is taken rather than moving on, and `--no-open` to leave the browser alone.
   If you start it yourself, use `pnpm cube run <dir> --no-open`, read the printed `Running <dir> at <url>` line for the address, and stop it with SIGINT to the process group you started, so its last write lands. A stop that wrote everything prints `Stopped; <dir> holds every edit.` and exits zero; one that prints `Stopped, but the last edits were not written:` and exits 1 has lost those edits, so tell the person what it printed rather than treating the directory as written. A missing or empty directory is refused with the `pnpm cube init` command that creates one, so go back to step 3. A directory another run already holds is refused, naming it: find and stop that run, or ask the person to. Any other refused directory exits non-zero and prints its problems; fix those (the `infinity-cube-authoring` skill covers the format) and start again.
   Done when the `Running … at <url>` line has printed and the URL answers.

6. **Explain how the run treats their files.** Read the "Running a Space" section of `README.md` at the root of the InfinityCube clone the person runs, with its "Stopping and lost edits": it describes the Running that clone does, which this step relies on. (The same section on `main` is [online](https://github.com/tobyhede/infinity-cube/blob/main/README.md#running-a-space), but the clone's copy is the one that matches what runs.) Tell the person each of its bullets in your own words. Then tell them to commit from the content directory: `git -C <dir> add -A && git -C <dir> commit`.

   Done when the person has the address and has been told each bullet of that section and of its "Stopping and lost edits".

The file format is `docs/aggregate-directory.md`.

To show a Space on the web from its public GitHub repository, with no server and with nothing written back to GitHub, and to point a domain at it, follow `docs/deploy-cloudflare.md`.
