# InfinityCube

InfinityCube lets you build a technical presentation on a Map. Place a diagram, an image, or a Markdown note on the canvas. Each is a **Resource**. Connect Resources in the order you want to present them. A set of those connections is a **Graph**.

For example, you can use the same architecture diagram in two talks. One Graph leads from the diagram to a design decision. Another follows a request through the system. Each Graph has its own colour, and switching between them keeps everything where you placed it.

## Install

Choose how you want to open your **Space**, the folder that holds your presentation.

### Desktop app for Apple silicon Macs

Run the installer in Terminal.

```sh
curl -fsSL https://raw.githubusercontent.com/tobyhede/infinity-cube/main/release/install.sh | sh
```

Open **InfinityCube** from `~/Applications` in Finder. Choose **New Space** and pick a name and location. Then select **Create Space**. To return to an existing Space, choose **Open Folder…**.

### Browser on macOS or Linux

Install the `infinity-cube` command on an Apple silicon or Intel Mac, or on x86_64 or arm64 Linux. The download includes everything you need to run the app.

```sh
curl -fsSL https://raw.githubusercontent.com/tobyhede/infinity-cube/main/release/install.sh | sh -s -- --cli
```

If the installer prints a line to add to your `PATH`, follow that instruction first. Create a Space in a new folder and open it in your browser.

```sh
infinity-cube init my-space
infinity-cube run my-space
```

For an existing Space, skip `init` and pass its folder to `run`. Linux desktop users can [build the app from source](#building-from-source). Preview downloads cover macOS and Linux. For version selection, upgrades and removal, see the [release guide](release/README.md).

## Use a Space

**Save a starting point.** Preview versions can differ in which files they can open. Keep each Space in its own Git repository and use the build that created it. Before editing, open a terminal in the new Space’s folder and run these commands.

```sh
git init
echo .infinity-cube.lock >> .gitignore
git add -A
git commit -m "New Space"
```

**Write your first Resource.** Select the Resource on the Map. Choose **Edit** on its toolbar, then give it a Title and write some Markdown. Drag the Resource to position it.

**Connect the next idea.** Choose a Graph in the floating toolbar (the Command Dock). Hold Option on macOS or Alt on Linux and drag from a Resource handle to an empty part of the canvas. InfinityCube creates a Resource and connects it to the first one. To connect two existing Resources, drag from a handle on the first to the second.

**Present.** Choose **Present** to follow the selected Graph. Press Right Arrow to follow a connection or Left Arrow to go back. At a fork, use Up or Down Arrow to choose a branch, then Right Arrow to follow it. Press Esc to return to your Map.

See the [presenting controls and Notes window](docs/requirements/navigation.md).

## Running a Space

- InfinityCube saves changes to your Space’s folder about a second after you stop editing. **Persisted** means the edits are on disk. To keep a version you can return to, commit the files in Git.
- Stop InfinityCube before editing files by hand, pulling changes or restoring a commit. A running Space can overwrite changes made outside the app.
- Only one copy of InfinityCube can run a given folder at a time. The lock ends when the process exits. The empty file `.infinity-cube.lock` can stay in the folder.

### Stopping and lost edits

In the desktop app, close the Space window to save pending edits. If a save takes more than ten seconds, choose to keep waiting. Closing without saving discards pending edits. A dialog reports any write failure. If you launched the desktop app from a terminal, close the Space window before ending the terminal process.

For a browser session, press Ctrl-C once in the terminal running the Space. Wait for `Stopped; <dir> holds every edit.` A second Ctrl-C or a power cut can lose pending edits. If the final message says the last edits were not written, it also gives the reason. A crash during a write can leave a mix of old and new files. Git can restore a committed version.

## Downloading a build from main

After CI first passes for a push to `main`, the Release workflow builds that commit. Open its **Build from main** run. Under **Artifacts**, download the Apple silicon disk image (DMG) or the CLI archive for your platform. These testing builds keep the workspace version and expire after three days. The desktop testing build does not check for updates. To switch to a published preview, run the install script or download the published DMG. [Release workflow runs](https://github.com/tobyhede/infinity-cube/actions/workflows/release.yml)

## Building from source

For a Linux desktop app or a local desktop build on macOS, follow the [desktop build instructions](packages/desktop/README.md#build). To build a preview archive, run `pnpm release:build` from the clone. On Linux this also requires `musl-gcc`. On macOS, `pnpm release:build --desktop` builds the disk image.

## Developing InfinityCube

See the [development guide](docs/development.md) for local servers, databases, tests, and package boundaries. From a clone with dependencies installed, use `pnpm cube` to run commands such as `pnpm cube run my-space`.

## Working with Space files

- To inspect or edit a Space by hand, see the [directory format](docs/aggregate-directory.md). Run `infinity-cube check my-space` to validate the files.
- To publish a Space from a public GitHub repository, follow the [Cloudflare deployment guide](docs/deploy-cloudflare.md). Edits made on the published page last until you reload.
- To work with an agent, use the [setup and authoring skills](plugins/infinity-cube/skills/). Agents can also edit a directory through the [local MCP server](docs/aggregate-directory.md#editing-over-mcp).
