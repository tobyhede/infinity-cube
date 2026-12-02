//! An Aggregate served by the Rust host in the shell's own process (ADR 0155):
//! starting its run, the address its window opens at, what each of its
//! windows may navigate to and open, and stopping it when its window closes.
//!
//! Each Aggregate is served from its data source ([`DataSource`]) through
//! the scheme handler ([`crate::scheme`]) at the Aggregate's own origin
//! ([`crate::address`]): no port, no `Host` check and no launch secret. A
//! folder is one [`Run`] of `host`; a SQLite file or a PostgreSQL database
//! is the host's application over its repository (ADR 0181). Stopping an
//! Aggregate first stops serving it, so no Edit arrives after the last
//! write, then waits for what holds it to stop ([`Held::stop`]): a run
//! writes any Edit not yet on disk, however long that takes.

use std::collections::HashSet;
use std::path::Path;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex, PoisonError};

use bytes::Bytes;
use host::{
    Application, BuiltApplicationDirectory, BuiltApplicationError, BuiltFiles, EstablishError,
    ImportError, PostgresSpaceRepository, RandomIds, RepositoryError, Run, RunEvent, RunStopped,
    Shell, SpaceRepository, SqlitePath, SqliteSpaceRepository, TokioClock,
};
use http_body_util::Full;
use tauri::{AppHandle, Manager as _, WebviewUrl};
use tauri_plugin_dialog::{DialogExt as _, MessageDialogKind};
use url::Url;

use crate::address::{AggregateAddress, AggregateKey, SchemeStyle};
use crate::database::{Database, DatabaseNotOpened, capitalized};
use crate::saving::{SaveNotice, SaveStreak};
use crate::scheme::{AggregateApplication, Closed, DatabaseApplication, OpenAggregates};

