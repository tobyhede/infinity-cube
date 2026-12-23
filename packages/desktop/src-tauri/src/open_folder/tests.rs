//! A data source's open through the entry points, with a recording fake of
//! the shell, the real [`SpaceWindows`], and real folders for new Spaces.

#![allow(
    clippy::unwrap_used,
    clippy::expect_used,
    clippy::panic,
    reason = "a test fails by panicking"
)]

use std::cell::RefCell;
use std::collections::{HashSet, VecDeque};

use tempfile::TempDir;

use super::*;
use crate::aggregates::Close;

use crate::recent::{Entry, Kept, Problem, RecentSpaces};

/// What serves an Aggregate in these tests: the spelling of the data source
/// it serves.
#[derive(Debug, Clone, PartialEq, Eq)]
struct Server(PathBuf);

/// What starting a data source comes to, in the order the fake is asked.
enum Start {
    Serve,
    Empty,
    Refuse,
    Fail,
    /// A database refusing the connection for want of a password.
    NeedsPassword,
}

/// Everything asked of the shell, in order.
#[derive(Debug, Clone, PartialEq, Eq)]
enum Call {
    /// A data source, by its spelling.
    Start(PathBuf),
    OpenWindow {
        label: String,
        title: String,
    },
    Stop(Server),
    Focus(String),
    Offer(PathBuf),
    Error(String),
    ShowStart,
    CloseStart,
}

struct Fake<'r> {
    space_windows: &'r Mutex<SpaceWindows<Server>>,
    calls: RefCell<Vec<Call>>,
    starts: RefCell<VecDeque<Start>>,
    windows: RefCell<HashSet<String>>,
    accepts_offer: bool,
    window_fails: bool,
    quit_while_starting: bool,
    /// The Meta Space Title every server answers; `None` as when it cannot
    /// be read.
    meta_space_title: Option<String>,
    /// Each Space recorded as opened, in order.
    opened: RefCell<Vec<DataSource>>,
    /// Each Space an explicit request opened or focused, in order.
    asked_for: RefCell<Vec<DataSource>>,
    /// Each Space a launch skipped, with why.
    skipped: RefCell<Vec<(Entry, Problem)>>,
    /// The shell's real Recent Spaces, told each Space recorded as opened and
    /// each window's close as the event loop tells it.
    recents: Option<&'r RecentSpaces>,
    /// Its window is closed by the presenter as soon as it shows, the
    /// close handled on the event loop as `main.rs` handles it.
    closed_as_it_shows: Option<crate::menu::Platform>,
}

impl<'r> Fake<'r> {
    fn new(space_windows: &'r Mutex<SpaceWindows<Server>>) -> Self {
        Self {
            space_windows,
            calls: RefCell::new(Vec::new()),
            starts: RefCell::new(VecDeque::new()),
            windows: RefCell::new(HashSet::new()),
            accepts_offer: false,
            window_fails: false,
            quit_while_starting: false,
            meta_space_title: None,
            opened: RefCell::new(Vec::new()),
            asked_for: RefCell::new(Vec::new()),
            skipped: RefCell::new(Vec::new()),
            recents: None,
            closed_as_it_shows: None,
        }
    }

    fn opened(&self) -> Vec<DataSource> {
        self.opened.borrow().clone()
    }

    fn asked_for(&self) -> Vec<DataSource> {
        self.asked_for.borrow().clone()
    }

    /// Every server it starts serves a Meta Space titled `title`.
    fn titled(mut self, title: &str) -> Self {
        self.meta_space_title = Some(title.to_owned());
        self
    }

    fn starting(self, starts: impl IntoIterator<Item = Start>) -> Self {
        self.starts.borrow_mut().extend(starts);
        self
    }

    fn calls(&self) -> Vec<Call> {
        self.calls.borrow().clone()
    }

    fn asked(&self, call: &Call) -> bool {
        self.calls.borrow().contains(call)
    }

    fn errors(&self) -> Vec<String> {
        self.calls
            .borrow()
            .iter()
            .filter_map(|call| match call {
                Call::Error(message) => Some(message.clone()),
                _ => None,
            })
            .collect()
    }

    fn record(&self, call: Call) {
        self.calls.borrow_mut().push(call);
    }
}

impl OpenFolderPort for Fake<'_> {
    type Server = Server;
    type Window = ();

    fn start(&self, source: &DataSource, _label: &str) -> Result<Started<Server>, OpenError> {
        self.record(Call::Start(source.spelling()));
        if self.quit_while_starting {
            let _taken = lock(self.space_windows).take_all();
        }
        match self.starts.borrow_mut().pop_front().unwrap_or(Start::Serve) {
            Start::Serve => Ok(Started::Serving(Server(source.spelling()))),
            Start::NeedsPassword => Ok(Started::NeedsPassword {
                message: "needs a password".to_owned(),
            }),
            Start::Empty => Ok(Started::Empty),
            Start::Refuse => Ok(Started::Refused {
                message: "refused".to_owned(),
            }),
            Start::Fail => Err(OpenError::Url(url::ParseError::EmptyHost)),
        }
    }

    fn window_of(_server: &Server) -> Self::Window {}

    fn meta_space_title(&self, _server: &Server) -> Option<String> {
        self.meta_space_title.clone()
    }

    fn open_window(&self, label: &str, (): (), title: &str) -> Result<(), OpenError> {
        self.record(Call::OpenWindow {
            label: label.to_owned(),
            title: title.to_owned(),
        });
        if self.window_fails {
            return Err(OpenError::Url(url::ParseError::EmptyHost));
        }
        let _new = self.windows.borrow_mut().insert(label.to_owned());
        if let Some(platform) = self.closed_as_it_shows {
            let (_, reopen) = crate::launch::record_close(
                platform,
                self.windows.borrow().iter().map(String::as_str),
                &mut lock(self.space_windows),
                label,
            );
            if let (Some(entries), Some(recents)) = (reopen, self.recents) {
                recents.kept().write_reopen(&entries).unwrap();
            }
        }
        Ok(())
    }

    fn stop(&self, server: Server, _source: &DataSource) {
        self.record(Call::Stop(server));
    }

    fn focus(&self, label: &str) -> bool {
        self.record(Call::Focus(label.to_owned()));
        self.windows.borrow().contains(label)
    }

    fn offer_new_space(&self, directory: &Path) -> bool {
        self.record(Call::Offer(directory.to_path_buf()));
        self.accepts_offer
    }

    fn show_error(&self, message: &str) {
        self.record(Call::Error(message.to_owned()));
    }

    fn show_start(&self) {
        self.record(Call::ShowStart);
    }

    fn close_start(&self) {
        self.record(Call::CloseStart);
    }

    fn opened(&self, data_source: &DataSource) {
        self.opened.borrow_mut().push(data_source.clone());
        if let Some(recents) = self.recents {
            recents.opened(data_source);
        }
    }

    fn asked_for(&self, data_source: &DataSource, title: Option<&str>) {
        self.asked_for.borrow_mut().push(data_source.clone());
        if let Some(recents) = self.recents {
            recents.asked_for(data_source, title);
        }
    }

    fn skipped(&self, skipped: Vec<(Entry, Problem)>) {
        assert!(
            !self.calls.borrow().contains(&Call::ShowStart),
            "Recent is told what was skipped before the Start window shows"
        );
        self.skipped.borrow_mut().extend(skipped);
    }
}

