//! `import <dir> --store <sqlite|postgres> [--dangerous-replace]` and
//! `export <dir> --store <sqlite|postgres>`: fill a database from an
//! Aggregate directory, or write its aggregate back out, as `cube import`
//! and `cube export` do (`src/cli/database-command.ts`), with the host's
//! `import_into` and `export_aggregate`.
//!
//! Import initializes an empty store and leaves an initialized one as it is,
//! answering the same aggregate as unchanged; only `--dangerous-replace`
//! replaces what is stored (ADR 0078, ADR 0094). Export writes in place only
//! the files Import reads, leaving a file whose bytes already match
//! untouched, and records each Space's Export.
//!
//! `--store sqlite` reaches the file `SQLITE_PATH` names, refused as `serve
//! --store sqlite` refuses it, in the same words (Storage ST-126): a file
//! that does not exist is refused, naming the migration, and nothing is
//! created there. Another process holding the file fails the verb as an
//! unavailable store once the busy timeout runs out, having written nothing
//! (ST-127). `--store postgres` reaches the database `DATABASE_URL` names,
//! read as `serve` reads it (ADR 0177); the URL is never written out.
//!
//! What the verb did goes to standard output, a refusal or failure to
//! standard error, and either exits one.

use std::path::{Path, PathBuf};
use std::process::ExitCode;

use host::{
    ExportError, Exported, ImportError, ImportMode, ImportOutcome, LoadedAggregate,
    PostgresSpaceRepository, RandomIds, SpaceRepository, SqliteSpaceRepository, TokioFilesystem,
    export_aggregate, import_into,
};

use crate::arguments::{ExportCommand, ImportCommand, Store};
use crate::describe::refused;
use crate::output::{answer, say};
use crate::serve::{database_url, sqlite_file};

/// What a verb says, on which stream, and whether it succeeded.
#[derive(Debug, Default, PartialEq, Eq)]
struct Said {
    /// Lines for standard output.
    out: Vec<String>,
    /// Lines for standard error.
    err: Vec<String>,
    succeeded: bool,
}

impl Said {
    fn failed(message: String) -> Self {
        Self {
            err: vec![message],
            ..Self::default()
        }
    }

    fn written(self) -> ExitCode {
        self.out.iter().for_each(|line| answer(line));
        self.err.iter().for_each(|line| say(line));
        if self.succeeded {
            ExitCode::SUCCESS
        } else {
            ExitCode::FAILURE
        }
    }
}

/// The store `--store` names, opened.
enum Opened {
    Sqlite(SqliteSpaceRepository),
    Postgres(PostgresSpaceRepository),
}

/// Open the store `store` names, or say why not.
fn open(store: Store) -> Result<Opened, String> {
    match store {
        Store::Sqlite => {
            let path = sqlite_file(std::env::var_os("SQLITE_PATH").as_deref())?;
            Ok(Opened::Sqlite(SqliteSpaceRepository::open(&path)))
        }
        Store::Postgres => {
            let url = database_url()?;
            PostgresSpaceRepository::open(&url)
                .map(Opened::Postgres)
                .map_err(|error| error.to_string())
        }
    }
}

/// Run `verb` over the store `store` names and close it, however `verb` ends.
async fn over<V: Verb>(store: Store, verb: V) -> ExitCode {
    let said = match open(store) {
        Err(message) => Said::failed(message),
        Ok(Opened::Sqlite(repository)) => {
            let said = verb.run(&repository).await;
            repository.close().await;
            said
        }
        Ok(Opened::Postgres(repository)) => {
            let said = verb.run(&repository).await;
            repository.close().await;
            said
        }
    };
    said.written()
}

/// A verb that runs over whichever store was opened.
trait Verb {
    fn run<R: SpaceRepository>(self, repository: &R) -> impl Future<Output = Said>;
}

fn absolute(directory: &Path) -> PathBuf {
    std::path::absolute(directory).unwrap_or_else(|_| directory.to_path_buf())
}

