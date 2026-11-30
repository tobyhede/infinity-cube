# 28 — Template databases for test setup

**Status:** needs-triage

**Category:** enhancement

**Blocked by:** 16 (PR #596).

**What to build:** Make "migrate once, copy per test" the long-term way every suite gets a migrated database, as `crates/host/tests/postgres_support/mod.rs` already does for PostgreSQL (one template per migration set, built once under an advisory lock, cloned with `CREATE DATABASE … TEMPLATE`) and `scripts/persistence-cost/targets.ts` does for SQLite (migrate one file, copy it per target). Raised by the `/simplify` review of PR #596; the maintainer asked on 2026-11-29 for templates to be followed up as the long-term solution.

Today:

- `test/support/sqlite-harness.ts` spawns `cargo run -p infinity-cube --locked -q -- migrate --store sqlite` for every case. `test/integration/sqlite-space-repository.test.ts` builds a harness per contract case (about 88), and the CLI, HTTP, contention and differential suites call it too, so a `test:integration:sqlite` run starts Cargo well over a hundred times, each a few hundred milliseconds to a second, though the job has already built the binary.
- `test/support/postgres-rows.ts` runs each `migrations-sql/postgres/*.sql` file as raw SQL in sorted order: a third migrator, which writes no `_sqlx_migrations`, so its databases are not what `infinity-cube migrate` leaves.

To decide in triage:

- [ ] SQLite: one template file per run (vitest `globalSetup` or `beforeAll`), migrated by `infinity-cube migrate`, copied per case; and whether to spawn the built binary directly rather than through `cargo run`.
- [ ] PostgreSQL TypeScript suites: clone a template migrated by `infinity-cube migrate`, sharing `postgres_support`'s naming and lock or a TypeScript twin of them, so `postgres-rows.ts` stops applying the files itself.
- [ ] How a template is named so a changed migration gets a fresh one (27 names the Rust template from the embedded migrator's checksums), and who drops stale templates on the shared CI server.
- [ ] Whether the Rust CLI and desktop test helpers, which migrate a fresh database per test, move to templates too.
