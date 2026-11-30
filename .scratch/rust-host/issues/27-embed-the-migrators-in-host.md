# 27 — Embed the migrators in `host`

**Status:** ready-for-agent

**Category:** refactor

**Blocked by:** 16 (PR #596). Lands as its own PR, stacked on #596.

**What to build:** Move the embedded schema history out of `crates/cli/src/migrate.rs` into `crates/host`, so the stores' schema lives beside the stores and every Rust test sets its database up with the migrator the binary ships, not `Migrator::new(path)` read from disk at runtime. Behaviour does not change: `infinity-cube migrate` stays the only caller (ADR 0174, ST-125), and no ADR is needed, since neither ADR 0174 nor ST-125 says where the code lives. Decided with the maintainer on 2026-11-29 (the `/simplify` review of PR #596 raised it; the grilling settled the points below).

- [ ] `host` exports the embedded migrators, `SQLITE` and `POSTGRES` (`sqlx::migrate!` over `migrations-sql/{sqlite,postgres}`), unconditionally: no cargo feature. `host`'s `sqlx` gains `migrate` and `macros`; the CLI's own `sqlx` dependency loses them if nothing else needs them. A doc comment on the migrators says only `infinity-cube migrate` calls them outside test setup.
- [ ] `crates/host/build.rs` has `cargo::rerun-if-changed=../../migrations-sql`, which `sqlx::migrate!` cannot ask for on stable Rust; the line leaves `crates/cli/build.rs`.
- [ ] `host` exports one function per store for the CLI, taking `&SqlitePath` or `&DatabaseUrl`: it opens the connection (`DatabaseUrl::connect_options` for PostgreSQL), refuses a database holding tables but no `_sqlx_migrations`, applies the history, closes, and answers `{ applied, total }` or a typed error. `migrate.rs` keeps only reading the environment and wording the outcome; its messages and exit codes do not change (`crates/cli/tests/migrate.rs`, `migrate_postgres.rs` hold them).
- [ ] All six Rust test helpers take the embedded migrators: `crates/host/src/sql/tests.rs`, `crates/host/tests/sqlite_support/mod.rs`, `crates/host/tests/postgres_support/mod.rs`, `crates/cli/tests/serve.rs`, `crates/cli/tests/common/postgres.rs` and `packages/desktop/src-tauri/src/test_support.rs`.
- [ ] `postgres_support::template_name()` hashes the embedded `POSTGRES` migrator's versions and checksums instead of the files on disk, so a template's name and content come from the same bytes and a stale binary cannot leave a template on the shared server named for a schema it does not hold.
- [ ] Storage ST-125 still reads true; update it only if it names where the migrator is embedded.

Not here: the TypeScript test setup (28) and a desktop migration on request (29).

## Comments

### Own crate (2026-11-30)

The maintainer chose to move the migrators out of `host` into a crate of their own, `crates/migrations`, after the `/simplify` review of PR #600 found that embedding them in `host` made every build linking `host` compile `sqlx`'s macros and a second bundled SQLite, the desktop shell's release build among them. Read "`host` exports" above as "`migrations` exports": `SQLITE`, `POSTGRES`, `migrate_sqlite`, `migrate_postgres`, `Migrated` and `MigrationError` live there, with the `build.rs` rerun lines, and `DatabaseUrl::connect_options` stays in `host`. The CLI depends on `migrations`; `host` and the desktop shell only as a dev-dependency, so neither ships a migrator or compiles a `sqlx` macro. Still no cargo feature and no ADR.