struct Importing {
    directory: PathBuf,
    mode: ImportMode,
}

impl Verb for Importing {
    async fn run<R: SpaceRepository>(self, repository: &R) -> Said {
        let outcome = import_into(
            repository,
            &TokioFilesystem,
            &self.directory,
            &RandomIds,
            self.mode,
        )
        .await;
        import_said(&self.directory, outcome)
    }
}

struct Exporting {
    /// The directory as the operator typed it, which is what the verb names.
    typed: PathBuf,
    /// The same directory made absolute, which is where the files go.
    directory: PathBuf,
}

impl Verb for Exporting {
    async fn run<R: SpaceRepository>(self, repository: &R) -> Said {
        let exported = export_aggregate(repository, &TokioFilesystem, &self.directory).await;
        export_said(&self.typed, exported)
    }
}

/// `import`: zero once the store holds the directory's aggregate, as it did
/// already or now; one otherwise.
pub(crate) async fn import(command: &ImportCommand) -> ExitCode {
    let directory = absolute(&command.directory);
    let mode = command.mode;
    over(command.store, Importing { directory, mode }).await
}

/// `export`: zero once every file is written, one otherwise.
pub(crate) async fn export(command: &ExportCommand) -> ExitCode {
    let typed = command.directory.clone();
    let directory = absolute(&typed);
    over(command.store, Exporting { typed, directory }).await
}

/// Each Space of `aggregate` and its revision, after `verb`.
fn spaces(verb: &str, aggregate: &LoadedAggregate) -> impl Iterator<Item = String> {
    aggregate.spaces.iter().map(move |space| {
        format!(
            "{verb} space {} at revision {}",
            space.snapshot.id, space.revision
        )
    })
}

/// What an Import says. Every refusal names what the store holds, because
/// the operator's next move differs: an initialized store needs
/// `--dangerous-replace`, a conflict the command run again, and a refused
/// directory fixing.
fn import_said(directory: &Path, outcome: Result<ImportOutcome, ImportError>) -> Said {
    match outcome {
        Ok(ImportOutcome::Imported(aggregate)) => Said {
            out: std::iter::once("Imported the aggregate".to_owned())
                .chain(spaces("Imported", &aggregate))
                .collect(),
            err: Vec::new(),
            succeeded: true,
        },
        // No aggregate was written, so no line says otherwise: each names what
        // the store holds.
        Ok(ImportOutcome::Unchanged(aggregate)) => Said {
            out: std::iter::once("The repository already holds this aggregate".to_owned())
                .chain(spaces("Holds", &aggregate))
                .collect(),
            err: Vec::new(),
            succeeded: true,
        },
        Ok(ImportOutcome::AlreadyInitialized {
            current_meta_space_id,
        }) => Said::failed(format!(
            "The repository is already initialized as Meta Space {current_meta_space_id}. Re-run with --dangerous-replace to replace it."
        )),
        Ok(ImportOutcome::Conflict {
            current_meta_space_id: Some(current),
        }) => Said::failed(format!(
            "The repository changed during replacement; it now holds Meta Space {current}. Nothing was written; run the command again."
        )),
        Ok(ImportOutcome::Conflict { .. }) => Said::failed(
            "The repository changed during replacement, and no Meta Space is stored now. Nothing was written; run the command again."
                .to_owned(),
        ),
        Err(ImportError::Refused(refusals)) => Said::failed(refused(directory, &refusals)),
        Err(error) => Said::failed(format!("Database import failed: {error}")),
    }
}