/// Why an Aggregate could not be opened.
#[derive(Debug, thiserror::Error)]
pub enum OpenError {
    #[error(transparent)]
    Tauri(#[from] tauri::Error),
    #[error("could not serve the built application: {0}")]
    Built(#[source] BuiltApplicationError),
    #[error("could not start the Space: {0}")]
    Import(#[source] ImportError),
    #[error("the Space's address is not a URL: {0}")]
    Url(#[from] url::ParseError),
}

/// The shell for the built application in `directory`, the one the bundle
/// carries as a resource.
///
/// # Errors
///
/// The directory cannot be resolved, or its `index.html` does not resolve to
/// a readable regular file inside it; a link to one inside it is followed.
pub fn built_shell(
    directory: &Path,
) -> Result<Shell<BuiltApplicationDirectory>, BuiltApplicationError> {
    let (page, files) = BuiltApplicationDirectory::open(directory)?;
    Ok(Shell::new(page, files))
}

/// What starting an Aggregate came to, served by `S`.
#[derive(Debug)]
pub enum Started<S = AggregateServer> {
    /// The Aggregate is served; open its window at [`AggregateServer::window_url`].
    Serving(S),
    /// The folder is missing or holds nothing but dot-entries: there is no
    /// Space to run, and a new one can be written there. Only a folder
    /// comes to this.
    Empty,
    /// The data source cannot be served; `message` says why, in the words
    /// of the intake or the repository.
    Refused { message: String },
    /// A database refused the password it was given, or the none it was
    /// given; `message` says so, naming it without a password.
    NeedsPassword { message: String },
}

/// Every open Aggregate, which the scheme handler reads.
pub type SharedAggregates = Arc<OpenAggregates>;

/// The schemes registered so far, where each Aggregate has a scheme of its own.
#[derive(Debug, Default)]
pub struct RegisteredSchemes(Mutex<HashSet<String>>);

/// Close an Aggregate: stop serving it, so no Edit arrives after the last
/// write, wait for every change still being answered, so an Edit the page
/// is told landed is in the last write, then stop what holds it
/// ([`Held::stop`]). A read still being answered commits no Edit.
/// A folder's in-flight change waits on nothing outside the process. Close
/// waits for a database change even while its server or another host's
/// lock holds it up (ADR 0181).
/// Answers the windows that could reach it, and why its last edit may not
/// be on disk, or `None` when it is.
pub async fn close(
    open_aggregates: &OpenAggregates,
    key: &AggregateKey,
    held: Held,
) -> (Vec<String>, Option<String>) {
    let windows = match open_aggregates.close(key) {
        Some(Closed { windows, in_flight }) => {
            in_flight.settled().await;
            windows
        }
        None => Vec::new(),
    };
    (windows, held.stop().await)
}

/// What an open Aggregate holds while it is served, which its close stops:
/// a folder's run, or a database's repository.
#[derive(Debug)]
pub enum Held {
    /// A folder's run.
    Run(Run<RandomIds, BuiltApplicationDirectory>),
    /// A SQLite file's repository.
    Sqlite(Arc<SqliteSpaceRepository>),
    /// A PostgreSQL database's repository.
    Postgres(Arc<PostgresSpaceRepository>),
}

impl Held {
    /// Stop it, answering why its last edit may not be on disk, or `None`
    /// when it is. A run writes any Edit not yet on disk and answers once
    /// the write has landed or failed. A repository releases its
    /// connections once every operation under way has finished, and has no
    /// last write: every change answered was committed before its answer
    /// (ADR 0181).
    pub async fn stop(self) -> Option<String> {
        match self {
            Self::Run(run) => match run.stop().await {
                RunStopped::Stopped => None,
                RunStopped::Unwritten(error) => Some(format!("the last write failed: {error}")),
                other => Some(format!("the run stopped as {other:?}")),
            },
            Self::Sqlite(repository) => {
                repository.close().await;
                None
            }
            Self::Postgres(repository) => {
                repository.close().await;
                None
            }
        }
    }
}

/// The application over the SQLite file at `file`, which `source` names,
/// serving `shell`, once its Meta Space is established from Default Content
/// where it holds no aggregate (Storage ST-10), as `serve` establishes it;
/// or why it is not served, in words naming the file. Nothing is created or
/// migrated: a file that does not exist is refused, and so is one the
/// repository cannot read, naming the migration to run. A store failure the
/// application answers later is said on standard error.
///
/// # Errors
///
/// Why the file is not served, as a presenter reads it.
pub async fn open_sqlite_file(
    source: &DataSource,
    file: &Path,
    shell: Shell<BuiltApplicationDirectory>,
) -> Result<(AggregateApplication, Held), String> {
    if !std::fs::metadata(file).is_ok_and(|metadata| metadata.is_file()) {
        let named = capitalized(&source.named());
        return Err(format!("{named} is not a SQLite file that exists."));
    }
    let Some(text) = file.to_str() else {
        let named = capitalized(&source.named());
        return Err(format!("{named} has a path that is not UTF-8."));
    };
    let path = SqlitePath::from_variable(Some(text)).map_err(|error| error.to_string())?;
    served_over(
        source,
        Arc::new(SqliteSpaceRepository::open(&path)),
        shell,
        "infinity-cube migrate --store sqlite, with SQLITE_PATH naming the file",
        AggregateApplication::Sqlite,
        Held::Sqlite,
    )
    .await
}

/// The application over `database`'s repository, which `source` names,
/// serving `shell`, once its Meta Space is established, as
/// [`open_sqlite_file`] serves a file; or why it is not served, in words
/// naming the database without a password.
///
/// # Errors
///
/// Why the database is not served, as a presenter reads it:
/// [`DatabaseNotOpened::NeedsPassword`] when the server refused its password.
#[expect(
    clippy::print_stderr,
    reason = "a store failure the application answers is reported on standard error"
)]
pub async fn open_database(
    database: &Database,
    shell: Shell<BuiltApplicationDirectory>,
) -> Result<(AggregateApplication, Repository), DatabaseNotOpened> {
    let named = database.named();
    let reported = named.clone();
    let report = move |failed: &str, error: &RepositoryError| {
        eprintln!("{failed} for {reported}: {error}");
    };
    let (application, repository) = match database {
        Database::SqliteFile(path) => {
            if !std::fs::metadata(path).is_ok_and(|metadata| metadata.is_file()) {
                return Err(DatabaseNotOpened::Refused(format!(
                    "{} is not a SQLite file that exists.",
                    capitalized(&named)
                )));
            }
            let Some(text) = path.to_str() else {
                return Err(DatabaseNotOpened::Refused(format!(
                    "{} has a path that is not UTF-8.",
                    capitalized(&named)
                )));
            };
            let path = SqlitePath::from_variable(Some(text))
                .map_err(|error| DatabaseNotOpened::Refused(error.to_string()))?;
            let repository = Arc::new(SqliteSpaceRepository::open(&path));
            (
                AggregateApplication::Sqlite(
                    Application::new(Arc::clone(&repository), RandomIds, shell).on_error(report),
                ),
                Repository::Sqlite(repository),
            )
        }
        Database::Postgres(postgres) => {
            let repository =
                PostgresSpaceRepository::open(postgres.connect_url()).map_err(|error| {
                    DatabaseNotOpened::Refused(error.to_string().replacen(
                        "DATABASE_URL",
                        "The URL",
                        1,
                    ))
                })?;
            let repository = Arc::new(repository);
            (
                AggregateApplication::Postgres(
                    Application::new(Arc::clone(&repository), RandomIds, shell).on_error(report),
                ),
                Repository::Postgres(repository),
            )
        }
    };
    let established = match &repository {
        Repository::Sqlite(store) => host::establish_meta_space(store.as_ref(), &RandomIds).await,
        Repository::Postgres(store) => host::establish_meta_space(store.as_ref(), &RandomIds).await,
    };
    match established {
        Ok(_meta_space_id) => Ok((application, repository)),
        Err(error) => {
            repository.close().await;
            let message = not_established(database, &error);
            Err(if refuses_its_password(&error) {
                DatabaseNotOpened::NeedsPassword(message)
            } else {
                DatabaseNotOpened::Refused(message)
            })
        }
    }
}

/// Whether establishing a Meta Space failed because the PostgreSQL server
/// refused the password, or the none it was sent (SQLSTATE 28P01,
/// `invalid_password`), which the PostgreSQL repository writes after the
/// server's words (`host::sql::postgres::classify`; `crates/host`
/// `src/sql/postgres/tests.rs` › `classify_a_failure` ›
/// `keeps_the_sqlstate_with_the_words`). A database that needs a password
/// and is given none fails this way (`scheme/tests/postgres.rs` ›
/// `given_a_postgresql_database_to_open` ›
/// `refuses_a_database_named_without_the_password_it_needs_as_needing_one`).
fn refuses_its_password(error: &EstablishError) -> bool {
    matches!(
        error,
        EstablishError::Repository(RepositoryError::Unclassified(described))
            if described.ends_with("(SQLSTATE 28P01)")
    )
}

/// Why `database`'s Meta Space could not be established, naming the
/// migration to run where the database may not have been migrated: any
/// failure but one of a store that did not answer.
fn not_established(database: &Database, error: &EstablishError) -> String {
    let named = capitalized(&database.named());
    if matches!(
        error,
        EstablishError::Repository(RepositoryError::Unavailable(_))
    ) {
        return Err(format!("{named} did not answer: {error}."));
    }
    Err(format!(
        "{named} could not be opened: {error}. InfinityCube migrates nothing: if it has not been migrated, run {migration}, then open it again."
    ))
}

/// Start a run of `directory` with the built application `shell`. A failed
/// write and a store failure the application answers are reported on
/// standard error, naming the directory, and `notify` is handed the first
/// failed write of a streak and the write that ends one ([`SaveStreak`]).
///
/// # Errors
///
/// [`ImportError`] when the directory cannot be run; nothing is written.
#[expect(
    clippy::print_stderr,
    reason = "a failed write and a store failure are reported on standard error"
)]
pub async fn open_run<B: BuiltFiles>(
    directory: &Path,
    shell: Shell<B>,
    notify: impl Fn(SaveNotice) + Send + Sync + 'static,
) -> Result<Run<RandomIds, B>, ImportError> {
    let written = directory.display().to_string();
    let served = written.clone();
    let streak = Mutex::new(SaveStreak::default());
    Run::builder()
        .directory(directory)
        .ids(RandomIds)
        .clock(TokioClock)
        .on_event(move |event| {
            let mut streak = streak.lock().unwrap_or_else(PoisonError::into_inner);
            let notice = match event {
                RunEvent::Written => streak.written(),
                RunEvent::WriteFailed(error) => {
                    eprintln!(
                        "Could not write {written}: {error}; trying again once edits are quiet."
                    );
                    streak.failed(error)
                }
                _ => None,
            };
            drop(streak);
            if let Some(notice) = notice {
                notify(notice);
            }
        })
        .on_error(move |failed, error| eprintln!("{failed} for {served}: {error}"))
        .start(shell)
        .await
}