/// A folder that exists, as the shell canonicalises it, in a directory of
/// its own.
fn folder(name: &str) -> (TempDir, PathBuf) {
    let temporary = tempfile::tempdir().unwrap();
    let folder = temporary.path().join(name);
    std::fs::create_dir(&folder).unwrap();
    let folder = std::fs::canonicalize(folder).unwrap();
    (temporary, folder)
}

/// How many of `calls` are `call`.
fn times(calls: &[Call], call: &Call) -> usize {
    calls.iter().filter(|made| *made == call).count()
}

/// Reserve `directory` as another request would, answering its label.
fn reserved_elsewhere(space_windows: &Mutex<SpaceWindows<Server>>, directory: &Path) -> String {
    match lock(space_windows).reserve(&DataSource::folder(directory)) {
        Reserved::New(label) => label,
        other => panic!(
            "expected {} to be free, found {other:?}",
            directory.display()
        ),
    }
}

mod given_a_folder_that_opens {
    use super::*;

    #[test]
    fn its_space_window_opens_titled_with_its_meta_space_s_title() {
        let (_temporary, rust) = folder("rust");
        let space_windows: Mutex<SpaceWindows<Server>> = Mutex::default();
        let shell = Fake::new(&space_windows).titled("Rust Notes");

        open(
            &shell,
            &space_windows,
            Origin::Menu,
            std::slice::from_ref(&rust),
        );

        assert_eq!(
            shell.calls(),
            [
                Call::Start(rust),
                Call::OpenWindow {
                    label: "space-0".to_owned(),
                    title: "Rust Notes".to_owned(),
                },
            ]
        );
    }

    #[test]
    fn its_space_window_opens_titled_with_the_folder_name_when_the_title_cannot_be_read() {
        let (_temporary, rust) = folder("rust");
        let space_windows: Mutex<SpaceWindows<Server>> = Mutex::default();
        let shell = Fake::new(&space_windows);

        open(
            &shell,
            &space_windows,
            Origin::Menu,
            std::slice::from_ref(&rust),
        );

        assert_eq!(
            shell.calls(),
            [
                Call::Start(rust),
                Call::OpenWindow {
                    label: "space-0".to_owned(),
                    title: "rust".to_owned(),
                },
            ]
        );
    }

    #[test]
    fn from_the_start_window_it_closes_the_start_window() {
        let (_temporary, rust) = folder("rust");
        let space_windows: Mutex<SpaceWindows<Server>> = Mutex::default();
        let shell = Fake::new(&space_windows);

        open(&shell, &space_windows, Origin::StartWindow, &[rust]);

        assert_eq!(shell.calls().last(), Some(&Call::CloseStart));
    }

    #[test]
    fn from_the_menu_or_the_command_line_it_leaves_the_start_window_as_it_is() {
        for origin in [Origin::Menu, Origin::CommandLine] {
            let (_temporary, rust) = folder("rust");
            let space_windows: Mutex<SpaceWindows<Server>> = Mutex::default();
            let shell = Fake::new(&space_windows);

            open(&shell, &space_windows, origin, &[rust]);

            assert!(!shell.asked(&Call::CloseStart), "{origin:?}");
            assert!(!shell.asked(&Call::ShowStart), "{origin:?}");
        }
    }

    #[test]
    fn two_spellings_of_one_folder_are_one_aggregate() {
        let (_temporary, rust) = folder("rust");
        let space_windows: Mutex<SpaceWindows<Server>> = Mutex::default();
        let shell = Fake::new(&space_windows);

        open(
            &shell,
            &space_windows,
            Origin::Menu,
            std::slice::from_ref(&rust),
        );
        open(
            &shell,
            &space_windows,
            Origin::StartWindow,
            &[rust.join(".")],
        );

        let starts = shell
            .calls()
            .into_iter()
            .filter(|call| matches!(call, Call::Start(_)))
            .count();
        assert_eq!(starts, 1);
        assert!(shell.asked(&Call::Focus("space-0".to_owned())));
        // Focused from the Start window, a Space window shows from it.
        assert_eq!(shell.calls().last(), Some(&Call::CloseStart));
    }
}

mod given_a_new_space {
    use super::*;

