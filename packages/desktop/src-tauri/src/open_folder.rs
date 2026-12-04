//! A data source opens in a Space window here, wherever it was asked for: a
//! folder named on the command line, chosen from the Start window (Open
//! Folder…, a recent Space, New Space) or from File › Open… (Storage ST-121,
//! ST-131), and a SQLite file or a PostgreSQL database (ADR 0181).
//!
//! Three entry points: [`open`] for folders, always a batch,
//! [`create_space`] for the Start window's New Space, and [`open_database`]
//! for a SQLite file or a PostgreSQL database, whose callers read an answer.
//! All take one path: reserve the data source in [`SpaceWindows`], start
//! it, register its server and open its window, undoing what was done if a
//! later step fails, and decide whether the Start window closes or shows.
//! Only [`open`] offers a new Space in a folder that holds none;
//! [`create_space`] has just written one. A
//! Space window that shows from the Start window closes it, and only a
//! launch can be left with no window, so only a launch shows it, and never
//! once a quit has begun (Storage ST-121).
//!
//! What the shell does with windows, servers and dialogs crosses the
//! [`OpenFolderPort`], which the Tauri adapter ([`tauri_shell`]) and the tests'
//! recording fake implement. Every entry point blocks until the presenter
//! has answered every dialog it shows, and so is called off the thread the
//! event loop runs on.

use std::future::Future;
use std::path::{Path, PathBuf};
use std::sync::Mutex;

use host::{NEW_SPACE_TITLE, RandomIds, TokioFilesystem};

use crate::aggregates::{Reserved, SpaceWindows, lock};
use crate::data_source::DataSource;
use crate::database::DatabaseNotOpened;
use crate::new_space;
use crate::new_space_folder::{FolderListing, Platform};
use crate::not_opened::{NotOpened, Why};
use crate::recent::{Entry, Problem};
use crate::server::{OpenError, Started};
use crate::start::{NotCreated, create_new_space};

pub mod tauri_shell;

/// Where a data source was asked for, which decides what is said when it does
/// not open and whether the Start window closes or shows.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Origin {
    /// Named on the command line.
    CommandLine,
    /// From the Start window's Open Folder… or a recent Space.
    StartWindow,
    /// From File › Open….
    Menu,
}

/// How a data source that opened came to: its window shows, or another
/// request is still starting it and opens its window when it has. One a
/// close or a quit took while it started did not open ([`Why::Abandoned`]).
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Opened {
    /// Its Space window shows: opened now, or already open and focused.
    Shown,
    /// Another request (a File › Open… of the same folder, say) is still
    /// starting it, so no window shows yet, and that start may yet fail.
    Starting,
}

/// What a data source's open does to the shell's windows and servers. Each
/// method returns once its work is done, a dialog's once the presenter has
/// answered it.
pub trait OpenFolderPort {
    /// What serves one Aggregate, held by [`SpaceWindows`] while it is open.
    type Server;
    /// What a Space window is opened on, taken from its server before the
    /// server goes to [`SpaceWindows`].
    type Window;

    /// Start serving `source` for the Space window `label`.
    ///
    /// # Errors
    ///
    /// The server could not be started; a data source the shell will not
    /// serve is [`Started::Refused`].
    fn start(&self, source: &DataSource, label: &str) -> Result<Started<Self::Server>, OpenError>;

    /// What `server`'s Space window opens on.
    fn window_of(server: &Self::Server) -> Self::Window;

    /// The Title of the Meta Space `server` serves, which titles its Space
    /// window; `None` when it could not be read or is blank.
    fn meta_space_title(&self, server: &Self::Server) -> Option<String>;

    /// Open the Space window `label`, titled `title`, on `window`.
    ///
    /// # Errors
    ///
    /// The window could not be opened.
    fn open_window(&self, label: &str, window: Self::Window, title: &str) -> Result<(), OpenError>;

    /// Stop `server`, which serves `source`, saying so if its last write
    /// may not have landed.
    fn stop(&self, server: Self::Server, source: &DataSource);

    /// Bring the window `label` forward, answering whether there is one.
    fn focus(&self, label: &str) -> bool;

    /// Ask whether to write a new Space in `directory`, which holds none.
    fn offer_new_space(&self, directory: &Path) -> bool;

    /// Tell the presenter why a data source did not open.
    fn show_error(&self, message: &str);

    /// Show the Start window.
    fn show_start(&self);

    /// Close the Start window.
    fn close_start(&self);

    /// `data_source` opened in a window: a problem a launch reported for it
    /// is cleared ([`crate::recent::RecentSpaces::opened`]).
    fn opened(&self, data_source: &DataSource);

