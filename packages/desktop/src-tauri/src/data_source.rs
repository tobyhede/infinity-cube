//! The data source a Space window shows an Aggregate from (CONTEXT.md: Data
//! source), as `SpaceWindows` holds it, a close's question names it and a
//! stop reports it.
//!
//! Each data source is spelled as one path ([`DataSource::spelling`]): a
//! folder by its own path, a SQLite file by `sqlite:` and its path, and a
//! PostgreSQL database by `postgres:` and its identity (see
//! [`crate::database`]). Its origin's key ([`crate::address`]) is the first
//! 128 bits of the SHA-256 of that spelling, and two data sources are one
//! when their keys are, so a PostgreSQL database reached with another
//! password is the same data source. A folder's origin is keyed by its path
//! alone, as the `address` test
//! `is_the_first_half_of_the_sha256_of_its_folder_path` verifies. A folder
//! made by [`DataSource::folder`] is spelled by an absolute path, which
//! neither database prefix can begin, as the test
//! `a_relative_path_that_does_not_resolve_never_shares_a_sqlite_files_key`
//! verifies.

use std::ffi::{OsStr, OsString};
use std::hash::{Hash, Hasher};
use std::path::{Path, PathBuf};

use crate::address::AggregateKey;
use crate::database::PostgresDatabase;

/// Where the Aggregate a Space window shows is read from: a folder, a SQLite
/// file or a PostgreSQL database (CONTEXT.md: Data source). GitHub locations
/// and memory are data sources this shell does not open yet.
///
/// Its `Debug` shows a folder's or a SQLite file's path, and for a
/// PostgreSQL database what [`PostgresDatabase`]'s `Debug` shows, which
/// holds no password.
#[derive(Debug, Clone)]
pub enum DataSource {
    /// An Aggregate directory, by its canonical path when it resolves.
    Folder(PathBuf),
    /// A SQLite file, by its canonical path when it resolves.
    SqliteFile(PathBuf),
    /// A PostgreSQL database.
    Postgres(PostgresDatabase),
}

impl DataSource {
    /// The folder at `path`, by its canonical path when it resolves, so two
    /// spellings of one directory are one data source; a path that cannot
    /// be resolved is kept as given, made absolute, for the run to refuse.
    #[must_use]
    pub fn folder(path: &Path) -> Self {
        Self::Folder(canonical(path))
    }

    /// The SQLite file at `path`, by its canonical path when it resolves; a
    /// path that cannot be resolved is kept as given, made absolute, for
    /// its open to refuse.
    #[must_use]
    pub fn sqlite_file(path: &Path) -> Self {
        Self::SqliteFile(canonical(path))
    }

    /// The data source kept through close, with PostgreSQL credentials omitted.
    #[must_use]
    pub fn for_space_windows(&self) -> Self {
        match self {
            Self::Postgres(database) => Self::Postgres(database.for_space_windows()),
            Self::Folder(_) | Self::SqliteFile(_) => self.clone(),
        }
    }

    /// The key of its origin: the hash of its [`Self::spelling`].
    #[must_use]
    pub fn key(&self) -> AggregateKey {
        AggregateKey::of(&self.spelling())
    }

    /// The one path it is spelled as: a folder's path, `sqlite:` and a
    /// SQLite file's path, or `postgres:` and a PostgreSQL database's
    /// identity. It holds no password. Its key hashes it, a close's question
    /// page reads it.
    #[must_use]
    pub fn spelling(&self) -> PathBuf {
        let (prefix, rest) = match self {
            Self::Folder(path) => return path.clone(),
            Self::SqliteFile(path) => ("sqlite:", path.as_os_str()),
            Self::Postgres(database) => ("postgres:", OsStr::new(database.identity())),
        };
        let mut spelling = OsString::from(prefix);
        spelling.push(rest);
        PathBuf::from(spelling)
    }

    /// How a dialog names it, with no password: a folder by its path, a
    /// SQLite file by `the SQLite file` and its path, and a PostgreSQL
    /// database by `the PostgreSQL database` and its URL with no password.
    #[must_use]
    pub fn named(&self) -> String {
        match self {
            Self::Folder(path) => path.display().to_string(),
            Self::SqliteFile(path) => format!("the SQLite file {}", path.display()),
            Self::Postgres(database) => {
                format!("the PostgreSQL database {}", database.kept_url())
            }
        }
    }

    /// Its Space window's title when its Meta Space's Title cannot be read:
    /// the folder's or file's name, or the database's.
    #[must_use]
    pub fn untitled(&self) -> String {
        match self {
            Self::Folder(path) | Self::SqliteFile(path) => path.file_name().map_or_else(
                || path.display().to_string(),
                |name| name.to_string_lossy().into_owned(),
            ),
            Self::Postgres(database) => database.database_name().to_owned(),
        }
    }
}

/// `path`'s canonical path, or, when it does not resolve, `path` as given
/// made absolute against the working directory without touching the file
/// system, or as given when even that fails.
fn canonical(path: &Path) -> PathBuf {
    std::fs::canonicalize(path)
        .unwrap_or_else(|_| std::path::absolute(path).unwrap_or_else(|_| path.to_path_buf()))
}

/// `text` with its first letter in upper case, to begin a sentence with
/// what [`DataSource::named`] answers.
#[must_use]
pub fn capitalized(text: &str) -> String {
    let mut letters = text.chars();
    letters.next().map_or_else(String::new, |first| {
        first.to_uppercase().chain(letters).collect()
    })
}

// By key, not derived: a derived comparison would compare the URL a
// PostgreSQL database is connected with, which may hold a password, so one
// database reached with two passwords would be two data sources.
impl PartialEq for DataSource {
    fn eq(&self, other: &Self) -> bool {
        self.key() == other.key()
    }
}

impl Eq for DataSource {}

impl Hash for DataSource {
    fn hash<H: Hasher>(&self, state: &mut H) {
        self.key().hash(state);
    }
}

#[cfg(test)]
mod tests;
