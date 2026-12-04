//! The InfinityCube desktop application (ADR 0155).
//!
//! A directory named on the command line opens at once, alone; with none
//! named, the Spaces open when the last quit began reopen ([`recent`]); with
//! none of those, or none that opens, the Start window shows ([`launch`],
//! [`start`]), which offers New Space, Open Folder… and the recent Spaces,
//! and File › Open… asks for another folder. A folder holding no Space is offered a new one
//! ([`new_space`]). Every window is the Start window, a Space's, a window a
//! Space's page opened, or a close's question. Each directory opens in a
//! window of its own, served by a run of the Rust host of its own, in this
//! process, through the application's URI scheme at the Aggregate's own origin; opening it again
//! focuses that window. A window the Aggregate's page opens (a Resource opened
//! independently, the Notes window) opens under the same origin. Closing the
//! Aggregate's window stops its run, which writes any edit not yet on disk first,
//! and says so in a dialog if that write failed. A write still running ten
//! seconds after a close, or a quit, asks whether to keep waiting
//! ([`waiting`], [`question`]). The menus follow each platform's
//! conventions ([`menu`]), and Help opens InfinityCube's pages in the system
//! browser, never in a window of the shell's.

#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod address;
mod aggregates;
mod data_source;
mod database;
mod launch;
mod menu;
mod new_space;
mod new_space_folder;
mod not_opened;
mod open_folder;
mod question;
mod recent;
mod saving;
mod scheme;
mod server;
mod start;
#[cfg(test)]
mod test_support;
mod update;
mod waiting;

use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex, MutexGuard};
use std::thread;

use menu::{Command, Platform, Predefined};
use tauri::menu::{AboutMetadata, IsMenuItem, Menu, MenuItem, PredefinedMenuItem, Submenu};
use tauri::webview::NewWindowResponse;
use tauri::{
    AppHandle, Manager, RunEvent, UriSchemeContext, UriSchemeResponder, WebviewUrl,
    WebviewWindowBuilder, WindowEvent, Wry,
};
use tauri_plugin_dialog::{DialogExt, MessageDialogBuilder, MessageDialogKind};
use tauri_plugin_opener::OpenerExt;
use tokio::sync::mpsc::{self, UnboundedSender};
use url::Url;

use crate::address::{SCHEME, SchemeStyle};
use crate::aggregates::{Close, ReportIn, SPACE_WINDOW_PREFIX, SpaceWindows, lock};
use crate::data_source::DataSource;
use crate::launch::{LastWindow, Launch};
use crate::open_folder::Origin;
use crate::recent::{Kept, RecentSpaces};
use crate::scheme::{OpenAggregates, VIEW_WINDOW_PREFIX};
use crate::server::{AggregateServer, Navigation, RegisteredSchemes, SharedAggregates};
use crate::waiting::{Choice, Effect, Event};

/// Every Aggregate, from starting until its close has ended.
#[derive(Default)]
struct Aggregates {
    space_windows: Mutex<SpaceWindows<AggregateServer>>,
}

/// Where the shell tells the close-wait decision ([`waiting::drive`]) what
/// happened, and whether that decision has let the application end.
struct Closings {
    events: UnboundedSender<Event<String>>,
    exit_allowed: AtomicBool,
}

impl Closings {
    fn send(&self, event: Event<String>) {
        // The decision runs as long as the application does.
        let _sent = self.events.send(event);
    }
}

impl Aggregates {
    fn space_windows(&self) -> MutexGuard<'_, SpaceWindows<AggregateServer>> {
        lock(&self.space_windows)
    }
}