/// Show each [`SaveNotice`] for `directory` in a dialog, without waiting for
/// it to be dismissed, until `closing` is set: a closing Aggregate's last write
/// is reported when the close ends (Storage ST-122), not as news.
fn notify_in_dialog(
    app: &AppHandle,
    directory: &Path,
    closing: Arc<AtomicBool>,
) -> impl Fn(SaveNotice) + Send + Sync + 'static {
    let app = app.clone();
    let directory = directory.to_owned();
    move |notice| {
        if closing.load(Ordering::SeqCst) {
            return;
        }
        let kind = match notice {
            SaveNotice::Failing(_) => MessageDialogKind::Warning,
            SaveNotice::Recovered => MessageDialogKind::Info,
        };
        app.dialog()
            .message(notice.message(&directory))
            .title("InfinityCube")
            .kind(kind)
            .show(|_| {});
    }
}

/// Why a folder was not run, in what a presenter is offered or reads, or
/// `None` when the failure is not the folder's.
fn unrun(directory: &Path, error: &ImportError) -> Option<Started> {
    let shown = directory.display();
    let message = match error {
        // A presenter has no `pnpm cube init`: the shell offers to write a
        // new Space there instead.
        ImportError::Empty => return Some(Started::Empty),
        ImportError::Locked => {
            format!("{shown} is open in another InfinityCube window or run: close it there first.")
        }
        ImportError::Refused(refusals) => {
            let mut message = format!("{shown} is not a Space InfinityCube can open:");
            for refusal in refusals.as_slice() {
                message.push_str("\n- ");
                message.push_str(&refusal.located());
            }
            message
        }
        _ => return None,
    };
    Some(Started::Refused { message })
}

