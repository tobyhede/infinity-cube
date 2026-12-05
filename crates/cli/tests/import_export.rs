//! `infinity-cube import` and `infinity-cube export --store sqlite`, started
//! as a process, as `cube import` and `cube export` answer them: Import
//! initializes an empty file, answers the same aggregate as unchanged and
//! another as already initialized, and replaces only with
//! `--dangerous-replace` (ADR 0078, ADR 0094); Export writes the canonical
//! directory in place and records each Space's Export; both refuse what
//! `serve --store sqlite` refuses of `SQLITE_PATH` (Storage ST-126), and
//! neither runs while another process holds the file (ST-127).
//!
//! Each test carrying `// Case:` ports the case of
//! `test/integration/sqlite-infinity-cube-cli.test.ts` it names, which
//! `test/unit/database-cli-rust-ports.test.ts` holds to that file. Every file
//! is migrated by `sqlx`'s migrator from `migrations-sql/sqlite/` as test
//! setup, standing in for `infinity-cube migrate --store sqlite`.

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

use common::{BINARY, read_tree, runtime};
use host::{
    AggregateInput, AggregateLoad, AssetHash, AssetStored, CommitResult, ImportMode, ImportOutcome,
    InitializeResult, LoadedAggregate, LoadedSpace, MemorySpaceRepository, RandomIds,
    ReplaceResult, RepositoryError, Revision, SpaceChange, SpaceCommit, SpaceRepository,
    SpaceSummary, SqlitePath, SqliteSpaceRepository, StoredAsset, TokioFilesystem,
    import_directory, import_into,
};
use intake::SpaceId;
use sqlx::ConnectOptions as _;

/// The tracked fixture: four Spaces and a Markdown asset.
fn fixture() -> PathBuf {
    common::repository().join("packages/app/fixture")
}

/// An aggregate other than the fixture's: a Meta Space and the Space it owns.
fn other() -> PathBuf {
    common::corpus().join("directory/accepted-space/aggregate")
}

const FIXTURE_META: &str = "00000000-0000-4000-8000-000000000040";
const FIXTURE_SPACES: [&str; 4] = [
    "00000000-0000-4000-8000-000000000040",
    "00000000-0000-4000-8000-000000000060",
    "00000000-0000-4000-8000-000000000070",
    "00000000-0000-4000-8000-000000000080",
];
const OTHER_META: &str = "10000000-0000-4000-8000-000000000001";
const OTHER_SPACES: [&str; 2] = [
    "10000000-0000-4000-8000-000000000001",
    "20000000-0000-4000-8000-000000000002",
];

fn id(text: &str) -> SpaceId {
    SpaceId::parse(text).unwrap()
}

/// A file in a temporary directory of its own, migrated as
/// `infinity-cube migrate --store sqlite` would leave it, holding no Spaces.
struct Migrated {
    directory: tempfile::TempDir,
    file: PathBuf,
}

impl Migrated {
    fn new() -> Self {
        let directory = tempfile::tempdir().unwrap();
        let file = directory.path().join("cube.db");
        let path = SqlitePath::from_variable(file.to_str()).unwrap();
        runtime()
            .block_on(migrations::migrate_sqlite(&path))
            .unwrap();
        Self { directory, file }
    }

    /// `infinity-cube <args>` over this file.
    fn cube(&self, args: &[&OsStr]) -> Output {
        cube(Some(self.file.as_os_str()), args)
    }

    /// Run `body` over the file, opened only for its duration and closed
    /// before any command runs, so no command shares a live file with it.
    fn with_store<T>(&self, body: impl AsyncFnOnce(&SqliteSpaceRepository) -> T) -> T {
        runtime().block_on(async {
            let path = SqlitePath::from_variable(self.file.to_str()).unwrap();
            let store = SqliteSpaceRepository::open(&path);
            let answer = body(&store).await;
            store.close().await;
            answer
        })
    }

    fn stored(&self) -> AggregateLoad {
        self.with_store(async |store| store.load_aggregate().await.unwrap())
    }