    #[test]
    fn it_is_written_opened_and_the_start_window_closes() {
        let (_temporary, location) = folder("spaces");
        let space_windows: Mutex<SpaceWindows<Server>> = Mutex::default();
        let shell = Fake::new(&space_windows).titled("Rust");

        let created = create_space(&shell, &space_windows, &location, "Rust");

        assert_eq!(created, Ok(()));
        let written = location.join("rust");
        assert!(written.join("aggregate.json").is_file());
        assert_eq!(
            shell.calls(),
            [
                Call::Start(written),
                // Titled by its Meta Space's Title, not its folder's name.
                Call::OpenWindow {
                    label: "space-0".to_owned(),
                    title: "Rust".to_owned(),
                },
                Call::CloseStart,
            ]
        );
    }

    #[test]
    fn a_name_that_is_no_folder_name_writes_and_opens_nothing() {
        let (_temporary, location) = folder("spaces");
        let space_windows: Mutex<SpaceWindows<Server>> = Mutex::default();
        let shell = Fake::new(&space_windows);

        let created = create_space(&shell, &space_windows, &location, "..");

        assert!(
            matches!(created, Err(NotCreated::Name { .. })),
            "{created:?}"
        );
        assert_eq!(shell.calls(), []);
        assert_eq!(std::fs::read_dir(&location).unwrap().count(), 0);
    }
}

mod given_a_folder_another_request_is_still_starting {
    use super::*;

    #[test]
    fn it_neither_starts_it_again_nor_closes_the_start_window() {
        let (_temporary, rust) = folder("rust");
        let space_windows: Mutex<SpaceWindows<Server>> = Mutex::default();
        let label = reserved_elsewhere(&space_windows, &rust);
        let shell = Fake::new(&space_windows);

        open(&shell, &space_windows, Origin::StartWindow, &[rust]);

        assert_eq!(shell.calls(), [Call::Focus(label)]);
    }

    #[test]
    fn a_new_space_written_there_comes_back_written_and_not_opened() {
        let (_temporary, location) = folder("spaces");
        let space_windows: Mutex<SpaceWindows<Server>> = Mutex::default();
        let written = location.join("rust");
        let _label = reserved_elsewhere(&space_windows, &written);
        let shell = Fake::new(&space_windows);

        let created = create_space(&shell, &space_windows, &location, "Rust");

        let Err(NotCreated::NotOpened { folder, detail }) = created else {
            panic!("expected the Space written and not opened, found {created:?}");
        };
        assert_eq!(folder, written);
        assert!(detail.contains("still being opened"), "{detail}");
        assert!(written.join("aggregate.json").is_file());
        assert!(!shell.asked(&Call::CloseStart));
    }
}

mod given_a_folder_whose_last_write_is_still_running {
    use super::*;

    #[test]
    fn opening_it_again_is_refused_with_why() {
        let (_temporary, rust) = folder("rust");
        let space_windows: Mutex<SpaceWindows<Server>> = Mutex::default();
        let label = reserved_elsewhere(&space_windows, &rust);
        lock(&space_windows)
            .opened(&label, Server(rust.clone()), "Space")
            .unwrap();
        // Closed without saving: its window is gone while its write runs on.
        let close = lock(&space_windows).begin_close(&label, false);
        assert!(matches!(close, Close::Stop { .. }));
        let shell = Fake::new(&space_windows);

        open(&shell, &space_windows, Origin::Menu, &[rust]);

        let errors = shell.errors();
        assert_eq!(errors.len(), 1);
        assert!(errors[0].contains("still being written"), "{errors:?}");
    }
}

mod given_a_folder_that_holds_no_space {
    use super::*;

    #[test]
    fn declined_at_launch_with_nothing_open_the_start_window_shows() {
        let (_temporary, rust) = folder("rust");
        let space_windows: Mutex<SpaceWindows<Server>> = Mutex::default();
        let shell = Fake::new(&space_windows).starting([Start::Empty]);

        open(
            &shell,
            &space_windows,
            Origin::CommandLine,
            std::slice::from_ref(&rust),
        );

        assert_eq!(
            shell.calls(),
            [
                Call::Start(rust.clone()),
                Call::Offer(rust),
                Call::ShowStart
            ]
        );
    }

    #[test]
    fn declined_at_launch_beside_a_space_that_opened_nothing_more_shows() {
        let (_temporary, rust) = folder("rust");
        let (_other, notes) = folder("notes");
        let space_windows: Mutex<SpaceWindows<Server>> = Mutex::default();
        let shell = Fake::new(&space_windows).starting([Start::Empty, Start::Serve]);

        open(&shell, &space_windows, Origin::CommandLine, &[rust, notes]);

        assert!(!shell.asked(&Call::ShowStart));
    }

    #[test]
    fn declined_from_the_menu_it_leaves_the_windows_as_they_are() {
        let (_temporary, rust) = folder("rust");
        let space_windows: Mutex<SpaceWindows<Server>> = Mutex::default();
        let shell = Fake::new(&space_windows).starting([Start::Empty]);

        open(
            &shell,
            &space_windows,
            Origin::Menu,
            std::slice::from_ref(&rust),
        );

        assert_eq!(
            shell.calls(),
            [Call::Start(rust.clone()), Call::Offer(rust)]
        );
        assert!(lock(&space_windows).is_empty());
    }

    #[test]
    fn accepted_from_the_start_window_it_writes_opens_and_closes_the_start_window() {
        let (_temporary, rust) = folder("rust");
        let space_windows: Mutex<SpaceWindows<Server>> = Mutex::default();
        let shell = Fake {
            accepts_offer: true,
            ..Fake::new(&space_windows)
        }
        .starting([Start::Empty, Start::Serve]);

        open(
            &shell,
            &space_windows,
            Origin::StartWindow,
            std::slice::from_ref(&rust),
        );

        assert!(rust.join("aggregate.json").is_file());
        assert_eq!(
            shell.calls(),
            [
                Call::Start(rust.clone()),
                Call::Offer(rust.clone()),
                Call::Start(rust),
                Call::OpenWindow {
                    label: "space-1".to_owned(),
                    title: "rust".to_owned(),
                },
                Call::CloseStart,
            ]
        );
    }
}