    /// The person explicitly asked for `data_source`, and its window shows, new or focused: Recent records
    /// it first ([`crate::recent::RecentSpaces::asked_for`]).
    fn asked_for(&self, data_source: &DataSource, title: Option<&str>);

    /// Each of `skipped` was skipped at launch, for the Start window to say
    /// why ([`crate::recent::RecentSpaces::skipped`]). Told before the Start
    /// window shows, so its page reads them.
    fn skipped(&self, skipped: Vec<(Entry, Problem)>);
}

/// Open each of `folders`, asked for from `origin`, offering a new Space in
/// one that holds none and saying why one did not open. A Space window that
/// shows from the Start window closes it. After a launch, the Start window
/// shows if a folder named is still unopened, or none was named, no
/// Aggregate is open, starting or closing, and no quit has begun.
pub fn open<S: OpenFolderPort>(
    shell: &S,
    space_windows: &Mutex<SpaceWindows<S::Server>>,
    origin: Origin,
    folders: &[PathBuf],
) {
    match origin {
        // Every folder named starts before any is answered, so a dialog
        // about one does not hold up the others.
        Origin::CommandLine => {
            let unopened: Vec<Box<NotOpened>> = folders
                .iter()
                .filter_map(|folder| {
                    open_data_source(shell, space_windows, &DataSource::folder(folder)).err()
                })
                .collect();
            let mut still_unopened = folders.is_empty();
            for reason in unopened {
                // One a close or a quit took is not left unopened.
                still_unopened |= answer(shell, space_windows, reason)
                    .is_err_and(|reason| reason.tells_the_presenter());
            }
            let nothing_open = {
                let space_windows = lock(space_windows);
                space_windows.is_empty() && !space_windows.is_quitting()
            };
            if still_unopened && nothing_open {
                shell.show_start();
            }
        }
        Origin::StartWindow | Origin::Menu => {
            for folder in folders {
                let opened = open_data_source(shell, space_windows, &DataSource::folder(folder))
                    .or_else(|reason| answer(shell, space_windows, reason));
                if closes_start(origin, &opened) {
                    shell.close_start();
                }
            }
        }
    }
}

/// New Space's Create Space: write `<location>/<folder name>` and open it, closing
/// the Start window once its window shows. A folder another request is
/// still starting has no window to close on, so it comes back as written
/// and not opened, which the page offers to open again. One a quit took
/// while it started closes nothing, and nothing is said.
///
/// # Errors
///
/// [`NotCreated`], as the Start window's page draws it: the name or the
/// folder refused, the write failed, or the Space written did not open.
pub fn create_space<S: OpenFolderPort>(
    shell: &S,
    space_windows: &Mutex<SpaceWindows<S::Server>>,
    location: &Path,
    name: &str,
) -> Result<(), NotCreated> {
    let written = one_write_at_a_time(create_new_space(
        &FolderListing,
        &TokioFilesystem,
        &RandomIds,
        location,
        name,
        Platform::CURRENT,
    ))?;
    match open_data_source(shell, space_windows, &DataSource::folder(&written)) {
        Ok(Opened::Shown) => {
            shell.close_start();
            Ok(())
        }
        Ok(Opened::Starting) => Err(NotCreated::NotOpened {
            detail: format!(
                "{} is still being opened by another request.",
                written.display()
            ),
            folder: written,
        }),
        // A quit took it: nothing more to say.
        Err(reason) if !reason.tells_the_presenter() => Ok(()),
        Err(reason) => Err(NotCreated::NotOpened {
            detail: reason.message(),
            folder: written,
        }),
    }
}

/// Open `source`, a SQLite file or a PostgreSQL database asked for from
/// `origin`, in a Space window of its own, or focus the window that already
/// has it (ADR 0181). A Space window that shows from the Start window
/// closes it. It holds no Import, Export or lock, so the window state's claim on
/// its data source is all that keeps two windows from serving it in this
/// process.
///
/// # Errors
///
/// Why it did not open, naming it without a password, for the caller to
/// show: the Start window's form beside its fields, a dialog otherwise.
/// Nothing is said when a quit took it.
pub fn open_database<S: OpenFolderPort>(
    shell: &S,
    space_windows: &Mutex<SpaceWindows<S::Server>>,
    origin: Origin,
    source: &DataSource,
) -> Result<(), DatabaseNotOpened> {
    let opened = open_data_source(shell, space_windows, source);
    if closes_start(origin, &opened) {
        shell.close_start();
    }
    match opened {
        Err(reason) if matches!(reason.why, Why::NeedsPassword(_)) => {
            Err(DatabaseNotOpened::NeedsPassword(reason.message()))
        }
        Err(reason) if reason.tells_the_presenter() => {
            Err(DatabaseNotOpened::Refused(reason.message()))
        }
        _ => Ok(()),
    }
}

