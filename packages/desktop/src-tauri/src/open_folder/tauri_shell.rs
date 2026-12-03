//! The Tauri adapter of [`OpenFolderPort`], and the shell's requests for a
//! folder to open: the platform's folder chooser, a list of folders, and
//! New Space.

use std::path::{Path, PathBuf};
use std::sync::Arc;
use std::thread;

use tauri::{AppHandle, Manager, WebviewUrl};
use tauri_plugin_dialog::{DialogExt, MessageDialogButtons, MessageDialogKind};

use super::{OpenFolderPort, Origin};
use crate::data_source::DataSource;
use crate::database::{Database, PostgresDatabase};
use crate::server::{AggregateServer, OpenError, SpaceWindows, Started};
use crate::start::{self, NotCreated};
use crate::{Aggregates, open_window, show_error_and_wait, stop_server};

/// The shell's windows, servers and dialogs, through the application.
pub struct TauriShell<'a>(pub &'a AppHandle);

impl OpenFolderPort for TauriShell<'_> {
    type Server = AggregateServer;
    type Window = (WebviewUrl, Arc<SpaceWindows>);

    fn start(&self, directory: &Path, label: &str) -> Result<Started, OpenError> {
        AggregateServer::start(self.0, directory, label)
    }

    fn start_database(&self, database: &Database, label: &str) -> Result<Started, OpenError> {
        AggregateServer::start_database(self.0, database, label)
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

/// Open `database`, asked for from `origin` ([`super::open_database`]). Off
/// the event loop's thread.
///
/// # Errors
///
/// Why it did not open, naming it without a password.
pub fn open_database(app: &AppHandle, origin: Origin, database: &Database) -> Result<(), String> {
    super::open_database(
        &TauriShell(app),
        &app.state::<Aggregates>().registry,
        origin,
        database,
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
                if let Err(message) = open_database(&handle, origin, &database) {
                    show_error_and_wait(&handle, &message);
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
