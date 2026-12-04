//! What the shell opens when it starts, and what it does when its last
//! window closes (Storage ST-131). Each directory named on the command line
//! opens at once, alone; with none named, the Spaces open when the last quit
//! began reopen ([`crate::recent`]); and with none of those, or none that
//! opens, the Start window shows ([`crate::open_folder`]).
//! `tauri.conf.json` declares no window, so Tauri opens nothing by itself.

use std::ffi::OsString;
use std::path::PathBuf;

use crate::address::AggregateKey;
use crate::aggregates::Registry;
use crate::menu::Platform;
use crate::question::QUESTION_WINDOW_PREFIX;
use crate::recent::Entry;
use crate::scheme;

/// The folders a launch names, given the arguments after the program's
/// name; with none, the Start window shows ([`crate::open_folder::open`]).
#[must_use]
pub fn launch(arguments: impl IntoIterator<Item = OsString>) -> Vec<PathBuf> {
    arguments.into_iter().map(PathBuf::from).collect()
}

/// What a launch opens.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Launch {
    /// The folders named on the command line, alone.
    Folders(Vec<PathBuf>),
    /// The set to reopen: no folder was named.
    Reopen(Vec<Entry>),
    /// Nothing: the Start window shows.
    Start,
}

/// What a launch naming `folders` opens, the set to reopen being `reopen`:
/// a folder named opens alone and reopens nothing; with none named, the set
/// reopens; with that empty too, the Start window shows.
#[must_use]
pub fn what_opens(folders: Vec<PathBuf>, reopen: Vec<Entry>) -> Launch {
    if !folders.is_empty() {
        Launch::Folders(folders)
    } else if reopen.is_empty() {
        Launch::Start
    } else {
        Launch::Reopen(reopen)
    }
}

/// Whether a Space window's close begins a quit, which records the set to
/// reopen with that Space in it (ADR 0189): only when it is the last window
/// on Linux and Windows (`other_windows_open` false); on macOS the
/// application runs on, and a later quit finds it closed.
#[must_use]
pub fn close_begins_quit(platform: Platform, other_windows_open: bool) -> bool {
    !other_windows_open && last_window_closed(platform) == LastWindow::Quit
}

/// Whether the close of a Space window, which `registry` already holds as
/// closing, begins a quit on `platform` ([`close_begins_quit`]), with
/// `windows` the labels of the windows open. When it does, `registry` opens
/// nothing more ([`Registry::begin_quit`]), decided under the one borrow, so
/// no Space reserved after the quit began is left out of the set to reopen
/// it records.
pub fn last_close_begins_quit<'a, S>(
    platform: Platform,
    windows: impl IntoIterator<Item = &'a str>,
    registry: &mut Registry<S>,
) -> bool {
    let begins = close_begins_quit(platform, other_windows_open(windows, registry));
    if begins {
        registry.begin_quit();
    }
    begins
}

/// Apply a Space window's close to the set to reopen. An unfinished start
/// may keep the application running. Keep the closing Space available until
/// the shell knows whether this close actually ended the application.
pub fn record_close<'a, S>(
    platform: Platform,
    windows: impl Iterator<Item = &'a str> + Clone,
    registry: &mut Registry<S>,
    recent: &crate::recent::RecentSpaces,
    source: &crate::data_source::DataSource,
) {
    let last_visible =
        close_begins_quit(platform, other_visible_windows(windows.clone(), registry));
    if last_close_begins_quit(platform, windows, registry) {
        recent.quit_began();
    }
    recent.window_closed(&source.spelling(), last_visible);
}

/// Whether any of `windows`, by label, is open but a Space window whose
/// Aggregate `registry` holds as closing, the windows its page opened, which
/// close with it, and a close's question, or `registry` holds an Aggregate
/// still starting, whose window opens before the closing one is gone, so
/// the application does not quit. A Space window still waiting for its last
/// write is not another window open, so the close that follows it still
/// begins the quit.
#[must_use]
pub fn other_windows_open<'a, S>(
    windows: impl IntoIterator<Item = &'a str>,
    registry: &Registry<S>,
) -> bool {
    registry.any_starting() || other_visible_windows(windows, registry)
}