    /// Run raw SQL on the file.
    fn execute(&self, statements: &str) {
        runtime().block_on(async {
            let mut connection = sqlx::sqlite::SqliteConnectOptions::new()
                .filename(&self.file)
                .connect()
                .await
                .unwrap();
            sqlx::raw_sql(sqlx::AssertSqlSafe(statements.to_owned()))
                .execute(&mut connection)
                .await
                .unwrap();
            sqlx::Connection::close(connection).await.unwrap();
        });
    }
}

/// `infinity-cube <args> --store sqlite`, with `SQLITE_PATH` set to `path`,
/// or unset for `None`.
fn cube(path: Option<&OsStr>, args: &[&OsStr]) -> Output {
    let mut command = Command::new(BINARY);
    command.args(args).args(["--store", "sqlite"]);
    match path {
        Some(path) => command.env("SQLITE_PATH", path),
        None => command.env_remove("SQLITE_PATH"),
    };
    command.output().unwrap()
}

fn import(directory: &Path) -> [&OsStr; 2] {
    [OsStr::new("import"), directory.as_os_str()]
}

fn replace(directory: &Path) -> [&OsStr; 3] {
    [
        OsStr::new("import"),
        directory.as_os_str(),
        OsStr::new("--dangerous-replace"),
    ]
}

fn export(directory: &Path) -> [&OsStr; 2] {
    [OsStr::new("export"), directory.as_os_str()]
}

/// Exit status, standard output and standard error.
fn said(output: &Output) -> (Option<i32>, String, String) {
    (
        output.status.code(),
        String::from_utf8_lossy(&output.stdout).into_owned(),
        common::stderr(output),
    )
}

/// What a successful Import of the Spaces `ids` writes to standard output.
fn imported(ids: &[&str]) -> String {
    let mut text = "Imported the aggregate\n".to_owned();
    for space in ids {
        text.push_str(&format!("Imported space {space} at revision 0\n"));
    }
    text
}

/// The Meta Space and each Space's revisions the file holds.
fn holding(load: &AggregateLoad) -> (SpaceId, Vec<(SpaceId, Revision, Option<Revision>)>) {
    let AggregateLoad::Loaded(LoadedAggregate {
        meta_space_id,
        spaces,
    }) = load
    else {
        panic!("the file holds an aggregate: {load:?}")
    };
    (
        *meta_space_id,
        spaces
            .iter()
            .map(|space| (space.snapshot.id, space.revision, space.exported_revision))
            .collect(),
    )
}

/// The aggregate an Import of `ids` leaves: each at revision 0, never Exported.
fn fresh(meta: &str, ids: &[&str]) -> (SpaceId, Vec<(SpaceId, Revision, Option<Revision>)>) {
    (
        id(meta),
        ids.iter()
            .map(|space| (id(space), Revision::FIRST, None))
            .collect(),
    )
}

mod given_an_empty_file {
    use super::*;

    // Case: initializes an empty file, reports an identical re-import as unchanged, and refuses a different one
    #[test]
    fn initializes_it_answers_the_same_import_as_unchanged_and_refuses_another() {
        let migrated = Migrated::new();
        assert_eq!(
            said(&migrated.cube(&import(&fixture()))),
            (Some(0), imported(&FIXTURE_SPACES), String::new()),
            "the empty file is initialized"
        );
        let mut holds = "The repository already holds this aggregate\n".to_owned();
        for space in FIXTURE_SPACES {
            holds.push_str(&format!("Holds space {space} at revision 0\n"));
        }
        assert_eq!(
            said(&migrated.cube(&import(&fixture()))),
            (Some(0), holds, String::new()),
            "the same aggregate again writes nothing and says so"
        );
        assert_eq!(
            said(&migrated.cube(&import(&other()))),
            (
                Some(1),
                String::new(),
                format!(
                    "The repository is already initialized as Meta Space {FIXTURE_META}. Re-run with --dangerous-replace to replace it.\n"
                )
            ),
            "another aggregate is refused"
        );
        assert_eq!(
            holding(&migrated.stored()),
            fresh(FIXTURE_META, &FIXTURE_SPACES),
            "the first aggregate is kept"
        );
    }

