//! The Tauri adapter of [`OpenFolderPort`], and the shell's requests for a
//! folder to open: the platform's folder chooser, a list of folders, New
//! Space, a recent Space, and the set a launch reopens.

use std::path::{Path, PathBuf};
use std::sync::Arc;
use std::thread;

use tauri::{AppHandle, Manager, WebviewUrl};
use tauri_plugin_dialog::{DialogExt, MessageDialogButtons, MessageDialogKind};

use super::{OpenFolderPort, Origin};
use crate::database::{Database, DatabaseNotOpened, PostgresDatabase};
use crate::recent::{Entry, Place, Problem, RecentSpaces};
use crate::server::{AggregateServer, OpenError, SpaceWindows, Started};
use crate::start::{self, NotCreated};
use crate::{Aggregates, open_window, show_error_and_wait, stop_server};

/// The shell's windows, servers and dialogs, through the application.
pub struct TauriShell<'a>(pub &'a AppHandle);

impl OpenFolderPort for TauriShell<'_> {
    type Server = AggregateServer;
    type Window = (WebviewUrl, Arc<SpaceWindows>);

    fn start(&self, source: &DataSource, label: &str) -> Result<Started, OpenError> {
        AggregateServer::start(self.0, source, label)
    }

    fn window_of(server: &AggregateServer) -> Self::Window {
        (server.window_url(), server.windows())
    }

    fn meta_space_title(&self, server: &AggregateServer) -> Option<String> {
        server.meta_space_title()
    }

    fn open_window(
        &self,
        label: &str,
        (url, windows): Self::Window,
        title: &str,
    ) -> Result<(), OpenError> {
        open_window(self.0, label, url, title, windows).map_err(OpenError::from)
    }

    fn stop(&self, server: AggregateServer, source: &DataSource) {
        stop_server(self.0, server, source);
    }

    fn focus(&self, label: &str) -> bool {
        let Some(window) = self.0.get_webview_window(label) else {
            return false;
        };
        let _ = window.set_focus();
        true
    }

    fn offer_new_space(&self, directory: &Path) -> bool {
        self.0
            .dialog()
            .message(format!(
                "{} holds no Space yet. Create a new Space in it?",
                directory.display()
            ))
            .title("InfinityCube")
            .kind(MessageDialogKind::Info)
            .buttons(MessageDialogButtons::OkCancelCustom(
                "Create Space".to_owned(),
                "Cancel".to_owned(),
            ))
            .blocking_show()
    }

    fn show_error(&self, message: &str) {
        show_error_and_wait(self.0, message);
    }

    fn show_start(&self) {
        start::show(self.0, start::Screen::Start);
    }

    fn close_start(&self) {
        start::close(self.0);
    }

    fn opened(&self, place: &Place, registered: &Path, title: &str) {
        self.0
            .state::<RecentSpaces>()
            .opened(place.clone(), registered.to_path_buf(), title);
    }

    fn asked_for(&self, place: &Place, registered: &Path) {
        self.0.state::<RecentSpaces>().asked_for(place, registered);
    }

    fn window_not_opened(&self, registered: &Path) {
        self.0.state::<RecentSpaces>().closing(registered);
    }

    fn skipped(&self, skipped: Vec<(Entry, Problem)>) {
        self.0.state::<RecentSpaces>().skipped(skipped);
    }
}

/// Open each of `folders`, asked for from `origin` ([`super::open`]).
/// Off the event loop's thread.
pub fn open(app: &AppHandle, origin: Origin, folders: &[PathBuf]) {
    super::open(
        &TauriShell(app),
        &app.state::<Aggregates>().registry,
        origin,
        folders,
    );
}

/// New Space's Create Space ([`super::create_space`]). Off the event loop's
/// thread.
///
/// # Errors
///
/// [`NotCreated`], as the Start window's page draws it.
pub fn create_space(app: &AppHandle, location: &Path, name: &str) -> Result<(), NotCreated> {
    super::create_space(
        &TauriShell(app),
        &app.state::<Aggregates>().registry,
        location,
        name,
    )
}

