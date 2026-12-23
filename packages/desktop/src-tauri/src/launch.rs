//! What the shell opens when it starts, and what it does when its last
//! window closes (Storage ST-131). Each directory named on the command line
//! opens at once, alone; with none named, the Spaces open when the last quit
//! began reopen ([`crate::recent`]); and with none of those, or none that
//! opens, the Start window shows ([`crate::open_folder`]).
//! `tauri.conf.json` declares no window, so Tauri opens nothing by itself.

use std::ffi::OsString;
use std::path::PathBuf;

use crate::address::AggregateKey;
use crate::aggregates::SpaceWindows;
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
/// on Linux and Windows (`others_open` false); on macOS the application runs
/// on, and a later quit finds it closed.
#[must_use]
pub fn close_begins_quit(platform: Platform, others_open: bool) -> bool {
    !others_open && last_window_closed(platform) == LastWindow::Quit
}

/// Record the close of Space window `label`, with `windows` the labels of
/// the windows open, and any quit it begins, under one borrow of `space_windows`,
/// so no Space reserved after the quit began is left out of the set to
/// reopen. The caller writes the returned set after releasing the lock.
///
/// The quit begins, and takes the set, before the close moves the Space to
/// closing: ADR 0189 has the set include the window whose close triggered
/// the quit. A Space still starting, or open with its window not yet shown,
/// holds the quit back ([`SpaceWindows::any_window_to_show`]), since its window
/// opens before the closing one is gone (Storage ST-131); the close is then
/// remembered, for a quit the window count begins later.
pub fn record_close<'a, S>(
    platform: Platform,
    windows: impl IntoIterator<Item = &'a str>,
    space_windows: &mut SpaceWindows<S>,
    label: &str,
) -> (crate::aggregates::Close<S>, Option<Vec<Entry>>) {
    let Some((source, _)) = space_windows.open_space(label) else {
        return (space_windows.begin_close(label, false), None);
    };
    let key = source.key();
    let windows: Vec<&str> = windows.into_iter().collect();
    let others = windows
        .iter()
        .copied()
        .filter(|other| *other != label && !scheme::is_view_of(other, &key));
    let last_visible = close_begins_quit(platform, other_visible_windows(others, space_windows));
    let reopen = if last_visible && !space_windows.any_window_to_show(&windows) {
        space_windows.begin_quit(false)
    } else {
        None
    };
    (space_windows.begin_close(label, last_visible), reopen)
}

