//! `infinity-cube migrate --store sqlite`, run as a process (ADR 0174):
//! the plain-SQL files under `migrations-sql/sqlite/` applied by `sqlx`'s
//! migrator to the file `SQLITE_PATH` names, created when missing; a second
//! run applying nothing; a file holding tables but no `_sqlx_migrations`
//! refused, saying to reset it; and `SQLITE_PATH`'s refusals (Storage
//! ST-126 as ADR 0174 amends it), a blank one among them.

#![cfg(unix)]
#![allow(
    clippy::unwrap_used,
    clippy::expect_used,
    clippy::panic,
    reason = "a test fails by panicking"
)]

mod common;

use std::ffi::OsStr;
use std::path::Path;
use std::process::{Command, Output};

use sqlx::{ConnectOptions as _, Connection as _};

fn runtime() -> tokio::runtime::Runtime {
    tokio::runtime::Builder::new_current_thread()
        .enable_all()
        .build()
        .unwrap()
}

/// `migrate --store sqlite`, with `SQLITE_PATH` set to `value` or, for
/// `None`, unset, run in a directory of its own so a relative path names
/// nothing of the repository's.
fn migrate(value: Option<&OsStr>) -> Output {
    let directory = tempfile::tempdir().unwrap();
    let mut command = Command::new(common::BINARY);
    command
        .args(["migrate", "--store", "sqlite"])
        .current_dir(directory.path());
    match value {
        Some(value) => command.env("SQLITE_PATH", value),
        None => command.env_remove("SQLITE_PATH"),
    };
    command.output().unwrap()
}

fn migrate_file(file: &Path) -> Output {
    migrate(Some(file.as_os_str()))
}

fn stderr(output: &Output) -> String {
    String::from_utf8_lossy(&output.stderr).into_owned()
}

/// The versions `migrations-sql/sqlite/` holds, read from its file names.
fn versions_on_disk() -> Vec<i64> {
    let mut versions: Vec<i64> =
        std::fs::read_dir(common::repository().join("migrations-sql/sqlite"))
            .unwrap()
            .map(|entry| {
                let name = entry.unwrap().file_name().into_string().unwrap();
                name.split('_').next().unwrap().parse().unwrap()
            })
            .collect();
    versions.sort_unstable();
    versions
}

/// Each applied version and when it was applied, in order.
fn applied(file: &Path) -> Vec<(i64, String)> {
    runtime().block_on(async {
        let mut connection = sqlx::sqlite::SqliteConnectOptions::new()
            .filename(file)
            .connect()
            .await
            .unwrap();
        let rows = sqlx::query_as(
            "SELECT version, CAST(installed_on AS TEXT) FROM _sqlx_migrations \
             WHERE success ORDER BY version",
        )
        .fetch_all(&mut connection)
        .await
        .unwrap();
        connection.close().await.unwrap();
        rows
    })
}

/// The names of the tables `file` holds, SQLite's own left out.
fn tables(file: &Path) -> Vec<String> {
    runtime().block_on(async {
        let mut connection = sqlx::sqlite::SqliteConnectOptions::new()
            .filename(file)
            .connect()
            .await
            .unwrap();
        let names = sqlx::query_scalar(
            "SELECT name FROM sqlite_master WHERE type = 'table' \
             AND name NOT LIKE 'sqlite_%' ORDER BY name",
        )
        .fetch_all(&mut connection)
        .await
        .unwrap();
        connection.close().await.unwrap();
        names
    })
}

mod given_a_missing_file {
    use super::*;

    #[test]
    fn creates_it_and_applies_every_file_exiting_zero() {
        let directory = tempfile::tempdir().unwrap();
        let file = directory.path().join("cube.db");
        let output = migrate_file(&file);
        assert!(output.status.success(), "migrated: {}", stderr(&output));
        let versions: Vec<i64> = applied(&file)
            .into_iter()
            .map(|(version, _)| version)
            .collect();
        assert_eq!(versions, versions_on_disk(), "every file applied");
        let made = tables(&file);
        for table in ["assets", "repository_state", "resources", "spaces"] {
            assert!(made.iter().any(|name| name == table), "{table} in {made:?}");
        }
    }
}

mod given_a_migrated_file {
    use super::*;

