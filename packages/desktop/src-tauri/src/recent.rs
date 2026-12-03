//! Recent and the set to reopen (Storage ST-131, ADR 0171, ADR 0181, ADR
//! 0189): the only state the shell itself keeps across launches, each a JSON
//! file of its own in the shell's data directory.
//!
//! - **Recent** ([`RECENT_FILE`]): the Spaces the person explicitly opened,
//!   most recent first, [`MOST`] at most, each with its kind and the Title
//!   its window opened with. The Start window lists it. A Space reopened at
//!   launch, or a window switched to, leaves its order as it was.
//! - **The set to reopen** ([`REOPEN_FILE`]): the Data sources of the Space
//!   windows open when the last orderly quit began, including the one whose
//!   window's close began it, which a launch naming no folder reopens
//!   ([`crate::launch::what_opens`]). It is written only as a quit begins, so
//!   a launch reading it leaves it for the next launch should this one's
//!   restore be cut short.
//!
//! A folder or SQLite file is kept by its canonical path, and a PostgreSQL
//! database by its URL with the user-info password and every `password` and
//! `sslpassword` parameter dropped ([`Place::postgres`]), so neither file
//! ever holds a password or a client key's passphrase: a database reopened
//! takes its password from where PostgreSQL's clients find one. A file that
//! is missing, unreadable or not the JSON written is an empty list, and an
//! entry in it that cannot be read is skipped, so neither ever stops the
//! shell from starting.

use std::io;
use std::path::{Path, PathBuf};
use std::sync::Mutex;

use serde_json::{Value, json};

use crate::aggregates::lock;
use crate::database::{Database, NotConnected, PostgresDatabase};

/// Recent's file in the shell's data directory.
pub const RECENT_FILE: &str = "recent.json";
/// The set to reopen's file in the shell's data directory.
pub const REOPEN_FILE: &str = "reopen.json";
/// How many Spaces Recent keeps.
pub const MOST: usize = 10;

/// Each kind's stable code, as the page and the files spell it.
const FOLDER: &str = "folder";
const SQLITE: &str = "sqlite";
const POSTGRES: &str = "postgres";

/// A Space as Recent and the set to reopen keep it: one of the three kinds
/// a Space window opens on (ADR 0181).
#[derive(Debug, Clone, PartialEq, Eq, Hash)]
pub enum Place {
    /// An Aggregate directory, by its canonical path.
    Folder(PathBuf),
    /// A SQLite file, by its canonical path.
    SqliteFile(PathBuf),
    /// A PostgreSQL database, by its URL with no password. Made only by
    /// [`Place::postgres`] and [`Place::of_database`].
    Postgres(String),
}

impl Place {
    /// The PostgreSQL database `url` names, kept by its URL with no password,
    /// or `None` when it names none the shell can connect to.
    #[must_use]
    pub fn postgres(url: &str) -> Option<Self> {
        PostgresDatabase::from_form(url, "")
            .ok()
            .map(|database| Self::Postgres(database.kept_url().to_owned()))
    }

    /// How `database` is kept.
    #[must_use]
    pub fn of_database(database: &Database) -> Self {
        match database {
            Database::SqliteFile(path) => Self::SqliteFile(path.clone()),
            Database::Postgres(postgres) => Self::Postgres(postgres.kept_url().to_owned()),
        }
    }

