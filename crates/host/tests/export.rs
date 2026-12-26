//! Export writes an Aggregate directory in place (Storage, Export): it keeps
//! every directory and every file whose bytes already match, removes only what
//! Import would read and the aggregate no longer holds, writes through no
//! symbolic link, and leaves nothing half written that it does not report.

#![allow(
    clippy::unwrap_used,
    clippy::panic,
    reason = "a test fails by panicking"
)]

use std::collections::BTreeMap;
use std::fs;
use std::io;
use std::path::{Path, PathBuf};

use bytes::Bytes;
use host::{
    CommitResult, EntryKind, ExportError, Filesystem, IdSource, MemorySpaceRepository, SpaceChange,
    SpaceCommit, SpaceRepository, StoredAsset, TokioFilesystem, export_aggregate, import_directory,
};
use intake::{SpaceId, SpaceSnapshot, Uuid};

const META: &str = "00000000-0000-4000-8000-000000000040";
const RESOURCE: &str =
    "00000000-0000-4000-8000-000000000040/resources/00000000-0000-4000-8000-000000000006.json";
const DROPPED: &str = "00000000-0000-4000-8000-0000000000ff";

struct NoIds;

impl IdSource for NoIds {
    fn new_id(&self) -> Uuid {
        panic!("the fixture writes down every id")
    }
}

fn fixture() -> &'static Path {
    Path::new(concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/../../packages/app/fixture"
    ))
}

/// Every file under `root`, by path relative to it.
fn files(root: &Path) -> BTreeMap<PathBuf, Vec<u8>> {
    fn walk(root: &Path, directory: &Path, found: &mut BTreeMap<PathBuf, Vec<u8>>) {
        for entry in fs::read_dir(directory).unwrap() {
            let path = entry.unwrap().path();
            if path.is_dir() {
                walk(root, &path, found);
            } else {
                found.insert(
                    path.strip_prefix(root).unwrap().to_path_buf(),
                    fs::read(&path).unwrap(),
                );
            }
        }
    }
    let mut found = BTreeMap::new();
    walk(root, root, &mut found);
    found
}

/// A store holding the fixture's aggregate, and a directory it was exported to.
struct Exported {
    temporary: tempfile::TempDir,
    store: MemorySpaceRepository,
}

impl Exported {
    async fn new() -> Self {
        let exported = Self {
            temporary: tempfile::tempdir().unwrap(),
            store: MemorySpaceRepository::new(),
        };
        import_directory(&exported.store, &TokioFilesystem, fixture(), &NoIds)
            .await
            .unwrap();
        exported.again().await.unwrap();
        exported
    }

    fn directory(&self) -> PathBuf {
        self.temporary.path().join("space")
    }

    fn at(&self, path: &str) -> PathBuf {
        self.directory().join(path)
    }

    fn write(&self, path: &str, text: &str) {
        let path = self.at(path);
        fs::create_dir_all(path.parent().unwrap()).unwrap();
        fs::write(path, text).unwrap();
    }

    async fn again(&self) -> Result<(), ExportError> {
        self.through(&TokioFilesystem).await
    }

    async fn through(&self, fs: &impl Filesystem) -> Result<(), ExportError> {
        let written = export_aggregate(&self.store, fs, &self.directory()).await?;
        assert!(
            written.unrecorded.is_empty(),
            "each Export is recorded: {:?}",
            written.unrecorded
        );
        Ok(())
    }

    /// Each Space's recorded Export, as whether it is the revision stored.
    async fn recorded(&self) -> Vec<bool> {
        let spaces = self.store.list_spaces().await.unwrap();
        let mut recorded = Vec::new();
        for space in spaces {
            let loaded = self.store.load_space(space.id).await.unwrap().unwrap();
            recorded.push(loaded.exported_revision == Some(loaded.revision));
        }
        recorded
    }
}

/// The real filesystem, but the file at `refused` cannot be replaced.
struct RefusingRename {
    refused: PathBuf,
}

