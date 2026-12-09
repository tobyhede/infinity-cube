//! Import's order against a store: the assets are stored before the lifecycle
//! door runs (Storage ST-49), so a failed asset write leaves the store fresh
//! and the same Import can be tried again. Then the database Import the CLI
//! runs (`src/import/import-aggregate.ts`): initializing an empty store,
//! answering the same aggregate as unchanged and another as already
//! initialized, and replacing only when told to, a Meta identity that moved
//! being a conflict (ADR 0078, ADR 0094).

#![allow(
    clippy::unwrap_used,
    clippy::panic,
    reason = "a test fails by panicking"
)]

use std::path::Path;
use std::sync::atomic::{AtomicUsize, Ordering};

use host::{
    AggregateInput, AggregateLoad, AssetHash, AssetStored, CommitResult, IdSource, ImportError,
    ImportMode, ImportOutcome, InitializeResult, LoadedSpace, MemorySpaceRepository, ReplaceResult,
    RepositoryError, Revision, SpaceCommit, SpaceRepository, SpaceSummary, StoredAsset,
    TokioFilesystem, import_directory, import_into,
};
use intake::{SpaceId, Uuid};

struct NoIds;

impl IdSource for NoIds {
    fn new_id(&self) -> Uuid {
        panic!("the fixture writes down every id")
    }
}

/// A memory store whose next `failures` asset writes fail.
#[derive(Default)]
struct FailingAssets {
    inner: MemorySpaceRepository,
    failures: AtomicUsize,
}

impl SpaceRepository for FailingAssets {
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
        let failing = self
            .failures
            .try_update(Ordering::SeqCst, Ordering::SeqCst, |left| {
                left.checked_sub(1)
            })
            .is_ok();
        if failing {
            return Err(RepositoryError::Unavailable("the disk is full".to_owned()));
        }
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
        self.inner.load_meta_space_id().await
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

fn fixture() -> &'static Path {
    Path::new(concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/../../packages/app/fixture"
    ))
}

mod given_an_asset_write_that_fails {
    use super::*;

    #[tokio::test]
    async fn leaves_the_store_fresh_so_the_import_can_be_tried_again() {
        let store = FailingAssets {
            failures: AtomicUsize::new(1),
            ..FailingAssets::default()
        };
        let failed = import_directory(&store, &TokioFilesystem, fixture(), &NoIds).await;
        assert!(
            matches!(failed, Err(ImportError::Repository(_))),
            "the asset write's failure is answered: {failed:?}"
        );
        assert_eq!(
            store.load_meta_space_id().await.unwrap(),
            None,
            "no lifecycle door ran"
        );
        let retried = import_directory(&store, &TokioFilesystem, fixture(), &NoIds).await;
        assert!(retried.is_ok(), "the retry Imports: {retried:?}");
        assert!(
            store.load_meta_space_id().await.unwrap().is_some(),
            "the aggregate is stored"
        );
    }
}

/// The corpus's accepted directory holding a Meta Space and one other: an
/// aggregate other than the fixture's.
fn other() -> &'static Path {
    Path::new(concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/../../conformance/intake/directory/accepted-space/aggregate"
    ))
}

fn id(text: &str) -> SpaceId {
    SpaceId::parse(text).unwrap()
}

const FIXTURE_META: &str = "00000000-0000-4000-8000-000000000040";
const OTHER_META: &str = "10000000-0000-4000-8000-000000000001";

async fn stored_meta(store: &impl SpaceRepository) -> Option<SpaceId> {
    store.load_meta_space_id().await.unwrap()
}

/// What the database Import answered, by kind, with the Meta Space it names.
fn answered(outcome: &ImportOutcome) -> (&'static str, Option<SpaceId>) {
    match outcome {
        ImportOutcome::Imported(aggregate) => ("imported", Some(aggregate.meta_space_id)),
        ImportOutcome::Unchanged(aggregate) => ("unchanged", Some(aggregate.meta_space_id)),
        ImportOutcome::AlreadyInitialized {
            current_meta_space_id,
        } => ("already-initialized", Some(*current_meta_space_id)),
        ImportOutcome::Conflict {
            current_meta_space_id,
        } => ("conflict", *current_meta_space_id),
    }
}

async fn import(
    store: &impl SpaceRepository,
    directory: &Path,
    mode: ImportMode,
) -> Result<ImportOutcome, ImportError> {
    import_into(store, &TokioFilesystem, directory, &NoIds, mode).await
}

mod given_a_database_import {
    use super::*;

    #[tokio::test]
    async fn initializes_an_empty_store_then_answers_the_same_aggregate_as_unchanged() {
        let store = MemorySpaceRepository::new();
        let first = import(&store, fixture(), ImportMode::Initialize)
            .await
            .unwrap();
        assert_eq!(
            answered(&first),
            ("imported", Some(id(FIXTURE_META))),
            "the empty store is initialized"
        );
        let ImportOutcome::Imported(aggregate) = &first else {
            unreachable!()
        };
        assert!(
            aggregate
                .spaces
                .iter()
                .all(|space| space.revision == Revision::FIRST),
            "every Space lands at revision 0"
        );
        let second = import(&store, fixture(), ImportMode::Initialize)
            .await
            .unwrap();
        assert_eq!(
            answered(&second),
            ("unchanged", Some(id(FIXTURE_META))),
            "the same aggregate again writes nothing"
        );
    }

    #[tokio::test]
    async fn refuses_another_aggregate_naming_what_is_stored_and_keeps_it() {
        let store = MemorySpaceRepository::new();
        let _ = import(&store, fixture(), ImportMode::Initialize)
            .await
            .unwrap();
        let refused = import(&store, other(), ImportMode::Initialize)
            .await
            .unwrap();
        assert_eq!(
            answered(&refused),
            ("already-initialized", Some(id(FIXTURE_META))),
            "the stored Meta Space is named"
        );
        assert_eq!(stored_meta(&store).await, Some(id(FIXTURE_META)), "kept");
    }

