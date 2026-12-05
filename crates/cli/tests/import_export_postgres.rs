//! `infinity-cube import` and `infinity-cube export --store postgres`,
//! started as a process, as `cube import` and `cube export --store postgres`
//! answer them: the refusal of an unset or blank `DATABASE_URL`, which needs
//! no server, and, on a migrated database of its own, Import initializing it,
//! answering the same aggregate as unchanged and another as already
//! initialized, replacing only with `--dangerous-replace`, and Export writing
//! the canonical directory and recording each Space's Export.
//!
//! Those needing a database need the server
//! `INFINITY_CUBE_POSTGRES_TEST_URL` names, whose role may create databases,
//! and are ignored by default; CI's `rust` job runs them. Each database is
//! migrated by `sqlx`'s migrator from `migrations-sql/postgres/` as test
//! setup, standing in for `infinity-cube migrate --store postgres`.

#![cfg(unix)]
#![allow(
    clippy::unwrap_used,
    clippy::expect_used,
    clippy::panic,
    reason = "a test fails by panicking"
)]

mod common;

use std::ffi::OsStr;
use std::path::{Path, PathBuf};
use std::process::{Command, Output};

use common::postgres::Database;
use common::{BINARY, read_tree, runtime};
use host::{AggregateLoad, DatabaseUrl, PostgresSpaceRepository, Revision, SpaceRepository};
use intake::SpaceId;

fn fixture() -> PathBuf {
    common::repository().join("packages/app/fixture")
}

fn other() -> PathBuf {
    common::corpus().join("directory/accepted-space/aggregate")
}

const FIXTURE_META: &str = "00000000-0000-4000-8000-000000000040";
const OTHER_META: &str = "10000000-0000-4000-8000-000000000001";
const OTHER_SPACES: [&str; 2] = [
    "10000000-0000-4000-8000-000000000001",
    "20000000-0000-4000-8000-000000000002",
];

/// `infinity-cube <args> --store postgres` with `DATABASE_URL` set to `url`,
/// or unset for `None`, run in a directory of its own holding an empty
/// `.env`, so no `.env` above it is read.
fn cube(url: Option<&str>, args: &[&OsStr]) -> Output {
    let directory = tempfile::tempdir().unwrap();
    std::fs::write(directory.path().join(".env"), "").unwrap();
    let mut command = Command::new(BINARY);
    command
        .current_dir(directory.path())
        .args(args)
        .args(["--store", "postgres"]);
    match url {
        Some(url) => command.env("DATABASE_URL", url),
        None => command.env_remove("DATABASE_URL"),
    };
    command.output().unwrap()
}

fn said(output: &Output) -> (Option<i32>, String, String) {
    (
        output.status.code(),
        String::from_utf8_lossy(&output.stdout).into_owned(),
        common::stderr(output),
    )
}

fn import(directory: &Path) -> [&OsStr; 2] {
    [OsStr::new("import"), directory.as_os_str()]
}

fn export(directory: &Path) -> [&OsStr; 2] {
    [OsStr::new("export"), directory.as_os_str()]
}

trait Reached {
    fn cube(&self, args: &[&OsStr]) -> Output;
    fn stored(&self) -> AggregateLoad;
}

impl Reached for Database {
    fn cube(&self, args: &[&OsStr]) -> Output {
        cube(Some(self.url.as_str()), args)
    }

    fn stored(&self) -> AggregateLoad {
        runtime().block_on(async {
            let store = PostgresSpaceRepository::open(
                &DatabaseUrl::parse(Some(self.url.as_str())).unwrap(),
            )
            .unwrap();
            let load = store.load_aggregate().await.unwrap();
            store.close().await;
            load
        })
    }
}

fn meta(load: &AggregateLoad) -> SpaceId {
    match load {
        AggregateLoad::Loaded(aggregate) => aggregate.meta_space_id,
        AggregateLoad::Uninitialized => panic!("the database holds an aggregate"),
    }
}

mod given_a_database_url_it_cannot_reach {
    use super::*;

    #[test]
    fn refuses_an_unset_or_blank_database_url() {
        let unread = Path::new("unread");
        for value in [None, Some(""), Some("   ")] {
            for args in [&import(unread)[..], &export(unread)] {
                assert_eq!(
                    said(&cube(value, args)),
                    (
                        Some(1),
                        String::new(),
                        "DATABASE_URL must name the PostgreSQL database\n".to_owned()
                    ),
                    "DATABASE_URL {value:?}, {args:?}"
                );
            }
        }
    }
}

mod given_a_migrated_database {
    use super::*;

    #[test]
    #[ignore = "needs PostgreSQL: INFINITY_CUBE_POSTGRES_TEST_URL"]
    fn initializes_it_answers_the_same_import_as_unchanged_and_refuses_another() {
        let database = Database::migrated();
        let (status, stdout, stderr) = said(&database.cube(&import(&fixture())));
        assert_eq!(status, Some(0), "{stderr}");
        assert!(stdout.starts_with("Imported the aggregate\n"), "{stdout}");
        let (status, stdout, _) = said(&database.cube(&import(&fixture())));
        assert_eq!(status, Some(0));
        assert!(
            stdout.starts_with("The repository already holds this aggregate\n"),
            "{stdout}"
        );
        assert_eq!(
            said(&database.cube(&import(&other()))),
            (
                Some(1),
                String::new(),
                format!(
                    "The repository is already initialized as Meta Space {FIXTURE_META}. Re-run with --dangerous-replace to replace it.\n"
                )
            ),
        );
        assert_eq!(meta(&database.stored()).as_str(), FIXTURE_META, "kept");
    }

    #[test]
    #[ignore = "needs PostgreSQL: INFINITY_CUBE_POSTGRES_TEST_URL"]
    fn replaces_it_only_with_dangerous_replace() {
        let database = Database::migrated();
        assert_eq!(database.cube(&import(&fixture())).status.code(), Some(0));
        let other = other();
        let replace = [
            OsStr::new("import"),
            other.as_os_str(),
            OsStr::new("--dangerous-replace"),
        ];
        let (status, stdout, stderr) = said(&database.cube(&replace));
        assert_eq!(status, Some(0), "{stderr}");
        let mut expected = "Imported the aggregate\n".to_owned();
        for space in OTHER_SPACES {
            expected.push_str(&format!("Imported space {space} at revision 0\n"));
        }
        assert_eq!(stdout, expected);
        assert_eq!(meta(&database.stored()).as_str(), OTHER_META, "replaced");
    }

    #[test]
    #[ignore = "needs PostgreSQL: INFINITY_CUBE_POSTGRES_TEST_URL"]
    fn exports_the_canonical_directory_and_records_each_export() {
        let database = Database::migrated();
        assert_eq!(database.cube(&import(&other())).status.code(), Some(0));
        let destination = tempfile::tempdir().unwrap();
        let exported = destination.path().join("exported");
        let (status, stdout, stderr) = said(&database.cube(&export(&exported)));
        assert_eq!(status, Some(0), "{stderr}");
        assert!(
            stdout.starts_with(&format!(
                "Exported the aggregate rooted at {OTHER_META} to {}\n",
                exported.display()
            )),
            "{stdout}"
        );
        assert_eq!(read_tree(&exported), read_tree(&other()), "byte for byte");
        let AggregateLoad::Loaded(aggregate) = database.stored() else {
            panic!("stored")
        };
        assert!(
            aggregate
                .spaces
                .iter()
                .all(|space| space.exported_revision == Some(Revision::FIRST)),
            "each Export is recorded"
        );
    }
}