fn other_visible_windows<'a, S>(
    windows: impl IntoIterator<Item = &'a str>,
    space_windows: &SpaceWindows<S>,
) -> bool {
    let closing: Vec<(&str, AggregateKey)> = space_windows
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

        use crate::aggregates::{Reserved, SpaceWindows};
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
            let mut space_windows = SpaceWindows::default();
            let (a, b) = (Path::new("/a"), Path::new("/b"));
            let Reserved::New(first) =
                space_windows.reserve(&crate::data_source::DataSource::folder(a))
            else {
                panic!("the first directory should be reserved");
            };
            let Reserved::New(second) =
                space_windows.reserve(&crate::data_source::DataSource::folder(b))
            else {
                panic!("the second directory should be reserved");
            };
            assert_eq!(space_windows.opened(&first, 1, "Space"), Ok(()));
            assert_eq!(space_windows.opened(&second, 2, "Space"), Ok(()));
            let _first = space_windows.begin_close(&first, false);
            let first_view = format!("{VIEW_WINDOW_PREFIX}{}-0", AggregateKey::of(a).as_str());
            let windows = [first.as_str(), first_view.as_str(), second.as_str()];
            assert!(
                record_close(Platform::Other, windows, &mut space_windows, &second)
                    .1
                    .is_some(),
                "a Space window whose close is under way, and its views, should not keep the last close from beginning a quit",
            );
        }

        #[test]
        fn a_window_still_open_is_another_window_open() {
            let mut space_windows = SpaceWindows::default();
            let (a, b) = (Path::new("/a"), Path::new("/b"));
            let Reserved::New(first) =
                space_windows.reserve(&crate::data_source::DataSource::folder(a))
            else {
                panic!("the first directory should be reserved");
            };
            let Reserved::New(second) =
                space_windows.reserve(&crate::data_source::DataSource::folder(b))
            else {
                panic!("the second directory should be reserved");
            };
            assert_eq!(space_windows.opened(&first, 1, "Space"), Ok(()));
            assert_eq!(space_windows.opened(&second, 2, "Space"), Ok(()));
            assert!(
                record_close(
                    Platform::Other,
                    [first.as_str(), second.as_str()],
                    &mut space_windows,
                    &second
                )
                .1
                .is_none(),
                "an open Space window should keep the close from beginning a quit",
            );
        }

        #[test]
        fn a_space_still_starting_is_another_window_open() {
            let mut space_windows = SpaceWindows::default();
            let (a, b) = (Path::new("/a"), Path::new("/b"));
            let Reserved::New(closing) =
                space_windows.reserve(&crate::data_source::DataSource::folder(a))
            else {
                panic!("the first directory should be reserved");
            };
            let Reserved::New(_starting) =
                space_windows.reserve(&crate::data_source::DataSource::folder(b))
            else {
                panic!("the second directory should be reserved");
            };
            assert_eq!(space_windows.opened(&closing, 1, "Space"), Ok(()));
            assert!(
                record_close(
                    Platform::Other,
                    [closing.as_str()],
                    &mut space_windows,
                    &closing
                )
                .1
                .is_none(),
                "a Space still starting opens its window, so the last close should not begin a quit",
            );
        }

        #[test]
        fn a_space_open_before_its_window_shows_is_another_window_open() {
            let mut space_windows = SpaceWindows::default();
            let (a, b) = (Path::new("/a"), Path::new("/b"));
            let Reserved::New(closing) =
                space_windows.reserve(&crate::data_source::DataSource::folder(a))
            else {
                panic!("the first directory should be reserved");
            };
            let Reserved::New(showing) =
                space_windows.reserve(&crate::data_source::DataSource::folder(b))
            else {
                panic!("the second directory should be reserved");
            };
            assert_eq!(space_windows.opened(&closing, 1, "Space"), Ok(()));
            // Opened, as `open_folder::show` marks it just before it creates
            // the window, so the window is not among those open yet.
            assert_eq!(space_windows.opened(&showing, 2, "Space"), Ok(()));
            assert!(
                record_close(
                    Platform::Other,
                    [closing.as_str()],
                    &mut space_windows,
                    &closing
                )
                .1
                .is_none(),
                "a Space whose window is about to show counts as a window open, so the last close should not begin a quit",
            );
            assert!(
                !space_windows.is_quitting(),
                "the window about to show should still open"
            );
        }

        #[test]
        fn once_the_last_close_begins_a_quit_nothing_more_is_reserved() {
            let mut space_windows = SpaceWindows::default();
            let Reserved::New(closing) =
                space_windows.reserve(&crate::data_source::DataSource::folder(Path::new("/a")))
            else {
                panic!("the directory should be reserved");
            };
            assert_eq!(space_windows.opened(&closing, 1, "Space"), Ok(()));
            assert!(
                record_close(
                    Platform::Other,
                    [closing.as_str()],
                    &mut space_windows,
                    &closing
                )
                .1
                .is_some(),
                "the last window's close should begin a quit on Linux and Windows",
            );
            assert_eq!(
                space_windows.reserve(&crate::data_source::DataSource::folder(Path::new("/b"))),
                Reserved::Quitting,
                "a Space reserved after the quit began would be left out of the set to reopen it recorded",
            );
        }

        #[test]
        fn a_close_that_begins_no_quit_leaves_spaces_to_open() {
            let mut space_windows = SpaceWindows::default();
            let Reserved::New(closing) =
                space_windows.reserve(&crate::data_source::DataSource::folder(Path::new("/a")))
            else {
                panic!("the directory should be reserved");
            };
            assert_eq!(space_windows.opened(&closing, 1, "Space"), Ok(()));
            assert!(
                record_close(
                    Platform::MacOs,
                    [closing.as_str()],
                    &mut space_windows,
                    &closing
                )
                .1
                .is_none()
            );
            assert!(
                matches!(
                    space_windows.reserve(&crate::data_source::DataSource::folder(Path::new("/b"))),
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

#[cfg(test)]
mod given_a_desktop_quit {
    #![allow(clippy::unwrap_used, reason = "a test fails by panicking")]
    use super::*;
    use crate::aggregates::Reserved;
    use crate::data_source::DataSource;
    use crate::recent::{Kept, RecentSpaces};

    fn folder(path: &str) -> DataSource {
        DataSource::Folder(path.into())
    }
    fn entry(path: &str) -> Entry {
        Entry {
            data_source: folder(path),
            title: path.trim_start_matches('/').to_owned(),
        }
    }

    struct Windows {
        space_windows: SpaceWindows<()>,
        kept: Kept,
        _directory: tempfile::TempDir,
    }

    impl Windows {
        fn new() -> Self {
            let directory = tempfile::tempdir().unwrap();
            let kept = Kept::new(directory.path().to_owned());
            kept.write_reopen(&[entry("/previous")]).unwrap();
            Self {
                space_windows: SpaceWindows::default(),
                kept,
                _directory: directory,
            }
        }

        fn reserve(&mut self, path: &str) -> String {
            let Reserved::New(label) = self.space_windows.reserve(&folder(path)) else {
                panic!("expected a new window for {path}");
            };
            label
        }

        fn open(&mut self, path: &str) -> String {
            let label = self.reserve(path);
            self.finish_start(&label, path);
            label
        }

        /// The start reserved as `label` for `path` finishes: its server is
        /// registered, before its window shows.
        fn finish_start(&mut self, label: &str, path: &str) {
            self.space_windows
                .opened(label, (), &entry(path).title)
                .unwrap();
        }

        fn abandon_start(&mut self, label: &str) {
            assert!(
                self.space_windows.abandon(label).is_none(),
                "{label} was still starting"
            );
            assert!(
                !self.space_windows.any_window_to_show(&[]),
                "nothing is left starting"
            );
        }

        fn close(&mut self, platform: Platform, label: &str, visible: &[&str]) {
            let (close, reopen) = record_close(
                platform,
                visible.iter().copied(),
                &mut self.space_windows,
                label,
            );
            assert!(
                matches!(close, crate::aggregates::Close::Stop { .. }),
                "{label} is an open Space window"
            );
            if let Some(entries) = reopen {
                self.kept.write_reopen(&entries).unwrap();
            }
            self.space_windows.closed(label);
        }

        fn quit(&mut self, last_window: bool) {
            if let Some(entries) = self.space_windows.begin_quit(last_window) {
                self.kept.write_reopen(&entries).unwrap();
            }
        }

        /// Close `/closed`, the last visible window, while `/starting` is
        /// still starting; returns the label reserved for `/starting`.
        fn close_while_another_starts(&mut self) -> String {
            let closing = self.open("/closed");
            let starting = self.reserve("/starting");
            self.close(Platform::Other, &closing, &[&closing]);
            assert_eq!(
                self.kept.read_reopen(),
                [entry("/previous")],
                "the pending start postpones quit"
            );
            starting
        }
    }

    #[test]
    fn the_last_visible_close_on_linux_and_windows_keeps_the_closing_space() {
        let mut windows = Windows::new();
        let z = windows.open("/z");
        let middle = windows.open("/middle");
        let a = windows.open("/a");
        windows.close(Platform::Other, &z, &[&z, &middle, &a]);
        windows.close(Platform::Other, &a, &[&middle, &a]);
        assert_eq!(
            windows.kept.read_reopen(),
            [entry("/previous")],
            "a close with another window visible begins no quit"
        );
        windows.close(Platform::Other, &middle, &[&middle]);
        assert_eq!(windows.kept.read_reopen(), [entry("/middle")]);
    }

    #[test]
    fn the_last_window_quit_keeps_only_the_remembered_window() {
        let mut windows = Windows::new();
        let starting = windows.close_while_another_starts();
        windows.finish_start(&starting, "/starting");
        windows.quit(true);
        assert_eq!(windows.kept.read_reopen(), [entry("/closed")]);
        windows.quit(false);
        assert_eq!(
            windows.kept.read_reopen(),
            [entry("/closed")],
            "the later exit preserves the first quit"
        );
    }

    #[test]
    fn closing_start_forgets_the_last_visible_space() {
        let mut windows = Windows::new();
        let starting = windows.close_while_another_starts();
        windows.abandon_start(&starting);
        windows.space_windows.start_window_closed();
        windows.quit(true);
        assert!(windows.kept.read_reopen().is_empty());
    }

    #[test]
    fn closing_with_another_window_visible_forgets_the_last_visible_space() {
        let mut windows = Windows::new();
        let starting = windows.close_while_another_starts();
        windows.abandon_start(&starting);
        let remaining = windows.open("/remaining");
        let closing = windows.open("/next");
        windows.close(Platform::Other, &closing, &[&remaining, &closing]);
        windows.quit(true);
        assert_eq!(windows.kept.read_reopen(), [entry("/remaining")]);
    }

    #[test]
    fn an_exit_requested_with_a_code_or_an_unasked_exit_records_only_open_windows() {
        let mut windows = Windows::new();
        let starting = windows.close_while_another_starts();
        windows.abandon_start(&starting);
        windows.open("/open");
        windows.quit(false);
        assert_eq!(windows.kept.read_reopen(), [entry("/open")]);
    }

    #[test]
    fn the_last_close_on_macos_leaves_the_previous_set_until_quit() {
        let mut windows = Windows::new();
        let closing = windows.open("/closed");
        windows.close(Platform::MacOs, &closing, &[&closing]);
        assert_eq!(windows.kept.read_reopen(), [entry("/previous")]);
        windows.quit(false);
        assert!(windows.kept.read_reopen().is_empty());
    }

    #[test]
    fn a_quit_records_the_spaces_open_when_it_began() {
        let mut windows = Windows::new();
        windows.open("/a");
        let b = windows.open("/b");
        windows.open("/c");
        windows.close(Platform::MacOs, &b, &[&b]);
        windows.quit(false);
        assert_eq!(windows.kept.read_reopen(), [entry("/a"), entry("/c")]);
    }

    #[test]
    fn the_close_that_begins_a_quit_keeps_its_space_in_the_set() {
        let mut windows = Windows::new();
        let a = windows.open("/a");
        windows.close(Platform::Other, &a, &[&a]);
        windows.quit(false);
        assert_eq!(windows.kept.read_reopen(), [entry("/a")]);
    }

    #[test]
    fn three_opened_in_turn_and_closed_on_macos_are_recent_and_none_reopens() {
        let mut windows = Windows::new();
        let (recent, _) = RecentSpaces::load(windows.kept.clone());
        let labels = ["/a", "/b", "/c"].map(|path| {
            let label = windows.open(path);
            recent.asked_for(&folder(path), Some(&entry(path).title));
            label
        });
        for label in labels {
            windows.close(Platform::MacOs, &label, &[&label]);
        }
        windows.quit(false);
        assert_eq!(
            windows.kept.read_recent(),
            [entry("/c"), entry("/b"), entry("/a")]
        );
        assert!(windows.kept.read_reopen().is_empty());
    }
}