    /// Its kind's stable code, as the page and the files spell it.
    #[must_use]
    pub fn kind(&self) -> &'static str {
        match self {
            Self::Folder(_) => FOLDER,
            Self::SqliteFile(_) => SQLITE,
            Self::Postgres(_) => POSTGRES,
        }
    }

    /// Where it is, as shown and kept: a path, or a URL with no password.
    #[must_use]
    pub fn location(&self) -> String {
        match self {
            Self::Folder(path) | Self::SqliteFile(path) => path.display().to_string(),
            Self::Postgres(url) => url.clone(),
        }
    }

    /// The place of `kind` at `location`, as the page or a file names it; a
    /// PostgreSQL URL is kept without its password. `None` for a kind it
    /// does not know, or a URL that names no database.
    #[must_use]
    pub fn named(kind: &str, location: &str) -> Option<Self> {
        match kind {
            FOLDER => Some(Self::Folder(PathBuf::from(location))),
            SQLITE => Some(Self::SqliteFile(PathBuf::from(location))),
            POSTGRES => Self::postgres(location),
            _ => None,
        }
    }

    /// The database it names, connected with no password but one found where
    /// PostgreSQL's clients find one; `None` for a folder.
    ///
    /// # Errors
    ///
    /// [`NotConnected`]: its URL names no database the shell connects to.
    pub fn database(&self) -> Option<Result<Database, NotConnected>> {
        match self {
            Self::Folder(_) => None,
            Self::SqliteFile(path) => Some(Ok(Database::SqliteFile(path.clone()))),
            Self::Postgres(url) => {
                Some(PostgresDatabase::from_form(url, "").map(Database::Postgres))
            }
        }
    }

    /// What the registry of open Spaces holds it by: a folder's path, or
    /// [`Database::place`]. `None` for a URL that names no database.
    #[must_use]
    pub fn registered_as(&self) -> Option<PathBuf> {
        match self.database() {
            None => match self {
                Self::Folder(path) => Some(path.clone()),
                Self::SqliteFile(_) | Self::Postgres(_) => None,
            },
            Some(database) => database.ok().map(|database| database.place()),
        }
    }

    /// Whether it and `other` are one Space: held by the registry as one
    /// ([`Place::registered_as`]), as one database's two URLs that differ
    /// in a parameter such as `sslmode` are; or equal, when neither is held.
    #[must_use]
    pub fn is_same_space(&self, other: &Self) -> bool {
        self == other
            || self
                .registered_as()
                .is_some_and(|registered| other.registered_as() == Some(registered))
    }

    /// What titles it when nothing better is known: its folder's or file's
    /// name, or its URL.
    #[must_use]
    pub fn untitled(&self) -> String {
        match self {
            Self::Folder(path) | Self::SqliteFile(path) => path.file_name().map_or_else(
                || path.display().to_string(),
                |name| name.to_string_lossy().into_owned(),
            ),
            Self::Postgres(url) => url.clone(),
        }
    }

    /// Why it cannot be opened now without trying: a folder or SQLite file
    /// that is no longer there. A database is never known to be gone.
    #[must_use]
    pub fn gone(&self) -> Option<&'static str> {
        match self {
            Self::Folder(path) if !path.is_dir() => Some("This folder is no longer there."),
            Self::SqliteFile(path) if !path.is_file() => {
                Some("This SQLite file is no longer there.")
            }
            Self::Folder(_) | Self::SqliteFile(_) | Self::Postgres(_) => None,
        }
    }

    fn to_file(&self) -> Value {
        json!({ "kind": self.kind(), "location": self.location() })
    }

    fn from_file(value: &Value) -> Option<Self> {
        Self::named(value["kind"].as_str()?, value["location"].as_str()?)
    }
}

/// A Space in Recent: where it is, and the Title its window opened with.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Entry {
    pub place: Place,
    pub title: String,
}

impl Entry {
    fn to_file(&self) -> Value {
        let mut value = self.place.to_file();
        value["title"] = Value::String(self.title.clone());
        value
    }

    fn from_file(value: &Value) -> Option<Self> {
        Some(Self {
            place: Place::from_file(value)?,
            title: value["title"].as_str()?.to_owned(),
        })
    }

    /// An entry of the set to reopen, its Title, when missing, made from
    /// where it is ([`Place::untitled`]).
    fn from_set_file(value: &Value) -> Option<Self> {
        let place = Place::from_file(value)?;
        let title = value["title"]
            .as_str()
            .map_or_else(|| place.untitled(), str::to_owned);
        Some(Self { place, title })
    }
}

/// Why a Space in the set to reopen was skipped at launch.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Problem {
    /// Its folder or file is no longer there, in the words [`Place::gone`]
    /// says it.
    Gone(&'static str),
    /// It did not open, in the words a dialog would have said.
    NotOpened(String),
    /// A database refused the connection for want of a password, which a
    /// launch never asks for.
    NeedsPassword,
}

impl Problem {
    fn kind(&self) -> &'static str {
        match self {
            Self::Gone(_) => "gone",
            Self::NotOpened(_) | Self::NeedsPassword => "failed",
        }
    }

    fn reason(&self) -> &str {
        match self {
            Self::Gone(reason) => reason,
            Self::NotOpened(reason) => reason,
            Self::NeedsPassword => {
                "This database needs its password, so it was not opened at launch."
            }
        }
    }
}

/// `entry` has opened: it goes first in `recent`, once, which keeps
/// [`MOST`]. An entry for the same Space by another URL gives way to it.
pub fn opened(recent: &mut Vec<Entry>, entry: Entry) {
    recent.retain(|kept| !kept.place.is_same_space(&entry.place));
    recent.insert(0, entry);
    recent.truncate(MOST);
}

/// Remove `place` from `recent`.
pub fn removed(recent: &mut Vec<Entry>, place: &Place) {
    recent.retain(|kept| !kept.place.is_same_space(place));
}