/// An Aggregate served by the Rust host in this process.
#[derive(Debug)]
pub struct AggregateServer {
    app: AppHandle,
    held: Held,
    /// Set once the Aggregate begins closing, which silences its save notices.
    closing: Arc<AtomicBool>,
    windows: Arc<SpaceWindows>,
    /// Its Meta Space's Title when it started, which titles its window.
    meta_space_title: Option<String>,
}

/// The address an Aggregate's window opens at: where its root address redirects,
/// the Meta Space's product address, or the root when it does not redirect.
///
/// The shell follows the root's redirect itself and opens the window there,
/// since WebKitGTK was seen not to follow one a custom scheme answers a
/// navigation with (`.scratch/rust-host/issues/13-swap-the-sidecar-for-the-rust-host.md`).
pub async fn first_address(application: &AggregateApplication) -> String {
    let request = http::Request::get("/").body(Full::new(Bytes::new()));
    let Ok(request) = request else {
        return "/".to_owned();
    };
    let response = application.handle(request).await;
    let location = response
        .headers()
        .get(http::header::LOCATION)
        .and_then(|location| location.to_str().ok());
    match location {
        Some(location)
            if response.status().is_redirection()
                && location.starts_with('/')
                && !location.starts_with("//") =>
        {
            location.to_owned()
        }
        _ => "/".to_owned(),
    }
}

/// Where a window of an Aggregate goes when it is asked to load an address.
#[derive(Debug, PartialEq, Eq)]
pub enum Navigation {
    /// Load it: an address of the Aggregate's own origin.
    Load,
    /// Load the Aggregate's first address instead: the Aggregate's root, which the
    /// application answers with a redirect WebKitGTK does not follow.
    Redirect(Url),
    /// Load nothing: an address outside the Aggregate's origin.
    Refuse,
}

/// What every window of one Aggregate is held to.
#[derive(Debug)]
pub struct SpaceWindows {
    address: AggregateAddress,
    first: Url,
    open_aggregates: SharedAggregates,
}

impl SpaceWindows {
    /// The windows of the Aggregate at `address`, whose window opens at `first`.
    #[must_use]
    pub fn new(address: AggregateAddress, first: Url, open_aggregates: SharedAggregates) -> Self {
        Self {
            address,
            first,
            open_aggregates,
        }
    }

