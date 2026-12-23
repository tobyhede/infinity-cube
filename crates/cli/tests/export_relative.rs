//! `infinity-cube export <dir> --store sqlite`, started as a process in a
//! working directory of its own: it names the directory it wrote as the
//! operator typed it, as `pnpm cube export` does (`runExport` in
//! `src/cli/database-command.ts`, Storage ST-120), and writes a relative one
//! under the working directory.
//!
//! The file is migrated by `sqlx`'s migrator from `migrations-sql/sqlite/` as
//! test setup, standing in for `infinity-cube migrate --store sqlite`.

#![cfg(unix)]
#![allow(
    clippy::unwrap_used,
    clippy::expect_used,
    clippy::panic,
    reason = "a test fails by panicking"
)]

mod common;

use std::path::{Path, PathBuf};
use std::process::{Command, Output};

use common::{BINARY, read_tree, runtime};
use host::SqlitePath;

/// A Meta Space and the Space it owns.
fn aggregate() -> PathBuf {
    common::corpus().join("directory/accepted-space/aggregate")
}

const META: &str = "10000000-0000-4000-8000-000000000001";
const SPACES: [&str; 2] = [
    "10000000-0000-4000-8000-000000000001",
    "20000000-0000-4000-8000-000000000002",
];

/// `infinity-cube <verb> <directory> --store sqlite` over `file`, run in
/// `working`.
fn cube(working: &Path, file: &Path, verb: &str, directory: &str) -> Output {
    Command::new(BINARY)
        .args([verb, directory, "--store", "sqlite"])
        .env("SQLITE_PATH", file)
        .current_dir(working)
        .output()
        .unwrap()
}

mod given_a_working_directory {
    use super::*;

    #[test]
    fn names_the_exported_directory_as_it_was_typed() {
        let working = tempfile::tempdir().unwrap();
        // The working directory with every link followed, so an absolute
        // argument is one the binary has nothing to resolve in.
        let root = working.path().canonicalize().unwrap();
        let file = root.join("cube.db");
        let path = SqlitePath::from_variable(file.to_str()).unwrap();
        runtime()
            .block_on(migrations::migrate_sqlite(&path))
            .unwrap();
        let imported = cube(&root, &file, "import", aggregate().to_str().unwrap());
        assert_eq!(
            imported.status.code(),
            Some(0),
            "the aggregate is stored: {}",
            common::stderr(&imported)
        );

        let absolute = root.join("absolute");
        let cases = [
            ("out", root.join("out")),
            ("./dotted", root.join("dotted")),
            ("nested/out", root.join("nested/out")),
            (absolute.to_str().unwrap(), absolute.clone()),
        ];
        for (typed, written) in &cases {
            let exported = cube(&root, &file, "export", typed);
            let mut said = format!("Exported the aggregate rooted at {META} to {typed}\n");
            for space in SPACES {
                said.push_str(&format!("Exported space {space} at revision 0\n"));
            }
            assert_eq!(
                (
                    exported.status.code(),
                    String::from_utf8_lossy(&exported.stdout).into_owned(),
                    common::stderr(&exported),
                ),
                (Some(0), said, String::new()),
                "`export {typed}` names the directory as typed"
            );
            assert_eq!(
                read_tree(written),
                read_tree(&aggregate()),
                "`export {typed}` writes under the working directory"
            );
        }
    }
}