    #[test]
    fn refuses_a_directory_intake_refuses_by_kind_and_location_writing_nothing() {
        let migrated = Migrated::new();
        let empty = tempfile::tempdir().unwrap();
        let refusing = common::corpus().join("directory/ordinary-space-unreferenced/aggregate");
        for (directory, kind) in [
            (
                empty.path().to_path_buf(),
                "(aggregate-file-missing at aggregate.json)",
            ),
            (
                empty.path().join("missing"),
                "(aggregate-file-missing at aggregate.json)",
            ),
            (
                refusing,
                "(ordinary-space-unreferenced at 30000000-0000-4000-8000-000000000003/space.json, id 30000000-0000-4000-8000-000000000003)",
            ),
        ] {
            let (status, stdout, stderr) = said(&migrated.cube(&import(&directory)));
            assert_eq!((status, stdout.as_str()), (Some(1), ""), "{stderr}");
            assert!(
                stderr.starts_with(&format!(
                    "{} is not an aggregate intake accepts:\n",
                    directory.display()
                )),
                "the directory is named: {stderr}"
            );
            assert!(stderr.contains(kind), "{kind} is named: {stderr}");
        }
        assert_eq!(
            migrated.stored(),
            AggregateLoad::Uninitialized,
            "nothing stored"
        );
    }

    #[test]
    fn refuses_to_export_an_uninitialized_file_writing_nothing() {
        let migrated = Migrated::new();
        let destination = migrated.directory.path().join("exported");
        assert_eq!(
            said(&migrated.cube(&export(&destination))),
            (
                Some(1),
                String::new(),
                "The repository is not initialized, so there is no aggregate to export\n"
                    .to_owned()
            ),
        );
        assert!(!destination.exists(), "nothing written");
    }
}

mod given_an_initialized_file {
    use super::*;

    // Case: replaces the stored aggregate only with --dangerous-replace
    #[test]
    fn replaces_it_only_with_dangerous_replace() {
        let migrated = Migrated::new();
        assert_eq!(migrated.cube(&import(&fixture())).status.code(), Some(0));
        assert_eq!(
            said(&migrated.cube(&replace(&other()))),
            (Some(0), imported(&OTHER_SPACES), String::new()),
        );
        assert_eq!(
            holding(&migrated.stored()),
            fresh(OTHER_META, &OTHER_SPACES),
            "the other aggregate replaced the first"
        );
    }

    // Case: answers a replacement authorized against a superseded Meta identity as a conflict
    //
    // A stale Meta identity needs another writer between the Import's read
    // and its replacement, which two processes cannot be made to interleave
    // on cue. So the Import runs in this process, over the file, through a
    // store whose `load_meta_space_id` lets that writer in straight after
    // answering; `database.rs`'s own tests hold what the binary says of it.
    #[test]
    fn answers_a_replacement_authorized_against_a_superseded_meta_identity_as_a_conflict() {
        let migrated = Migrated::new();
        assert_eq!(migrated.cube(&import(&fixture())).status.code(), Some(0));
        let superseding = runtime().block_on(async {
            let memory = MemorySpaceRepository::new();
            import_directory(&memory, &TokioFilesystem, &other(), &RandomIds)
                .await
                .unwrap();
            let AggregateLoad::Loaded(aggregate) = memory.load_aggregate().await.unwrap() else {
                panic!("the other aggregate is stored")
            };
            AggregateInput {
                meta_space_id: aggregate.meta_space_id,
                spaces: aggregate
                    .spaces
                    .into_iter()
                    .map(|space| space.snapshot)
                    .collect(),
            }
        });
        let outcome = runtime().block_on(async {
            let path = SqlitePath::from_variable(migrated.file.to_str()).unwrap();
            let racing = Racing {
                inner: SqliteSpaceRepository::open(&path),
                superseding,
            };
            let outcome = import_into(
                &racing,
                &TokioFilesystem,
                &fixture(),
                &RandomIds,
                ImportMode::Replace,
            )
            .await
            .unwrap();
            racing.inner.close().await;
            outcome
        });
        assert_eq!(
            outcome,
            ImportOutcome::Conflict {
                current_meta_space_id: Some(id(OTHER_META)),
            },
            "what the file holds now is named"
        );
        assert_eq!(
            holding(&migrated.stored()).0,
            id(OTHER_META),
            "the other writer's aggregate is kept"
        );
    }

