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
    /// Whether the database holds any table of its own. `_sqlx_migrations`
    /// is not counted: a run started alongside another can read `recorded`
    /// as false and then see the record the other made under `sqlx`'s lock,
    /// a lock SQLite's migrator does not take at all.
    tables: &'static str,
    /// How a database holding tables but no record is reset.
    reset: &'static str,
}

/// The SQLite schema history, `migrations-sql/sqlite/`.
const SQLITE: History = History {
    migrator: &sqlx::migrate!("../../migrations-sql/sqlite"),
    recorded: "SELECT EXISTS (SELECT 1 FROM sqlite_master WHERE type = 'table' \
               AND name = '_sqlx_migrations')",
    // `_` is a wildcard to LIKE, and SQLite's LIKE ignores case.
    tables: "SELECT EXISTS (SELECT 1 FROM sqlite_master WHERE type = 'table' \
             AND name NOT LIKE 'sqlite\\_%' ESCAPE '\\' \
             AND name <> '_sqlx_migrations')",
    reset: "deleting the file",
};

/// The PostgreSQL schema history, `migrations-sql/postgres/`. `sqlx` makes
/// its record unqualified, so it is found as it would be: through the
/// search path.
const POSTGRES: History = History {
    migrator: &sqlx::migrate!("../../migrations-sql/postgres"),
    recorded: "SELECT to_regclass('_sqlx_migrations') IS NOT NULL",
    tables: "SELECT EXISTS (SELECT 1 FROM pg_catalog.pg_tables \
             WHERE schemaname NOT IN ('pg_catalog', 'information_schema') \
             AND tablename <> '_sqlx_migrations')",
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
            let applied = after - before;
            let migrations = if applied == 1 {
                "migration"
            } else {
                "migrations"
            };
            format!("Applied {applied} {migrations} to {named}; all {total} are applied.")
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

#[cfg(test)]
mod tests {
    use super::*;

    /// What `SQLITE.tables` answers of a database holding only `tables`.
    async fn sqlite_holds_tables(tables: &[&str]) -> bool {
        let mut connection = sqlx::sqlite::SqliteConnectOptions::new()
            .in_memory(true)
            .connect()
            .await
            .unwrap();
        for table in tables {
            sqlx::raw_sql(sqlx::AssertSqlSafe(format!(
                "CREATE TABLE \"{table}\" (id INTEGER)"
            )))
            .execute(&mut connection)
            .await
            .unwrap();
        }
        let held: bool = sqlx::query_scalar(SQLITE.tables)
            .fetch_one(&mut connection)
            .await
            .unwrap();
        connection.close().await.unwrap();
        held
    }

    // Two runs started together: the second reads `recorded` as false, then
    // the first takes the lock and makes `_sqlx_migrations`, which the
    // second's `tables` must not count as a table of the database's own.
    #[tokio::test(flavor = "current_thread")]
    async fn counts_no_sqlx_record_among_a_sqlite_files_tables() {
        assert!(!sqlite_holds_tables(&["_sqlx_migrations"]).await);
    }

    // `_` is a wildcard to LIKE and SQLite's LIKE ignores case, so only the
    // `sqlite_` prefix itself names SQLite's own tables.
    #[tokio::test(flavor = "current_thread")]
    async fn counts_a_table_whose_name_merely_resembles_sqlites_own() {
        for table in ["sqlitex", "sqlite3_cache", "SQLiteData"] {
            assert!(sqlite_holds_tables(&[table]).await, "{table}");
        }
    }

    // As `counts_no_sqlx_record_among_a_sqlite_files_tables`, on the
    // PostgreSQL server `INFINITY_CUBE_POSTGRES_TEST_URL` names, in a
    // database of its own.
    #[tokio::test(flavor = "current_thread")]
    #[ignore = "needs PostgreSQL: INFINITY_CUBE_POSTGRES_TEST_URL"]
    async fn counts_no_sqlx_record_among_a_postgres_databases_tables() {
        let server = url::Url::parse(
            std::env::var("INFINITY_CUBE_POSTGRES_TEST_URL")
                .unwrap()
                .trim(),
        )
        .unwrap();
        let name = format!("cube_cli_unit_{}", std::process::id());
        let mut database = server.clone();
        database.set_path(&format!("/{name}"));
        let mut administer = sqlx::PgConnection::connect(server.as_str()).await.unwrap();
        sqlx::raw_sql(sqlx::AssertSqlSafe(format!("CREATE DATABASE {name}")))
            .execute(&mut administer)
            .await
            .unwrap();
        let held = async {
            let mut connection = sqlx::PgConnection::connect(database.as_str()).await?;
            sqlx::raw_sql("CREATE TABLE _sqlx_migrations (version int8)")
                .execute(&mut connection)
                .await?;
            let held: bool = sqlx::query_scalar(POSTGRES.tables)
                .fetch_one(&mut connection)
                .await?;
            connection.close().await?;
            Ok::<bool, sqlx::Error>(held)
        }
        .await;
        sqlx::raw_sql(sqlx::AssertSqlSafe(format!(
            "DROP DATABASE IF EXISTS {name} WITH (FORCE)"
        )))
        .execute(&mut administer)
        .await
        .unwrap();
        administer.close().await.unwrap();
        assert!(!held.unwrap());
    }
}