/// Stop window `label`'s Aggregate on a thread of its own, reporting a failed
/// write where `SpaceWindows` says ([`aggregates::ReportIn`]); then free its
/// data source and tell the close-wait decision the write has ended.
fn spawn_stop(app: &AppHandle, label: String, source: DataSource, server: AggregateServer) {
    let handle = app.clone();
    let (written, ended) = std::sync::mpsc::channel();
    // Kept before the stop can end, so it is never kept for a close already over.
    app.state::<Aggregates>()
        .space_windows()
        .stopping(&label, ended);
    let _stop = thread::spawn(move || {
        let failed = server.stop();
        // An exit waits for this, never for the dialog below, which needs
        // the event loop the exit holds.
        let _told = written.send(());
        let aggregates = handle.state::<Aggregates>();
        let report = aggregates.space_windows().stopped(&label);
        if let Some(reason) = failed {
            report_unwritten(&handle, &source, &reason, report == ReportIn::Dialog);
        }
        aggregates.space_windows().closed(&label);
        handle.state::<Closings>().send(Event::WriteFinished(label));
    });
}

/// Do what the close-wait decision decided.
fn apply(app: &AppHandle, effect: Effect<String>) {
    match effect {
        Effect::Ask { wait, sources } => question::ask(app, wait, &sources),
        Effect::Dismiss(wait) => question::dismiss(app, wait),
        Effect::Close(label) => {
            if let Some(window) = app.get_webview_window(&label) {
                let _ = window.destroy();
            }
        }
        Effect::Abandon(abandoned) => {
            let aggregates = app.state::<Aggregates>();
            for (label, source) in abandoned {
                aggregates.space_windows().abandon_close(&label);
                // The windows its page opened go with it, as a stop that
                // ends takes them.
                let key = source.key();
                for (other, window) in app.webview_windows() {
                    if other == label || scheme::is_view_of(&other, &key) {
                        let _ = window.destroy();
                    }
                }
            }
        }
        Effect::Exit => {
            app.state::<Closings>()
                .exit_allowed
                .store(true, Ordering::SeqCst);
            app.exit(0);
        }
        // The driver keeps its timers itself.
        Effect::StartTimer(_) => {}
    }
}

/// The question window's answer.
#[tauri::command]
fn answer_closing(window: tauri::WebviewWindow, choice: String) {
    if let (Some(wait), Some(choice)) = (
        question::wait_of(window.label()),
        question::choice_named(&choice),
    ) {
        window.state::<Closings>().send(Event::Chose(wait, choice));
    }
}

/// The application's menus, drawn from [`menu::layout`].
fn app_menu(app: &AppHandle, updates: bool) -> tauri::Result<Menu<Wry>> {
    let menus = menu::layout(Platform::CURRENT, updates)
        .into_iter()
        .map(|submenu| draw_submenu(app, submenu))
        .collect::<tauri::Result<Vec<_>>>()?;
    let items: Vec<&dyn IsMenuItem<Wry>> = menus
        .iter()
        .map(|submenu| submenu as &dyn IsMenuItem<Wry>)
        .collect();
    Menu::with_items(app, &items)
}

fn draw_submenu(app: &AppHandle, submenu: menu::Submenu) -> tauri::Result<Submenu<Wry>> {
    let items = submenu
        .items
        .into_iter()
        .map(|item| draw_item(app, item))
        .collect::<tauri::Result<Vec<_>>>()?;
    let items: Vec<&dyn IsMenuItem<Wry>> = items.iter().map(AsRef::as_ref).collect();
    let drawn = Submenu::with_items(app, submenu.title, true, &items)?;
    #[cfg(target_os = "macos")]
    match submenu.role {
        Some(menu::Role::Window) => drawn.set_as_windows_menu_for_nsapp()?,
        Some(menu::Role::Help) => drawn.set_as_help_menu_for_nsapp()?,
        None => {}
    }
    #[cfg(not(target_os = "macos"))]
    let _ = submenu.role;
    Ok(drawn)
}

