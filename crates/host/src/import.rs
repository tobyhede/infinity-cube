//! Import: an Aggregate directory read through intake into a fresh store
//! (`src/import/import-aggregate.ts`, as `cube check` and a run start), or
//! into a database through either lifecycle door, as `cube import` does.

use std::io;
use std::path::Path;

use intake::{AggregateFiles, Refusals, SpaceId, Uuid, import_aggregate};

use crate::assets::{AssetHash, StoredAsset};
use crate::directory::{Filesystem, holds_nothing, read_files};
use crate::repository::{
    AggregateInput, InitializeResult, LoadedAggregate, ReplaceResult, RepositoryError,
    SpaceRepository,
};

/// A source of new ids (ADR 0109): the ids a hand-authored directory leaves
/// out, and those a working read's initialization mints.
pub trait IdSource: Send + Sync + 'static {
    /// A new id.
    fn new_id(&self) -> Uuid;
}

impl<T: IdSource> IdSource for std::sync::Arc<T> {
    fn new_id(&self) -> Uuid {
        self.as_ref().new_id()
    }
}

/// Random version 4 UUIDs, for the binaries; tests pass deterministic ones.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq)]
pub struct RandomIds;

impl IdSource for RandomIds {
    fn new_id(&self) -> Uuid {
        Uuid::from_u128(uuid::Uuid::new_v4().as_u128())
    }
}