/// What an Export says.
fn export_said(directory: &Path, exported: Result<Exported, ExportError>) -> Said {
    match exported {
        Ok(Exported {
            aggregate,
            unrecorded,
        }) => {
            let mut err = Vec::new();
            // The files are complete; only the bookkeeping behind them is
            // not, so each such Space is named and the verb still succeeds.
            if !unrecorded.is_empty() {
                let mut text = "The aggregate was exported, but these projected revisions were not recorded, so each Space still reads as changed since its last export:".to_owned();
                for (space, reason) in &unrecorded {
                    text.push_str(&format!("\n  {space}: {reason}"));
                }
                err.push(text);
            }
            Said {
                out: std::iter::once(format!(
                    "Exported the aggregate rooted at {} to {}",
                    aggregate.meta_space_id,
                    directory.display()
                ))
                .chain(spaces("Exported", &aggregate))
                .collect(),
                err,
                succeeded: true,
            }
        }
        Err(ExportError::Uninitialized) => Said::failed(
            "The repository is not initialized, so there is no aggregate to export".to_owned(),
        ),
        Err(ExportError::WouldNotReadBack(refusals)) => {
            let mut text = "Exported aggregate does not read back as a valid aggregate:".to_owned();
            for refusal in refusals.as_slice() {
                text.push('\n');
                text.push_str(&refusal.located());
            }
            Said::failed(text)
        }
        Err(error) => Said::failed(format!("Export failed: {error}")),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    use host::{LoadedSpace, RepositoryError, Revision};
    use intake::SpaceId;

    fn id(text: &str) -> SpaceId {
        SpaceId::parse(text).unwrap()
    }

    const META: &str = "e1111111-1111-4111-8111-111111111111";

    mod given_an_import_outcome {
        use super::*;

        #[test]
        fn names_the_meta_space_stored_now_for_a_conflict_without_claiming_it_moved() {
            assert_eq!(
                import_said(
                    Path::new("/space"),
                    Ok(ImportOutcome::Conflict {
                        current_meta_space_id: Some(id(META)),
                    })
                ),
                Said::failed(format!(
                    "The repository changed during replacement; it now holds Meta Space {META}. Nothing was written; run the command again."
                )),
            );
        }

        #[test]
        fn says_no_meta_space_is_stored_for_a_conflict_that_removed_it() {
            assert_eq!(
                import_said(
                    Path::new("/space"),
                    Ok(ImportOutcome::Conflict {
                        current_meta_space_id: None,
                    })
                ),
                Said::failed(
                    "The repository changed during replacement, and no Meta Space is stored now. Nothing was written; run the command again."
                        .to_owned()
                ),
            );
        }

        #[test]
        fn says_a_store_failure_in_its_own_words() {
            let said = import_said(
                Path::new("/space"),
                Err(ImportError::Repository(RepositoryError::Unavailable(
                    "locked".to_owned(),
                ))),
            );
            assert_eq!(
                said,
                Said::failed("Database import failed: the store is unavailable: locked".to_owned()),
            );
        }
    }

    mod given_an_export {
        use super::*;

        #[test]
        fn names_each_space_whose_export_was_not_recorded_and_still_succeeds() {
            let snapshot = intake::SpaceSnapshot {
                id: id(META),
                document: intake::SpaceDocument {
                    title: "Meta".to_owned(),
                    maps: None,
                    default_map: None,
                },
                resources: Vec::new(),
            };
            let said = export_said(
                Path::new("/out"),
                Ok(Exported {
                    aggregate: LoadedAggregate {
                        meta_space_id: id(META),
                        spaces: vec![LoadedSpace {
                            snapshot,
                            revision: Revision::FIRST,
                            exported_revision: None,
                        }],
                    },
                    unrecorded: vec![(id(META), RepositoryError::Unavailable("gone".to_owned()))],
                }),
            );
            assert!(said.succeeded, "the files are complete");
            assert_eq!(
                said.out,
                [
                    format!("Exported the aggregate rooted at {META} to /out"),
                    format!("Exported space {META} at revision 0"),
                ],
            );
            assert_eq!(
                said.err,
                [format!(
                    "The aggregate was exported, but these projected revisions were not recorded, so each Space still reads as changed since its last export:\n  {META}: the store is unavailable: gone"
                )],
            );
        }
    }
}