mod given_a_start_that_fails {
    use super::*;

    #[test]
    fn before_it_serves_the_folder_is_freed_and_the_presenter_told() {
        let (_temporary, rust) = folder("rust");
        let space_windows: Mutex<SpaceWindows<Server>> = Mutex::default();
        let shell = Fake::new(&space_windows).starting([Start::Fail]);

        open(&shell, &space_windows, Origin::StartWindow, &[rust]);

        assert!(lock(&space_windows).is_empty());
        let errors = shell.errors();
        assert_eq!(errors.len(), 1);
        assert!(errors[0].starts_with("Could not open"), "{errors:?}");
        assert!(!shell.asked(&Call::CloseStart));
    }

    #[test]
    fn named_at_launch_the_presenter_is_told_and_the_start_window_shows() {
        let (_temporary, rust) = folder("rust");
        let space_windows: Mutex<SpaceWindows<Server>> = Mutex::default();
        let shell = Fake::new(&space_windows).starting([Start::Fail]);

        open(
            &shell,
            &space_windows,
            Origin::CommandLine,
            std::slice::from_ref(&rust),
        );

        let calls = shell.calls.borrow().clone();
        assert!(
            matches!(
                calls.as_slice(),
                [Call::Start(started), Call::Error(_), Call::ShowStart] if *started == rust
            ),
            "a failed start at launch says why, then shows the Start window: {calls:?}"
        );
        assert!(lock(&space_windows).is_empty());
    }

    #[test]
    fn opening_its_window_stops_the_server_frees_the_folder_and_tells_the_presenter() {
        let (_temporary, rust) = folder("rust");
        let space_windows: Mutex<SpaceWindows<Server>> = Mutex::default();
        let shell = Fake {
            window_fails: true,
            ..Fake::new(&space_windows)
        };

        open(
            &shell,
            &space_windows,
            Origin::Menu,
            std::slice::from_ref(&rust),
        );

        assert!(lock(&space_windows).is_empty());
        assert!(shell.asked(&Call::Stop(Server(rust))));
        assert_eq!(shell.errors().len(), 1);
    }

    #[test]
    fn opening_its_window_stops_the_server_once_and_the_same_folder_opens_again() {
        let (_temporary, rust) = folder("rust");
        let space_windows: Mutex<SpaceWindows<Server>> = Mutex::default();
        let mut shell = Fake::new(&space_windows);
        shell.window_fails = true;

        open(
            &shell,
            &space_windows,
            Origin::Menu,
            std::slice::from_ref(&rust),
        );
        let errors = shell.errors();
        assert_eq!(errors.len(), 1, "the failed window is told: {errors:?}");
        assert!(errors[0].starts_with("Could not open"), "{errors:?}");
        shell.window_fails = false;
        open(
            &shell,
            &space_windows,
            Origin::Menu,
            std::slice::from_ref(&rust),
        );

        let calls = shell.calls();
        assert_eq!(
            times(&calls, &Call::Stop(Server(rust.clone()))),
            1,
            "the failed window's server stops once: {calls:?}"
        );
        assert_eq!(
            times(&calls, &Call::Start(rust.clone())),
            2,
            "asked for again, it starts again: {calls:?}"
        );
        assert!(
            matches!(calls.last(), Some(Call::OpenWindow { .. })),
            "its window opens the second time: {calls:?}"
        );
    }
}

mod given_a_quit {
    use super::*;

    #[test]
    fn begun_while_a_folder_starts_its_server_is_stopped_and_nothing_is_said() {
        let (_temporary, rust) = folder("rust");
        let space_windows: Mutex<SpaceWindows<Server>> = Mutex::default();
        let shell = Fake {
            quit_while_starting: true,
            ..Fake::new(&space_windows)
        };

        open(
            &shell,
            &space_windows,
            Origin::CommandLine,
            std::slice::from_ref(&rust),
        );

        assert_eq!(
            shell.calls(),
            [Call::Start(rust.clone()), Call::Stop(Server(rust))]
        );
    }

    #[test]
    fn begun_before_a_folder_is_asked_for_nothing_starts() {
        let (_temporary, rust) = folder("rust");
        let space_windows: Mutex<SpaceWindows<Server>> = Mutex::default();
        let _taken = lock(&space_windows).take_all();
        let shell = Fake::new(&space_windows);

        open(&shell, &space_windows, Origin::StartWindow, &[rust]);

        // Nothing starts, nothing is said, and nothing is left for the
        // Start window to stay open for.
        assert_eq!(shell.calls(), [Call::CloseStart]);
    }

    #[test]
    fn begun_before_a_launch_naming_no_folder_the_start_window_does_not_show() {
        let space_windows: Mutex<SpaceWindows<Server>> = Mutex::default();
        let _taken = lock(&space_windows).take_all();
        let shell = Fake::new(&space_windows);

        open(&shell, &space_windows, Origin::CommandLine, &[]);

        assert_eq!(shell.calls(), []);
    }

    #[test]
    fn begun_while_a_new_space_starts_it_is_written_and_nothing_is_said() {
        let (_temporary, location) = folder("spaces");
        let space_windows: Mutex<SpaceWindows<Server>> = Mutex::default();
        let shell = Fake {
            quit_while_starting: true,
            ..Fake::new(&space_windows)
        };

        let created = create_space(&shell, &space_windows, &location, "Rust");

        assert_eq!(created, Ok(()), "nothing is said for an open a quit took");
        let written = location.join("rust");
        assert!(written.join("aggregate.json").is_file());
        assert_eq!(
            shell.calls(),
            [Call::Start(written.clone()), Call::Stop(Server(written))],
            "its server stops, no window opens and the Start window is not closed"
        );
    }
}