/// Recent as the Start window's page reads it, most recent first: each
/// entry's kind, Title and location (`folder`), `open` when a window has it,
/// and a `problem` when it is gone, or was skipped at launch; then each
/// Space skipped at launch that Recent does not hold, with why, so every
/// one skipped is accounted for (ADR 0189).
pub fn recents_page(
    recent: &[Entry],
    skipped: &[(Entry, Problem)],
    open: impl Fn(&Place) -> bool,
) -> Value {
    let listed = recent.iter().map(|entry| {
        let mut page = entry_page(entry);
        if open(&entry.place) {
            page["open"] = Value::Bool(true);
        } else if let Some(reason) = entry.place.gone() {
            page["problem"] = json!({ "kind": "gone", "reason": reason });
        } else if let Some((_, problem)) = skipped
            .iter()
            .find(|(held, _)| held.place.is_same_space(&entry.place))
        {
            page["problem"] = problem_page(problem);
        }
        page
    });
    let outside = skipped
        .iter()
        .filter(|(held, _)| {
            !open(&held.place)
                && !recent
                    .iter()
                    .any(|entry| entry.place.is_same_space(&held.place))
        })
        .map(|(held, problem)| {
            let mut page = entry_page(held);
            page["problem"] = problem_page(problem);
            page
        });
    Value::Array(listed.chain(outside).collect())
}

fn entry_page(entry: &Entry) -> Value {
    json!({
        "kind": entry.place.kind(),
        "title": entry.title,
        "folder": entry.place.location(),
    })
}

fn problem_page(problem: &Problem) -> Value {
    json!({ "kind": problem.kind(), "reason": problem.reason() })
}

/// The two files, in the shell's data directory, or nowhere when that
/// directory cannot be named.
#[derive(Debug, Clone)]
pub struct Kept {
    directory: Option<PathBuf>,
}

impl Kept {
    /// The files in `directory`, made by the first write when missing.
    #[must_use]
    pub fn new(directory: PathBuf) -> Self {
        Self {
            directory: Some(directory),
        }
    }

    /// No files: with no data directory, each list reads empty and a write
    /// keeps nothing, rather than landing in the working directory.
    #[must_use]
    pub fn nowhere() -> Self {
        Self { directory: None }
    }

    /// Recent, empty when its file is missing or cannot be read.
    #[must_use]
    pub fn read_recent(&self) -> Vec<Entry> {
        let mut recent: Vec<Entry> = self.read(RECENT_FILE, Entry::from_file);
        recent.truncate(MOST);
        recent
    }

    /// The set to reopen, empty when its file is missing or cannot be read.
    #[must_use]
    pub fn read_reopen(&self) -> Vec<Entry> {
        self.read(REOPEN_FILE, Entry::from_set_file)
    }

    /// Keep `recent`.
    ///
    /// # Errors
    ///
    /// The data directory or the file could not be written.
    pub fn write_recent(&self, recent: &[Entry]) -> io::Result<()> {
        let kept = recent.iter().take(MOST).map(Entry::to_file).collect();
        self.write(RECENT_FILE, &Value::Array(kept))
    }

    /// Keep `reopen`.
    ///
    /// # Errors
    ///
    /// The data directory or the file could not be written.
    pub fn write_reopen(&self, reopen: &[Entry]) -> io::Result<()> {
        let kept = reopen.iter().map(Entry::to_file).collect();
        self.write(REOPEN_FILE, &Value::Array(kept))
    }

    fn read<T>(&self, file: &str, entry: impl Fn(&Value) -> Option<T>) -> Vec<T> {
        let Some(directory) = &self.directory else {
            return Vec::new();
        };
        let Ok(text) = std::fs::read_to_string(directory.join(file)) else {
            return Vec::new();
        };
        let Ok(Value::Array(entries)) = serde_json::from_str::<Value>(&text) else {
            return Vec::new();
        };
        entries.iter().filter_map(entry).collect()
    }

    /// Write `value` to `file` whole: to a file beside it, then renamed over
    /// it, so a write cut short leaves the last one. With no data directory,
    /// nothing is written.
    fn write(&self, file: &str, value: &Value) -> io::Result<()> {
        let Some(directory) = &self.directory else {
            return Ok(());
        };
        std::fs::create_dir_all(directory)?;
        let target = directory.join(file);
        let partial = directory.join(format!("{file}.partial"));
        std::fs::write(&partial, value.to_string())?;
        std::fs::rename(&partial, &target)
    }
}

/// Recent, the Spaces open in windows and the Spaces skipped at this launch,
/// as the running shell holds them. Recent is written through to [`Kept`] on
/// each change; the set to reopen only when a quit begins
/// ([`RecentSpaces::quit_began`]).
#[derive(Debug)]
pub struct RecentSpaces {
    kept: Kept,
    state: Mutex<State>,
}

