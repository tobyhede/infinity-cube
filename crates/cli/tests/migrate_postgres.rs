//! `infinity-cube migrate --store postgres`, run as a process (ADR 0174):
//! the plain-SQL files under `migrations-sql/postgres/` applied by `sqlx`'s
//! migrator to the database `DATABASE_URL` names; a second run applying
//! nothing; a database holding tables but no `_sqlx_migrations` refused,
//! saying to reset it; and an unset or blank `DATABASE_URL` refused.
//!
//! The refusal of `DATABASE_URL` needs no server. The rest need the server
//! `INFINITY_CUBE_POSTGRES_TEST_URL` names, whose role may create databases,
//! and are ignored by default; each makes a database of its own, empty, and
//! drops it after.

#![cfg(unix)]
#![allow(
    clippy::unwrap_used,
    clippy::expect_used,
    clippy::panic,
    reason = "a test fails by panicking"
)]

mod common;

use std::process::{Command, Output};

use sqlx::{Connection as _, PgConnection};

fn runtime() -> tokio::runtime::Runtime {
    tokio::runtime::Builder::new_current_thread()
        .enable_all()
        .build()
        .unwrap()
}

/// `migrate --store postgres` with `DATABASE_URL` set to `url` or, for
/// `None`, unset, run in an empty directory so no `.env` is found.
fn migrate(url: Option<&str>) -> Output {
    let directory = tempfile::tempdir().unwrap();
    let mut command = Command::new(common::BINARY);
    command
        .args(["migrate", "--store", "postgres"])
        .current_dir(directory.path());
    match url {
        Some(url) => command.env("DATABASE_URL", url),
        None => command.env_remove("DATABASE_URL"),
    };
    command.output().unwrap()
}

fn stderr(output: &Output) -> String {
    String::from_utf8_lossy(&output.stderr).into_owned()
}

/// The versions `migrations-sql/postgres/` holds, read from its file names.
fn versions_on_disk() -> Vec<i64> {
    let mut versions: Vec<i64> =
        std::fs::read_dir(common::repository().join("migrations-sql/postgres"))
            .unwrap()
            .map(|entry| {
                let name = entry.unwrap().file_name().into_string().unwrap();
                name.split('_').next().unwrap().parse().unwrap()
            })
            .collect();
    versions.sort_unstable();
    versions
}

/// The variable naming the test server.
const SERVER: &str = "INFINITY_CUBE_POSTGRES_TEST_URL";

/// An empty database of its own on the test server, dropped when this is.
struct Database {
    name: String,
    server: url::Url,
    url: url::Url,
}

impl Database {
    fn new() -> Self {
        let server = url::Url::parse(
            std::env::var(SERVER)
                .unwrap_or_else(|_| panic!("{SERVER} must name a PostgreSQL server"))
                .trim(),
        )
        .unwrap();
        let name = format!(
            "cube_migrate_{}_{}",
            std::process::id(),
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        );
        let mut url = server.clone();
        url.set_path(&format!("/{name}"));
        let database = Self { name, server, url };
        let statement = format!("CREATE DATABASE {}", database.name);
        database.execute_on(&database.server.clone(), &statement);
        database
    }

    fn execute_on(&self, on: &url::Url, statement: &str) {
        let statement = statement.to_owned();
        runtime().block_on(async {
            let mut connection = PgConnection::connect(on.as_str()).await.unwrap();
            sqlx::raw_sql(sqlx::AssertSqlSafe(statement))
                .execute(&mut connection)
                .await
                .unwrap();
            connection.close().await.unwrap();
        });
    }

    fn execute(&self, statement: &str) {
        self.execute_on(&self.url, statement);
    }

    fn migrate(&self) -> Output {
        migrate(Some(self.url.as_str()))
    }

    /// Each applied version and when it was applied, in order.
    fn applied(&self) -> Vec<(i64, String)> {
        runtime().block_on(async {
            let mut connection = PgConnection::connect(self.url.as_str()).await.unwrap();
            let rows = sqlx::query_as(
                "SELECT version, installed_on::text FROM _sqlx_migrations \
                 WHERE success ORDER BY version",
            )
            .fetch_all(&mut connection)
            .await
            .unwrap();
            connection.close().await.unwrap();
            rows
        })
    }