impl Filesystem for RefusingRename {
    async fn list(&self, directory: &Path) -> io::Result<Vec<(String, EntryKind)>> {
        TokioFilesystem.list(directory).await
    }
    async fn kind(&self, path: &Path) -> io::Result<Option<EntryKind>> {
        TokioFilesystem.kind(path).await
    }
    async fn read(&self, path: &Path) -> io::Result<Vec<u8>> {
        TokioFilesystem.read(path).await
    }
    async fn create_dir_all(&self, directory: &Path) -> io::Result<()> {
        TokioFilesystem.create_dir_all(directory).await
    }
    async fn create_new(&self, path: &Path, bytes: &[u8]) -> io::Result<()> {
        TokioFilesystem.create_new(path, bytes).await
    }
    async fn rename(&self, from: &Path, to: &Path) -> io::Result<()> {
        if to == self.refused {
            return Err(io::Error::other("the disk is full"));
        }
        TokioFilesystem.rename(from, to).await
    }
    async fn remove_file(&self, path: &Path) -> io::Result<()> {
        TokioFilesystem.remove_file(path).await
    }
    async fn remove_dir(&self, path: &Path) -> io::Result<()> {
        TokioFilesystem.remove_dir(path).await
    }
}

mod given_a_directory_it_exported_before {
    use super::*;

    #[cfg(unix)]
    #[tokio::test]
    async fn replaces_only_the_file_whose_bytes_differ() {
        use std::os::unix::fs::MetadataExt as _;

        let exported = Exported::new().await;
        let before = files(&exported.directory());
        let inode = |path: &Path| fs::metadata(path).unwrap().ino();
        let paths: Vec<PathBuf> = before.keys().cloned().collect();
        let inodes: BTreeMap<&PathBuf, u64> = paths
            .iter()
            .map(|path| (path, inode(&exported.directory().join(path))))
            .collect();
        let root = inode(&exported.directory());
        let space = inode(&exported.at(META));
        exported.write(RESOURCE, "{}");

        exported.again().await.unwrap();

        assert_eq!(
            files(&exported.directory()),
            before,
            "the directory holds the aggregate again, and no temporary file"
        );
        let replaced: Vec<&PathBuf> = inodes
            .iter()
            .filter(|(path, held)| inode(&exported.directory().join(path)) != **held)
            .map(|(path, _)| *path)
            .collect();
        assert!(
            replaced.iter().all(|path| *path == Path::new(RESOURCE)),
            "no other file was replaced: {replaced:?}"
        );
        assert_eq!(
            (inode(&exported.directory()), inode(&exported.at(META))),
            (root, space),
            "the directory and the Space directory were never moved"
        );
    }

    #[tokio::test]
    async fn removes_what_the_aggregate_no_longer_holds_and_the_directories_that_empties() {
        let exported = Exported::new().await;
        let before = files(&exported.directory());
        let resource = fs::read_to_string(exported.at(RESOURCE)).unwrap();
        exported.write(&format!("{META}/resources/{DROPPED}.json"), &resource);
        exported.write(&format!("{DROPPED}/space.json"), "{}");
        exported.write(&format!("{DROPPED}/resources/{DROPPED}.json"), &resource);
        exported.write("assets/47DEQpj8HBSa-_TImW-5JCeuQeRkm5NMpJWZG3hSuFU", "");

        exported.again().await.unwrap();

        assert_eq!(files(&exported.directory()), before);
        assert!(
            !exported.at(DROPPED).exists(),
            "the Space directory the removal emptied is gone"
        );
    }

    #[tokio::test]
    async fn keeps_every_file_import_does_not_read() {
        let exported = Exported::new().await;
        let unread = [
            "README.md".to_owned(),
            ".git/HEAD".to_owned(),
            "assets/notes.txt".to_owned(),
            format!("{META}/notes.txt"),
            format!("{META}/resources/draft.txt"),
            format!("{DROPPED}/resources/{DROPPED}.json"),
            "nested/aggregate.json".to_owned(),
        ];
        for path in &unread {
            exported.write(path, "mine");
        }
        let before = files(&exported.directory());

        exported.again().await.unwrap();

        assert_eq!(files(&exported.directory()), before);
    }

    #[tokio::test]
    async fn keeps_the_unread_files_of_a_space_it_removes() {
        let exported = Exported::new().await;
        exported.write(&format!("{DROPPED}/space.json"), "{}");
        exported.write(&format!("{DROPPED}/notes.txt"), "mine");

        exported.again().await.unwrap();

        assert!(!exported.at(&format!("{DROPPED}/space.json")).exists());
        assert_eq!(
            fs::read_to_string(exported.at(&format!("{DROPPED}/notes.txt"))).unwrap(),
            "mine"
        );
    }