/// Whether the Start window closes once a data source asked for from
/// `origin` has `opened`. It closes when a Space window opens from it
/// (ST-131), and when a close or a quit took it, which leaves nothing for
/// the Start window to stay open for. A data source another request is
/// still starting has no window yet, and leaves the Start window showing,
/// so a start that fails leaves the presenter a window to go on from.
fn closes_start(origin: Origin, opened: &Result<Opened, Box<NotOpened>>) -> bool {
    origin == Origin::StartWindow
        && match opened {
            Ok(opened) => *opened == Opened::Shown,
            Err(reason) => !reason.tells_the_presenter(),
        }
}

/// Run `write`, a new Space's write, to its end on this thread, one at a
/// time: two asked for at once cannot both find a folder empty and both
/// write to it, since the second finds the first's files and is refused.
fn one_write_at_a_time<T>(write: impl Future<Output = T>) -> T {
    static CREATING: Mutex<()> = Mutex::new(());
    let _creating = lock(&CREATING);
    tauri::async_runtime::block_on(write)
}

/// Tell the presenter why the data source did not open, unless their close
/// or quit took it. For an empty folder, offer to create a Space. Return
/// the result of opening it after creation, or the original empty-folder
/// reason if the presenter declines or creation fails. On failure, show
/// the write error before returning.
fn answer<S: OpenFolderPort>(
    shell: &S,
    space_windows: &Mutex<SpaceWindows<S::Server>>,
    reason: Box<NotOpened>,
) -> Result<Opened, Box<NotOpened>> {
    match (&reason.data_source, &reason.why) {
        (DataSource::Folder(directory), Why::Empty) => {
            if !shell.offer_new_space(directory) {
                return Err(reason);
            }
            let written = one_write_at_a_time(new_space::create_space(
                &TokioFilesystem,
                directory,
                NEW_SPACE_TITLE,
                &RandomIds,
            ));
            if let Err(not_written) = written {
                shell.show_error(&not_written.to_string());
                return Err(reason);
            }
            // A folder that was missing resolves now that it is written.
            open_data_source(shell, space_windows, &DataSource::folder(directory))
                .or_else(|reason| answer(shell, space_windows, reason))
        }
        _ if reason.tells_the_presenter() => {
            shell.show_error(&reason.message());
            Err(reason)
        }
        _ => Err(reason),
    }
}

/// Open `source` in a Space window of its own, or focus the window that
/// already has it, answering how it opened, or why it did not. Whatever
/// fails after `source` is reserved frees it again, stopping its server if
/// one was registered, so it can be asked for again, with one exception:
/// when a quit has taken its registered server before its window fails,
/// the quit owns that server's last write, and [`SpaceWindows::abandon`] keeps
/// `source` reserved until the write has ended (the `aggregates` test
/// `abandoning_it_keeps_the_close_its_stop_is_writing`). A quit that prevents
/// reservation or registration answers [`Why::Abandoned`]. If the window
/// fails after registration, the caller can still report [`Why::Failed`].
fn open_data_source<S: OpenFolderPort>(
    shell: &S,
    space_windows: &Mutex<SpaceWindows<S::Server>>,
    source: &DataSource,
) -> Result<Opened, Box<NotOpened>> {
    open_source_window(shell, space_windows, source, |title| {
        shell.asked_for(&source.for_space_windows(), title);
    })
}

fn open_source_window<S: OpenFolderPort>(
    shell: &S,
    space_windows: &Mutex<SpaceWindows<S::Server>>,
    source: &DataSource,
    shown: impl FnOnce(Option<&str>),
) -> Result<Opened, Box<NotOpened>> {
    // Boxed, as a data source and an [`OpenError`] together are large.
    let not_opened = |why| {
        Box::new(NotOpened {
            data_source: source.clone(),
            why,
        })
    };
    let reserved = lock(space_windows).reserve(source);
    let label = match reserved {
        Reserved::New(label) => label,
        // A quit has begun: it overtakes this open.
        Reserved::Quitting => return Err(not_opened(Why::Abandoned)),
        Reserved::Existing(label) => {
            // Still starting, there is no window yet, and it shows when it
            // opens. Closing without saving, its window is gone while its
            // last write runs on.
            if shell.focus(&label) {
                let title = lock(space_windows)
                    .open_space(&label)
                    .map(|(_, title)| title.to_owned());
                shown(title.as_deref());
                return Ok(Opened::Shown);
            }
            if lock(space_windows).is_closing(&label) {
                return Err(not_opened(Why::StillWriting));
            }
            return Ok(Opened::Starting);
        }
    };
    let started = show(shell, space_windows, source, &label);
    if started.is_err() {
        let abandoned = lock(space_windows).abandon(&label);
        if let Some(server) = abandoned {
            shell.stop(server, source);
        }
    }
    started
        .map(|title| {
            shown(Some(&title));
            Opened::Shown
        })
        .map_err(not_opened)
}