    #[test]
    fn neither_verb_runs_while_another_process_holds_the_file() {
        let migrated = Migrated::new();
        let destination = migrated.directory.path().join("exported");
        runtime().block_on(async {
            let mut holder = sqlx::sqlite::SqliteConnectOptions::new()
                .filename(&migrated.file)
                .connect()
                .await
                .unwrap();
            sqlx::raw_sql("BEGIN EXCLUSIVE")
                .execute(&mut holder)
                .await
                .unwrap();
            let imported = migrated.cube(&import(&fixture()));
            let exported = migrated.cube(&export(&destination));
            sqlx::raw_sql("ROLLBACK")
                .execute(&mut holder)
                .await
                .unwrap();
            sqlx::Connection::close(holder).await.unwrap();
            for (verb, output) in [("import", imported), ("export", exported)] {
                let (status, stdout, stderr) = said(&output);
                assert_eq!((status, stdout.as_str()), (Some(1), ""), "{verb}: {stderr}");
                assert!(
                    stderr.contains("unavailable"),
                    "{verb} says the store is unavailable: {stderr}"
                );
            }
        });
        assert_eq!(
            migrated.stored(),
            AggregateLoad::Uninitialized,
            "nothing stored"
        );
        assert!(!destination.exists(), "nothing exported");
    }
}

/// A store over the file that replaces what it holds with `superseding`
/// straight after it answers the Meta identity, as another writer could.
struct Racing {
    inner: SqliteSpaceRepository,
    superseding: AggregateInput,
}

impl SpaceRepository for Racing {
    async fn list_spaces(&self) -> Result<Vec<SpaceSummary>, RepositoryError> {
        self.inner.list_spaces().await
    }
    async fn load_space(&self, id: SpaceId) -> Result<Option<LoadedSpace>, RepositoryError> {
        self.inner.load_space(id).await
    }
    async fn load_aggregate(&self) -> Result<AggregateLoad, RepositoryError> {
        self.inner.load_aggregate().await
    }
    async fn commit(&self, request: SpaceCommit) -> Result<CommitResult, RepositoryError> {
        self.inner.commit(request).await
    }
    async fn store_asset(&self, asset: StoredAsset) -> Result<AssetStored, RepositoryError> {
        self.inner.store_asset(asset).await
    }
    async fn load_asset(&self, hash: &AssetHash) -> Result<Option<StoredAsset>, RepositoryError> {
        self.inner.load_asset(hash).await
    }
    async fn initialize_aggregate(
        &self,
        input: AggregateInput,
    ) -> Result<InitializeResult, RepositoryError> {
        self.inner.initialize_aggregate(input).await
    }
    async fn load_meta_space_id(&self) -> Result<Option<SpaceId>, RepositoryError> {
        let read = self.inner.load_meta_space_id().await?;
        let _replaced = self
            .inner
            .replace_aggregate(self.superseding.clone(), read)
            .await?;
        Ok(read)
    }
    async fn replace_aggregate(
        &self,
        input: AggregateInput,
        expected_meta_space_id: Option<SpaceId>,
    ) -> Result<ReplaceResult, RepositoryError> {
        self.inner
            .replace_aggregate(input, expected_meta_space_id)
            .await
    }
    async fn mark_exported(&self, id: SpaceId, revision: Revision) -> Result<(), RepositoryError> {
        self.inner.mark_exported(id, revision).await
    }
}

mod given_a_file_holding_broken_state {
    use super::*;

