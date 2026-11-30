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
//! depend on it for test setup alone, and compile no `sqlx` macro.
//!
//! A database holding tables but no `_sqlx_migrations`, as one Prisma Next
//! migrated does, is refused: nothing adopts it, since applying every
//! migration over its tables would fail part-way or, worse, succeed over a
//! schema no record describes.

use sqlx::migrate::{Migrate, MigrateError, Migrator};
use sqlx::{Acquire, ConnectOptions as _, Connection, Database, Executor, FromRow};

use host::{DatabaseUrl, PostgresUrlError, SqlitePath};

/// The SQLite schema history, `migrations-sql/sqlite/`.
pub static SQLITE: Migrator = sqlx::migrate!("../../migrations-sql/sqlite");

/// The PostgreSQL schema history, `migrations-sql/postgres/`.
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
/// [`Migrate`](Self::Migrate) changed nothing.
#[derive(Debug, thiserror::Error)]
pub enum MigrationError {
    /// `DATABASE_URL` cannot be connected to as written.
    #[error(transparent)]
    Url(#[from] PostgresUrlError),
    /// The database could not be opened or connected to.
    #[error("could not connect: {0}")]
    Connect(#[source] sqlx::Error),
    /// The database holds tables but no `_sqlx_migrations`.
    #[error("holds tables but no _sqlx_migrations")]
    Unrecorded,
    /// The catalog or the record could not be read.
    #[error("could not read: {0}")]
    Read(#[source] sqlx::Error),
    /// The migrator failed.
    #[error("could not migrate: {0}")]
    Migrate(#[source] MigrateError),
    /// Every migration was applied, but the connection did not close cleanly.
    #[error("could not close: {0}")]
    Close(#[source] sqlx::Error),
}

/// One database's history and how its catalog is asked about it.
struct History {
    migrator: &'static Migrator,
    /// Whether the database holds `sqlx`'s record, `_sqlx_migrations`.
    recorded: &'static str,
    /// Whether the database holds any table of its own.
    tables: &'static str,
}

static SQLITE_HISTORY: History = History {
    migrator: &SQLITE,
    recorded: "SELECT EXISTS (SELECT 1 FROM sqlite_master WHERE type = 'table' \
               AND name = '_sqlx_migrations')",
    tables: "SELECT EXISTS (SELECT 1 FROM sqlite_master WHERE type = 'table' \
             AND name NOT LIKE 'sqlite_%')",
};

static POSTGRES_HISTORY: History = History {
    migrator: &POSTGRES,
    // `sqlx` makes its record unqualified, so it is found as it would be:
    // through the search path.
    recorded: "SELECT to_regclass('_sqlx_migrations') IS NOT NULL",
    tables: "SELECT EXISTS (SELECT 1 FROM pg_catalog.pg_tables \
             WHERE schemaname NOT IN ('pg_catalog', 'information_schema'))",
};

/// How many migrations the record says are applied, in either database.
const APPLIED: &str = "SELECT count(*) FROM _sqlx_migrations WHERE success";

/// Migrate the SQLite file `path` names, creating it when missing.
///
/// # Errors
///
/// [`MigrationError`] when the file cannot be opened, is refused, or fails
/// to migrate.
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
/// refused, or it fails to migrate.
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
