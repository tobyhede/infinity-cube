//! `migrate --store <sqlite|postgres>`: apply the plain-SQL migrations under
//! `migrations-sql/`, embedded in the binary, with `sqlx`'s migrator, the one
//! migrator of both databases (ADR 0174), and exit zero once every one is
//! applied. A second run applies nothing and exits zero.
//!
//! `--store sqlite` migrates the file `SQLITE_PATH` names, by migration's
//! path rules (Storage ST-126 as ADR 0174 amends it): an unset or blank
//! value, a relative path and a missing or unwritable parent are refused, and
//! a missing file is created. `--store postgres` migrates the database
//! `DATABASE_URL` names, read as `serve` reads it (ADR 0177); the URL is never
//! written out.
//!
//! A database holding tables but no `_sqlx_migrations`, as one Prisma Next
//! migrated does, is refused, saying to reset it: nothing adopts it, since
//! applying every migration over its tables would fail part-way or, worse,
//! succeed over a schema no record describes.
//!
//! Everything it says is on standard error, and a refusal or failure exits one.

use std::process::ExitCode;

use host::DATABASE_URL;
use sqlx::migrate::{Migrate, Migrator};
use sqlx::{Acquire, ConnectOptions as _, Connection, Database, Executor, FromRow};

use crate::arguments::Store;
use crate::output::say;
use crate::serve::{database_url, sqlite_path};

/// One database's schema history and how its catalog is asked about it.
struct History {
    /// The migrations, embedded from `migrations-sql/`.
    migrator: &'static Migrator,
    /// Whether the database holds `sqlx`'s record, `_sqlx_migrations`.
    recorded: &'static str,
    /// Whether the database holds any table of its own.
    tables: &'static str,
    /// How a database holding tables but no record is reset.
    reset: &'static str,
}

/// The SQLite schema history, `migrations-sql/sqlite/`.
const SQLITE: History = History {
    migrator: &sqlx::migrate!("../../migrations-sql/sqlite"),
    recorded: "SELECT EXISTS (SELECT 1 FROM sqlite_master WHERE type = 'table' \
               AND name = '_sqlx_migrations')",
    tables: "SELECT EXISTS (SELECT 1 FROM sqlite_master WHERE type = 'table' \
             AND name NOT LIKE 'sqlite_%')",
    reset: "deleting the file",
};

/// The PostgreSQL schema history, `migrations-sql/postgres/`. `sqlx` makes
/// its record unqualified, so it is found as it would be: through the
/// search path.
const POSTGRES: History = History {
    migrator: &sqlx::migrate!("../../migrations-sql/postgres"),
    recorded: "SELECT to_regclass('_sqlx_migrations') IS NOT NULL",
    tables: "SELECT EXISTS (SELECT 1 FROM pg_catalog.pg_tables \
             WHERE schemaname NOT IN ('pg_catalog', 'information_schema'))",
    reset: "dropping and recreating the database or every table in it",
};

/// How many migrations the record says are applied, in either database.
const APPLIED: &str = "SELECT count(*) FROM _sqlx_migrations WHERE success";

/// Migrate the database `store` names, answering the exit code.
pub(crate) async fn migrate(store: Store) -> ExitCode {
    let outcome = match store {
        Store::Sqlite => sqlite().await,
        Store::Postgres => postgres().await,
    };
    match outcome {
        Ok(said) => {
            say(&said);
            ExitCode::SUCCESS
        }
        Err(refused) => {
            say(&refused);
            ExitCode::FAILURE
        }
    }
}

/// Migrate the file `SQLITE_PATH` names.
async fn sqlite() -> Result<String, String> {
    let path = sqlite_path(std::env::var_os("SQLITE_PATH").as_deref())?;
    let named = format!("the SQLite file {}", path.as_path().display());
    let connection = sqlx::sqlite::SqliteConnectOptions::new()
        .filename(path.as_path())
        .create_if_missing(true)
        .connect()
        .await
        .map_err(|error| format!("Could not open {named}: {error}"))?;
    migrate_closing::<sqlx::Sqlite>(connection, &SQLITE, &named).await
}

/// Migrate the database `DATABASE_URL` names.
async fn postgres() -> Result<String, String> {
    let options = database_url()?
        .connect_options()
        .map_err(|error| error.to_string())?;
    let named = format!("the PostgreSQL database {DATABASE_URL} names");
    let connection = options
        .connect()
        .await
        .map_err(|error| format!("Could not connect to {named}: {error}"))?;
    migrate_closing::<sqlx::Postgres>(connection, &POSTGRES, &named).await
}

/// Migrate `named` over `connection` by `history`, then close it: refuse it
/// when it holds tables but no record, else apply what the record lacks and
/// say how many.
async fn migrate_closing<DB>(
    mut connection: DB::Connection,
    history: &History,
    named: &str,
) -> Result<String, String>
where
    DB: Database,
    DB::Connection: Migrate,
    DB::Arguments: sqlx::IntoArguments<DB>,
    for<'c> &'c mut DB::Connection: Executor<'c, Database = DB>
        + Acquire<'c, Database = DB, Connection = &'c mut DB::Connection>,
    (bool,): for<'r> FromRow<'r, DB::Row>,
    (i64,): for<'r> FromRow<'r, DB::Row>,
{
    let failed = |error: sqlx::Error| format!("Could not read {named}: {error}");
    let outcome = async {
        let recorded: bool = sqlx::query_scalar(history.recorded)
            .fetch_one(&mut connection)
            .await
            .map_err(failed)?;
        let before: i64 = if recorded {
            sqlx::query_scalar(APPLIED)
                .fetch_one(&mut connection)
                .await
                .map_err(failed)?
        } else {
            let tables: bool = sqlx::query_scalar(history.tables)
                .fetch_one(&mut connection)
                .await
                .map_err(failed)?;
            if tables {
                return Err(unrecorded(named, history.reset));
            }
            0
        };
        history
            .migrator
            .run(&mut connection)
            .await
            .map_err(|error| format!("Could not migrate {named}: {error}"))?;
        let after: i64 = sqlx::query_scalar(APPLIED)
            .fetch_one(&mut connection)
            .await
            .map_err(failed)?;
        let total = history.migrator.iter().count();
        Ok(if after == before {
            format!("Every migration is already applied to {named}; applied nothing.")
        } else {
            format!(
                "Applied {} migrations to {named}; all {total} are applied.",
                after - before
            )
        })
    }
    .await;
    let closed = connection.close().await;
    let said = outcome?;
    closed.map_err(|error| format!("Could not close {named}: {error}"))?;
    Ok(said)
}

/// The refusal of `named`, a database holding tables but no record of
/// `sqlx`'s, which `reset` would empty.
fn unrecorded(named: &str, reset: &str) -> String {
    let mut letters = named.chars();
    let named: String = letters
        .next()
        .map(|first| first.to_uppercase().chain(letters).collect())
        .unwrap_or_default();
    format!(
        "{named} holds tables but no _sqlx_migrations, so infinity-cube migrate did not migrate it, and nothing adopts it. Reset it, {reset}, then migrate again."
    )
}
