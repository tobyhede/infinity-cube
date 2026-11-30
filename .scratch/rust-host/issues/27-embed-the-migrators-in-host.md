# 27 — Move the migrators into their own crate

**Status:** ready-for-agent

**Category:** refactor

**Blocked by:** 16 (PR #596). Lands as its own PR, stacked on #596.

**What to build:** Move the embedded schema history out of `crates/cli/src/migrate.rs` into a crate of its own, `crates/migrations`, so every Rust test sets its database up with the migrator the binary ships, not `Migrator::new(path)` read from disk at runtime, and only the CLI builds a migrator into what it ships. Behaviour does not change: `infinity-cube migrate` stays the only caller (ADR 0174, ST-125), and no ADR is needed, since neither ADR 0174 nor ST-125 says where the code lives. Decided with the maintainer on 2026-11-29 (the `/simplify` review of PR #596 raised it; the grilling settled the points below), and amended on 2026-11-30 from `host` to a crate of its own (Comments).

- [x] `migrations` exports the embedded migrators, `SQLITE` and `POSTGRES` (`sqlx::migrate!` over `migrations-sql/{sqlite,postgres}`), with no cargo feature. Only `migrations` enables `sqlx`'s `macros` and `migrate`; `host` and the CLI's own `sqlx` lose them. A doc comment says only `infinity-cube migrate` calls them outside test setup.
- [x] `crates/migrations/build.rs` has `cargo::rerun-if-changed` on `migrations-sql/sqlite` and `migrations-sql/postgres`, which `sqlx::migrate!` cannot ask for on stable Rust; the line leaves `crates/cli/build.rs`.
- [x] `migrations` exports one function per store for the CLI, taking `&SqlitePath` or `&DatabaseUrl`: it opens the connection (`DatabaseUrl::connect_options`, in `host`, for PostgreSQL), refuses a database holding tables but no `_sqlx_migrations`, applies the history, closes, and answers `{ applied, total }` or a typed error. `migrate.rs` keeps only reading the environment and wording the outcome; its messages and exit codes do not change (`crates/cli/tests/migrate.rs`, `migrate_postgres.rs` hold them).
- [x] The CLI depends on `migrations`; `host` and the desktop shell only as a dev-dependency, so neither compiles `sqlx`'s macros into what it ships (`cargo tree -e normal,build`).
- [x] All six Rust test helpers take the embedded migrators: `crates/host/src/sql/tests.rs`, `crates/host/tests/sqlite_support/mod.rs`, `crates/host/tests/postgres_support/mod.rs`, `crates/cli/tests/serve.rs`, `crates/cli/tests/common/postgres.rs` and `packages/desktop/src-tauri/src/test_support.rs`.
- [x] `postgres_support::template_name()` hashes the embedded `POSTGRES` migrator's versions and checksums instead of the files on disk, so a template's name and content come from the same bytes and a stale binary cannot leave a template on the shared server named for a schema it does not hold.
- [x] Storage ST-125 still reads true (it says `infinity-cube migrate` embeds the files, not where); `docs/agents/architecture.md` names the crate and who depends on it.

Not here: the TypeScript test setup (28) and a desktop migration on request (29). PR #600 builds this.

## Comments

### Own crate (2026-11-30)

The maintainer chose to move the migrators out of `host` into a crate of their own, `crates/migrations`, after the `/simplify` review of PR #600 found that embedding them in `host` made every build linking `host` compile `sqlx`'s macros and a second bundled SQLite, the desktop shell's release build among them. The brief above is amended to match. Still no cargo feature and no ADR.