fn draw_item(app: &AppHandle, item: menu::Item) -> tauri::Result<Box<dyn IsMenuItem<Wry>>> {
    Ok(match item {
        menu::Item::Command(command) => Box::new(MenuItem::with_id(
            app,
            command.id(),
            command.label(),
            true,
            command.accelerator(),
        )?),
        menu::Item::Separator => Box::new(PredefinedMenuItem::separator(app)?),
        menu::Item::Predefined(predefined) => Box::new(match predefined {
            Predefined::About => {
                PredefinedMenuItem::about(app, Some("About InfinityCube"), Some(about(app)))?
            }
            Predefined::Hide => PredefinedMenuItem::hide(app, None)?,
            Predefined::HideOthers => PredefinedMenuItem::hide_others(app, None)?,
            Predefined::ShowAll => PredefinedMenuItem::show_all(app, None)?,
            Predefined::Undo => PredefinedMenuItem::undo(app, None)?,
            Predefined::Redo => PredefinedMenuItem::redo(app, None)?,
            Predefined::Cut => PredefinedMenuItem::cut(app, None)?,
            Predefined::Copy => PredefinedMenuItem::copy(app, None)?,
            Predefined::Paste => PredefinedMenuItem::paste(app, None)?,
            Predefined::SelectAll => PredefinedMenuItem::select_all(app, None)?,
            Predefined::FullScreen => PredefinedMenuItem::fullscreen(app, None)?,
            Predefined::Minimize => PredefinedMenuItem::minimize(app, None)?,
            Predefined::Zoom => PredefinedMenuItem::maximize(app, None)?,
            Predefined::CloseWindow => PredefinedMenuItem::close_window(app, None)?,
            Predefined::RaiseAll => PredefinedMenuItem::bring_all_to_front(app, None)?,
        }),
    })
}

/// The line About describes InfinityCube with.
const COMMENTS: &str = "Graph-native technical presentations";

/// What About says: the version, the commit the release workflow built from
/// (or that it is a local build), the licence and the website. macOS shows
/// `Version <short_version> (<version>)`, so there the commit is the version;
/// GTK and Windows show the version alone. macOS shows neither comments,
/// licence nor website, so there they are the credits instead.
fn about(app: &AppHandle) -> AboutMetadata<'_> {
    let commit = option_env!("INFINITY_CUBE_COMMIT")
        .filter(|commit| !commit.is_empty())
        .unwrap_or("local build");
    let number = app.package_info().version.to_string();
    let (version, short_version) = if cfg!(target_os = "macos") {
        (commit.to_owned(), Some(number))
    } else {
        (format!("{number} ({commit})"), None)
    };
    AboutMetadata {
        name: Some("InfinityCube".to_owned()),
        version: Some(version),
        short_version,
        comments: Some(COMMENTS.to_owned()),
        license: Some(env!("CARGO_PKG_LICENSE").to_owned()),
        website: Some(menu::WEBSITE.to_owned()),
        website_label: Some("InfinityCube on GitHub".to_owned()),
        credits: cfg!(target_os = "macos").then(|| {
            format!(
                "{COMMENTS}\nLicence: {}\n{}",
                env!("CARGO_PKG_LICENSE"),
                menu::WEBSITE
            )
        }),
        icon: app.default_window_icon().cloned(),
        ..AboutMetadata::default()
    }
}

/// Answers a menu item the shell drew itself.
fn answer_menu(app: &AppHandle, command: Command) {
    match command {
        Command::Quit => app.exit(0),
        Command::NewSpace => start::show(app, start::Screen::NewSpace),
        Command::Open => open_folder::tauri_shell::choose_folder(app, Origin::Menu),
        Command::OpenSqliteFile => {
            open_folder::tauri_shell::choose_sqlite_file(app, Origin::Menu);
        }
        // A URL reaches the shell only from the Start window's form (ADR 0181).
        Command::ConnectPostgres => start::show(app, start::Screen::Postgres),
        // Closed as its own control closes it, so a Space window's close
        // waits for its last write, and a close's question keeps waiting.
        Command::CloseWindow => {
            if let Some(window) = focused_window(app)
                && let Err(error) = window.close()
            {
                show_error(app, &format!("Could not close the window: {error}"));
            }
        }
        // A close's question stays the small window it is.
        Command::FullScreen => {
            if let Some(window) =
                focused_window(app).filter(|window| question::wait_of(window.label()).is_none())
            {
                let full = window.is_fullscreen().unwrap_or(false);
                if let Err(error) = window.set_fullscreen(!full) {
                    show_error(app, &format!("Could not change full screen: {error}"));
                }
            }
        }
        Command::Help | Command::ReportIssue => {
            if let Some(address) = command.address()
                && let Err(error) = app.opener().open_url(address, None::<&str>)
            {
                show_error(app, &format!("Could not open {address}: {error}"));
            }
        }
        Command::CheckForUpdates => {
            drop(tauri::async_runtime::spawn(update::offer(
                app.clone(),
                update::Checking::FromMenu,
            )));
        }
    }
}