/// Why a directory was not Imported.
#[derive(Debug, thiserror::Error)]
#[non_exhaustive]
pub enum ImportError {
    /// The directory is missing or holds nothing but dot-entries: there is no
    /// aggregate to run, and `init` makes one.
    #[error("the directory holds no aggregate")]
    Empty,
    /// Intake refused the directory, every refusal of the first stage that refused.
    #[error("the directory is not an aggregate intake accepts: {0}")]
    Refused(Refusals),
    /// The directory could not be listed.
    #[error("the directory could not be listed: {0}")]
    Io(#[from] io::Error),
    /// The store failed.
    #[error(transparent)]
    Repository(#[from] RepositoryError),
    /// The store already held an aggregate; Import fills only a fresh one.
    #[error("the store already holds an aggregate")]
    NotFresh,
    /// Another run, in this process or another, holds the directory's lock
    /// (ADR 0162); only a run answers this.
    #[error("another run holds the directory")]
    Locked,
    /// The directory's lock could not be taken for any other reason; only a
    /// run answers this.
    #[error("the directory could not be locked: {0}")]
    LockFailed(String),
}

/// Import `directory` into the fresh `repository`: its aggregate through the
/// first lifecycle door, and each asset `assets/` carries into the asset store.
///
/// # Errors
///
/// [`ImportError`]: an empty directory, intake's refusals, a directory that
/// could not be listed, a failing store or one that was not fresh.
pub async fn import_directory<R: SpaceRepository, F: Filesystem, I: IdSource>(
    repository: &R,
    fs: &F,
    directory: &Path,
    ids: &I,
) -> Result<(), ImportError> {
    if holds_nothing(fs, directory).await? {
        return Err(ImportError::Empty);
    }
    import_files(repository, read_files(fs, directory).await, ids).await
}

/// Import an aggregate's files, already read, into the fresh `repository`:
/// what [`import_directory`] does once it has read the directory, and what
/// `init` does with the files of a new aggregate.
pub(crate) async fn import_files<R: SpaceRepository, I: IdSource>(
    repository: &R,
    files: AggregateFiles,
    ids: &I,
) -> Result<(), ImportError> {
    let input = admitted(repository, files, ids).await?;
    match initialize(repository, input).await? {
        ImportOutcome::Imported(_) => Ok(()),
        _ => Err(ImportError::NotFresh),
    }
}

/// Read `files` through intake and store each asset they carry, answering
/// the aggregate for a lifecycle door. The assets are stored before any door
/// runs (ST-49), so a failed asset write leaves the store as it was and the
/// Import can be retried; an asset stored by an Import whose aggregate is then
/// refused is one more asset nothing references (ADR 0106).
async fn admitted<R: SpaceRepository, I: IdSource>(
    repository: &R,
    files: AggregateFiles,
    ids: &I,
) -> Result<AggregateInput, ImportError> {
    let imported = import_aggregate(files, || ids.new_id()).map_err(ImportError::Refused)?;
    let meta_space_id = imported.aggregate.meta_space_id();
    let spaces = imported
        .aggregate
        .into_spaces()
        .into_iter()
        .map(intake::Space::into_snapshot)
        .collect();
    for asset in imported.assets {
        let Some(hash) = AssetHash::parse(&asset.hash) else {
            continue;
        };
        repository
            .store_asset(StoredAsset {
                hash,
                media_type: asset.media_type.to_owned(),
                bytes: asset.bytes.into(),
            })
            .await?;
    }
    Ok(AggregateInput {
        meta_space_id,
        spaces,
    })
}

/// Which lifecycle door a database Import takes (ADR 0078): two doors, never
/// a mode on one, so this only chooses which the Import calls.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ImportMode {
    /// Initialize an empty store; leave an initialized one as it is.
    Initialize,
    /// Replace whatever is stored, a valid aggregate or not (ADR 0094):
    /// `--dangerous-replace`.
    Replace,
}

/// What a database Import answered, each outcome one the operator acts on
/// differently (`AggregateImportResult` in `src/import/import-aggregate.ts`).
///
/// The directory's assets are stored before either door runs (ST-49), so an
/// outcome that writes no aggregate leaves them stored, unreferenced unless
/// the aggregate the store holds refers to them (ADR 0106).
#[derive(Debug, Clone, PartialEq)]
pub enum ImportOutcome {
    /// The store now holds the directory's aggregate.
    Imported(LoadedAggregate),
    /// The store already held exactly this aggregate; no aggregate was written.
    Unchanged(LoadedAggregate),
    /// The store holds another aggregate, which is kept: replacing it takes
    /// [`ImportMode::Replace`].
    AlreadyInitialized {
        /// The Meta Space stored.
        current_meta_space_id: SpaceId,
    },
    /// Another writer changed the store between the Meta identity's read and
    /// the replacement; no aggregate was written.
    Conflict {
        /// The Meta Space stored now, `None` for none.
        current_meta_space_id: Option<SpaceId>,
    },
}

/// Import `directory` into a database's `repository` through the door `mode`
/// names, as `cube import` does (`importAggregate` in
/// `src/import/import-aggregate.ts`).
///
/// Every file is read and checked by intake before the store is reached
/// (ST-45), and a missing or empty directory is refused by intake as missing
/// its `aggregate.json`. The assets are stored first. To replace, the Meta
/// identity just read is what authorizes the replacement: an identity that
/// moved in between is a conflict, and so is a store that was empty when the
/// replacement found it and was initialized with another aggregate before
/// this could; one initialized with this same aggregate in between is
/// unchanged. There is no merge: the directory becomes the whole aggregate
/// stored, or no aggregate is written, and the assets it carried stay stored
/// either way, unreferenced unless the aggregate the store holds refers to
/// them (ADR 0106).
///
/// # Errors
///
/// [`ImportError`]: intake's refusals, or a store that failed, broken stored
/// state met without [`ImportMode::Replace`] among them.
pub async fn import_into<R: SpaceRepository, F: Filesystem, I: IdSource>(
    repository: &R,
    fs: &F,
    directory: &Path,
    ids: &I,
    mode: ImportMode,
) -> Result<ImportOutcome, ImportError> {
    let input = admitted(repository, read_files(fs, directory).await, ids).await?;
    match mode {
        ImportMode::Initialize => initialize(repository, input).await,
        ImportMode::Replace => {
            let expected = repository.load_meta_space_id().await?;
            match repository
                .replace_aggregate(input.clone(), expected)
                .await?
            {
                ReplaceResult::Replaced(aggregate) => Ok(ImportOutcome::Imported(aggregate)),
                ReplaceResult::Conflict {
                    current_meta_space_id,
                } => Ok(ImportOutcome::Conflict {
                    current_meta_space_id,
                }),
                ReplaceResult::AggregateRefused(refusals) => Err(ImportError::Refused(refusals)),
                // Nothing to replace, so the initializing door; a store
                // initialized in between lost the race rather than refused
                // an overwrite the operator already authorized.
                ReplaceResult::Uninitialized => match initialize(repository, input).await? {
                    ImportOutcome::AlreadyInitialized {
                        current_meta_space_id,
                    } => Ok(ImportOutcome::Conflict {
                        current_meta_space_id: Some(current_meta_space_id),
                    }),
                    outcome => Ok(outcome),
                },
            }
        }
    }
}

async fn initialize<R: SpaceRepository>(
    repository: &R,
    input: AggregateInput,
) -> Result<ImportOutcome, ImportError> {
    match repository.initialize_aggregate(input).await? {
        InitializeResult::Initialized(aggregate) => Ok(ImportOutcome::Imported(aggregate)),
        InitializeResult::Existing(aggregate) => Ok(ImportOutcome::Unchanged(aggregate)),
        InitializeResult::AlreadyInitialized(aggregate) => Ok(ImportOutcome::AlreadyInitialized {
            current_meta_space_id: aggregate.meta_space_id,
        }),
        InitializeResult::AggregateRefused(refusals) => Err(ImportError::Refused(refusals)),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    mod given_random_ids {
        use super::*;

        #[test]
        fn mints_new_lower_case_version_4_uuids() {
            let id = RandomIds.new_id();
            assert!(id.is_lower_case(), "{id} is lower case");
            assert_eq!(id.as_str().get(14..15), Some("4"), "{id} is version 4");
            assert_ne!(RandomIds.new_id(), id, "each id is new");
        }
    }
}