    // Case: truncates a file holding broken state with --dangerous-replace, and only with it
    #[test]
    fn truncates_it_with_dangerous_replace_and_only_with_it() {
        let migrated = Migrated::new();
        // Written raw: no lifecycle door stores an aggregate whose Meta Space
        // does not reach every other Space.
        migrated.execute(&format!(
            "INSERT INTO spaces (id, document, updated_at) VALUES \
               ('{OTHER_META}', '{{\"version\":1,\"title\":\"Broken Meta\"}}', datetime('now')), \
               ('{}', '{{\"version\":1,\"title\":\"Unreachable\"}}', datetime('now')); \
             INSERT INTO repository_state (singleton_id, meta_space_id) VALUES (1, '{OTHER_META}');",
            OTHER_SPACES[1]
        ));
        let (status, stdout, stderr) = said(&migrated.cube(&import(&fixture())));
        assert_eq!(
            (status, stdout.as_str()),
            (Some(1), ""),
            "refused: {stderr}"
        );
        assert_eq!(
            said(&migrated.cube(&replace(&fixture()))),
            (Some(0), imported(&FIXTURE_SPACES), String::new()),
        );
        assert_eq!(
            holding(&migrated.stored()),
            fresh(FIXTURE_META, &FIXTURE_SPACES),
            "the broken state is gone"
        );
    }
}

mod given_an_export {
    use super::*;

    // Case: exports the canonical directory, records the projected revisions, and survives reopen
    #[test]
    fn writes_the_canonical_directory_records_each_export_and_survives_a_reopen() {
        let migrated = Migrated::new();
        assert_eq!(migrated.cube(&import(&other())).status.code(), Some(0));
        let destination = migrated.directory.path().join("exported");
        let mut said_exported = format!(
            "Exported the aggregate rooted at {OTHER_META} to {}\n",
            destination.display()
        );
        for space in OTHER_SPACES {
            said_exported.push_str(&format!("Exported space {space} at revision 0\n"));
        }
        assert_eq!(
            said(&migrated.cube(&export(&destination))),
            (Some(0), said_exported, String::new()),
        );
        assert_eq!(
            read_tree(&destination),
            read_tree(&other()),
            "the canonical directory, byte for byte"
        );

        // A reopened file shows the recorded Export; an Edit after it
        // advances the revision and leaves the Exported one where it was.
        migrated.with_store(async |store| {
            let meta = store.load_space(id(OTHER_META)).await.unwrap().unwrap();
            assert_eq!(
                (meta.revision, meta.exported_revision),
                (Revision::FIRST, Some(Revision::FIRST)),
                "the Export is recorded"
            );
            let mut edited = meta.snapshot.clone();
            edited.document.title = "Edited".to_owned();
            let committed = store
                .commit(SpaceCommit {
                    changes: vec![SpaceChange::Update {
                        space_id: id(OTHER_META),
                        snapshot: edited,
                        expected_revision: Revision::FIRST,
                    }],
                })
                .await
                .unwrap();
            assert!(
                matches!(committed, CommitResult::Committed { .. }),
                "{committed:?}"
            );
            let meta = store.load_space(id(OTHER_META)).await.unwrap().unwrap();
            assert_eq!(
                (meta.revision.get(), meta.exported_revision),
                (1, Some(Revision::FIRST)),
                "the Edit advanced the revision alone"
            );
        });

        // The exported directory is an ordinary aggregate: a second, empty
        // file imports it whole, the only bridge between two databases.
        let second = Migrated::new();
        assert_eq!(second.cube(&import(&destination)).status.code(), Some(0));
        assert_eq!(holding(&second.stored()), fresh(OTHER_META, &OTHER_SPACES));
    }