mod given_a_launch {
    use super::*;

    #[test]
    fn naming_no_folder_shows_the_start_window() {
        let space_windows: Mutex<SpaceWindows<Server>> = Mutex::default();
        let shell = Fake::new(&space_windows);

        open(&shell, &space_windows, Origin::CommandLine, &[]);

        assert_eq!(shell.calls(), [Call::ShowStart]);
    }
}

/// A SQLite file the shell would open, at a path that need not exist: the
/// fake serves it without reading it.
fn sqlite_file(path: &str) -> DataSource {
    DataSource::SqliteFile(PathBuf::from(path))
}

mod given_a_database_that_opens {
    use super::*;

    #[test]
    fn its_space_window_opens_titled_with_its_meta_space_s_title() {
        let space_windows: Mutex<SpaceWindows<Server>> = Mutex::default();
        let shell = Fake::new(&space_windows).titled("Quarterly review");
        let cube = sqlite_file("/spaces/cube.db");

        let opened = open_database(&shell, &space_windows, Origin::Menu, &cube);

        assert_eq!(opened, Ok(()));
        assert!(shell.asked(&Call::OpenWindow {
            label: "space-0".to_owned(),
            title: "Quarterly review".to_owned(),
        }));
    }

    #[test]
    fn its_space_window_opens_titled_with_its_name_when_the_title_cannot_be_read_and_the_start_window_closes()
     {
        let space_windows: Mutex<SpaceWindows<Server>> = Mutex::default();
        let shell = Fake::new(&space_windows);
        let cube = sqlite_file("/spaces/cube.db");

        let opened = open_database(&shell, &space_windows, Origin::StartWindow, &cube);

        assert_eq!(opened, Ok(()));
        assert_eq!(
            shell.calls(),
            [
                Call::Start(cube.spelling()),
                Call::OpenWindow {
                    label: "space-0".to_owned(),
                    title: "cube.db".to_owned(),
                },
                Call::CloseStart,
            ]
        );
    }

    #[test]
    fn opening_it_again_focuses_its_window_and_starts_nothing() {
        let space_windows: Mutex<SpaceWindows<Server>> = Mutex::default();
        let shell = Fake::new(&space_windows);
        let cube = sqlite_file("/spaces/cube.db");

        let _first = open_database(&shell, &space_windows, Origin::Menu, &cube);
        let again = open_database(&shell, &space_windows, Origin::Menu, &cube);

        assert_eq!(again, Ok(()));
        let starts = shell
            .calls()
            .into_iter()
            .filter(|call| matches!(call, Call::Start(_)))
            .count();
        assert_eq!(starts, 1, "a database already open is not served twice");
        assert!(shell.asked(&Call::Focus("space-0".to_owned())));
    }

    #[test]
    fn a_folder_at_the_same_path_is_another_space() {
        let (_temporary, rust) = folder("rust");
        let space_windows: Mutex<SpaceWindows<Server>> = Mutex::default();
        let shell = Fake::new(&space_windows);

        open(
            &shell,
            &space_windows,
            Origin::Menu,
            std::slice::from_ref(&rust),
        );
        let file = DataSource::SqliteFile(rust);
        let _opened = open_database(&shell, &space_windows, Origin::Menu, &file);

        assert!(
            shell.asked(&Call::Start(file.spelling())),
            "a file is not taken for the folder at its path"
        );
    }
}

mod given_a_database_that_does_not_open {
    use super::*;

    #[test]
    fn its_refusal_is_answered_and_it_can_be_asked_for_again() {
        let space_windows: Mutex<SpaceWindows<Server>> = Mutex::default();
        let shell = Fake::new(&space_windows).starting([Start::Refuse]);
        let cube = sqlite_file("/spaces/cube.db");

        let refused = open_database(&shell, &space_windows, Origin::StartWindow, &cube);

        assert_eq!(
            refused,
            Err(DatabaseNotOpened::Refused("refused".to_owned()))
        );
        assert!(
            !shell.asked(&Call::CloseStart),
            "the Start window stays to go on from"
        );
        assert!(lock(&space_windows).is_empty(), "nothing is left reserved");
        assert_eq!(
            open_database(&shell, &space_windows, Origin::Menu, &cube),
            Ok(()),
            "asked for again, it is started again"
        );
    }

    #[test]
    fn a_window_that_fails_says_why_naming_the_sqlite_file() {
        let space_windows: Mutex<SpaceWindows<Server>> = Mutex::default();
        let mut shell = Fake::new(&space_windows);
        shell.window_fails = true;
        let cube = sqlite_file("/spaces/cube.db");

        let refused = open_database(&shell, &space_windows, Origin::Menu, &cube);

        assert_eq!(
            refused,
            Err(DatabaseNotOpened::Refused(
                "Could not open the SQLite file /spaces/cube.db: the Space's address is not a URL: empty host"
                    .to_owned()
            ))
        );
        assert!(shell.asked(&Call::Stop(Server(cube.spelling()))));
        assert!(lock(&space_windows).is_empty(), "nothing is left reserved");
    }

    #[test]
    fn a_window_that_fails_stops_its_server_once_and_the_same_sqlite_file_opens_again() {
        let space_windows: Mutex<SpaceWindows<Server>> = Mutex::default();
        let mut shell = Fake::new(&space_windows);
        shell.window_fails = true;
        let cube = sqlite_file("/spaces/cube.db");

        let refused = open_database(&shell, &space_windows, Origin::Menu, &cube);
        shell.window_fails = false;
        let again = open_database(&shell, &space_windows, Origin::Menu, &cube);

        assert_eq!(
            refused,
            Err(DatabaseNotOpened::Refused(
                "Could not open the SQLite file /spaces/cube.db: the Space's address is not a URL: empty host"
                    .to_owned()
            )),
            "the first open fails on its window"
        );
        assert_eq!(again, Ok(()));
        let calls = shell.calls();
        assert_eq!(
            times(&calls, &Call::Stop(Server(cube.spelling()))),
            1,
            "the failed window's server stops once: {calls:?}"
        );
        assert_eq!(
            times(&calls, &Call::Start(cube.spelling())),
            2,
            "asked for again, it starts again: {calls:?}"
        );
        assert!(
            matches!(calls.last(), Some(Call::OpenWindow { .. })),
            "its window opens the second time: {calls:?}"
        );
    }