/// Where Recent and the set to reopen are kept: the shell's data
/// directory, or nowhere when it cannot be named, reported on standard error.
#[expect(
    clippy::print_stderr,
    reason = "Recent and the set to reopen, when they cannot be kept, are reported on standard error"
)]
fn kept_recents(directory: tauri::Result<std::path::PathBuf>) -> Kept {
    directory.map_or_else(
        |error| {
            eprintln!("InfinityCube cannot keep its recent Spaces: {error}");
            Kept::nowhere()
        },
        Kept::new,
    )
}

/// The window the person is using, which a menu item acts on.
fn focused_window(app: &AppHandle) -> Option<tauri::WebviewWindow> {
    app.webview_windows()
        .into_values()
        .find(|window| window.is_focused().unwrap_or(false))
}

/// Open a window of an Aggregate, held to what `windows` admits.
fn open_window(
    app: &AppHandle,
    label: &str,
    url: WebviewUrl,
    title: &str,
    windows: Arc<server::SpaceWindows>,
) -> Result<(), tauri::Error> {
    let guard = Arc::clone(&windows);
    let navigating = app.clone();
    let own_label = label.to_owned();
    let handle = app.clone();
    let title_of_new = title.to_owned();
    WebviewWindowBuilder::new(app, label, url)
        .title(title)
        .inner_size(1280.0, 800.0)
        // A Space window shows its own Aggregate and nothing else: a link to
        // anywhere else in the Aggregate's content is refused, and its root,
        // whose redirect WebKitGTK does not follow, is replaced by the
        // address it redirects to.
        .on_navigation(move |to| match guard.navigation(to) {
            Navigation::Load => true,
            Navigation::Refuse => false,
            Navigation::Redirect(first) => {
                let app = navigating.clone();
                let label = own_label.clone();
                // Not from inside the webview's own navigation callback.
                thread::spawn(move || {
                    if let Some(window) = app.get_webview_window(&label) {
                        let _ = window.navigate(first);
                    }
                });
                false
            }
        })
        // A window the page opens (`noopener`, so it needs no opener) is a
        // window of the same Aggregate at the same origin, or none at all.
        .on_new_window(move |to, _features| {
            if let Some((label, url)) = windows.open_from_page(&to) {
                let handle = handle.clone();
                let windows = Arc::clone(&windows);
                let title = title_of_new.clone();
                thread::spawn(move || open_view(&handle, &label, url, &title, &windows));
            }
            NewWindowResponse::Deny
        })
        .build()?;
    Ok(())
}

/// Open a window the Aggregate's page asked for. The Aggregate may begin closing
/// while it is built, after its close has destroyed the windows it knew
/// of, so a window built for an Aggregate that no longer holds it is destroyed.
fn open_view(
    app: &AppHandle,
    label: &str,
    url: Url,
    title: &str,
    windows: &Arc<server::SpaceWindows>,
) {
    if !windows.holds(label) {
        return;
    }
    let opened = open_window(
        app,
        label,
        WebviewUrl::CustomProtocol(url),
        title,
        Arc::clone(windows),
    );
    if let Err(error) = opened {
        app.state::<SharedAggregates>().forget_view(label);
        show_error(app, &format!("Could not open a window: {error}"));
        return;
    }
    if !windows.holds(label)
        && let Some(window) = app.get_webview_window(label)
    {
        let _ = window.destroy();
    }
}

