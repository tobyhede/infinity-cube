---
name: infinity-cube-getting-started
description: Set a person up to run InfinityCube on their own content — installing `infinity-cube`, a content directory in its own git repository, `infinity-cube init` and `infinity-cube run`. Use when someone wants to set up, try or run InfinityCube, or open a Space's directory in it; writing or changing the directory's files by hand is `infinity-cube-authoring`.
---

# Getting started with InfinityCube

InfinityCube is one program, `infinity-cube`. `infinity-cube init <dir>` creates an Aggregate directory, and `infinity-cube run <dir>` **runs** one: it reads `<dir>`, serves the application, and writes every edit back into `<dir>`. The person's work is that directory, kept in its own git repository; git is their undo and their history.

Each step ends on its completion criterion.

## Steps

1. **Install.** Run `infinity-cube version`. If it answers, InfinityCube is installed: go on to step 2. Otherwise ask the person which they want, and do only that one:
   - **A release**, on macOS or Linux: `curl -fsSL https://raw.githubusercontent.com/tobyhede/infinity-cube/main/release/install.sh | sh -s -- --cli`. It checks the download and puts the program in `~/.local/bin`. If it prints an `export PATH` command, run it in your shell and ask the person to add it to their shell's startup file.
   - **The newest code**, from a clone: `git clone https://github.com/tobyhede/infinity-cube`, then follow **Preview builds** in the clone's `docs/development.md`. The build prints the command that installs what it built.

   Done when `infinity-cube version` answers. If a later step names a verb `infinity-cube help` does not list, the installed release is older than this skill: install the newest code.

2. **Content directory.** Ask the person where their work lives, or should live. For example `~/spaces/rust-async`.
   - **New work:** run `infinity-cube init <dir>`. The directory must be missing or empty; dot-entries such as `.git` and `.DS_Store` do not count, so a fresh `git init` directory is empty. It writes a new aggregate, prints `Created a new aggregate; run it with: infinity-cube run <dir>` and exits zero without serving. A directory that is not empty is refused and nothing is written: ask the person whether they meant existing work there, or another path.
   - **Existing work:** the directory must hold `aggregate.json` at its top. A directory holding only `space.json` is one Space, not an Aggregate directory, and is refused. One holding `hyper.json` instead of `aggregate.json` is refused too: rename the file with `mv <dir>/hyper.json <dir>/aggregate.json`, which works whether or not the directory is a git repository yet; step 3 then commits the rename before the first run.
   - **A database:** a migrated PostgreSQL database or SQLite file is filled from the directory with `infinity-cube import <dir> --store <postgres|sqlite>`, and written back out with `infinity-cube export <dir> --store <postgres|sqlite>`. Import replaces what a database holds only with `--dangerous-replace`. A run needs neither: it serves the directory itself.

   Done when you know the absolute path and `<dir>/aggregate.json` exists.

3. **Git.** Make the directory a git repository if it is not in one: `git -C <dir> init`; it can also be done before `init`. Keep the run's lock file out of git: if `<dir>/.gitignore` does not list `.infinity-cube.lock`, add it (`printf '\n.infinity-cube.lock\n' >> <dir>/.gitignore`, whose leading newline keeps the entry off an existing last line). Then commit what is there before the first run: `git -C <dir> add -A && git -C <dir> commit -m "Before InfinityCube"`. A repository with no commit has nothing to restore, and the first write rewrites existing files into InfinityCube's own form (every Resource becomes `resources/<id>.json`, with a Markdown Resource's text in `assets/<hash>.md`), so the commit is what makes git the undo for that first edit. If `git -C <dir> status --porcelain` already prints nothing, there is nothing to commit.
   Done when `git -C <dir> rev-parse --show-toplevel` succeeds and `git -C <dir> status --porcelain` prints nothing.

4. **Start.** For the person, in their terminal: `infinity-cube run <dir>`. It prints the address it serves (port 4173, or the next free port) and opens their browser. Add `--port <port>` to choose the port, which fails if that port is taken rather than moving on, and `--no-open` to leave the browser alone.
   If you start it yourself, use `infinity-cube run <dir> --no-open`, read the printed `Running <dir> at <url>` line for the address, and stop it with SIGINT to the process you started, so its last write lands. A stop that wrote everything prints `Stopped; <dir> holds every edit.` and exits zero; one that prints `Stopped, but the last edits were not written:` and exits 1 has lost those edits, so tell the person what it printed rather than treating the directory as written. A missing or empty directory is refused with the `infinity-cube init` command that creates one, so go back to step 2. A directory another run already holds is refused, naming it: find and stop that run, or ask the person to. Any other refused directory exits non-zero and prints its problems; fix those (the `infinity-cube-authoring` skill covers the format) and start again.
   Done when the `Running … at <url>` line has printed and the URL answers.

5. **Explain how the run treats their files.** Read [Running a Space](https://github.com/tobyhede/infinity-cube/blob/main/README.md#running-a-space) in the InfinityCube `README.md`, with its "Stopping and lost edits". `main` may be ahead of the person's build: `infinity-cube version` names the commit it was made from, and replacing `main` in the link with that commit gives the matching copy. Tell the person each of its bullets in your own words. Then tell them to commit from the content directory: `git -C <dir> add -A && git -C <dir> commit`.

   Done when the person has the address and has been told each bullet of that section and of its "Stopping and lost edits".

The file format is [`docs/aggregate-directory.md`](https://github.com/tobyhede/infinity-cube/blob/main/docs/aggregate-directory.md).

To show a Space on the web from its public GitHub repository, with no server and with nothing written back to GitHub, and to point a domain at it, follow [`docs/deploy-cloudflare.md`](https://github.com/tobyhede/infinity-cube/blob/main/docs/deploy-cloudflare.md).
