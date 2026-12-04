//! Recent and the set to reopen (Storage ST-131, ADR 0171, ADR 0181, ADR
//! 0189): the only state the shell itself keeps across launches, each a JSON
//! file of its own in the shell's data directory.
//!
//! - **Recent** ([`RECENT_FILE`]): the Spaces the person explicitly opened,
//!   most recent first, [`MOST`] at most, each with its Data source and the
//!   Title its window opened with. The Start window lists it. A Space reopened at
//!   launch, or a window switched to, leaves its order as it was.
//! - **The set to reopen** ([`REOPEN_FILE`]): the Data sources of the Space
//!   windows open when the last orderly quit began, including the one whose
//!   window's close began it, which a launch naming no folder reopens
//!   ([`crate::launch::what_opens`]). It is written only as a quit begins, so
//!   a launch reading it leaves it for the next launch should this one's
//!   restore be cut short.
//!
//! Each entry is `{ "dataSource": …, "title": … }`, its Data source named by
//! its own term, as the Rust [`DataSource`] is: `{ "folder": path }`,
//! `{ "sqliteFile": path }` or `{ "postgresDatabase": url }`
//! ([`DataSource::to_value`]). The page is handed and hands back the same.
//! A folder or SQLite file is kept by its canonical path, including its native units
//! when the path is not UTF-8; a PostgreSQL
//! database by its URL with the user-info password and every `password` and
//! `sslpassword` parameter dropped ([`DataSource::postgres`]), so neither file
//! ever holds a password or a client key's passphrase: a database reopened
//! takes its password from where PostgreSQL's clients find one. A file that
//! is missing, unreadable or not the JSON written is an empty list, and an
//! entry in it that cannot be read is skipped, so neither ever stops the
//! shell from starting.

use std::io::{self, Write};
use std::path::{Path, PathBuf};
use std::sync::Mutex;

use serde_json::{Value, json};

use crate::aggregates::lock;
use crate::data_source::DataSource;
use crate::database::PostgresDatabase;

/// Recent's file in the shell's data directory.
pub const RECENT_FILE: &str = "recent.json";
/// The set to reopen's file in the shell's data directory.
pub const REOPEN_FILE: &str = "reopen.json";
/// How many Spaces Recent keeps.
pub const MOST: usize = 10;

/// The term naming each sort of Data source, as the page and the files spell it.
const FOLDER: &str = "folder";
const SQLITE_FILE: &str = "sqliteFile";
const POSTGRES_DATABASE: &str = "postgresDatabase";

impl DataSource {
    /// The PostgreSQL database `url` names, kept by its URL with no password,
    /// or `None` when it names none the shell can connect to.
    #[must_use]
    pub fn postgres(url: &str) -> Option<Self> {
        PostgresDatabase::from_form(url, "")
            .ok()
            .map(|database| Self::Postgres(database.for_registry()))
    }

    /// The term naming its sort, as the page and the files spell it.
    fn term(&self) -> &'static str {
        match self {
            Self::Folder(_) => FOLDER,
            Self::SqliteFile(_) => SQLITE_FILE,
            Self::Postgres(_) => POSTGRES_DATABASE,
        }
    }

    /// Where it is, as shown and kept: a path, or a URL with no password.
    #[must_use]
    pub fn location(&self) -> String {
        match self {
            Self::Folder(path) | Self::SqliteFile(path) => path_location(path),
            Self::Postgres(database) => database.kept_url().to_owned(),
        }
    }

    /// It as the page and the files name it: one field, named by the term
    /// for its sort, holding where it is ([`Self::location`]).
    #[must_use]
    pub fn to_value(&self) -> Value {
        json!({ self.term(): self.location() })
    }

    /// The Data source `value` names as [`Self::to_value`] spells it; a
    /// PostgreSQL URL is kept without its password. `None` for anything else:
    /// no field, more than one, a term it does not know, a location that is
    /// not a string, or a URL that names no database.
    #[must_use]
    pub fn from_value(value: &Value) -> Option<Self> {
        let Value::Object(fields) = value else {
            return None;
        };
        let mut fields = fields.iter();
        let (term, location) = fields.next()?;
        if fields.next().is_some() {
            return None;
        }
        let location = location.as_str()?;
        match term.as_str() {
            FOLDER => path_from_location(location).map(Self::Folder),
            SQLITE_FILE => path_from_location(location).map(Self::SqliteFile),
            POSTGRES_DATABASE => Self::postgres(location),
            _ => None,
        }
    }

    /// Why it cannot be opened now without trying: a folder or SQLite file
    /// that is no longer there ([`is_gone`]). A database is never known to
    /// be gone.
    #[must_use]
    pub fn gone(&self) -> Option<&'static str> {
        match self {
            Self::Folder(path) if is_gone(path, std::fs::Metadata::is_dir) => {
                Some("This folder is no longer there.")
            }
            Self::SqliteFile(path) if is_gone(path, std::fs::Metadata::is_file) => {
                Some("This SQLite file is no longer there.")
            }
            Self::Folder(_) | Self::SqliteFile(_) | Self::Postgres(_) => None,
        }
    }
}