    #[test]
    fn applies_nothing_a_second_time_and_exits_zero() {
        let directory = tempfile::tempdir().unwrap();
        let file = directory.path().join("cube.db");
        assert!(migrate_file(&file).status.success(), "the first run");
        let before = applied(&file);
        let output = migrate_file(&file);
        assert!(
            output.status.success(),
            "the second run: {}",
            stderr(&output)
        );
        assert_eq!(applied(&file), before, "nothing applied again");
    }
}

mod given_a_file_holding_tables_but_no_sqlx_record {
    use super::*;

    // ADR 0174: a file Prisma Next migrated is refused, never adopted.
    #[test]
    fn refuses_it_saying_to_reset_it_and_changes_nothing() {
        let directory = tempfile::tempdir().unwrap();
        let file = directory.path().join("cube.db");
        runtime().block_on(async {
            let mut connection = sqlx::sqlite::SqliteConnectOptions::new()
                .filename(&file)
                .create_if_missing(true)
                .connect()
                .await
                .unwrap();
            sqlx::raw_sql("CREATE TABLE spaces (id TEXT PRIMARY KEY)")
                .execute(&mut connection)
                .await
                .unwrap();
            connection.close().await.unwrap();
        });
        let output = migrate_file(&file);
        assert_eq!(
            output.status.code(),
            Some(1),
            "refused: {}",
            stderr(&output)
        );
        assert_eq!(
            stderr(&output).trim_end(),
            format!(
                "The SQLite file {} holds tables but no _sqlx_migrations, so infinity-cube migrate did not migrate it, and nothing adopts it. Reset it, deleting the file, then migrate again.",
                file.display()
            ),
        );
        assert_eq!(tables(&file), ["spaces"], "nothing created");
    }
}

mod given_sqlite_path_naming_no_file_migrate_may_create {
    use super::*;

    fn refusal(output: &Output) -> String {
        assert_eq!(output.status.code(), Some(1), "refused: {}", stderr(output));
        stderr(output).trim_end().to_owned()
    }

    #[test]
    fn refuses_an_unset_or_blank_path() {
        for value in [None, Some(""), Some("  \t ")] {
            assert_eq!(
                refusal(&migrate(value.map(OsStr::new))),
                "SQLITE_PATH must name the SQLite database file",
                "{value:?}"
            );
        }
    }

    #[test]
    fn refuses_a_relative_path_and_creates_nothing() {
        let directory = tempfile::tempdir().unwrap();
        let output = Command::new(common::BINARY)
            .args(["migrate", "--store", "sqlite"])
            .current_dir(directory.path())
            .env("SQLITE_PATH", "cube.db")
            .output()
            .unwrap();
        assert_eq!(
            refusal(&output),
            "SQLITE_PATH must be an absolute path: cube.db"
        );
        assert_eq!(
            std::fs::read_dir(directory.path()).unwrap().count(),
            0,
            "nothing created where it ran"
        );
    }

    #[test]
    fn refuses_a_missing_parent_directory() {
        let directory = tempfile::tempdir().unwrap();
        let parent = directory.path().join("missing");
        assert_eq!(
            refusal(&migrate_file(&parent.join("cube.db"))),
            format!(
                "SQLite parent directory is missing or unwritable: {}",
                parent.display()
            ),
        );
        assert!(!parent.exists(), "the parent is not made");
    }

    #[test]
    fn refuses_an_unwritable_parent_directory() {
        use std::os::unix::fs::PermissionsExt as _;
        let directory = tempfile::tempdir().unwrap();
        let parent = directory.path().join("read-only");
        std::fs::create_dir(&parent).unwrap();
        std::fs::set_permissions(&parent, std::fs::Permissions::from_mode(0o555)).unwrap();
        let writable = std::fs::File::create(parent.join("probe")).is_ok();
        let output = migrate_file(&parent.join("cube.db"));
        std::fs::set_permissions(&parent, std::fs::Permissions::from_mode(0o755)).unwrap();
        if writable {
            // Running as root, every directory is writable.
            return;
        }
        assert_eq!(
            refusal(&output),
            format!(
                "SQLite parent directory is missing or unwritable: {}",
                parent.display()
            ),
        );
    }
}