    #[tokio::test]
    async fn keeps_the_name_an_asset_has_there() {
        let exported = Exported::new().await;
        let held = exported.at("assets/fZoCiTSlSs9w9S87nrFeaOkPdKB4wvFrbWfaMn23ZOs.png");
        let renamed = exported.at("assets/fZoCiTSlSs9w9S87nrFeaOkPdKB4wvFrbWfaMn23ZOs.picture");
        fs::rename(&held, &renamed).unwrap();

        exported.again().await.unwrap();

        assert!(renamed.exists());
        assert!(!held.exists());
    }
}

/// An Edit to a Resource whose kind no plugin draws, its content naming an
/// asset of its own and one a Markdown Resource names too (Space and Resources
/// SR-62).
mod given_an_edit_to_a_resource_of_a_missing_kind {
    use super::*;

    const UNPLUGGED: &str = "00000000-0000-4000-8000-0000000000fe";
    const SHARED: &str = "zMaNMdtRgtFTN35yGmp_0fGrG1rKoahztJYSsNXRNHw";
    /// Bytes that are not UTF-8, which a text decode on the way would change.
    const NOT_UTF8: &[u8] = &[0xff, 0xfe, 0x00, 0xc3, 0x28, 0xa0, 0xa1];

    fn resource_file() -> String {
        format!("{META}/resources/{UNPLUGGED}.json")
    }

    /// The fixture with the Resource added, Imported and Exported again, and
    /// the asset it alone names.
    async fn holding_it() -> (Exported, StoredAsset) {
        let kind = "vnd.example.diagram";
        assert!(!intake::is_plugin_kind(kind), "no plugin draws {kind}");
        let mut exported = Exported::new().await;
        let own = StoredAsset::admit(Bytes::from_static(NOT_UTF8), "application/pdf").unwrap();
        exported.write(
            &resource_file(),
            &format!(
                r#"{{"id":"{UNPLUGGED}","title":"Diagram","kind":"{kind}","content":{{"legend":"/assets/{SHARED}","source":"/assets/{}"}}}}"#,
                own.hash
            ),
        );
        fs::write(exported.at(&format!("assets/{}.pdf", own.hash)), NOT_UTF8).unwrap();
        exported.store = MemorySpaceRepository::new();
        import_directory(
            &exported.store,
            &TokioFilesystem,
            &exported.directory(),
            &NoIds,
        )
        .await
        .unwrap();
        exported.again().await.unwrap();
        (exported, own)
    }

    /// Commit `change` to the Space holding it, then Export.
    async fn edit(exported: &Exported, change: impl FnOnce(&mut SpaceSnapshot)) {
        let space_id = SpaceId::parse(META).unwrap();
        let loaded = exported.store.load_space(space_id).await.unwrap().unwrap();
        let mut snapshot = loaded.snapshot;
        change(&mut snapshot);
        let result = exported
            .store
            .commit(SpaceCommit {
                changes: vec![SpaceChange::Update {
                    space_id,
                    snapshot,
                    expected_revision: loaded.revision,
                }],
            })
            .await
            .unwrap();
        assert!(
            matches!(result, CommitResult::Committed { .. }),
            "{result:?}"
        );
        exported.again().await.unwrap();
    }