/// Native path units are stored only when a path has no Unicode spelling.
fn path_location(path: &Path) -> String {
    if let Some(text) = path.to_str() {
        return text.to_owned();
    }
    #[cfg(unix)]
    let units = {
        use std::os::unix::ffi::OsStrExt as _;
        json!(path.as_os_str().as_bytes())
    };
    #[cfg(windows)]
    let units = {
        use std::os::windows::ffi::OsStrExt as _;
        json!(path.as_os_str().encode_wide().collect::<Vec<_>>())
    };
    format!("native-path:{units}")
}

fn path_from_location(location: &str) -> Option<PathBuf> {
    let Some(units) = location.strip_prefix("native-path:") else {
        return Some(PathBuf::from(location));
    };
    #[cfg(unix)]
    let name = {
        use std::os::unix::ffi::OsStringExt as _;
        std::ffi::OsString::from_vec(serde_json::from_str(units).ok()?)
    };
    #[cfg(windows)]
    let name = {
        use std::os::windows::ffi::OsStringExt as _;
        std::ffi::OsString::from_wide(&serde_json::from_str::<Vec<u16>>(units).ok()?)
    };
    Some(PathBuf::from(name))
}

/// Whether nothing of the kind `is_kind` asks for is at `path` any more:
/// nothing is there, a file stands where a folder on the path should be, or
/// something of another kind is there. A path that cannot be looked at, such
/// as one below a folder without search permission, is not known to be gone,
/// so opening it says why.
fn is_gone(path: &Path, is_kind: fn(&std::fs::Metadata) -> bool) -> bool {
    match std::fs::metadata(path) {
        Ok(metadata) => !is_kind(&metadata),
        Err(error) => matches!(
            error.kind(),
            io::ErrorKind::NotFound | io::ErrorKind::NotADirectory
        ),
    }
}

/// A Space in Recent: where it is, and the Title its window opened with.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Entry {
    pub data_source: DataSource,
    pub title: String,
}

impl Entry {
    fn to_file(&self) -> Value {
        json!({ "dataSource": self.data_source.to_value(), "title": self.title })
    }

    fn from_file(value: &Value) -> Option<Self> {
        Some(Self {
            data_source: DataSource::from_value(&value["dataSource"])?,
            title: value["title"].as_str()?.to_owned(),
        })
    }

    /// An entry of the set to reopen, its Title, when missing, made from
    /// where it is ([`DataSource::untitled`]).
    fn from_set_file(value: &Value) -> Option<Self> {
        let data_source = DataSource::from_value(&value["dataSource"])?;
        let title = value["title"]
            .as_str()
            .map_or_else(|| data_source.untitled(), str::to_owned);
        Some(Self { data_source, title })
    }
}

/// Why a Space in the set to reopen was skipped at launch.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Problem {
    /// Its folder or file is no longer there, in the words [`DataSource::gone`]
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
    recent.retain(|kept| kept.data_source != entry.data_source);
    recent.insert(0, entry);
    recent.truncate(MOST);
}

/// Remove `data_source` from `recent`.
pub fn removed(recent: &mut Vec<Entry>, data_source: &DataSource) {
    recent.retain(|kept| &kept.data_source != data_source);
}