/// Answer one request a webview made to an Aggregate's scheme, off the thread the
/// webview asked on.
pub(crate) fn respond(
    open_aggregates: &SharedAggregates,
    context: &UriSchemeContext<'_, Wry>,
    request: http::Request<Vec<u8>>,
    responder: UriSchemeResponder,
) {
    let open_aggregates = Arc::clone(open_aggregates);
    let window = context.webview_label().to_owned();
    let app = context.app_handle().clone();
    tauri::async_runtime::spawn(async move {
        let (response, titled) = open_aggregates.answer_titled(&window, request).await;
        responder.respond(response);
        // A change that renamed the Meta Space retitles its Space window,
        // and the Title the set to reopen and Recent record for it.
        if let Some(titled) = titled {
            app.state::<Aggregates>()
                .space_windows()
                .retitled(&titled.window, &titled.title);
            if let Some(space_window) = app.get_webview_window(&titled.window) {
                let _ = space_window.set_title(&titled.title);
            }
        }
    });
}

/// Stop an Aggregate's server, and if its last write may not have landed, say so
/// on standard error and in a dialog, returning once the dialog is
/// dismissed: the caller may then close the Aggregate's window, and with the
/// last window the application, which would take a dialog still showing
/// with it. Never called on the event loop's thread, which the dialog needs.
fn stop_server(app: &AppHandle, server: AggregateServer, source: &DataSource) {
    if let Some(reason) = server.stop() {
        report_unwritten(app, source, &reason, true);
    }
}

/// Say that `source`'s last edit may not be on disk, on standard error,
/// and when `dialog`, in a dialog, returning once it is dismissed.
#[expect(
    clippy::print_stderr,
    reason = "a write that failed is reported on standard error"
)]
fn report_unwritten(app: &AppHandle, source: &DataSource, reason: &str, dialog: bool) {
    let message = unwritten_message(source, reason);
    eprintln!("{message}");
    if dialog {
        let _dismissed = error_dialog(app, message).blocking_show();
    }
}

/// The failure names the folder or database as it appears in a dialog.
fn unwritten_message(source: &DataSource, reason: &str) -> String {
    format!(
        "The last edit to {} may not be on disk: {reason}.",
        source.named()
    )
}

/// An error dialog saying `message`.
fn error_dialog(app: &AppHandle, message: impl Into<String>) -> MessageDialogBuilder<Wry> {
    app.dialog()
        .message(message)
        .title("InfinityCube")
        .kind(MessageDialogKind::Error)
}

/// Show `message` in an error dialog, returning once it is dismissed.
fn show_error_and_wait(app: &AppHandle, message: &str) {
    let _dismissed = error_dialog(app, message).blocking_show();
}

fn show_error(app: &AppHandle, message: &str) {
    error_dialog(app, message).show(|_| {});
}

