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

use std::ffi::OsStr;
use std::process::ExitCode;

use host::{DATABASE_URL, DatabaseUrl, SqlitePath, postgres_connect_options};
use sqlx::migrate::Migrator;
use sqlx::{ConnectOptions as _, Connection as _};

use crate::arguments::Store;
use crate::output::say;
use crate::serve::database_url;

/// The PostgreSQL schema history, `migrations-sql/postgres/`.
static POSTGRES: Migrator = sqlx::migrate!("../../migrations-sql/postgres");

/// The SQLite schema history, `migrations-sql/sqlite/`.
static SQLITE: Migrator = sqlx::migrate!("../../migrations-sql/sqlite");

/// The table `sqlx` records each applied migration in.
const RECORD: &str = "_sqlx_migrations";

/// Migrate the database `store` names, answering the exit code.
pub(crate) async fn migrate(store: Store) -> ExitCode {
    let outcome = match store {
        Store::Sqlite => sqlite(std::env::var_os("SQLITE_PATH").as_deref()).await,
        Store::Postgres => match database_url() {
            Ok(url) => postgres(&url).await,
            Err(refused) => Err(refused),
        },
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

/// What a run that applied `applied` of the history's `total` migrations to
/// `named` says.
fn applied_message(named: &str, applied: i64, total: usize) -> String {
    if applied == 0 {
        format!("Every migration is already applied to {named}; applied nothing.")
    } else {
        format!("Applied {applied} migrations to {named}; all {total} are applied.")
    }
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
        "{named} holds tables but no {RECORD}, so infinity-cube migrate did not migrate it, and nothing adopts it. Reset it, {reset}, then migrate again."
    )
}

/// Migrate the file `value`, `SQLITE_PATH`'s value, names.
async fn sqlite(value: Option<&OsStr>) -> Result<String, String> {
    let value = value
        .map(|value| {
            value
                .to_str()
                .ok_or_else(|| format!("SQLITE_PATH must be UTF-8: {}", value.display()))
        })
        .transpose()?;
    let path = SqlitePath::from_variable(value).map_err(|error| error.to_string())?;
    let named = format!("the SQLite file {}", path.as_path().display());
    let mut connection = sqlx::sqlite::SqliteConnectOptions::new()
        .filename(path.as_path())
        .create_if_missing(true)
        .connect()
        .await
        .map_err(|error| format!("Could not open {named}: {error}"))?;
    let outcome = sqlite_on(&mut connection, &named).await;
    let closed = connection.close().await;
    let said = outcome?;
    closed.map_err(|error| format!("Could not close {named}: {error}"))?;
    Ok(said)
}

async fn sqlite_on(connection: &mut sqlx::SqliteConnection, named: &str) -> Result<String, String> {
    let failed = |error: sqlx::Error| format!("Could not read {named}: {error}");
    let recorded: bool = sqlx::query_scalar(
        "SELECT EXISTS (SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?1)",
    )
    .bind(RECORD)
    .fetch_one(&mut *connection)
    .await
    .map_err(failed)?;
    let applied = async |connection: &mut sqlx::SqliteConnection| {
        sqlx::query_scalar::<_, i64>(APPLIED)
            .fetch_one(connection)
            .await
            .map_err(failed)
    };
    let before = if recorded {
        applied(&mut *connection).await?
    } else {
        let tables: bool = sqlx::query_scalar(
            "SELECT EXISTS (SELECT 1 FROM sqlite_master WHERE type = 'table' \
             AND name NOT LIKE 'sqlite_%')",
        )
        .fetch_one(&mut *connection)
        .await
        .map_err(failed)?;
        if tables {
            return Err(unrecorded(named, "deleting the file"));
        }
        0
    };
    SQLITE
        .run(&mut *connection)
        .await
        .map_err(|error| format!("Could not migrate {named}: {error}"))?;
    let after = applied(&mut *connection).await?;
    Ok(applied_message(
        named,
        after - before,
        SQLITE.iter().count(),
    ))
}

/// How many migrations the record says are applied, in either database.
const APPLIED: &str = "SELECT count(*) FROM _sqlx_migrations WHERE success";

/// Migrate the database `url` names.
async fn postgres(url: &DatabaseUrl) -> Result<String, String> {
    let named = format!("the PostgreSQL database {DATABASE_URL} names");
    let pgsslmode = std::env::var("PGSSLMODE").ok();
    let options =
        postgres_connect_options(url.as_str(), pgsslmode.as_deref()).map_err(|e| e.to_string())?;
    let mut connection = options
        .connect()
        .await
        .map_err(|error| format!("Could not connect to {named}: {error}"))?;
    let outcome = postgres_on(&mut connection, &named).await;
    let closed = connection.close().await;
    let said = outcome?;
    closed.map_err(|error| format!("Could not close {named}: {error}"))?;
    Ok(said)
}

async fn postgres_on(connection: &mut sqlx::PgConnection, named: &str) -> Result<String, String> {
    let failed = |error: sqlx::Error| format!("Could not read {named}: {error}");
    // `sqlx` makes its record unqualified, so it is found as it would be:
    // through the search path.
    let recorded: bool = sqlx::query_scalar("SELECT to_regclass($1) IS NOT NULL")
        .bind(RECORD)
        .fetch_one(&mut *connection)
        .await
        .map_err(failed)?;
    let applied = async |connection: &mut sqlx::PgConnection| {
        sqlx::query_scalar::<_, i64>(APPLIED)
            .fetch_one(connection)
            .await
            .map_err(failed)
    };
    let before = if recorded {
        applied(&mut *connection).await?
    } else {
        let tables: bool = sqlx::query_scalar(
            "SELECT EXISTS (SELECT 1 FROM pg_catalog.pg_tables \
             WHERE schemaname NOT IN ('pg_catalog', 'information_schema'))",
        )
        .fetch_one(&mut *connection)
        .await
        .map_err(failed)?;
        if tables {
            return Err(unrecorded(
                named,
                "dropping and recreating the database or every table in it",
            ));
        }
        0
    };
    POSTGRES
        .run(&mut *connection)
        .await
        .map_err(|error| format!("Could not migrate {named}: {error}"))?;
    let after = applied(&mut *connection).await?;
    Ok(applied_message(
        named,
        after - before,
        POSTGRES.iter().count(),
    ))
}