    #[tokio::test]
    async fn changes_only_the_title_when_it_is_renamed() {
        let (exported, _own) = holding_it().await;
        let mut expected = files(&exported.directory());
        let path = PathBuf::from(resource_file());
        let text = String::from_utf8(expected[&path].clone()).unwrap();
        assert!(text.contains(r#""title": "Diagram""#), "{text}");
        expected.insert(
            path,
            text.replace(r#""title": "Diagram""#, r#""title": "Flow""#)
                .into_bytes(),
        );

        edit(&exported, |snapshot| {
            for resource in &mut snapshot.resources {
                if resource.id.to_string() == UNPLUGGED {
                    resource.title = "Flow".to_owned();
                }
            }
        })
        .await;

        assert_eq!(files(&exported.directory()), expected);
    }

    #[tokio::test]
    async fn removes_its_file_and_the_asset_it_alone_named_when_it_is_deleted() {
        let (exported, own) = holding_it().await;
        let mut expected = files(&exported.directory());
        assert!(expected.remove(Path::new(&resource_file())).is_some());
        assert!(
            expected
                .remove(Path::new(&format!("assets/{}.pdf", own.hash)))
                .is_some()
        );
        assert!(expected.contains_key(Path::new(&format!("assets/{SHARED}.md"))));

        edit(&exported, |snapshot| {
            snapshot
                .resources
                .retain(|resource| resource.id.to_string() != UNPLUGGED);
        })
        .await;

        assert_eq!(files(&exported.directory()), expected);
        assert_eq!(
            exported.store.load_asset(&own.hash).await.unwrap(),
            Some(own),
            "the store keeps an asset nothing names (ADR 0106)"
        );
    }
}

mod given_a_directory_it_cannot_write {
    use super::*;

    #[tokio::test]
    async fn refuses_a_space_directory_not_named_for_its_space_writing_nothing() {
        let exported = Exported::new().await;
        exported.write("not-a-space-id/space.json", "{}");
        exported.write(RESOURCE, "{}");
        let before = files(&exported.directory());

        let refused = exported.again().await;

        assert!(
            matches!(&refused, Err(ExportError::Destination(why)) if why.contains("not-a-space-id")),
            "{refused:?}"
        );
        assert_eq!(files(&exported.directory()), before);
    }

    #[cfg(unix)]
    #[tokio::test]
    async fn refuses_a_symbolic_link_where_it_would_write_or_remove_writing_nothing() {
        for linked in [
            String::new(),
            "assets".to_owned(),
            "assets/fZoCiTSlSs9w9S87nrFeaOkPdKB4wvFrbWfaMn23ZOs.png".to_owned(),
            META.to_owned(),
            format!("{META}/resources"),
            RESOURCE.to_owned(),
        ] {
            let exported = Exported::new().await;
            let path = if linked.is_empty() {
                exported.directory()
            } else {
                exported.at(&linked)
            };
            let outside = exported.temporary.path().join("outside");
            fs::rename(&path, &outside).unwrap();
            std::os::unix::fs::symlink(&outside, &path).unwrap();
            // A file that differs, so an Export that went on would write it.
            exported.write("aggregate.json", "{}");
            let before = files(exported.temporary.path());

            let refused = exported.again().await;

            assert!(
                matches!(&refused, Err(ExportError::Destination(why)) if why.contains("symbolic link")),
                "{linked:?}: {refused:?}"
            );
            assert_eq!(files(exported.temporary.path()), before, "{linked:?}");
        }
    }

    #[cfg(unix)]
    #[tokio::test]
    async fn never_writes_through_a_link_left_at_a_temporary_name() {
        let exported = Exported::new().await;
        let outside = exported.temporary.path().join("outside.txt");
        fs::write(&outside, "mine").unwrap();
        let temporary = exported.at(".aggregate.json.export-write");
        std::os::unix::fs::symlink(&outside, &temporary).unwrap();
        exported.write("aggregate.json", "{}");

        exported.again().await.unwrap();

        assert_eq!(fs::read_to_string(&outside).unwrap(), "mine");
        assert!(temporary.is_symlink(), "the link is left as it was");
        assert_eq!(
            fs::read(exported.at("aggregate.json")).unwrap(),
            fs::read(fixture().join("aggregate.json")).unwrap()
        );
    }
}

mod given_a_write_that_fails_part_way {
    use super::*;

    #[tokio::test]
    async fn reports_the_file_keeps_what_it_held_and_records_no_export() {
        let store = MemorySpaceRepository::new();
        import_directory(&store, &TokioFilesystem, fixture(), &NoIds)
            .await
            .unwrap();
        let exported = Exported {
            temporary: tempfile::tempdir().unwrap(),
            store,
        };
        exported.write(RESOURCE, "what was here");
        let refused = exported.at(RESOURCE);

        let failed = exported
            .through(&RefusingRename {
                refused: refused.clone(),
            })
            .await;

        assert!(
            matches!(&failed, Err(ExportError::Io { path, .. }) if *path == refused),
            "{failed:?}"
        );
        assert_eq!(fs::read_to_string(&refused).unwrap(), "what was here");
        assert!(
            files(&exported.directory())
                .keys()
                .all(|path| !path.to_string_lossy().ends_with(".export-write")),
            "the temporary file is removed"
        );
        assert!(
            exported.recorded().await.iter().all(|recorded| !recorded),
            "no Space reads as exported"
        );
    }
}

mod given_a_store_holding_no_aggregate {
    use super::*;

    #[tokio::test]
    async fn answers_uninitialized_and_creates_nothing() {
        let temporary = tempfile::tempdir().unwrap();
        let directory = temporary.path().join("space");

        let refused =
            export_aggregate(&MemorySpaceRepository::new(), &TokioFilesystem, &directory).await;

        assert!(
            matches!(refused, Err(ExportError::Uninitialized)),
            "{refused:?}"
        );
        assert!(!directory.exists());
    }
}
