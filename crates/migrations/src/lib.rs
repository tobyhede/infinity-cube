//! The schema history of both databases, the plain-SQL files under
//! `migrations-sql/` embedded with `sqlx`'s migrator, the one migrator of
//! both (ADR 0174), and the migration `infinity-cube migrate` runs over it.
//!
//! Only `infinity-cube migrate` migrates (ADR 0174, Storage ST-125): no host
//! migrates on start and the desktop shell migrates nothing (ADR 0181), so
//! [`migrate_sqlite`] and [`migrate_postgres`] have that one caller, and
//! [`SQLITE`] and [`POSTGRES`] are otherwise read only by test setup, which
//! leaves a database as the command would. It is a crate of its own so that
//! only the CLI builds it into what it ships: `host` and the desktop shell
//! depend on it for test setup alone, and built on their own compile no
//! `sqlx` macro. A build that also selects the CLI, as a build of every
//! crate does, unifies their `sqlx` features, so it compiles the macros for
//! all.
//!
//! A database holding tables but no `_sqlx_migrations`, as one Prisma Next
//! migrated does, is refused: nothing adopts it, since applying every
//! migration over its tables would fail part-way or, worse, succeed over a
//! schema no record describes.

use sqlx::migrate::{Migrate, MigrateError, Migrator};
use sqlx::{Acquire, ConnectOptions as _, Connection, Database, Executor, FromRow};

use host::{DatabaseUrl, PostgresUrlError, SqlitePath};

/// The SQLite schema history, `migrations-sql/sqlite/`. Outside test setup
/// only `infinity-cube migrate` runs it, through [`migrate_sqlite`].
pub static SQLITE: Migrator = sqlx::migrate!("../../migrations-sql/sqlite");

/// The PostgreSQL schema history, `migrations-sql/postgres/`. Outside test
/// setup only `infinity-cube migrate` runs it, through [`migrate_postgres`].
pub static POSTGRES: Migrator = sqlx::migrate!("../../migrations-sql/postgres");

/// What a migration did; every migration of the history is applied after it.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Migrated {
    /// How many migrations this run applied.
    pub applied: usize,
    /// How many migrations the history holds.
    pub total: usize,
}