/// Recent as the Start window's page reads it, most recent first: each
/// entry's Data source and Title, `open` when a window has it,
/// and a `problem` when it is gone, or was skipped at launch; then each
/// Space skipped at launch that Recent does not hold, with why, so every
/// one skipped is accounted for (ADR 0189).
pub fn recents_page(
    recent: &[Entry],
    skipped: &[(Entry, Problem)],
    open: impl Fn(&DataSource) -> bool,
) -> Value {
    let listed = recent.iter().map(|entry| {
        let mut page = entry_page(entry);
        if open(&entry.data_source) {
            page["open"] = Value::Bool(true);
        } else if let Some(reason) = entry.data_source.gone() {
            page["problem"] = json!({ "kind": "gone", "reason": reason });
        } else if let Some((_, problem)) = skipped
            .iter()
            .find(|(held, _)| held.data_source == entry.data_source)
        {
            page["problem"] = problem_page(problem);
        } else if let DataSource::Folder(path) = &entry.data_source
            && crate::new_space_folder::is_free(&crate::new_space_folder::FolderListing, path)
                .unwrap_or(false)
        {
            page["problem"] = problem_page(&Problem::Gone("This folder holds no Space."));
        }
        page
    });
    let outside = skipped
        .iter()
        .filter(|(held, _)| {
            !open(&held.data_source)
                && !recent
                    .iter()
                    .any(|entry| entry.data_source == held.data_source)
        })
        .map(|(held, problem)| {
            let mut page = entry_page(held);
            page["problem"] = problem_page(problem);
            page
        });
    Value::Array(listed.chain(outside).collect())
}

fn entry_page(entry: &Entry) -> Value {
    json!({ "dataSource": entry.data_source.to_value(), "title": entry.title })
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
        let kept = kept_entries(recent).take(MOST).collect();
        self.write(RECENT_FILE, &Value::Array(kept))
    }

    /// Keep `reopen`.
    ///
    /// # Errors
    ///
    /// The data directory or the file could not be written.
    pub fn write_reopen(&self, reopen: &[Entry]) -> io::Result<()> {
        let kept = kept_entries(reopen).collect();
        self.write(REOPEN_FILE, &Value::Array(kept))
    }

    /// Recent as its file holds it now, which another of the shell's
    /// processes may have written since this one read it; `None` when there
    /// is no data directory, or the file is missing or cannot be read.
    fn reread_recent(&self) -> Option<Vec<Entry>> {
        let mut recent = self.read_kept(RECENT_FILE, Entry::from_file)?;
        recent.truncate(MOST);
        Some(recent)
    }

    /// Hold a stable file across the read and replacement of Recent. The
    /// list itself changes inode on every successful write.
    fn lock_recent(&self) -> io::Result<Option<std::fs::File>> {
        let Some(directory) = &self.directory else {
            return Ok(None);
        };
        std::fs::create_dir_all(directory)?;
        let file = std::fs::OpenOptions::new()
            .read(true)
            .write(true)
            .create(true)
            .truncate(false)
            .open(directory.join("recent.lock"))?;
        file.lock()?;
        Ok(Some(file))
    }

    fn read<T>(&self, file: &str, entry: impl Fn(&Value) -> Option<T>) -> Vec<T> {
        self.read_kept(file, entry).unwrap_or_default()
    }

    fn read_kept<T>(&self, file: &str, entry: impl Fn(&Value) -> Option<T>) -> Option<Vec<T>> {
        let directory = self.directory.as_ref()?;
        let text = std::fs::read_to_string(directory.join(file)).ok()?;
        let Ok(Value::Array(entries)) = serde_json::from_str::<Value>(&text) else {
            return None;
        };
        Some(entries.iter().filter_map(entry).collect())
    }

    /// Write `value` to `file` whole: to a file beside it, named for this
    /// write alone and made new, then renamed over it, so a write cut short
    /// leaves the last one, and two of the shell's processes writing at once
    /// never write into one file. With no data directory, nothing is written.
    fn write(&self, file: &str, value: &Value) -> io::Result<()> {
        let Some(directory) = &self.directory else {
            return Ok(());
        };
        std::fs::create_dir_all(directory)?;
        let target = directory.join(file);
        let mut partial = tempfile::NamedTempFile::new_in(directory)?;
        partial.write_all(value.to_string().as_bytes())?;
        partial.persist(target)?;
        Ok(())
    }
}

