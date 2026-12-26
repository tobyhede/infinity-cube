# Developing InfinityCube

From the InfinityCube clone, run `mise install` to install the Node and pnpm versions pinned in [mise.toml](../mise.toml). Follow [Set up mise shims](../AGENTS.md#set-up-mise-shims) so your shell uses the pinned tools. Then run `pnpm install`.

Read [`AGENTS.md`](../AGENTS.md) before changing code. It routes coding agents to the relevant requirements and engineering guides and defines what "done" means here. The `shadcn-first-ui` and `shadcn` skills are for developing InfinityCube's own UI. The requirements in [`docs/requirements/`](requirements/) say what each area does and name the tests for each requirement.

## Development servers

Local PostgreSQL also needs Docker Engine or Docker Desktop with Compose v2.

Each script runs Vite, for the browser code and its hot reload, in front of the Rust CLI, which answers every server request. The scripts start the CLI and never build it, so build it first, and again after you change or pull Rust code:

```sh
cargo build -p infinity-cube --locked
```

Then start one:

```sh
pnpm dev             # PostgreSQL-backed, http://localhost:5173 (database must be up and migrated); edits outlive a restart
pnpm dev:new         # a new Space, http://localhost:5174; edits survive a reload, not a restart
pnpm dev:fixture     # a copy of the tracked fixture, http://localhost:5175; edits survive a reload, not a restart
pnpm dev:roadmap     # a copy of the generated roadmap Space, http://localhost:5176; edits survive a reload, not a restart
```

A script whose port is taken stops rather than moving to another. Ctrl-C stops both processes and removes the temporary copy.

## Verify

```sh
pnpm verify         # the whole static bar and the unit and property tests, as package.json lists them
pnpm e2e            # Playwright flows, each test on its own isolated server
pnpm e2e:fixture    # only the scenarios backed by the tracked fixture
```

The Playwright commands need their browsers once: `pnpm exec playwright install chromium webkit`. `pnpm e2e` runs each flow in Chromium and in WebKit, the engine the macOS and Linux desktop applications draw in; `pnpm e2e:fixture` runs Chromium only. They also run the Rust CLI and never build it, so build it first, and again after a Rust change: `cargo build -p infinity-cube --locked`. See [the CI workflow](../.github/workflows/ci.yml) for the full set of checks.

## Local PostgreSQL

Local PostgreSQL is optional. `pnpm verify` and `pnpm e2e` do not need it.

1. Copy the credential-free template: `cp .env.example .env`. In `.env`, choose a URL-safe password and use it in both blank values:

   ```dotenv
   POSTGRES_PASSWORD=<your-local-password>
   DATABASE_URL=postgresql://infinity_cube:<your-local-password>@127.0.0.1:55432/infinity_cube
   ```

2. Start PostgreSQL 17.5, migrate the database, run the restart proof against it, and stop the container:

   ```sh
   pnpm postgres:up
   mise run migrate postgres
   cargo build -p infinity-cube --locked
   pnpm --filter @project/app exec vite build
   pnpm e2e:postgres
   pnpm postgres:down
   ```

   Done when the proof passes and `postgres:down` exits zero. The proof replaces everything the database holds. The migration runs with the Rust toolchain pinned in [rust-toolchain.toml](../rust-toolchain.toml). A database created by the old Prisma Next migrator needs a fresh database or a backup and reset before the Rust migrator can manage it.

3. To run the Rust host's own PostgreSQL tests, name the server in `INFINITY_CUBE_POSTGRES_TEST_URL`, with a role that may create databases, as Compose's `POSTGRES_USER` may:

   ```sh
   INFINITY_CUBE_POSTGRES_TEST_URL=<server> cargo nextest run -p host --run-ignored only -E 'binary(/^postgres/)'
   ```

   Each test creates a database of its own and drops it.

`pnpm postgres:down` keeps the named data volume. `docker compose down --volumes` deletes local database state.

## Local SQLite

SQLite is an opt-in, file-backed development host beside PostgreSQL, not a replacement for it.

```sh
pnpm dev:sqlite   # build the Rust CLI first; app at http://localhost:5177, file at .scratch/sqlite/infinity-cube.db
```

- **`SQLITE_PATH` is an absolute path** to a file in a local directory you own (`pnpm dev:sqlite` has its own default). Run `mise run migrate sqlite` on it before `infinity-cube import` or `infinity-cube export`.
- **One InfinityCube process per file.** Stop `pnpm dev:sqlite` before running `infinity-cube import --store sqlite` or `infinity-cube export --store sqlite` on the same file.
- **To back up**, stop the host and copy the file, or use `sqlite3 infinity-cube.db ".backup copy.db"`.

The [Storage requirements' SQLite host rules](requirements/storage.md#the-sqlite-host) say what each refusal answers and what happens when two processes meet.

## Importing and Exporting a database

The `infinity-cube` command moves a complete [Aggregate directory](aggregate-directory.md) in and out of a database, always the whole aggregate. From the clone, `cargo build -p infinity-cube --locked` writes it to `target/debug/infinity-cube`.

```sh
infinity-cube export ./my-aggregate --store postgres                       # write the complete stored aggregate
infinity-cube import ./my-aggregate --store postgres                       # initialize an empty repository from it
infinity-cube import ./my-aggregate --store postgres --dangerous-replace   # replace the stored aggregate outright
```

Both verbs need `--store`: `postgres` reaches the database `DATABASE_URL` names, and `sqlite` the file `SQLITE_PATH` names. A host initializes an empty database when it starts, so importing into a database a host has run needs `--dangerous-replace`. The [Storage requirements' Import rules](requirements/storage.md#import) say when `import` refuses and what replacing does.

An exported directory is the only way to move an aggregate between the two databases:

```sh
infinity-cube export ./my-aggregate --store postgres                                              # from PostgreSQL
SQLITE_PATH=/absolute/path/infinity-cube.db infinity-cube import ./my-aggregate --store sqlite   # into an empty, migrated SQLite file
```

## Architecture

A pnpm workspace of `@project/*` packages and a Cargo workspace of Rust crates, with strict TypeScript and enforced package boundaries. Domain logic stays out of React, React Flow stays in its adapter, and app wiring stays in `@project/app`. [Package boundaries](agents/architecture.md) describes ownership and import enforcement.

## Preview builds

From the clone, run `pnpm release:build` with the Node and pnpm versions in `mise.toml`, and Rust installed through rustup. Linux builds also need `musl-gcc` from the `musl-tools` package on Debian or Ubuntu.

The script installs dependencies and embeds the browser app in the release binary. For a native build, it runs `--version`, creates a Space with `init`, and validates it with `check`. Look in `target/preview-build/` for the archive and `SHA256SUMS`. The script prints a command to install the archive. To select another target or output folder, pass `--target <triple>` or `--out <dir>`.

On macOS, `pnpm release:build --desktop` produces the disk image. For a signed update bundle and `latest.json`, the release job supplies `TAURI_SIGNING_PRIVATE_KEY` and `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`. See the [build script](../release/build.sh) and [release workflow](../.github/workflows/release.yml).
