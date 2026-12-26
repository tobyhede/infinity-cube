# InfinityCube

Use InfinityCube to organize notes, images, and diagrams and explore how they fit together. You keep them in a **Space**. Each item is a **Resource**, and you choose where to place it on a **Map**.

Suppose you have an architecture diagram and a note for each service it shows. Place them on the same Map. Draw an **Edge** from one service’s note to the next to show where a request goes. Those Edges form a **Graph**.

On the same Map, you can use a second Graph to link each service to the decisions behind its design. Each Graph has its own colour.

When you open a Space from a folder, InfinityCube saves your edits there.

## Install

Choose the desktop app or run InfinityCube in your browser.

### Browser on macOS or Linux

Run this command in a terminal on an Apple silicon or Intel Mac, or on x86_64 or arm64 Linux.

```sh
curl -fsSL https://raw.githubusercontent.com/tobyhede/infinity-cube/main/release/install.sh | sh -s -- --cli
```

If the installer prints an `export PATH` command, run it in this terminal first. Create a Space in a new folder. Run the second command to open it in your browser.

```sh
infinity-cube init my-space
infinity-cube run my-space
```

For an existing Space, skip `init` and pass its folder to `run`. For CLI versions and removal, see the [release guide](release/README.md).

### Desktop app for Apple silicon Macs

Run the installer in Terminal to install the newest successful desktop preview from `main` in `~/Applications`. It prints the source commit. Rerun the command to upgrade, or set `INFINITY_CUBE_VERSION` on `sh` to install a particular versioned release.

```sh
curl -fsSL https://raw.githubusercontent.com/tobyhede/infinity-cube/main/release/install.sh | sh
```

To share the app with other accounts on this Mac, use the following command from an account that can write to `/Applications`.

```sh
curl -fsSL https://raw.githubusercontent.com/tobyhede/infinity-cube/main/release/install.sh | INFINITY_CUBE_APP_DIR=/Applications sh
```

An upgrade replaces only the copy in the selected folder. If that copy is running, quit it and run the command again. Copies in other folders can stay open.

Open **InfinityCube** from the folder the installer prints. Choose **New Space** to create a Space, or **Open Folder…** to open one.

If your app shows only **Open…**, use the CLI from the same preview build to create your Space. For desktop preview `0.1.0-preview.1`, run these commands, then open `my-space` in the app.

```sh
curl -fsSL https://raw.githubusercontent.com/tobyhede/infinity-cube/main/release/install.sh | INFINITY_CUBE_VERSION=v0.1.0-preview.1 sh -s -- --cli
"$HOME/.local/bin/infinity-cube" init my-space
```

## Use a Space

### Keep a recoverable copy

Preview versions can differ in which files they can open. Keep each Space in its own Git repository and use the build that created it. Before editing, open a terminal in the new Space’s folder and run these commands.

```sh
git init
echo .infinity-cube.lock >> .gitignore
git add -A
git commit -m "New Space"
```

### Write your first Resource

Select the Resource on the Map. Choose **Edit** on its toolbar, then give it a Title and write some Markdown. Drag the Resource to position it.

**Connect the next idea.** Choose a Graph in the Command Dock above the canvas. Hold Option on macOS or Alt on Linux and drag from a Resource handle to an empty part of the canvas. InfinityCube creates a Resource and adds an Edge to it in the chosen Graph. To connect two existing Resources, drag from a handle on the first to the second.

Choose **Present** to show one Resource at a time on the full-window **Stage**. Use the right arrow to follow an Edge, the up and down arrows to choose at a fork, and the left arrow to go back. Press Esc to return to the Map. See the [navigation controls](docs/requirements/navigation.md).

## Running a Space

- `run` opens an existing Space and refuses a missing, empty, or invalid folder. Use `init` to create a Space in a new or empty folder.
- In the browser, `run` uses port 4173 or the next free port. Use `--port <port>` to pick a port. The command fails if that port is busy. Add `--no-open` to start without opening a browser.
- **Persisted** means the host has accepted your edits. It writes them to the folder about a second after you stop editing and retries a failed write after another second.
- InfinityCube writes `aggregate.json`, each Space’s `space.json` and Resource files, and the contents of `assets/`. You can keep other files, such as a README, alongside them.
- Stop InfinityCube before editing files by hand, pulling changes, or restoring a commit. A running Space can overwrite changes made outside the app. The app has no Undo or Redo. Commit your work in Git to keep a version you can restore.
- Only one copy of InfinityCube can run a given folder at a time. The lock ends when the process exits. The empty file `.infinity-cube.lock` can stay in the folder.

### Stopping and lost edits

- **Desktop app.** Close the Space window to save pending edits. If a save takes more than ten seconds, choose to keep waiting. Closing without saving discards pending edits. A dialog reports any write failure. If you launched the app from a terminal, close the Space window before ending the terminal process.
- **Browser session.** Press Ctrl-C once in the terminal running the Space. Closing that terminal or sending SIGTERM also starts the final write. Wait for `Stopped; <dir> holds every edit.` If the write fails, the command reports the reason and exits with status 1.
- **Interrupted write.** A second Ctrl-C or a power cut can lose pending edits. A crash during a write can leave a mix of old and new files. Stop InfinityCube before restoring a committed version.

## Building from source

To try a CI build, [download a build from main](release/README.md#download-a-build-from-main).

For a Linux desktop app or a local desktop build on macOS, follow the [desktop build instructions](packages/desktop/README.md#build). To build a preview archive, run `pnpm release:build` from the clone. On Linux this also requires `musl-gcc`. On macOS, `pnpm release:build --desktop` builds the disk image.

## Developing InfinityCube

See the [development guide](docs/development.md) for local servers, databases, tests, and package boundaries. To run the command from a clone, build the browser application with `pnpm --filter @project/app exec vite build` and then use Cargo: `cargo run -p infinity-cube --locked -- run my-space --built packages/app/dist`.

## Working with Space files

- To inspect or edit a Space by hand, see the [directory format](docs/aggregate-directory.md). Run `infinity-cube check my-space` to validate the files.
- To publish a Space from a public GitHub repository, follow the [Cloudflare deployment guide](docs/deploy-cloudflare.md). Edits made on the published page last until you reload.
- To set up Codex or Claude Code, edit Space files, or connect a chat client over MCP, see [Using InfinityCube with an agent](docs/agents/using-infinitycube.md).