#[expect(
    clippy::print_stderr,
    reason = "a shell that cannot start, and a write that failed on quitting, are reported on standard error"
)]
fn main() {
    let open_aggregates: SharedAggregates = Arc::new(OpenAggregates::new(SchemeStyle::CURRENT));
    let scheme_aggregates = Arc::clone(&open_aggregates);
    let (events, received) = mpsc::unbounded_channel();
    let timers = events.clone();
    let context = tauri::generate_context!();
    let updates = update::configured(context.config());
    let mut builder = tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        // Only the shell opens an address (Help, Report an Issue…), so the
        // plugin's script that sends a page's link clicks to it is left out.
        .plugin(
            tauri_plugin_opener::Builder::new()
                .open_js_links_on_click(false)
                .build(),
        )
        .manage(update::Updating::default())
        .manage(Aggregates::default())
        .manage(Closings {
            events,
            exit_allowed: AtomicBool::new(false),
        })
        .manage(open_aggregates)
        .manage(RegisteredSchemes::default());
    if updates {
        builder = builder.plugin(tauri_plugin_updater::Builder::new().build());
    }
    if SchemeStyle::CURRENT == SchemeStyle::HostPerAggregate {
        // One scheme serves every Aggregate, each at the origin its key names.
        builder = builder.register_asynchronous_uri_scheme_protocol(
            SCHEME,
            move |context, request, responder| {
                respond(&scheme_aggregates, &context, request, responder);
            },
        );
    }
    let app = builder
        .invoke_handler(tauri::generate_handler![
            answer_closing,
            start::start_window_view,
            start::start_browse,
            start::start_create_space,
            start::start_open_folder,
            start::start_open_recent,
            start::start_remove_recent,
            start::start_open_sqlite_file,
            start::start_connect_postgres,
            start::start_close,
        ])
        .on_menu_event(|app, event| {
            if let Some(command) = Command::named(event.id().as_ref()) {
                answer_menu(app, command);
            }
        })
        .setup(move |app| {
            let handle = app.handle().clone();
            drop(tauri::async_runtime::spawn(waiting::drive(
                received,
                timers,
                move |effect| apply(&handle, effect),
            )));
            let _previous = app.set_menu(app_menu(app.handle(), updates)?)?;
            if updates {
                drop(tauri::async_runtime::spawn(update::offer(
                    app.handle().clone(),
                    update::Checking::AtLaunch,
                )));
            }
            // Recent and the set to reopen, kept in the shell's own data
            // directory; with none that can be named, both are empty and
            // nothing is kept.
            let (recents, reopen) = RecentSpaces::load(kept_recents(app.path().app_data_dir()));
            app.manage(recents);
            // A directory named on the command line opens at once, alone, as
            // one chosen from File › Open… would; with none named, the set
            // to reopen reopens; with neither, the shell shows the Start
            // window.
            let folders = launch::launch(std::env::args_os().skip(1));
            let handle = app.handle().clone();
            match launch::what_opens(folders, reopen) {
                // Nothing to start, so the Start window shows here, before
                // the event loop can begin a quit or show it itself.
                Launch::Start => {
                    open_folder::tauri_shell::open(&handle, Origin::CommandLine, &[]);
                }
                Launch::Folders(folders) => {
                    thread::spawn(move || {
                        open_folder::tauri_shell::open(&handle, Origin::CommandLine, &folders);
                    });
                }
                Launch::Reopen(set) => {
                    thread::spawn(move || open_folder::tauri_shell::reopen(&handle, &set));
                }
            }
            Ok(())
        })
        .on_window_event(|window, event| {
            if matches!(event, WindowEvent::Destroyed)
                && window.label().starts_with(VIEW_WINDOW_PREFIX)
            {
                window
                    .state::<SharedAggregates>()
                    .forget_view(window.label());
                return;
            }
            let WindowEvent::CloseRequested { api, .. } = event else {
                return;
            };
            // A question closed by its window's own control is answered
            // as Escape answers it: keep waiting.
            if let Some(wait) = question::wait_of(window.label()) {
                window
                    .state::<Closings>()
                    .send(Event::Chose(wait, Choice::KeepWaiting));
                return;
            }
            if window.label() == start::START_WINDOW_LABEL {
                window
                    .state::<Aggregates>()
                    .space_windows()
                    .start_window_closed();
            }
            if !window.label().starts_with(SPACE_WINDOW_PREFIX) {
                return;
            }
            let aggregates = window.state::<Aggregates>();
            let windows = window.app_handle().webview_windows();
            let (close, reopen) = launch::record_close(
                Platform::CURRENT,
                windows.keys().map(String::as_str),
                &mut aggregates.space_windows(),
                window.label(),
            );
            if let Some(entries) = reopen {
                recent::report(window.state::<RecentSpaces>().kept().write_reopen(&entries));
            }
            match close {
                Close::NotOpen => {}
                // The window stays until its run has written the last edit,
                // or the presenter closes it without saving.
                Close::StillClosing => api.prevent_close(),
                Close::Stop { server, source } => {
                    api.prevent_close();
                    let label = window.label().to_owned();
                    window.state::<Closings>().send(Event::CloseRequested {
                        aggregate: label.clone(),
                        source: source.clone(),
                    });
                    spawn_stop(window.app_handle(), label, source, server);
                }
            }
        })
        .build(context);
    let app = match app {
        Ok(app) => app,
        Err(error) => {
            eprintln!("InfinityCube could not start: {error}");
            std::process::exit(1);
        }
    };
    app.run(|app, event| match event {
        RunEvent::ExitRequested { api, code, .. } => {
            // A quit waits for each Aggregate's last write, and asks once
            // whether to keep waiting if one takes too long; the
            // close-wait decision ends the application when it may.
            let closings = app.state::<Closings>();
            if closings.exit_allowed.load(Ordering::SeqCst) {
                return;
            }
            api.prevent_exit();
            // No code: the last window closed, which on macOS leaves the
            // application running with no window (Storage ST-131). Each
            // Space window's close has already waited for its last write.
            if code.is_none() && launch::last_window_closed(Platform::CURRENT) == LastWindow::RunOn
            {
                return;
            }
            // The quit begins: the set to reopen is the Spaces open now,
            // unless the last window's close began it and recorded it first.
            let reopen = app
                .state::<Aggregates>()
                .space_windows()
                .begin_quit(code.is_none());
            if let Some(entries) = reopen {
                recent::report(app.state::<RecentSpaces>().kept().write_reopen(&entries));
            }
            let open = app.state::<Aggregates>().space_windows().take_all();
            let mut writing = Vec::with_capacity(open.len());
            for (label, source, server) in open {
                writing.push((label.clone(), source.clone()));
                spawn_stop(app, label, source, server);
            }
            closings.send(Event::QuitRequested { writing });
        }
        RunEvent::Exit => {
            // Reached only once the close-wait decision allowed it, every
            // write ended or abandoned, unless the process is ending by a
            // way the application is not asked about (on macOS, Quit from
            // the Dock, or logging out). Then every Aggregate still open, or
            // still closing and not abandoned, writes its last edit before
            // the process ends, reported on standard error only.
            if app.state::<Closings>().exit_allowed.load(Ordering::SeqCst) {
                return;
            }
            // Ending unasked is still a quit, which records the Spaces open.
            let reopen = app.state::<Aggregates>().space_windows().begin_quit(false);
            if let (Some(recents), Some(entries)) = (app.try_state::<RecentSpaces>(), reopen) {
                recent::report(recents.kept().write_reopen(&entries));
            }
            let exit = app.state::<Aggregates>().space_windows().take_for_exit();
            let stopping: Vec<_> = exit
                .open
                .into_iter()
                .map(|(source, server)| {
                    thread::spawn(move || {
                        if let Some(reason) = server.stop() {
                            eprintln!("{}", unwritten_message(&source, &reason));
                        }
                    })
                })
                .collect();
            for written in exit.writing {
                // Answered once the write ends, or at once if its stop
                // ended without saying so.
                let _ = written.recv();
            }
            for stop in stopping {
                let _ = stop.join();
            }
        }
        // Activating the application (its Dock icon) with no window showing
        // shows the Start window; with windows, macOS brings them forward.
        #[cfg(target_os = "macos")]
        RunEvent::Reopen {
            has_visible_windows,
            ..
        } if launch::activating_shows_start(has_visible_windows) => {
            start::show(app, start::Screen::Start);
        }
        _ => {}
    });
}