    #[test]
    fn overtaken_by_a_quit_while_it_starts_its_server_stops_once_and_nothing_is_left_reserved() {
        let space_windows: Mutex<SpaceWindows<Server>> = Mutex::default();
        let shell = Fake {
            quit_while_starting: true,
            ..Fake::new(&space_windows)
        };
        let cube = sqlite_file("/spaces/cube.db");

        let opened = open_database(&shell, &space_windows, Origin::StartWindow, &cube);

        assert_eq!(opened, Ok(()), "nothing is said for an open a quit took");
        assert_eq!(
            shell.calls(),
            [
                Call::Start(cube.spelling()),
                Call::Stop(Server(cube.spelling())),
                Call::CloseStart,
            ],
            "its server stops once and no window opens"
        );
        assert!(lock(&space_windows).is_empty(), "nothing is left reserved");
    }

    #[test]
    fn asked_for_once_a_quit_has_begun_nothing_starts_and_nothing_is_said() {
        let space_windows: Mutex<SpaceWindows<Server>> = Mutex::default();
        let _taken = lock(&space_windows).take_all();
        let shell = Fake::new(&space_windows);

        let opened = open_database(&shell, &space_windows, Origin::Menu, &sqlite_file("/a.db"));

        assert_eq!(opened, Ok(()));
        assert!(shell.calls().is_empty(), "{:?}", shell.calls());
    }
}

mod given_a_space_that_opens_recent_records_it {
    use super::*;

    #[test]
    fn a_folder_by_its_path_and_its_window_s_title() {
        let (_temporary, rust) = folder("rust");
        let space_windows: Mutex<SpaceWindows<Server>> = Mutex::default();
        let shell = Fake::new(&space_windows).titled("Rust Notes");

        open(
            &shell,
            &space_windows,
            Origin::Menu,
            std::slice::from_ref(&rust),
        );

        assert_eq!(shell.opened(), [DataSource::Folder(rust.clone())]);
        assert_eq!(shell.asked_for(), [DataSource::Folder(rust)]);
    }

    #[test]
    fn a_sqlite_file_by_its_path_and_its_name() {
        let space_windows: Mutex<SpaceWindows<Server>> = Mutex::default();
        let shell = Fake::new(&space_windows);
        let cube = sqlite_file("/spaces/cube.db");

        let _opened = open_database(&shell, &space_windows, Origin::Menu, &cube);

        assert_eq!(
            shell.opened(),
            [DataSource::SqliteFile(PathBuf::from("/spaces/cube.db"))]
        );
        assert_eq!(
            shell.asked_for(),
            [DataSource::SqliteFile(PathBuf::from("/spaces/cube.db"))]
        );
    }

    #[test]
    fn not_one_that_did_not_open() {
        let (_temporary, rust) = folder("rust");
        let space_windows: Mutex<SpaceWindows<Server>> = Mutex::default();
        let shell = Fake::new(&space_windows).starting([Start::Fail]);

        open(
            &shell,
            &space_windows,
            Origin::Menu,
            std::slice::from_ref(&rust),
        );

        assert!(shell.opened().is_empty(), "a failed start opens no window");
        assert!(shell.asked_for().is_empty(), "a failed start is not recent");
    }

    #[test]
    fn asked_for_again_while_open_its_focused_window_records_it_again() {
        let (_temporary, rust) = folder("rust");
        let space_windows: Mutex<SpaceWindows<Server>> = Mutex::default();
        let shell = Fake::new(&space_windows);

        open(
            &shell,
            &space_windows,
            Origin::Menu,
            std::slice::from_ref(&rust),
        );
        open(
            &shell,
            &space_windows,
            Origin::StartWindow,
            std::slice::from_ref(&rust),
        );

        assert_eq!(shell.opened().len(), 1, "one window opens");
        assert_eq!(
            shell.asked_for(),
            [DataSource::Folder(rust.clone()), DataSource::Folder(rust)],
            "an explicit request that focuses its window is an explicit open (ADR 0189)"
        );
    }

    #[test]
    fn on_macos_a_window_closed_as_it_shows_is_not_recorded_by_a_later_quit() {
        let (_temporary, rust) = folder("rust");
        let data = tempfile::tempdir().unwrap();
        let kept = Kept::new(data.path().to_path_buf());
        let (recents, _reopen) = RecentSpaces::load(kept.clone());
        let space_windows: Mutex<SpaceWindows<Server>> = Mutex::default();
        let mut shell = Fake::new(&space_windows);
        shell.recents = Some(&recents);
        shell.closed_as_it_shows = Some(crate::menu::Platform::MacOs);
        shell.meta_space_title = Some("Rust Notes".to_owned());

        open(
            &shell,
            &space_windows,
            Origin::Menu,
            std::slice::from_ref(&rust),
        );
        assert_eq!(kept.read_recent()[0].title, "Rust Notes");
        let entries = lock(&space_windows).begin_quit(false).unwrap();
        kept.write_reopen(&entries).unwrap();

        assert!(
            kept.read_reopen().is_empty(),
            "a Space whose window closed is not reopened at the next launch: {:?}",
            kept.read_reopen()
        );
    }