/// Each of `entries` the files can keep, as they
/// hold it.
fn kept_entries(entries: &[Entry]) -> impl Iterator<Item = Value> {
    entries.iter().map(Entry::to_file)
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
    last_closed: Option<Entry>,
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

    /// `data_source`, held by the registry as `registered`, has opened in a window
    /// titled `title`, by any route: a quit now records it. Recent is left
    /// as it was ([`RecentSpaces::asked_for`] records an explicit open).
    pub fn opened(&self, data_source: DataSource, registered: PathBuf, title: &str) {
        let mut state = lock(&self.state);
        state
            .skipped
            .retain(|(held, _)| held.data_source != data_source);
        let entry = Entry {
            data_source,
            title: title.to_owned(),
        };
        if let Some((_, held)) = state.open.iter_mut().find(|(held, _)| *held == registered) {
            *held = entry;
        } else {
            state.open.push((registered, entry));
        }
    }

    /// The person explicitly asked for `data_source`, which the registry holds as
    /// `registered`, and its window shows, new or focused: it goes first in
    /// Recent, titled as its window opened. Recent as kept now is what changes, so a
    /// removal another of the shell's processes kept is not undone.
    pub fn asked_for(&self, data_source: &DataSource, registered: &Path, title: Option<&str>) {
        let guard = self.kept.lock_recent();
        let mut state = lock(&self.state);
        if guard.is_ok()
            && let Some(kept) = self.kept.reread_recent()
        {
            state.recent = kept;
        }
        let title = title
            .map(str::to_owned)
            .or_else(|| {
                state
                    .open
                    .iter()
                    .find(|(held, _)| held == registered)
                    .map(|(_, entry)| entry.title.clone())
            })
            .or_else(|| {
                state
                    .recent
                    .iter()
                    .find(|entry| &entry.data_source == data_source)
                    .map(|entry| entry.title.clone())
            })
            .unwrap_or_else(|| data_source.untitled());
        opened(
            &mut state.recent,
            Entry {
                data_source: data_source.clone(),
                title,
            },
        );
        report(guard.and_then(|_guard| self.kept.write_recent(&state.recent)));
    }

    /// The Space the registry holds as `registered` has begun closing by its
    /// window, or its window did not open: a quit no longer records it.
    pub fn closing(&self, registered: &Path) {
        lock(&self.state)
            .open
            .retain(|(held, _)| held != registered);
    }

    pub fn window_closed(&self, registered: &Path, last_visible: bool) {
        let mut state = lock(&self.state);
        let closed = state
            .open
            .iter()
            .position(|(held, _)| held == registered)
            .map(|index| state.open.remove(index).1);
        state.last_closed = closed.filter(|_| last_visible);
    }

    pub fn start_window_closed(&self) {
        lock(&self.state).last_closed = None;
    }

    pub fn last_window_quit(&self) {
        self.record_quit(true);
    }

    /// An orderly quit has begun: the set to reopen becomes the Spaces open
    /// in windows now, once, so the quit's later steps, as each window
    /// closes, leave it as it began.
    pub fn quit_began(&self) {
        self.record_quit(false);
    }

    fn record_quit(&self, last_window: bool) {
        let mut state = lock(&self.state);
        if state.quitting {
            return;
        }
        state.quitting = true;
        // A server may already be registered for the next window when the
        // shell reports that its last visible window closed.
        let reopen = if last_window && let Some(closed) = state.last_closed.take() {
            vec![closed]
        } else {
            state.open.iter().map(|(_, entry)| entry.clone()).collect()
        };
        report(self.kept.write_reopen(&reopen));
    }

    /// Each of `skipped` was skipped at launch, saying why.
    pub fn skipped(&self, skipped: Vec<(Entry, Problem)>) {
        lock(&self.state).skipped.extend(skipped);
    }

    /// Remove `data_source` from Recent, and what this launch said of it, once
    /// Recent without it is kept; the set to reopen is left as it was.
    /// Recent as kept now is what changes, so a Space another of the shell's
    /// processes added is not dropped.
    ///
    /// # Errors
    ///
    /// Recent could not be written, or there is no data directory to write
    /// it in, so nothing is removed.
    pub fn remove(&self, data_source: &DataSource) -> io::Result<()> {
        if self.kept.directory.is_none() {
            return Err(io::Error::other(
                "there is no data directory to keep Recent in",
            ));
        }
        let _guard = self.kept.lock_recent()?;
        let mut state = lock(&self.state);
        let mut recent = self
            .kept
            .reread_recent()
            .unwrap_or_else(|| state.recent.clone());
        removed(&mut recent, data_source);
        self.kept.write_recent(&recent)?;
        state.recent = recent;
        state
            .skipped
            .retain(|(held, _)| &held.data_source != data_source);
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
        recents_page(&recent, &skipped, |data_source| {
            open(&data_source.spelling())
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
