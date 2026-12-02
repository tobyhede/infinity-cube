//! Why a data source asked for did not open in a Space window, and whether
//! the presenter is told.

use crate::data_source::{DataSource, capitalized};
use crate::server::OpenError;

/// Why `source` did not open in a Space window.
#[derive(Debug)]
pub struct NotOpened {
    /// What was asked for.
    pub source: DataSource,
    /// Why it did not open.
    pub why: Why,
}

/// Why a data source did not open.
#[derive(Debug)]
pub enum Why {
    /// Its server found no Space there: a folder missing or holding nothing
    /// but dot-entries, whose presenter is offered a new Space there rather
    /// than told why.
    Empty,
    /// The shell will not serve it, in the words of the intake or the
    /// repository.
    Refused(String),
    /// Its server or its window could not be started.
    Failed(OpenError),
    /// Its window is gone while its close runs on: a folder's last write
    /// after a close without saving (Storage ST-122), or a database's close.
    StillWriting,
    /// A close or a quit took it while it was starting.
    Abandoned,
}

impl NotOpened {
    /// What the presenter is shown, naming the data source without a
    /// password.
    #[must_use]
    pub fn message(&self) -> String {
        let named = self.source.named();
        let folder = matches!(self.source, DataSource::Folder(_));
        match &self.why {
            Why::Refused(message) => message.clone(),
            Why::Failed(error) => format!("Could not open {named}: {error}"),
            Why::Empty if folder => format!("{named} holds no Space yet."),
            Why::Empty => format!("{} holds no Space.", capitalized(&named)),
            Why::StillWriting if folder => {
                format!("{named} is still being written. Open it again once that write has ended.")
            }
            Why::StillWriting => format!(
                "{} is still closing. Open it again once its close has ended.",
                capitalized(&named)
            ),
            Why::Abandoned if folder => format!("{named} was closed while it was opening."),
            Why::Abandoned => format!("{} was closed while it was opening.", capitalized(&named)),
        }
    }

    /// Whether the presenter is told: not when their own close or quit took
    /// it, which would show a dialog, or ask for a folder, mid-quit.
    #[must_use]
    pub fn tells_the_presenter(&self) -> bool {
        !matches!(self.why, Why::Abandoned)
    }
}

#[cfg(test)]
mod tests {
    use std::path::PathBuf;

    use super::*;

    fn rust() -> DataSource {
        DataSource::Folder(PathBuf::from("/spaces/rust"))
    }

    fn cube() -> DataSource {
        DataSource::SqliteFile(PathBuf::from("/spaces/cube.db"))
    }

    fn failed() -> Why {
        Why::Failed(OpenError::Url(url::ParseError::EmptyHost))
    }

    #[test]
    fn says_nothing_when_a_close_or_quit_took_it() {
        for source in [rust(), cube()] {
            let reason = NotOpened {
                source,
                why: Why::Abandoned,
            };
            assert!(!reason.tells_the_presenter(), "{reason:?}");
        }
    }

    #[test]
    fn tells_the_presenter_every_other_reason_in_words_naming_the_folder() {
        let reasons = [
            (
                Why::Refused("/spaces/rust holds no Space".to_owned()),
                "/spaces/rust holds no Space",
            ),
            (Why::Empty, "/spaces/rust holds no Space yet."),
            (
                Why::StillWriting,
                "/spaces/rust is still being written. Open it again once that write has ended.",
            ),
            (
                failed(),
                "Could not open /spaces/rust: the Space's address is not a URL: empty host",
            ),
        ];
        for (why, said) in reasons {
            let reason = NotOpened {
                source: rust(),
                why,
            };
            assert!(reason.tells_the_presenter(), "{reason:?}");
            assert_eq!(reason.message(), said);
        }
    }

    #[test]
    fn tells_the_presenter_every_other_reason_in_words_naming_the_database() {
        let reasons = [
            (Why::Refused("refused".to_owned()), "refused"),
            (
                Why::Empty,
                "The SQLite file /spaces/cube.db holds no Space.",
            ),
            (
                Why::StillWriting,
                "The SQLite file /spaces/cube.db is still closing. Open it again once its close has ended.",
            ),
            (
                failed(),
                "Could not open the SQLite file /spaces/cube.db: the Space's address is not a URL: empty host",
            ),
        ];
        for (why, said) in reasons {
            let reason = NotOpened {
                source: cube(),
                why,
            };
            assert!(reason.tells_the_presenter(), "{reason:?}");
            assert_eq!(reason.message(), said);
        }
    }
}