    /// The address the Aggregate's window opens at.
    #[must_use]
    pub fn first(&self) -> &Url {
        &self.first
    }

    /// Where a window of the Aggregate asked to load `url` goes: within the
    /// Aggregate's own origin only, never to a remote one, and to its first
    /// address in place of its root.
    #[must_use]
    pub fn navigation(&self, url: &Url) -> Navigation {
        if !self.address.admits(url) {
            Navigation::Refuse
        } else if matches!(url.path(), "/" | "") && self.first.path() != "/" {
            Navigation::Redirect(self.first.clone())
        } else {
            Navigation::Load
        }
    }

    /// The label and address of a new window of the Aggregate, for a page of the
    /// Aggregate asking to open `url` (a Resource opened independently, or the
    /// Notes window), or `None` to refuse it.
    #[must_use]
    pub fn open_from_page(&self, url: &Url) -> Option<(String, Url)> {
        let url = match self.navigation(url) {
            Navigation::Refuse => return None,
            Navigation::Redirect(first) => first,
            Navigation::Load => url.clone(),
        };
        self.open_aggregates
            .open_view(self.address.key())
            .map(|label| (label, url))
    }

    /// Whether the window `label` is still one of the Aggregate's: false once the
    /// Aggregate has begun closing.
    #[must_use]
    pub fn holds(&self, label: &str) -> bool {
        self.open_aggregates.holds_window(self.address.key(), label)
    }
}

/// Register `address`'s scheme, where each Aggregate has a scheme of its own
/// (Windows). Tauri hands a webview the schemes registered when it is
/// created, and a plugin added to a running application registers its
/// schemes then (`tauri` 2.12.5, `AppHandle::plugin`, `plugin.rs`
/// `initialize`, `manager/webview.rs` `prepare_pending_webview`).
fn register_aggregate_scheme(
    app: &AppHandle,
    address: &AggregateAddress,
) -> Result<(), tauri::Error> {
    if SchemeStyle::CURRENT != SchemeStyle::SchemePerAggregate {
        return Ok(());
    }
    let scheme = address.scheme();
    let registered = app.state::<RegisteredSchemes>();
    let mut registered = registered.0.lock().unwrap_or_else(PoisonError::into_inner);
    if registered.contains(&scheme) {
        return Ok(());
    }
    let open_aggregates = Arc::clone(app.state::<SharedAggregates>().inner());
    // A plugin's name lives as long as the application, as the scheme does.
    let name: &'static str = Box::leak(scheme.clone().into_boxed_str());
    app.plugin(
        tauri::plugin::Builder::<tauri::Wry, ()>::new(name)
            .register_asynchronous_uri_scheme_protocol(name, move |context, request, responder| {
                crate::respond(&open_aggregates, &context, request, responder);
            })
            .build(),
    )?;
    let _new = registered.insert(scheme);
    Ok(())
}

impl AggregateServer {
    /// Start serving `source`, whose window will have the label `label`: a
    /// folder's run, or a database's repository, with no Import, Export or
    /// lock (ADR 0181), once its Meta Space is established
    /// ([`open_sqlite_file`], [`open_postgres`]).
    ///
    /// # Errors
    ///
    /// [`OpenError`] when the Aggregate cannot be started at all; a folder
    /// that cannot be run, or a database that cannot be opened, is
    /// [`Started::Refused`].
    pub fn start(app: &AppHandle, source: &DataSource, label: &str) -> Result<Started, OpenError> {
        let shell =
            built_shell(&app.path().resource_dir()?.join("app")).map_err(OpenError::Built)?;
        let closing = Arc::new(AtomicBool::new(false));
        let opened = match source {
            DataSource::Folder(directory) => {
                let notify = notify_in_dialog(app, directory, Arc::clone(&closing));
                match tauri::async_runtime::block_on(open_run(directory, shell, notify)) {
                    Ok(run) => Ok((
                        AggregateApplication::from(Arc::clone(run.application())),
                        Held::Run(run),
                    )),
                    Err(error) => return unrun(directory, &error).ok_or(OpenError::Import(error)),
                }
            }
            DataSource::SqliteFile(file) => {
                tauri::async_runtime::block_on(open_sqlite_file(source, file, shell))
            }
            DataSource::Postgres(database) => {
                tauri::async_runtime::block_on(open_postgres(source, database, shell))
            }
        };
        let address = AggregateAddress::new(AggregateKey::of(directory), SchemeStyle::CURRENT);
        let application = AggregateApplication::from(Arc::clone(run.application()));
        Self::serve(
            app,
            address,
            application,
            Served::Folder(run),
            closing,
            label,
        )
    }