    #[test]
    fn last_window_quit_keeps_the_closing_space_when_another_start_has_no_window() {
        let (_temporary, rust) = folder("rust");
        let data = tempfile::tempdir().unwrap();
        let kept = Kept::new(data.path().to_path_buf());
        let (recents, _) = RecentSpaces::load(kept.clone());
        let space_windows = Mutex::default();
        let reserved = reserved_elsewhere(&space_windows, Path::new("/still-starting"));
        let mut shell = Fake::new(&space_windows);
        shell.recents = Some(&recents);
        shell.closed_as_it_shows = Some(crate::menu::Platform::Other);
        open(
            &shell,
            &space_windows,
            Origin::Menu,
            std::slice::from_ref(&rust),
        );
        lock(&space_windows)
            .opened(
                &reserved,
                Server(PathBuf::from("/still-starting")),
                "Not visible yet",
            )
            .unwrap();
        let entries = lock(&space_windows).begin_quit(true).unwrap();
        kept.write_reopen(&entries).unwrap();
        let restored = kept.read_reopen();
        assert_eq!(restored.len(), 1);
        assert_eq!(restored[0].data_source, DataSource::Folder(rust));
    }

    #[test]
    fn one_whose_window_does_not_open_is_neither_recorded_by_a_quit_nor_recent() {
        let (_temporary, rust) = folder("rust");
        let data = tempfile::tempdir().unwrap();
        let kept = Kept::new(data.path().to_path_buf());
        let (recents, _reopen) = RecentSpaces::load(kept.clone());
        let space_windows: Mutex<SpaceWindows<Server>> = Mutex::default();
        let mut shell = Fake::new(&space_windows);
        shell.recents = Some(&recents);
        shell.window_fails = true;

        open(
            &shell,
            &space_windows,
            Origin::Menu,
            std::slice::from_ref(&rust),
        );
        let entries = lock(&space_windows).begin_quit(false).unwrap();
        kept.write_reopen(&entries).unwrap();

        assert!(
            kept.read_reopen().is_empty(),
            "a Space whose window did not open is not reopened at the next launch: {:?}",
            kept.read_reopen()
        );
        assert!(
            kept.read_recent().is_empty(),
            "Recent records successful opens alone"
        );
    }
}

mod given_a_recent_folder {
    use super::*;

    #[test]
    fn that_opens_it_closes_the_start_window_and_is_recorded() {
        let (_temporary, rust) = folder("rust");
        let space_windows: Mutex<SpaceWindows<Server>> = Mutex::default();
        let shell = Fake::new(&space_windows);

        assert_eq!(open_recent_folder(&shell, &space_windows, &rust), Ok(()));

        assert!(shell.asked(&Call::CloseStart));
        assert_eq!(shell.asked_for(), [DataSource::Folder(rust)]);
    }

    #[test]
    fn that_is_gone_says_so_and_offers_nothing() {
        let space_windows: Mutex<SpaceWindows<Server>> = Mutex::default();
        let shell = Fake::new(&space_windows);

        assert_eq!(
            open_recent_folder(&shell, &space_windows, Path::new("/no/such/space")),
            Err("This folder is no longer there.")
        );
        assert!(shell.calls().is_empty(), "{:?}", shell.calls());
    }

    #[test]
    fn that_holds_no_space_says_so_and_never_offers_a_new_one() {
        let (_temporary, empty) = folder("empty");
        let space_windows: Mutex<SpaceWindows<Server>> = Mutex::default();
        let mut shell = Fake::new(&space_windows).starting([Start::Empty]);
        shell.accepts_offer = true;

        assert_eq!(
            open_recent_folder(&shell, &space_windows, &empty),
            Err("This folder holds no Space.")
        );
        assert!(
            !shell.asked(&Call::Offer(empty)),
            "Recent never offers a new Space, which could replace a moved one (ADR 0189)"
        );
        assert!(shell.errors().is_empty());
        assert!(!shell.asked(&Call::CloseStart));
        assert!(lock(&space_windows).is_empty());
    }

    #[test]
    fn that_does_not_open_for_another_reason_says_why_in_a_dialog() {
        let (_temporary, rust) = folder("rust");
        let space_windows: Mutex<SpaceWindows<Server>> = Mutex::default();
        let shell = Fake::new(&space_windows).starting([Start::Fail]);

        assert_eq!(open_recent_folder(&shell, &space_windows, &rust), Ok(()));

        assert_eq!(shell.errors().len(), 1, "{:?}", shell.calls());
        assert!(shell.asked_for().is_empty());
    }
}

mod given_a_database_that_needs_a_password {
    use super::*;

    #[test]
    fn opened_from_the_start_window_it_answers_so_and_leaves_nothing_reserved() {
        let space_windows: Mutex<SpaceWindows<Server>> = Mutex::default();
        let shell = Fake::new(&space_windows).starting([Start::NeedsPassword]);
        let cube = sqlite_file("/spaces/cube.db");

        let refused = open_database(&shell, &space_windows, Origin::StartWindow, &cube);

        assert_eq!(
            refused,
            Err(DatabaseNotOpened::NeedsPassword(
                "needs a password".to_owned()
            ))
        );
        assert!(!shell.asked(&Call::CloseStart));
        assert!(lock(&space_windows).is_empty());
    }
}

mod given_a_launch_that_reopens {
    use super::*;

    /// The set's entry for `data_source`, titled as a quit kept it.
    fn kept(data_source: &DataSource) -> Entry {
        Entry {
            data_source: data_source.clone(),
            title: "Kept".to_owned(),
        }
    }

    /// Reopen `data_sources`, answering what the shell was told was skipped.
    fn reopened(
        shell: &Fake<'_>,
        space_windows: &Mutex<SpaceWindows<Server>>,
        data_sources: &[DataSource],
    ) -> Vec<(Entry, Problem)> {
        let set: Vec<Entry> = data_sources.iter().map(kept).collect();
        reopen(shell, space_windows, &set);
        shell.skipped.borrow().clone()
    }

