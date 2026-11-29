# Plain-SQL migrations

The one schema history of each database (ADR 0174, Storage ST-125): `postgres/` for PostgreSQL and `sqlite/` for SQLite, in the layout `sqlx`'s migrator reads, a whole-number version and a description per file (`<version>_<description>.sql`, the version a `YYYYMMDDHHMM` timestamp).

`infinity-cube migrate --store <postgres|sqlite>` embeds these files and applies them with `sqlx`'s migrator, recording each in `_sqlx_migrations`; it is the only migrator, for the TypeScript hosts' databases too. From a clone, run it as `cargo run -p infinity-cube --locked -q -- migrate --store <postgres|sqlite>`.

A schema change is a new file in each of `postgres/` and `sqlite/`, each statement ended by `;` and separated by a blank line. A migration is history and is never rewritten: `sqlx` refuses a database whose applied file has changed.

Until the TypeScript server is retired (rust-host 20), the same change updates the Prisma Next contract the TypeScript runtime queries through and regenerates it (`pnpm contract:emit`, `pnpm contract:emit:sqlite`). CI's `postgres` and `sqlite` jobs migrate with the Rust binary and then run `prisma-next db verify --schema-only` against the result, which fails when a table or column the contract declares is missing or differs.