    /// Start serving `database` (ADR 0181), whose window will have the label
    /// `label`: its repository, with no Import, Export or lock, once its Meta
    /// Space is established ([`open_database`]).
    ///
    /// # Errors
    ///
    /// [`OpenError`] when the shell cannot serve it at all; a database it
    /// cannot open is [`Started::Refused`], or [`Started::NeedsPassword`].
    pub fn start_database(
        app: &AppHandle,
        database: &Database,
        label: &str,
    ) -> Result<Started, OpenError> {
        let shell =
            built_shell(&app.path().resource_dir()?.join("app")).map_err(OpenError::Built)?;
        let (application, repository) =
            match tauri::async_runtime::block_on(open_database(database, shell)) {
                Ok(opened) => opened,
                Err(DatabaseNotOpened::Refused(message)) => {
                    return Ok(Started::Refused { message });
                }
                Err(DatabaseNotOpened::NeedsPassword(message)) => {
                    return Ok(Started::NeedsPassword { message });
                }
            };
        let address = AggregateAddress::new(database.key(), SchemeStyle::CURRENT);
        let closing = Arc::new(AtomicBool::new(false));
        Self::serve(
            app,
            address,
            application,
            Served::Database(repository),
            closing,
            label,
        )
    }

    /// Serve `application` at `address` to the window `label`, stopping
    /// `held` again if that fails.
    fn serve(
        app: &AppHandle,
        address: AggregateAddress,
        application: AggregateApplication,
        held: Held,
        closing: Arc<AtomicBool>,
        label: &str,
    ) -> Result<Started, OpenError> {
        let open_aggregates = Arc::clone(app.state::<SharedAggregates>().inner());
        let first = tauri::async_runtime::block_on(first_address(&application));
        let meta_space_title = tauri::async_runtime::block_on(application.meta_space_title());
        let url = register_aggregate_scheme(app, &address)
            .map_err(OpenError::Tauri)
            .and_then(|()| Ok(address.window_url()?.join(&first)?));
        let url = match url {
            Ok(url) => url,
            Err(error) => {
                let _stopped =
                    tauri::async_runtime::block_on(close(&open_aggregates, address.key(), held));
                return Err(error);
            }
        };
        open_aggregates.open(address.clone(), application, label);
        Ok(Started::Serving(Self {
            app: app.clone(),
            held,
            closing,
            windows: Arc::new(SpaceWindows::new(address, url, open_aggregates)),
            meta_space_title,
        }))
    }

    /// Its Meta Space's Title when it started; `None` when that could not be
    /// read or is blank.
    #[must_use]
    pub fn meta_space_title(&self) -> Option<String> {
        self.meta_space_title.clone()
    }

    /// The address the Aggregate's window opens at.
    #[must_use]
    pub fn window_url(&self) -> WebviewUrl {
        WebviewUrl::CustomProtocol(self.windows.first().clone())
    }

    /// What every window of the Aggregate is held to.
    #[must_use]
    pub fn windows(&self) -> Arc<SpaceWindows> {
        Arc::clone(&self.windows)
    }

    /// Stop serving, writing any edit not yet on disk first, and destroy
    /// the windows the Aggregate's page opened. Answers why the last edit may
    /// not be on disk, or `None` when it is.
    pub fn stop(self) -> Option<String> {
        // How the last write ends is reported by the caller, not as news.
        self.closing.store(true, Ordering::SeqCst);
        let (opened, unwritten) = tauri::async_runtime::block_on(close(
            &self.windows.open_aggregates,
            self.windows.address.key(),
            self.held,
        ));
        for label in opened
            .iter()
            .filter(|label| label.starts_with(crate::scheme::VIEW_WINDOW_PREFIX))
        {
            if let Some(window) = self.app.get_webview_window(label) {
                let _ = window.destroy();
            }
        }
        unwritten
    }
}

#[cfg(test)]
mod tests;
