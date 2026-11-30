//! `migrate --store <sqlite|postgres>`: apply the plain-SQL migrations under
//! `migrations-sql/`, which the `migrations` crate embeds in the binary, with
//! `sqlx`'s migrator, the one migrator of both databases (ADR 0174), and exit
//! zero once every one is applied. A second run applies nothing and exits
//! zero.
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
use migrations::{Migrated, MigrationError, migrate_postgres, migrate_sqlite};

use crate::arguments::Store;
use crate::output::say;
use crate::serve::{database_url, sqlite_path};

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

/// How a store's messages describe connecting to it, and resetting a
/// database of it holding tables but no record.
struct Wording {
    connect: &'static str,
    reset: &'static str,
}

const SQLITE_WORDING: Wording = Wording {
    connect: "open",
    reset: "deleting the file",
};

const POSTGRES_WORDING: Wording = Wording {
    connect: "connect to",
    reset: "dropping and recreating the database or every table in it",
};

/// Migrate the file `SQLITE_PATH` names.
async fn sqlite() -> Result<String, String> {
    let path = sqlite_path(std::env::var_os("SQLITE_PATH").as_deref())?;
    let named = format!("the SQLite file {}", path.as_path().display());
    said(migrate_sqlite(&path).await, &named, &SQLITE_WORDING)
}

/// Migrate the database `DATABASE_URL` names.
async fn postgres() -> Result<String, String> {
    let url = database_url()?;
    let named = format!("the PostgreSQL database {DATABASE_URL} names");
    said(migrate_postgres(&url).await, &named, &POSTGRES_WORDING)
}

/// What a migration of `named`, worded as `wording` says, says.
fn said(
    outcome: Result<Migrated, MigrationError>,
    named: &str,
    wording: &Wording,
) -> Result<String, String> {
    let Wording { connect, reset } = wording;
    match outcome {
        Ok(Migrated { applied: 0, .. }) => Ok(format!(
            "Every migration is already applied to {named}; applied nothing."
        )),
        Ok(Migrated { applied: 1, total }) => Ok(format!(
            "Applied 1 migration to {named}; all {total} are applied."
        )),
        Ok(Migrated { applied, total }) => Ok(format!(
            "Applied {applied} migrations to {named}; all {total} are applied."
        )),
        Err(error @ MigrationError::Url(_)) => Err(error.to_string()),
        Err(MigrationError::Connect(error)) => Err(format!("Could not {connect} {named}: {error}")),
        Err(MigrationError::Unrecorded) => Err(unrecorded(named, reset)),
        Err(MigrationError::Read(error)) => Err(format!("Could not read {named}: {error}")),
        Err(MigrationError::Migrate(error)) => Err(format!("Could not migrate {named}: {error}")),
        Err(MigrationError::Close(error)) => Err(format!("Could not close {named}: {error}")),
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
        "{named} holds tables but no _sqlx_migrations, so infinity-cube migrate did not migrate it, and nothing adopts it. Reset it, {reset}, then migrate again."
    )
}