    #[tokio::test]
    async fn replaces_whatever_is_stored_only_when_told_to() {
        let store = MemorySpaceRepository::new();
        let _ = import(&store, fixture(), ImportMode::Initialize)
            .await
            .unwrap();
        let replaced = import(&store, other(), ImportMode::Replace).await.unwrap();
        assert_eq!(
            answered(&replaced),
            ("imported", Some(id(OTHER_META))),
            "replaced"
        );
        assert_eq!(stored_meta(&store).await, Some(id(OTHER_META)), "stored");
    }

    #[tokio::test]
    async fn initializes_an_empty_store_when_told_to_replace() {
        let store = MemorySpaceRepository::new();
        let imported = import(&store, other(), ImportMode::Replace).await.unwrap();
        assert_eq!(answered(&imported), ("imported", Some(id(OTHER_META))));
    }

    #[tokio::test]
    async fn refuses_a_missing_or_empty_directory_as_intake_does_rather_than_as_empty() {
        let temporary = tempfile::tempdir().unwrap();
        for directory in [
            temporary.path().to_path_buf(),
            temporary.path().join("missing"),
        ] {
            let store = MemorySpaceRepository::new();
            let refused = import(&store, &directory, ImportMode::Initialize).await;
            let Err(ImportError::Refused(refusals)) = refused else {
                panic!("{} is refused by intake: {refused:?}", directory.display());
            };
            let kinds: Vec<&str> = refusals
                .as_slice()
                .iter()
                .map(|refusal| refusal.kind().as_str())
                .collect();
            assert_eq!(kinds, ["aggregate-file-missing"], "{}", directory.display());
            assert_eq!(stored_meta(&store).await, None, "nothing stored");
        }
    }
}

/// A memory store that lets another writer in at one point of a replacing
/// Import, as a second process could.
#[derive(Default)]
struct Racing {
    inner: MemorySpaceRepository,
    /// Replace the stored aggregate with this one just after the Meta
    /// identity is read.
    replace_after_read: Option<AggregateInput>,
    /// Answer a replacement as finding nothing stored, having let this
    /// aggregate be initialized in between.
    initialize_during_replace: Option<AggregateInput>,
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
        if let Some(input) = &self.replace_after_read {
            let _replaced = self.inner.replace_aggregate(input.clone(), read).await?;
        }
        Ok(read)
    }
    async fn replace_aggregate(
        &self,
        input: AggregateInput,
        expected_meta_space_id: Option<SpaceId>,
    ) -> Result<ReplaceResult, RepositoryError> {
        if let Some(other) = &self.initialize_during_replace {
            let _initialized = self.inner.initialize_aggregate(other.clone()).await?;
            return Ok(ReplaceResult::Uninitialized);
        }
        self.inner
            .replace_aggregate(input, expected_meta_space_id)
            .await
    }
    async fn mark_exported(&self, id: SpaceId, revision: Revision) -> Result<(), RepositoryError> {
        self.inner.mark_exported(id, revision).await
    }
}

/// The aggregate `directory` holds, as a lifecycle door takes it.
async fn input(directory: &Path) -> AggregateInput {
    let store = MemorySpaceRepository::new();
    import_directory(&store, &TokioFilesystem, directory, &NoIds)
        .await
        .unwrap();
    let AggregateLoad::Loaded(aggregate) = store.load_aggregate().await.unwrap() else {
        panic!("{} is stored", directory.display())
    };
    AggregateInput {
        meta_space_id: aggregate.meta_space_id,
        spaces: aggregate
            .spaces
            .into_iter()
            .map(|space| space.snapshot)
            .collect(),
    }
}

mod given_another_writer_during_a_replacing_import {
    use super::*;

    #[tokio::test]
    async fn answers_a_meta_identity_superseded_after_it_was_read_as_a_conflict() {
        let store = Racing::default();
        let _ = import(&store, fixture(), ImportMode::Initialize)
            .await
            .unwrap();
        let store = Racing {
            replace_after_read: Some(input(other()).await),
            ..store
        };
        let raced = import(&store, fixture(), ImportMode::Replace)
            .await
            .unwrap();
        assert_eq!(
            answered(&raced),
            ("conflict", Some(id(OTHER_META))),
            "what is stored now is named"
        );
        assert_eq!(
            stored_meta(&store.inner).await,
            Some(id(OTHER_META)),
            "the other writer's aggregate is kept"
        );
    }

    #[tokio::test]
    async fn answers_a_store_initialized_after_replacement_found_it_empty_as_a_conflict() {
        let store = Racing {
            initialize_during_replace: Some(input(other()).await),
            ..Racing::default()
        };
        let raced = import(&store, fixture(), ImportMode::Replace)
            .await
            .unwrap();
        assert_eq!(
            answered(&raced),
            ("conflict", Some(id(OTHER_META))),
            "not already-initialized, which would ask for the flag just passed"
        );
    }

    #[tokio::test]
    async fn answers_a_store_initialized_with_the_same_aggregate_in_between_as_unchanged() {
        let store = Racing {
            initialize_during_replace: Some(input(fixture()).await),
            ..Racing::default()
        };
        let raced = import(&store, fixture(), ImportMode::Replace)
            .await
            .unwrap();
        assert_eq!(
            answered(&raced),
            ("unchanged", Some(id(FIXTURE_META))),
            "the other writer stored what this Import would have"
        );
        assert_eq!(
            stored_meta(&store.inner).await,
            Some(id(FIXTURE_META)),
            "the aggregate both writers hold is stored"
        );
    }
}