/// Why a migration did not finish. A refusal or a failure before
/// [`Migrate`](Self::Migrate) applied no migration, though SQLite's may have
/// created the missing file it opened.
#[derive(Debug, thiserror::Error)]
pub enum MigrationError {
    /// The URL cannot be connected to as written.
    #[error(transparent)]
    Url(#[from] PostgresUrlError),
    /// The database could not be opened or connected to.
    #[error("could not open or connect")]
    Connect(#[source] sqlx::Error),
    /// The database holds tables but no `_sqlx_migrations`.
    #[error("holds tables but no _sqlx_migrations")]
    Unrecorded,
    /// The catalog or the record could not be read.
    #[error("could not read")]
    Read(#[source] sqlx::Error),
    /// The migrator failed.
    #[error("could not migrate")]
    Migrate(#[source] MigrateError),
    /// Every migration was applied, but the connection did not close cleanly.
    #[error("could not close")]
    Close(#[source] sqlx::Error),
}

/// One database's history and how its catalog is asked about it.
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
}

static SQLITE_HISTORY: History = History {
    migrator: &SQLITE,
    recorded: "SELECT EXISTS (SELECT 1 FROM sqlite_master WHERE type = 'table' \
               AND name = '_sqlx_migrations')",
    // `_` is a wildcard to LIKE, and SQLite's LIKE ignores case.
    tables: "SELECT EXISTS (SELECT 1 FROM sqlite_master WHERE type = 'table' \
             AND name NOT LIKE 'sqlite\\_%' ESCAPE '\\' \
             AND name <> '_sqlx_migrations')",
};

static POSTGRES_HISTORY: History = History {
    migrator: &POSTGRES,
    // `sqlx` makes its record unqualified, so it is found as it would be:
    // through the search path.
    recorded: "SELECT to_regclass('_sqlx_migrations') IS NOT NULL",
    tables: "SELECT EXISTS (SELECT 1 FROM pg_catalog.pg_tables \
             WHERE schemaname NOT IN ('pg_catalog', 'information_schema') \
             AND tablename <> '_sqlx_migrations')",
};

/// How many migrations the record says are applied, in either database.
const APPLIED: &str = "SELECT count(*) FROM _sqlx_migrations WHERE success";

/// Migrate the SQLite file `path` names, creating it when missing.
///
/// # Errors
///
/// [`MigrationError`] when the file cannot be opened, is refused, its
/// catalog or record cannot be read, it fails to migrate, or it does not
/// close cleanly.
pub async fn migrate_sqlite(path: &SqlitePath) -> Result<Migrated, MigrationError> {
    let connection = sqlx::sqlite::SqliteConnectOptions::new()
        .filename(path.as_path())
        .create_if_missing(true)
        .connect()
        .await
        .map_err(MigrationError::Connect)?;
    migrate_closing::<sqlx::Sqlite>(connection, &SQLITE_HISTORY).await
}

/// Migrate the PostgreSQL database `url` names, connecting as
/// [`DatabaseUrl::connect_options`] says.
///
/// # Errors
///
/// [`MigrationError`] when `url` cannot be connected to, the database is
/// refused, its catalog or record cannot be read, it fails to migrate, or
/// the connection does not close cleanly.
pub async fn migrate_postgres(url: &DatabaseUrl) -> Result<Migrated, MigrationError> {
    let connection = url
        .connect_options()?
        .connect()
        .await
        .map_err(MigrationError::Connect)?;
    migrate_closing::<sqlx::Postgres>(connection, &POSTGRES_HISTORY).await
}

/// Migrate over `connection` by `history`, then close it: refuse a database
/// holding tables but no record, else apply what the record lacks.
async fn migrate_closing<DB>(
    mut connection: DB::Connection,
    history: &History,
) -> Result<Migrated, MigrationError>
where
    DB: Database,
    DB::Connection: Migrate,
    DB::Arguments: sqlx::IntoArguments<DB>,
    for<'c> &'c mut DB::Connection: Executor<'c, Database = DB>
        + Acquire<'c, Database = DB, Connection = &'c mut DB::Connection>,
    (bool,): for<'r> FromRow<'r, DB::Row>,
    (i64,): for<'r> FromRow<'r, DB::Row>,
{
    let outcome = async {
        let recorded: bool = sqlx::query_scalar(history.recorded)
            .fetch_one(&mut connection)
            .await
            .map_err(MigrationError::Read)?;
        let before: i64 = if recorded {
            sqlx::query_scalar(APPLIED)
                .fetch_one(&mut connection)
                .await
                .map_err(MigrationError::Read)?
        } else {
            let tables: bool = sqlx::query_scalar(history.tables)
                .fetch_one(&mut connection)
                .await
                .map_err(MigrationError::Read)?;
            if tables {
                return Err(MigrationError::Unrecorded);
            }
            0
        };
        history
            .migrator
            .run(&mut connection)
            .await
            .map_err(MigrationError::Migrate)?;
        let after: i64 = sqlx::query_scalar(APPLIED)
            .fetch_one(&mut connection)
            .await
            .map_err(MigrationError::Read)?;
        Ok(Migrated {
            // The record only grows, so `after` is never below `before`.
            applied: usize::try_from(after - before).unwrap_or_default(),
            total: history.migrator.iter().count(),
        })
    }
    .await;
    let closed = connection.close().await;
    let migrated = outcome?;
    closed.map_err(MigrationError::Close)?;
    Ok(migrated)
}

#[cfg(test)]
mod tests {
    use super::*;

    /// What `SQLITE_HISTORY.tables` answers of a database holding only `tables`.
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
        let held: bool = sqlx::query_scalar(SQLITE_HISTORY.tables)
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
        let name = format!("cube_migrations_unit_{}", std::process::id());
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
            let held: bool = sqlx::query_scalar(POSTGRES_HISTORY.tables)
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