    // The tracked fixture is not byte-canonical: its `space.json` files name
    // `defaultMap` before `maps`, where Export, the TypeScript one too, writes
    // it after. So the round trip is held to what Import reads: the exported
    // directory Imports as the very aggregate the fixture did, and Exports
    // again byte for byte.
    #[test]
    fn round_trips_the_fixture_unchanged() {
        let snapshots = |load: AggregateLoad| {
            let AggregateLoad::Loaded(aggregate) = load else {
                panic!("an aggregate is stored: {load:?}")
            };
            (
                aggregate.meta_space_id,
                aggregate
                    .spaces
                    .into_iter()
                    .map(|space| space.snapshot)
                    .collect::<Vec<_>>(),
            )
        };
        let first = Migrated::new();
        assert_eq!(first.cube(&import(&fixture())).status.code(), Some(0));
        let exported = first.directory.path().join("exported");
        assert_eq!(first.cube(&export(&exported)).status.code(), Some(0));

        let second = Migrated::new();
        assert_eq!(second.cube(&import(&exported)).status.code(), Some(0));
        assert_eq!(
            snapshots(second.stored()),
            snapshots(first.stored()),
            "the exported fixture Imports as the fixture did"
        );
        let again = second.directory.path().join("exported");
        assert_eq!(second.cube(&export(&again)).status.code(), Some(0));
        assert_eq!(
            read_tree(&again),
            read_tree(&exported),
            "and Exports again byte for byte"
        );

        let before = std::fs::metadata(exported.join("aggregate.json"))
            .unwrap()
            .modified()
            .unwrap();
        assert_eq!(first.cube(&export(&exported)).status.code(), Some(0));
        assert_eq!(
            std::fs::metadata(exported.join("aggregate.json"))
                .unwrap()
                .modified()
                .unwrap(),
            before,
            "an unchanged file is not written again"
        );
    }

    // Case: stores the assets an imported directory carries, and exports them again
    #[test]
    fn stores_the_assets_an_imported_directory_carries_and_exports_them_again() {
        let migrated = Migrated::new();
        let (name, bytes) = std::fs::read_dir(fixture().join("assets"))
            .unwrap()
            .map(|entry| {
                let path = entry.unwrap().path();
                (
                    path.file_name().unwrap().to_str().unwrap().to_owned(),
                    std::fs::read(&path).unwrap(),
                )
            })
            .next()
            .unwrap();
        let hash = AssetHash::parse(name.split('.').next().unwrap()).unwrap();
        assert_eq!(migrated.cube(&import(&fixture())).status.code(), Some(0));
        let stored = migrated.with_store(async |store| store.load_asset(&hash).await.unwrap());
        assert_eq!(
            stored.map(|asset| asset.bytes.to_vec()),
            Some(bytes.clone()),
            "the asset is stored"
        );
        let destination = migrated.directory.path().join("exported");
        assert_eq!(migrated.cube(&export(&destination)).status.code(), Some(0));
        assert_eq!(
            std::fs::read(destination.join("assets").join(&name)).unwrap(),
            bytes,
            "and exported again"
        );
    }
}

mod given_a_sqlite_path_naming_no_file {
    use super::*;

    // Case: refuses to run without SQLITE_PATH naming a file
    #[test]
    fn refuses_an_unset_or_blank_sqlite_path() {
        let unread = Path::new("unread");
        for value in [None, Some(OsStr::new("")), Some(OsStr::new("  "))] {
            for args in [&import(unread)[..], &export(unread)] {
                assert_eq!(
                    said(&cube(value, args)),
                    (
                        Some(1),
                        String::new(),
                        "SQLITE_PATH must name the SQLite database file\n".to_owned()
                    ),
                    "SQLITE_PATH {value:?}, {args:?}"
                );
            }
        }
        assert!(!unread.exists(), "nothing written");
    }

    // Case: refuses a SQLITE_PATH naming no file and creates nothing there
    #[test]
    fn refuses_a_file_that_does_not_exist_and_creates_nothing() {
        let directory = tempfile::tempdir().unwrap();
        let file = directory.path().join("cube.db");
        let destination = directory.path().join("exported");
        for args in [&import(&fixture())[..], &export(&destination)] {
            assert_eq!(
                said(&cube(Some(file.as_os_str()), args)),
                (
                    Some(1),
                    String::new(),
                    format!(
                        "SQLite database file does not exist: {}. Run infinity-cube migrate --store sqlite first.\n",
                        file.display()
                    )
                ),
                "{args:?}"
            );
        }
        assert!(!file.exists(), "no file is created");
        assert!(!destination.exists(), "nothing exported");
    }
}