#[cfg(test)]
mod tests {
    #![allow(clippy::unwrap_used, reason = "a test fails by panicking")]

    use std::path::PathBuf;

    use super::*;
    use crate::database::PostgresDatabase;

    #[test]
    fn names_a_folder_by_its_path() {
        let folder = DataSource::Folder(PathBuf::from("/spaces/rust"));
        assert_eq!(
            unwritten_message(&folder, "disk full"),
            "The last edit to /spaces/rust may not be on disk: disk full."
        );
    }

    #[test]
    fn names_a_sqlite_file_as_a_dialog_does() {
        let file = DataSource::SqliteFile(PathBuf::from("/spaces/cube.db"));
        assert_eq!(
            unwritten_message(&file, "disk full"),
            "The last edit to the SQLite file /spaces/cube.db may not be on disk: disk full."
        );
    }

    #[test]
    fn names_a_postgresql_database_by_its_url_with_no_password() {
        let database = DataSource::Postgres(
            PostgresDatabase::from_form("postgres://cube:secret@db.example.com/cube", "").unwrap(),
        );
        assert_eq!(
            unwritten_message(&database, "connection lost"),
            "The last edit to the PostgreSQL database postgres://cube@db.example.com/cube \
             may not be on disk: connection lost.",
            "the URL a dialog shows, never the password"
        );
    }
}