#[derive(Debug, Default)]
struct State {
    recent: Vec<Entry>,
    /// Each Space open in a window, by what the registry holds it by, in
    /// the order they opened: what a quit records as the set to reopen.
    open: Vec<(PathBuf, Entry)>,
    /// The outcomes of this launch's restore, kept apart from Recent's ten
    /// entries so a Space Recent does not hold is still accounted for.
    skipped: Vec<(Entry, Problem)>,
    /// A quit has begun and recorded the set to reopen.
    quitting: bool,
}

impl RecentSpaces {
    /// What `kept` holds, answering the set to reopen, which stays as it was
    /// kept: only a quit replaces it.
    #[must_use]
    pub fn load(kept: Kept) -> (Self, Vec<Entry>) {
        let state = State {
            recent: kept.read_recent(),
            ..State::default()
        };
        let reopen = kept.read_reopen();
        (
            Self {
                kept,
                state: Mutex::new(state),
            },
            reopen,
        )
    }

    /// `place`, held by the registry as `registered`, has opened in a window
    /// titled `title`, by any route: a quit now records it. Recent is left
    /// as it was ([`RecentSpaces::asked_for`] records an explicit open).
    pub fn opened(&self, place: Place, registered: PathBuf, title: &str) {
        let mut state = lock(&self.state);
        state
            .skipped
            .retain(|(held, _)| !held.place.is_same_space(&place));
        let entry = Entry {
            place,
            title: title.to_owned(),
        };
        if let Some((_, held)) = state.open.iter_mut().find(|(held, _)| *held == registered) {
            *held = entry;
        } else {
            state.open.push((registered, entry));
        }
    }

    /// The person explicitly asked for `place`, which the registry holds as
    /// `registered`, and its window shows, new or focused: it goes first in
    /// Recent, titled as its window opened.
    pub fn asked_for(&self, place: &Place, registered: &Path) {
        let mut state = lock(&self.state);
        let title = state
            .open
            .iter()
            .find(|(held, _)| held == registered)
            .map(|(_, entry)| entry.title.clone())
            .or_else(|| {
                state
                    .recent
                    .iter()
                    .find(|entry| entry.place.is_same_space(place))
                    .map(|entry| entry.title.clone())
            })
            .unwrap_or_else(|| place.untitled());
        opened(
            &mut state.recent,
            Entry {
                place: place.clone(),
                title,
            },
        );
        report(self.kept.write_recent(&state.recent));
    }

    /// The Space the registry holds as `registered` has begun closing by its
    /// window, or its window did not open: a quit no longer records it.
    pub fn closing(&self, registered: &Path) {
        lock(&self.state)
            .open
            .retain(|(held, _)| held != registered);
    }

    /// An orderly quit has begun: the set to reopen becomes the Spaces open
    /// in windows now, once, so the quit's later steps, as each window
    /// closes, leave it as it began.
    pub fn quit_began(&self) {
        let mut state = lock(&self.state);
        if state.quitting {
            return;
        }
        state.quitting = true;
        let reopen: Vec<Entry> = state.open.iter().map(|(_, entry)| entry.clone()).collect();
        report(self.kept.write_reopen(&reopen));
    }

    /// Each of `skipped` was skipped at launch, saying why.
    pub fn skipped(&self, skipped: Vec<(Entry, Problem)>) {
        lock(&self.state).skipped.extend(skipped);
    }

    /// Remove `place` from Recent, and what this launch said of it, once
    /// Recent without it is kept; the set to reopen is left as it was.
    ///
    /// # Errors
    ///
    /// Recent could not be written, so nothing is removed.
    pub fn remove(&self, place: &Place) -> io::Result<()> {
        let mut state = lock(&self.state);
        let mut recent = state.recent.clone();
        removed(&mut recent, place);
        self.kept.write_recent(&recent)?;
        state.recent = recent;
        state
            .skipped
            .retain(|(held, _)| !held.place.is_same_space(place));
        Ok(())
    }

    /// Recent as the page reads it ([`recents_page`]), `open` answering for
    /// what the registry holds. Read from a copy, so neither `open` nor a
    /// look on disk holds up a window's close behind this lock.
    pub fn page(&self, open: impl Fn(&Path) -> bool) -> Value {
        let (recent, skipped) = {
            let state = lock(&self.state);
            (state.recent.clone(), state.skipped.clone())
        };
        recents_page(&recent, &skipped, |place| {
            place
                .registered_as()
                .is_some_and(|registered| open(&registered))
        })
    }
}

/// Say on standard error that Recent or the set to reopen could not be kept.
#[expect(
    clippy::print_stderr,
    reason = "Recent and the set to reopen, when they could not be kept, are reported on standard error"
)]
fn report(written: io::Result<()>) {
    // The error names the shell's own data directory, never a URL.
    if let Err(error) = written {
        eprintln!("InfinityCube could not keep its recent Spaces: {error}");
    }
}

#[cfg(test)]
mod tests;