    /// The tables of the `public` schema, by name.
    fn tables(&self) -> Vec<String> {
        runtime().block_on(async {
            let mut connection = PgConnection::connect(self.url.as_str()).await.unwrap();
            let names = sqlx::query_scalar(
                "SELECT table_name::text FROM information_schema.tables \
                 WHERE table_schema = 'public' ORDER BY table_name",
            )
            .fetch_all(&mut connection)
            .await
            .unwrap();
            connection.close().await.unwrap();
            names
        })
    }
}

impl Drop for Database {
    fn drop(&mut self) {
        let statement = format!("DROP DATABASE IF EXISTS {} WITH (FORCE)", self.name);
        let server = self.server.clone();
        let _ = std::thread::spawn(move || {
            runtime().block_on(async {
                if let Ok(mut connection) = PgConnection::connect(server.as_str()).await {
                    let _ = sqlx::raw_sql(sqlx::AssertSqlSafe(statement))
                        .execute(&mut connection)
                        .await;
                    let _ = connection.close().await;
                }
            });
        })
        .join();
    }
}

mod given_no_database_url {
    use super::*;

    #[test]
    fn refuses_an_unset_or_blank_url() {
        for url in [None, Some(""), Some("  \t ")] {
            let output = migrate(url);
            assert_eq!(
                output.status.code(),
                Some(1),
                "{url:?}: {}",
                stderr(&output)
            );
            assert_eq!(
                stderr(&output).trim_end(),
                "DATABASE_URL must name the PostgreSQL database",
                "{url:?}"
            );
        }
    }
}

mod given_an_empty_database {
    use super::*;

    #[test]
    #[ignore = "needs PostgreSQL: INFINITY_CUBE_POSTGRES_TEST_URL"]
    fn applies_every_file_exiting_zero() {
        let database = Database::new();
        let output = database.migrate();
        assert!(output.status.success(), "migrated: {}", stderr(&output));
        let versions: Vec<i64> = database
            .applied()
            .into_iter()
            .map(|(version, _)| version)
            .collect();
        assert_eq!(versions, versions_on_disk(), "every file applied");
        let made = database.tables();
        for table in ["assets", "repository_state", "resources", "spaces"] {
            assert!(made.iter().any(|name| name == table), "{table} in {made:?}");
        }
    }
}

mod given_a_migrated_database {
    use super::*;

    #[test]
    #[ignore = "needs PostgreSQL: INFINITY_CUBE_POSTGRES_TEST_URL"]
    fn applies_nothing_a_second_time_and_exits_zero() {
        let database = Database::new();
        assert!(database.migrate().status.success(), "the first run");
        let before = database.applied();
        let output = database.migrate();
        assert!(
            output.status.success(),
            "the second run: {}",
            stderr(&output)
        );
        assert_eq!(database.applied(), before, "nothing applied again");
    }
}

mod given_a_database_holding_tables_but_no_sqlx_record {
    use super::*;

    // ADR 0174: a database Prisma Next migrated is refused, never adopted.
    #[test]
    #[ignore = "needs PostgreSQL: INFINITY_CUBE_POSTGRES_TEST_URL"]
    fn refuses_it_saying_to_reset_it_and_changes_nothing() {
        let database = Database::new();
        database.execute("CREATE TABLE spaces (id uuid PRIMARY KEY)");
        let output = database.migrate();
        assert_eq!(
            output.status.code(),
            Some(1),
            "refused: {}",
            stderr(&output)
        );
        assert_eq!(
            stderr(&output).trim_end(),
            "The PostgreSQL database DATABASE_URL names holds tables but no _sqlx_migrations, so infinity-cube migrate did not migrate it, and nothing adopts it. Reset it, dropping and recreating the database or every table in it, then migrate again.",
        );
        assert_eq!(database.tables(), ["spaces"], "nothing created");
    }

    // A table outside `public`, as Prisma Next keeps its own marker, is a
    // table all the same.
    #[test]
    #[ignore = "needs PostgreSQL: INFINITY_CUBE_POSTGRES_TEST_URL"]
    fn refuses_one_whose_only_table_is_in_another_schema() {
        let database = Database::new();
        database.execute("CREATE SCHEMA elsewhere; CREATE TABLE elsewhere.marker (id int)");
        let output = database.migrate();
        assert_eq!(
            output.status.code(),
            Some(1),
            "refused: {}",
            stderr(&output)
        );
        assert!(
            stderr(&output).contains("holds tables but no _sqlx_migrations"),
            "{}",
            stderr(&output)
        );
        assert_eq!(database.tables(), Vec::<String>::new(), "nothing created");
    }
}