/// Open `source`, a SQLite file or a PostgreSQL database, asked for from
/// `origin` ([`super::open_database`]). Off the event loop's thread.
///
/// # Errors
///
/// Why it did not open, naming it without a password.
pub fn open_database(
    app: &AppHandle,
    origin: Origin,
    database: &Database,
) -> Result<(), DatabaseNotOpened> {
    super::open_database(
        &TauriShell(app),
        &app.state::<Aggregates>().registry,
        origin,
        source,
    )
}

/// Ask for a SQLite file with the platform's chooser, and open it, saying
/// in a dialog why it did not open. Cancelling does nothing.
pub fn choose_sqlite_file(app: &AppHandle, origin: Origin) {
    let handle = app.clone();
    app.dialog()
        .file()
        .set_title("Open a SQLite File")
        .pick_file(move |file| {
            let Some(path) = file.and_then(|file| file.into_path().ok()) else {
                return;
            };
            // Opening reads the file and establishes its Meta Space, so it
            // stays off the thread the dialog answered on.
            thread::spawn(move || {
                let database = Database::sqlite_file(&path);
                if let Err(refused) = open_database(&handle, origin, &database) {
                    show_error_and_wait(&handle, &refused.to_string());
                }
            });
        });
}

/// The Start window's PostgreSQL form: open the database `url` names,
/// connected with `password` when one is given. Off the event loop's thread.
///
/// # Errors
///
/// Why it did not open, naming it without a password.
pub fn connect_postgres(app: &AppHandle, url: &str, password: &str) -> Result<(), String> {
    let database = PostgresDatabase::from_form(url, password).map_err(|error| error.to_string())?;
    open_database(app, Origin::StartWindow, &Database::Postgres(database))
        .map_err(|refused| refused.to_string())
}

/// What opening a recent Space from the Start window came to, for its page.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum RecentOpened {
    /// It opened, or was said in a dialog not to.
    Answered,
    /// A folder that is gone or holds no Space, saying which: the page
    /// shows why beside the entry, with Remove.
    Gone(&'static str),
    /// A PostgreSQL database wants a password the shell did not find, kept
    /// by its URL with no password: the page asks for one.
    NeedsPassword(String),
}

/// Open a recent Space from the Start window, as Open Folder…, Open SQLite
/// File… or the PostgreSQL form would, saying in a dialog why it did not
/// open; a folder that is gone or holds no Space is answered so, never
/// offered a new Space ([`super::open_recent_folder`]); a database takes its
/// password from where PostgreSQL's clients find one, and with none the page
/// is told to ask. Off the event loop's thread.
pub fn open_recent(app: &AppHandle, place: &Place) -> RecentOpened {
    let Some(database) = place.database() else {
        let Place::Folder(folder) = place else {
            return RecentOpened::Answered;
        };
        return super::open_recent_folder(
            &TauriShell(app),
            &app.state::<Aggregates>().registry,
            folder,
        )
        .map_or_else(RecentOpened::Gone, |()| RecentOpened::Answered);
    };
    let opened = database
        .map_err(|error| DatabaseNotOpened::Refused(error.to_string()))
        .and_then(|database| open_database(app, Origin::StartWindow, &database));
    match opened {
        Ok(()) => RecentOpened::Answered,
        Err(DatabaseNotOpened::NeedsPassword(_)) => RecentOpened::NeedsPassword(place.location()),
        Err(DatabaseNotOpened::Refused(message)) => {
            show_error_and_wait(app, &message);
            RecentOpened::Answered
        }
    }
}

/// A launch naming no folder: reopen `set` ([`super::reopen`]). Off the
/// event loop's thread.
pub fn reopen(app: &AppHandle, set: &[Entry]) {
    super::reopen(&TauriShell(app), &app.state::<Aggregates>().registry, set);
}

/// Ask for a folder with the platform's chooser, and open it as an
/// Aggregate. Cancelling does nothing.
pub fn choose_folder(app: &AppHandle, origin: Origin) {
    let handle = app.clone();
    app.dialog()
        .file()
        .set_title("Open a Space")
        .pick_folder(move |folder| {
            let Some(path) = folder.and_then(|folder| folder.into_path().ok()) else {
                return;
            };
            // Starting a run reads the whole directory, so it stays off the
            // thread the dialog answered on.
            thread::spawn(move || open(&handle, origin, &[path]));
        });
}
