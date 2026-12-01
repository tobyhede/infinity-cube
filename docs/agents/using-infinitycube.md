# Using InfinityCube with an agent

Use the [getting-started skill](../../plugins/infinity-cube/skills/infinity-cube-getting-started/SKILL.md) to open an existing Space or create one in its own Git repository. Use the [authoring skill](../../plugins/infinity-cube/skills/infinity-cube-authoring/SKILL.md) to edit Resources, Maps, Graphs, and Edges in that folder. For changes to InfinityCube itself, start with the [repository instructions](../../AGENTS.md).

## Get the skills

Codex and Claude Code can discover both skills inside the InfinityCube clone. To use them in a Space’s own repository, install the InfinityCube plugin for your user account. Start a new session after installation. To pick up a new plugin version, use the update commands for your client.

### Claude Code

Install the plugin:

```sh
claude plugin marketplace add tobyhede/infinity-cube
claude plugin install infinity-cube@infinity-cube
```

Invoke `/infinity-cube:infinity-cube-getting-started` or `/infinity-cube:infinity-cube-authoring`. To update an existing installation, run both commands below.

```sh
claude plugin marketplace update infinity-cube
claude plugin update infinity-cube@infinity-cube
```

### Codex

Install the plugin:

```sh
codex plugin marketplace add tobyhede/infinity-cube --ref main
codex plugin add infinity-cube@infinity-cube
```

Choose a skill with `/skills` or `$`. To update an existing installation, refresh the marketplace and reinstall the plugin.

```sh
codex plugin marketplace upgrade infinity-cube
codex plugin remove infinity-cube@infinity-cube
codex plugin add infinity-cube@infinity-cube
```

### Chat clients without a shell

If the client accepts skill uploads, zip the individual [authoring skill directory](../../plugins/infinity-cube/skills/infinity-cube-authoring/) and upload it. Its reference links also work outside the clone. Check the files it produces with `infinity-cube check <dir>` from the installed CLI or `pnpm cube check <dir>` from the clone. A client with Model Context Protocol support can use the [local MCP server](../aggregate-directory.md#editing-over-mcp) to edit and check files.

## Work on a Space

Run `pnpm cube` from the root of the InfinityCube clone. Pass the absolute path to the Aggregate directory as `<dir>`. Relative paths resolve from the directory where you run pnpm. Use `pnpm cube help` to list the commands.

The preview binary also supports `init`, `check`, and `run`. See the [installation guide](../../README.md#install).

- **Create or inspect.** Use `pnpm cube init <dir>` for a new Space. The folder must be missing or empty except for dot-entries such as `.git`. For an existing Space, use `pnpm cube check <dir>` to report invalid files without writing. Commit the starting files before the first edit.
- **Run headless.** Use `pnpm cube run <dir> --no-open` and read the address from stdout. The default port is 4173 or the next free port. Add `--port <port>` to require a particular port. If it is busy, the command fails. Follow the [HTTP host procedure](verification.md#running-hosts) for an isolated run.
- **Edit files or use MCP.** Stop the run before changing the directory. The HTTP host keeps the Aggregate in memory and can overwrite outside edits. It writes only `aggregate.json`, each Space’s `space.json` and Resource files, and the files InfinityCube owns in `assets/`. See the [directory format](../aggregate-directory.md). For MCP over stdio, use `pnpm --silent cube mcp <dir>` so stdout carries only protocol messages.
- **Confirm the final write.** Send SIGINT to the process group you started and wait for it to exit. A successful stop exits zero and prints `Stopped; <dir> holds every edit.` During a run, the HTTP host retries a failed write after a second. A failed final write exits 1 and prints `Stopped, but the last edits were not written:` with the reason. Report that reason. For desktop windows and interrupted writes, see [Stopping and lost edits](../../README.md#stopping-and-lost-edits).

## Find implementation details

- For canvas behaviour, see [Rendering](../requirements/rendering.md) and [Maps and Graphs](../requirements/maps-and-graphs.md). For presenting keys, links, and browser history, see [Navigation](../requirements/navigation.md).
- For database setup, Import, Export, and architecture, see the [development guide](../development.md).
- For desktop prerequisites, build order, and bundle locations, see the [desktop build instructions](../../packages/desktop/README.md#build). For release archives, see the [preview build procedure](../development.md#preview-builds).