fn other_visible_windows<'a, S>(
    windows: impl IntoIterator<Item = &'a str>,
    registry: &Registry<S>,
) -> bool {
    let closing: Vec<(&str, AggregateKey)> = registry
        .closing()
        .map(|(label, directory)| (label, directory.key()))
        .collect();
    windows.into_iter().any(|other| {
        !other.starts_with(QUESTION_WINDOW_PREFIX)
            && !closing
                .iter()
                .any(|(label, key)| other == *label || scheme::is_view_of(other, key))
    })
}

/// What the application does when its last window, a Space window or the
/// Start window, has closed.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum LastWindow {
    /// macOS: keep running with no window.
    RunOn,
    /// Linux and Windows: end, which is a quit (Storage ST-122).
    Quit,
}

/// What the application does on `platform` when its last window has closed.
#[must_use]
pub fn last_window_closed(platform: Platform) -> LastWindow {
    match platform {
        Platform::MacOs => LastWindow::RunOn,
        Platform::Other => LastWindow::Quit,
    }
}

/// Whether activating the application (its Dock icon on macOS) shows the
/// Start window: only with no window showing; otherwise the platform brings
/// the open windows forward itself.
#[must_use]
#[cfg_attr(
    all(not(test), not(target_os = "macos")),
    expect(
        dead_code,
        reason = "only macOS activates an application with no window"
    )
)]
pub fn activating_shows_start(any_window_showing: bool) -> bool {
    !any_window_showing
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_launch_opens_each_named_directory() {
        assert_eq!(
            launch([OsString::from("/a"), OsString::from("b")]),
            vec![PathBuf::from("/a"), PathBuf::from("b")],
        );
    }

    mod given_a_launch {
        use super::*;
        use crate::data_source::DataSource;
        use crate::recent::Entry;

        fn set() -> Vec<Entry> {
            vec![
                Entry {
                    data_source: DataSource::Folder(PathBuf::from("/a")),
                    title: "A".to_owned(),
                },
                Entry {
                    data_source: DataSource::SqliteFile(PathBuf::from("/b.db")),
                    title: "B".to_owned(),
                },
            ]
        }

        #[test]
        fn naming_no_folder_reopens_the_set() {
            assert_eq!(what_opens(Vec::new(), set()), Launch::Reopen(set()));
        }

        #[test]
        fn naming_a_folder_opens_it_alone_and_reopens_nothing() {
            assert_eq!(
                what_opens(vec![PathBuf::from("/c")], set()),
                Launch::Folders(vec![PathBuf::from("/c")]),
            );
        }

        #[test]
        fn naming_no_folder_with_an_empty_set_shows_the_start_window() {
            assert_eq!(what_opens(Vec::new(), Vec::new()), Launch::Start);
        }
    }

    mod given_a_space_window_closing {
        use super::*;
        use std::path::Path;

        use crate::aggregates::{Registry, Reserved};
        use crate::scheme::VIEW_WINDOW_PREFIX;

        #[test]
        fn on_linux_and_windows_the_last_window_s_close_begins_a_quit() {
            assert!(close_begins_quit(Platform::Other, false));
        }

        #[test]
        fn with_another_window_open_no_quit_begins() {
            assert!(!close_begins_quit(Platform::Other, true));
            assert!(!close_begins_quit(Platform::MacOs, true));
        }

        #[test]
        fn a_window_still_closing_is_not_another_window_open() {
            let mut registry = Registry::default();
            let (a, b) = (Path::new("/a"), Path::new("/b"));
            let Reserved::New(first) = registry.reserve(&crate::data_source::DataSource::folder(a))
            else {
                panic!("the first directory should be reserved");
            };
            let Reserved::New(second) =
                registry.reserve(&crate::data_source::DataSource::folder(b))
            else {
                panic!("the second directory should be reserved");
            };
            assert_eq!(registry.opened(&first, 1), Ok(()));
            assert_eq!(registry.opened(&second, 2), Ok(()));
            let _first = registry.begin_close(&first);
            let _second = registry.begin_close(&second);
            let first_view = format!("{VIEW_WINDOW_PREFIX}{}-0", AggregateKey::of(a).as_str());
            let windows = [first.as_str(), first_view.as_str(), second.as_str()];
            assert!(
                !other_windows_open(windows, &registry),
                "a Space window whose close is under way, and its views, should not keep the last close from beginning a quit",
            );
        }

        #[test]
        fn a_window_still_open_is_another_window_open() {
            let mut registry = Registry::default();
            let (a, b) = (Path::new("/a"), Path::new("/b"));
            let Reserved::New(first) = registry.reserve(&crate::data_source::DataSource::folder(a))
            else {
                panic!("the first directory should be reserved");
            };
            let Reserved::New(second) =
                registry.reserve(&crate::data_source::DataSource::folder(b))
            else {
                panic!("the second directory should be reserved");
            };
            assert_eq!(registry.opened(&first, 1), Ok(()));
            assert_eq!(registry.opened(&second, 2), Ok(()));
            let _second = registry.begin_close(&second);
            assert!(
                other_windows_open([first.as_str(), second.as_str()], &registry),
                "an open Space window should keep the close from beginning a quit",
            );
        }

        #[test]
        fn a_space_still_starting_is_another_window_open() {
            let mut registry = Registry::default();
            let (a, b) = (Path::new("/a"), Path::new("/b"));
            let Reserved::New(closing) =
                registry.reserve(&crate::data_source::DataSource::folder(a))
            else {
                panic!("the first directory should be reserved");
            };
            let Reserved::New(_starting) =
                registry.reserve(&crate::data_source::DataSource::folder(b))
            else {
                panic!("the second directory should be reserved");
            };
            assert_eq!(registry.opened(&closing, 1), Ok(()));
            let _closing = registry.begin_close(&closing);
            assert!(
                other_windows_open([closing.as_str()], &registry),
                "a Space still starting opens its window, so the last close should not begin a quit",
            );
        }

        #[test]
        fn once_the_last_close_begins_a_quit_nothing_more_is_reserved() {
            let mut registry = Registry::default();
            let Reserved::New(closing) =
                registry.reserve(&crate::data_source::DataSource::folder(Path::new("/a")))
            else {
                panic!("the directory should be reserved");
            };
            assert_eq!(registry.opened(&closing, 1), Ok(()));
            let _closing = registry.begin_close(&closing);
            assert!(
                last_close_begins_quit(Platform::Other, [closing.as_str()], &mut registry),
                "the last window's close should begin a quit on Linux and Windows",
            );
            assert_eq!(
                registry.reserve(&crate::data_source::DataSource::folder(Path::new("/b"))),
                Reserved::Quitting,
                "a Space reserved after the quit began would be left out of the set to reopen it recorded",
            );
        }

        #[test]
        fn a_close_that_begins_no_quit_leaves_spaces_to_open() {
            let mut registry = Registry::default();
            let Reserved::New(closing) =
                registry.reserve(&crate::data_source::DataSource::folder(Path::new("/a")))
            else {
                panic!("the directory should be reserved");
            };
            assert_eq!(registry.opened(&closing, 1), Ok(()));
            let _closing = registry.begin_close(&closing);
            assert!(!last_close_begins_quit(
                Platform::MacOs,
                [closing.as_str()],
                &mut registry
            ));
            assert!(
                matches!(
                    registry.reserve(&crate::data_source::DataSource::folder(Path::new("/b"))),
                    Reserved::New(_)
                ),
                "on macOS the application runs on, so a Space should still open",
            );
        }

        #[test]
        fn on_macos_no_quit_begins_since_the_application_runs_on() {
            assert!(!close_begins_quit(Platform::MacOs, false));
        }
    }

    mod given_the_last_window_closed {
        use super::*;

        #[test]
        fn macos_runs_on_with_no_window() {
            assert_eq!(last_window_closed(Platform::MacOs), LastWindow::RunOn);
        }

        #[test]
        fn linux_and_windows_quit() {
            assert_eq!(last_window_closed(Platform::Other), LastWindow::Quit);
        }

        #[test]
        fn activating_shows_the_start_window_only_with_no_window_showing() {
            assert!(activating_shows_start(false));
            assert!(!activating_shows_start(true));
        }
    }

    /// Tauri opens every window `tauri.conf.json` declares when it starts,
    /// so the configuration declares none and this module decides what
    /// opens.
    #[test]
    fn the_configuration_declares_no_window() {
        let config: serde_json::Value = serde_json::from_str(include_str!("../tauri.conf.json"))
            .expect("tauri.conf.json should be JSON");
        let windows = &config["app"]["windows"];
        assert!(
            windows.is_null() || windows.as_array().is_some_and(Vec::is_empty),
            "tauri.conf.json should declare no window, but declares {windows}"
        );
    }
}