    #[test]
    fn each_space_in_the_set_reopens_and_no_start_window_shows() {
        let (_one, rust) = folder("rust");
        let (_two, go) = folder("go");
        let space_windows: Mutex<SpaceWindows<Server>> = Mutex::default();
        let shell = Fake::new(&space_windows);

        let skipped = reopened(
            &shell,
            &space_windows,
            &[
                DataSource::Folder(rust.clone()),
                DataSource::Folder(go.clone()),
            ],
        );

        assert!(skipped.is_empty(), "{skipped:?}");
        assert!(shell.asked(&Call::Start(rust)));
        assert!(shell.asked(&Call::Start(go)));
        assert!(!shell.asked(&Call::ShowStart));
        assert!(shell.errors().is_empty());
    }

    #[test]
    fn what_reopens_is_not_an_explicit_open_so_recent_keeps_its_order() {
        let (_one, rust) = folder("rust");
        let space_windows: Mutex<SpaceWindows<Server>> = Mutex::default();
        let shell = Fake::new(&space_windows);

        let _skipped = reopened(&shell, &space_windows, &[DataSource::Folder(rust.clone())]);

        assert_eq!(shell.opened().len(), 1, "its window opens");
        assert!(
            shell.asked_for().is_empty(),
            "a restore leaves Recent's order as it was (ADR 0189)"
        );
    }

    #[test]
    fn a_database_in_the_set_reopens() {
        let space_windows: Mutex<SpaceWindows<Server>> = Mutex::default();
        let shell = Fake::new(&space_windows);
        let (temporary, _space) = folder("space");
        let path = temporary.path().join("cube.db");
        std::fs::write(&path, b"").unwrap();
        let file = DataSource::SqliteFile(path.clone());

        let skipped = reopened(&shell, &space_windows, std::slice::from_ref(&file));

        assert!(skipped.is_empty(), "{skipped:?}");
        assert!(shell.asked(&Call::Start(DataSource::SqliteFile(path).spelling())));
        assert!(!shell.asked(&Call::ShowStart));
    }

    #[test]
    fn one_that_is_gone_is_skipped_as_gone_and_the_other_reopens() {
        let (_one, rust) = folder("rust");
        let space_windows: Mutex<SpaceWindows<Server>> = Mutex::default();
        let shell = Fake::new(&space_windows);
        let moved = DataSource::Folder(PathBuf::from("/no/such/space"));

        let skipped = reopened(
            &shell,
            &space_windows,
            &[moved.clone(), DataSource::Folder(rust.clone())],
        );

        assert_eq!(
            skipped,
            [(
                kept(&moved),
                Problem::Gone("This folder is no longer there.")
            )],
            "a gone one is accounted for, whether or not Recent holds it"
        );
        assert_eq!(
            shell.calls().first(),
            Some(&Call::Start(rust)),
            "the gone one is not started, so it is not offered a new Space"
        );
        assert!(!shell.asked(&Call::ShowStart));
    }

    #[test]
    fn with_none_present_the_start_window_shows() {
        let space_windows: Mutex<SpaceWindows<Server>> = Mutex::default();
        let shell = Fake::new(&space_windows);

        let _skipped = reopened(
            &shell,
            &space_windows,
            &[DataSource::Folder(PathBuf::from("/no/such/space"))],
        );

        assert_eq!(shell.calls(), [Call::ShowStart]);
    }

    #[test]
    fn one_that_does_not_open_is_skipped_with_why_and_nothing_asked() {
        let (_one, rust) = folder("rust");
        let (_two, empty) = folder("empty");
        let space_windows: Mutex<SpaceWindows<Server>> = Mutex::default();
        let shell = Fake::new(&space_windows).starting([Start::Fail, Start::Empty]);

        let skipped = reopened(
            &shell,
            &space_windows,
            &[
                DataSource::Folder(rust.clone()),
                DataSource::Folder(empty.clone()),
            ],
        );

        assert_eq!(
            skipped,
            [
                (
                    kept(&DataSource::Folder(rust.clone())),
                    Problem::NotOpened(format!(
                        "Could not open {}: the Space's address is not a URL: empty host",
                        rust.display()
                    ))
                ),
                (
                    kept(&DataSource::Folder(empty.clone())),
                    Problem::NotOpened(format!("{} holds no Space yet.", empty.display()))
                ),
            ]
        );
        assert!(
            shell.errors().is_empty(),
            "a launch says nothing in a dialog"
        );
        assert!(!shell.asked(&Call::Offer(empty)), "nor offers a new Space");
        assert_eq!(shell.calls().last(), Some(&Call::ShowStart));
    }

    #[test]
    fn a_database_that_needs_a_password_is_skipped_and_marked() {
        let space_windows: Mutex<SpaceWindows<Server>> = Mutex::default();
        let shell = Fake::new(&space_windows).starting([Start::NeedsPassword]);
        let database = DataSource::postgres("postgres://cube@db.example.com/cube").unwrap();

        let skipped = reopened(&shell, &space_windows, std::slice::from_ref(&database));

        assert_eq!(skipped, [(kept(&database), Problem::NeedsPassword)]);
        assert!(shell.errors().is_empty());
        assert_eq!(shell.calls().last(), Some(&Call::ShowStart));
    }

    #[test]
    fn begun_after_a_quit_nothing_starts_and_nothing_shows() {
        let (_one, rust) = folder("rust");
        let space_windows: Mutex<SpaceWindows<Server>> = Mutex::default();
        let _taken = lock(&space_windows).take_all();
        let shell = Fake::new(&space_windows);

        let skipped = reopened(&shell, &space_windows, &[DataSource::Folder(rust)]);

        assert!(skipped.is_empty());
        assert!(shell.calls().is_empty(), "{:?}", shell.calls());
    }
}