/// Start `source`'s server and open its window as `label`, titled by its
/// Meta Space's Title or, when that cannot be read, by
/// [`DataSource::untitled`]; or why not. A quit that took it while it
/// started has its server stopped.
fn show<S: OpenFolderPort>(
    shell: &S,
    space_windows: &Mutex<SpaceWindows<S::Server>>,
    source: &DataSource,
    label: &str,
) -> Result<String, Why> {
    let server = match shell.start(source, label).map_err(Why::Failed)? {
        Started::NeedsPassword { message } => return Err(Why::NeedsPassword(message)),
        Started::Empty => return Err(Why::Empty),
        Started::Refused { message } => return Err(Why::Refused(message)),
        Started::Serving(server) => server,
    };
    let window = S::window_of(&server);
    let title = shell
        .meta_space_title(&server)
        .unwrap_or_else(|| source.untitled());
    let opened = lock(space_windows).opened(label, server, &title);
    if let Err(server) = opened {
        shell.stop(server, source);
        return Err(Why::Abandoned);
    }
    shell.opened(&source.for_space_windows());
    shell
        .open_window(label, window, &title)
        .map_err(Why::Failed)?;
    Ok(title)
}

/// Open the recent folder `folder` from the Start window, closing it once
/// its Space window shows, and saying in a dialog why it did not open. A
/// folder that is gone, or holds no Space, is answered with why, for the
/// page to show beside the entry with Remove: from Recent no new Space is
/// offered, as one could replace a Space moved away with an empty one at
/// its former address (ADR 0189).
///
/// # Errors
///
/// Why the folder is not a Space to open: it is gone or holds no Space.
pub fn open_recent_folder<S: OpenFolderPort>(
    shell: &S,
    space_windows: &Mutex<SpaceWindows<S::Server>>,
    folder: &Path,
) -> Result<(), &'static str> {
    if let Some(reason) = DataSource::Folder(folder.to_path_buf()).gone() {
        return Err(reason);
    }
    let opened = open_data_source(shell, space_windows, &DataSource::folder(folder));
    if closes_start(Origin::StartWindow, &opened) {
        shell.close_start();
    }
    if let Err(reason) = opened {
        if matches!(reason.why, Why::Empty) {
            return Err("This folder holds no Space.");
        }
        if reason.tells_the_presenter() {
            shell.show_error(&reason.message());
        }
    }
    Ok(())
}

/// A launch naming no folder: reopen each of `set`, the Spaces open when the
/// last quit began (ADR 0171, ADR 0189), telling the shell each one skipped
/// and why, whether or not Recent holds it. Reopening is not an explicit
/// open, so Recent's order is left as it was. One that is gone is skipped
/// without trying ([`DataSource::gone`]); one that does not open is skipped with
/// why, never in a dialog, and a folder holding no Space is not offered one;
/// a database whose server wants a password is skipped, since a launch never
/// asks for one. If none opens, no Aggregate is open, starting or closing,
/// and no quit has begun, the Start window shows.
pub fn reopen<S: OpenFolderPort>(
    shell: &S,
    space_windows: &Mutex<SpaceWindows<S::Server>>,
    set: &[Entry],
) {
    let mut skipped = Vec::new();
    for entry in set {
        if lock(space_windows).is_quitting() {
            break;
        }
        let reopened = match entry.data_source.gone() {
            Some(reason) => Err(Problem::Gone(reason)),
            None => reopen_one(shell, space_windows, &entry.data_source),
        };
        if let Err(problem) = reopened {
            skipped.push((entry.clone(), problem));
        }
    }
    shell.skipped(skipped);
    let nothing_open = {
        let space_windows = lock(space_windows);
        space_windows.is_empty() && !space_windows.is_quitting()
    };
    if nothing_open {
        shell.show_start();
    }
}

fn reopen_one<S: OpenFolderPort>(
    shell: &S,
    space_windows: &Mutex<SpaceWindows<S::Server>>,
    data_source: &DataSource,
) -> Result<(), Problem> {
    match open_source_window(shell, space_windows, data_source, |_| {}) {
        Err(reason) if matches!(reason.why, Why::NeedsPassword(_)) => Err(Problem::NeedsPassword),
        Err(reason) if reason.tells_the_presenter() => Err(Problem::NotOpened(reason.message())),
        _ => Ok(()),
    }
}

#[cfg(test)]
mod tests;
