//! Which data sources are open, in which window, and how far each
//! has got: starting its server, open, or closing while the server writes
//! its last edit. A closing Aggregate keeps how its close began, whether the
//! presenter gave up waiting for it, and word of when its last write lands,
//! so how a failed write is reported and what a quit waits for are decided
//! here.
//!
//! `SpaceWindows` is generic over what serves an Aggregate, so its transitions are
//! tested without starting a process.

use std::collections::{HashMap, HashSet};
use std::sync::mpsc::Receiver;
use std::sync::{Mutex, MutexGuard, PoisonError};

use crate::address::AggregateKey;
use crate::data_source::DataSource;
use crate::recent::Entry;

/// The prefix every Space window's label starts with.
pub const SPACE_WINDOW_PREFIX: &str = "space-";

/// The data behind `mutex`, even if a thread panicked holding it: a map of
/// servers stays valid whatever panicked, and losing one would lose its edits.
pub fn lock<T>(mutex: &Mutex<T>) -> MutexGuard<'_, T> {
    mutex.lock().unwrap_or_else(PoisonError::into_inner)
}

/// Each Aggregate by its window's label.
#[derive(Debug)]
pub struct SpaceWindows<S> {
    aggregates: HashMap<String, Aggregate<S>>,
    next: u64,
    next_open: u64,
    last_closed: Option<Entry>,
    quitting: bool,
}

#[derive(Debug)]
struct Aggregate<S> {
    source: DataSource,
    state: State<S>,
}

#[derive(Debug)]
enum State<S> {
    Starting,
    Open {
        server: S,
        title: String,
        order: u64,
    },
    Closing(Closing),
}

/// A close under way: its server is writing its last edit.
#[derive(Debug)]
struct Closing {
    by: ClosedBy,
    /// Answered once the last write lands; gone once nothing waits for it.
    written: Option<Receiver<()>>,
    /// The presenter closed without saving.
    abandoned: bool,
}

impl Closing {
    fn by(by: ClosedBy) -> Self {
        Self {
            by,
            written: None,
            abandoned: false,
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum ClosedBy {
    Window,
    Quit,
}

/// Where a closed Aggregate's failed last write is reported.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ReportIn {
    /// A dialog, and standard error: the presenter closed the window and
    /// waited.
    Dialog,
    /// Standard error only: a quit, which waits for the write and never for
    /// a dialog, or a close the presenter gave up waiting for (Storage
    /// ST-122).
    StandardError,
}

/// What an exit the application was not asked about must finish before the
/// process ends ([`SpaceWindows::take_for_exit`]).
#[derive(Debug)]
pub struct Exit<S> {
    /// Every Aggregate still open, by data source, whose server is to be
    /// stopped.
    pub open: Vec<(DataSource, S)>,
    /// Word of the last write of every close under way that the presenter
    /// did not give up on.
    pub writing: Vec<Receiver<()>>,
}

/// What asking to open a data source came to.
#[derive(Debug, PartialEq, Eq)]
pub enum Reserved {
    /// Nothing has the data source: start it in the window with this label.
    New(String),
    /// The window with this label already has the data source, or is starting
    /// or closing it.
    Existing(String),
    /// The application is quitting: open nothing more.
    Quitting,
}

/// What a request to close a window came to.
#[derive(Debug, PartialEq, Eq)]
pub enum Close<S> {
    /// The window's Aggregate is open: stop `server`, which serves `source`,
    /// and keep the window until it has stopped.
    Stop { server: S, source: DataSource },
    /// The window's server is already being stopped: keep the window.
    StillClosing,
    /// The window holds no open Aggregate: let it close.
    NotOpen,
}

impl<S> Default for SpaceWindows<S> {
    fn default() -> Self {
        Self {
            aggregates: HashMap::new(),
            next: 0,
            next_open: 0,
            last_closed: None,
            quitting: false,
        }
    }
}

impl<S> SpaceWindows<S> {
    /// Claim `source` for a new Space window, unless a window already has
    /// one equal to it ([`DataSource`]'s equality, by key).
    ///
    /// Keys compare exact spellings, so two spellings of one path are one
    /// data source only when they arrive as one: a path resolved through
    /// [`DataSource::folder`] or [`DataSource::sqlite_file`] (held by the
    /// tests `two_spellings_of_one_directory_are_one_data_source` and
    /// `two_spellings_of_one_file_are_one_data_source`), and an
    /// unresolved path by its exact spelling, including repeated or
    /// trailing separators. Once [`Self::take_all`] has been called, nothing
    /// more is reserved.
    pub fn reserve(&mut self, source: &DataSource) -> Reserved {
        if self.quitting {
            return Reserved::Quitting;
        }
        let key = source.key();
        if let Some((label, _)) = self
            .aggregates
            .iter()
            .find(|(_, aggregate)| aggregate.source.key() == key)
        {
            return Reserved::Existing(label.clone());
        }
        let label = format!("{SPACE_WINDOW_PREFIX}{}", self.next);
        self.next += 1;
        self.aggregates.insert(
            label.clone(),
            Aggregate {
                source: source.for_space_windows(),
                state: State::Starting,
            },
        );
        Reserved::New(label)
    }

    /// The reserved Aggregate `label` is served by `server`.
    ///
    /// # Errors
    ///
    /// Hands `server` back if `label` is not an Aggregate still starting, or
    /// once [`Self::take_all`] has been called.
    pub fn opened(&mut self, label: &str, server: S, title: &str) -> Result<(), S> {
        match self.aggregates.get_mut(label) {
            Some(aggregate) if !self.quitting && matches!(aggregate.state, State::Starting) => {
                aggregate.state = State::Open {
                    server,
                    title: title.to_owned(),
                    order: self.next_open,
                };
                self.next_open += 1;
                Ok(())
            }
            _ => Err(server),
        }
    }

    /// Forget Aggregate `label`, which did not open, answering its server if it had one.
    /// One a quit has already taken to close stays until its stop has ended
    /// ([`Self::closed`]), since that stop is still writing.
    pub fn abandon(&mut self, label: &str) -> Option<S> {
        let aggregate = self.aggregates.get(label)?;
        if matches!(aggregate.state, State::Closing(_)) {
            return None;
        }
        match self.aggregates.remove(label)?.state {
            State::Open { server, .. } => Some(server),
            State::Starting | State::Closing(_) => None,
        }
    }

    /// Begin closing window `label`.
    pub fn begin_close(&mut self, label: &str, last_visible: bool) -> Close<S> {
        let Some(aggregate) = self.aggregates.get_mut(label) else {
            return Close::NotOpen;
        };
        match std::mem::replace(&mut aggregate.state, State::Starting) {
            State::Open { server, title, .. } => {
                self.last_closed = last_visible.then(|| Entry {
                    data_source: aggregate.source.clone(),
                    title,
                });
                aggregate.state = State::Closing(Closing::by(ClosedBy::Window));
                Close::Stop {
                    server,
                    source: aggregate.source.clone(),
                }
            }
            closing @ State::Closing(_) => {
                aggregate.state = closing;
                Close::StillClosing
            }
            State::Starting => Close::NotOpen,
        }
    }

    /// Window `label`'s stop answers `written` once its last write lands.
    /// A close that has already ended, or was abandoned, keeps nothing.
    pub fn stopping(&mut self, label: &str, written: Receiver<()>) {
        if let Some(closing) = self.closing_mut(label)
            && !closing.abandoned
        {
            closing.written = Some(written);
        }
    }

    /// The presenter closed window `label` without saving: nothing waits for
    /// its last write, and a failure of it goes to standard error only.
    pub fn abandon_close(&mut self, label: &str) {
        if let Some(closing) = self.closing_mut(label) {
            closing.abandoned = true;
            closing.written = None;
        }
    }

    /// Window `label`'s last write has landed or failed, answering where a
    /// failure is reported. Its data source stays taken until [`Self::closed`].
    pub fn stopped(&mut self, label: &str) -> ReportIn {
        match self.closing_mut(label) {
            Some(closing) => {
                closing.written = None;
                if closing.by == ClosedBy::Window && !closing.abandoned {
                    ReportIn::Dialog
                } else {
                    ReportIn::StandardError
                }
            }
            None => ReportIn::StandardError,
        }
    }

    fn closing_mut(&mut self, label: &str) -> Option<&mut Closing> {
        match &mut self.aggregates.get_mut(label)?.state {
            State::Closing(closing) => Some(closing),
            State::Starting | State::Open { .. } => None,
        }
    }

    /// Window `label`'s server has stopped: its data source may be opened again.
    pub fn closed(&mut self, label: &str) {
        self.aggregates.remove(label);
    }

    /// Whether window `label`'s Aggregate is closing: its server is still being
    /// stopped, though its window may be gone.
    #[must_use]
    pub fn is_closing(&self, label: &str) -> bool {
        self.aggregates
            .get(label)
            .is_some_and(|aggregate| matches!(aggregate.state, State::Closing(_)))
    }

    /// Each Aggregate closing, by its window's label and its directory: its
    /// server is still being stopped, though its window may be gone.
    pub fn closing(&self) -> impl Iterator<Item = (&str, &DataSource)> {
        self.aggregates
            .iter()
            .filter(|(_, aggregate)| matches!(aggregate.state, State::Closing(_)))
            .map(|(label, aggregate)| (label.as_str(), &aggregate.source))
    }

    /// Whether any Aggregate's window is still to show, given `windows`, the
    /// labels of the windows open: one starting, or one open whose window is
    /// not among them yet, as [`crate::open_folder`] marks a Space open just
    /// before it creates the window.
    #[must_use]
    pub fn any_window_to_show(&self, windows: &[&str]) -> bool {
        self.aggregates
            .iter()
            .any(|(label, aggregate)| match aggregate.state {
                State::Starting => true,
                State::Open { .. } => !windows.contains(&label.as_str()),
                State::Closing(_) => false,
            })
    }

    /// Stop accepting opens and return the set to reopen once, in opening order.
    /// A quit triggered by the last window uses the remembered close, if any.
    pub fn begin_quit(&mut self, last_window: bool) -> Option<Vec<Entry>> {
        if self.quitting {
            return None;
        }
        self.quitting = true;
        if last_window && let Some(entry) = &self.last_closed {
            return Some(vec![entry.clone()]);
        }
        let mut open: Vec<_> = self
            .aggregates
            .values()
            .filter_map(|aggregate| {
                let State::Open { title, order, .. } = &aggregate.state else {
                    return None;
                };
                Some((
                    *order,
                    Entry {
                        data_source: aggregate.source.clone(),
                        title: title.clone(),
                    },
                ))
            })
            .collect();
        open.sort_unstable_by_key(|(order, _)| *order);
        Some(open.into_iter().map(|(_, entry)| entry).collect())
    }

    /// The Start window closed: a quit the window count begins from now on
    /// records the Spaces open, not the last Space window that closed.
    pub fn start_window_closed(&mut self) {
        self.last_closed = None;
    }

    /// The data source and Title of window `label`'s Aggregate, if it is
    /// open: served, neither starting nor closing.
    #[must_use]
    pub fn open_space(&self, label: &str) -> Option<(&DataSource, &str)> {
        let aggregate = self.aggregates.get(label)?;
        match &aggregate.state {
            State::Open { title, .. } => Some((&aggregate.source, title)),
            State::Starting | State::Closing(_) => None,
        }
    }

    /// A change renamed the Meta Space open in window `label`, which is now
    /// titled `title`: a quit's set to reopen records that Title, as does
    /// Recent when the window is focused again. A window not open keeps what
    /// it has.
    pub fn retitled(&mut self, label: &str, title: &str) {
        if let Some(Aggregate {
            state: State::Open { title: held, .. },
            ..
        }) = self.aggregates.get_mut(label)
        {
            title.clone_into(held);
        }
    }

    /// Whether a quit has begun ([`Self::begin_quit`] or [`Self::take_all`]),
    /// after which nothing opens.
    #[must_use]
    pub fn is_quitting(&self) -> bool {
        self.quitting
    }

    /// The keys of the Data sources open in a window: served, neither
    /// starting nor closing. One snapshot, so a caller asking about many
    /// sources reads one state of the windows and hashes each source once.
    #[must_use]
    pub fn open_keys(&self) -> HashSet<AggregateKey> {
        self.aggregates
            .values()
            .filter(|aggregate| matches!(aggregate.state, State::Open { .. }))
            .map(|aggregate| aggregate.source.key())
            .collect()
    }

    /// Whether no Aggregate is starting, open or closing.
    #[must_use]
    pub fn is_empty(&self) -> bool {
        self.aggregates.is_empty()
    }

    /// Begin closing every open Aggregate, answering each window's label, its
    /// data source and its server. A quit calls it, and from then on nothing
    /// opens, so nothing opens that the quit does not wait for. A window close
    /// already under way is reported as the quit's are, since a quit waits
    /// for every write and never for a dialog.
    pub fn take_all(&mut self) -> Vec<(String, DataSource, S)> {
        self.quitting = true;
        let mut taken = Vec::new();
        for (label, aggregate) in &mut self.aggregates {
            if let State::Closing(closing) = &mut aggregate.state {
                closing.by = ClosedBy::Quit;
            }
            if matches!(aggregate.state, State::Open { .. })
                && let State::Open { server, .. } = std::mem::replace(
                    &mut aggregate.state,
                    State::Closing(Closing::by(ClosedBy::Quit)),
                )
            {
                taken.push((label.clone(), aggregate.source.clone(), server));
            }
        }
        taken
    }

    /// Everything an exit the application was not asked about (on macOS,
    /// Quit from the Dock, or logging out) finishes before the process
    /// ends: every open Aggregate's server, taken as [`Self::take_all`]
    /// takes it, and word of every close's last write but an abandoned one.
    pub fn take_for_exit(&mut self) -> Exit<S> {
        let writing = self
            .aggregates
            .values_mut()
            .filter_map(|aggregate| match &mut aggregate.state {
                State::Closing(closing) => closing.written.take(),
                State::Starting | State::Open { .. } => None,
            })
            .collect();
        let open = self
            .take_all()
            .into_iter()
            .map(|(_label, source, server)| (source, server))
            .collect();
        Exit { open, writing }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::path::{Path, PathBuf};

    /// The folder at `path`, as `SpaceWindows` holds it.
    fn folder(path: &str) -> DataSource {
        DataSource::Folder(PathBuf::from(path))
    }

    fn label_of(reserved: Reserved) -> String {
        match reserved {
            Reserved::New(label) | Reserved::Existing(label) => label,
            Reserved::Quitting => panic!("nothing has quit"),
        }
    }

    /// Whether `source` is open in one of `space_windows`.
    fn is_open(space_windows: &SpaceWindows<&'static str>, source: &DataSource) -> bool {
        space_windows.open_keys().contains(&source.key())
    }

    /// Window state with `directory` open in a window, served by `server`.
    fn open(directory: &str, server: &'static str) -> (SpaceWindows<&'static str>, String) {
        let mut space_windows = SpaceWindows::default();
        let label = label_of(space_windows.reserve(&folder(directory)));
        assert_eq!(
            space_windows.opened(&label, server, "Space"),
            Ok(()),
            "a reserved Aggregate should take its server"
        );
        (space_windows, label)
    }

    mod given_a_postgresql_database {
        use super::*;
        use crate::database::PostgresDatabase;

        #[test]
        fn space_windows_retain_only_the_password_free_url() {
            let database = PostgresDatabase::from_form("postgres://cube@db.example/cube", "secret")
                .expect("a valid connection");
            let mut space_windows = SpaceWindows::default();
            let label = label_of(space_windows.reserve(&DataSource::Postgres(database)));
            space_windows
                .opened(&label, (), "Space")
                .expect("the window was reserved");
            let Close::Stop {
                source: DataSource::Postgres(retained),
                ..
            } = space_windows.begin_close(&label, false)
            else {
                panic!("the open window must stop its PostgreSQL database");
            };
            assert!(
                retained.connect_url().as_str() == retained.kept_url(),
                "the window state and close state may retain only the password-free URL"
            );
        }
    }

    mod given_a_directory_already_open {
        use super::*;

        #[test]
        fn opening_it_again_answers_its_window_instead_of_a_new_one() {
            let (mut space_windows, label) = open("/spaces/rust", "first");
            assert_eq!(
                space_windows.reserve(&folder("/spaces/rust")),
                Reserved::Existing(label),
                "a directory already open should be focused, not served twice"
            );
        }

        #[test]
        fn another_directory_opens_in_a_window_of_its_own() {
            let (mut space_windows, label) = open("/spaces/rust", "first");
            let other = space_windows.reserve(&folder("/spaces/go"));
            assert!(
                matches!(&other, Reserved::New(new) if *new != label),
                "a different directory should get a new window, got {other:?}"
            );
        }

        #[test]
        fn it_is_open_and_one_starting_closing_or_never_asked_for_is_not() {
            let (mut space_windows, label) = open("/spaces/rust", "first");
            assert!(is_open(&space_windows, &folder("/spaces/rust")));
            assert!(!is_open(&space_windows, &folder("/spaces/go")));
            let _starting = space_windows.reserve(&folder("/spaces/go"));
            assert!(
                !is_open(&space_windows, &folder("/spaces/go")),
                "still starting"
            );
            let _close = space_windows.begin_close(&label, false);
            assert!(!is_open(&space_windows, &folder("/spaces/rust")), "closing");
        }

        #[test]
        fn a_sqlite_file_at_an_open_folder_s_path_is_not_open() {
            let (space_windows, _label) = open("/spaces/rust", "first");
            assert!(
                !is_open(
                    &space_windows,
                    &DataSource::SqliteFile(PathBuf::from("/spaces/rust"))
                ),
                "a SQLite file is a different Data source from the folder at its path"
            );
        }

        #[test]
        fn its_window_is_to_show_until_it_is_among_those_open() {
            let mut space_windows: SpaceWindows<&str> = SpaceWindows::default();
            assert!(
                !space_windows.any_window_to_show(&[]),
                "nothing has been asked for"
            );
            let label =
                label_of(space_windows.reserve(&DataSource::folder(Path::new("/spaces/rust"))));
            assert!(
                space_windows.any_window_to_show(&[]),
                "reserved and not yet open"
            );
            assert_eq!(space_windows.opened(&label, "server", "Space"), Ok(()));
            assert!(
                space_windows.any_window_to_show(&[]),
                "open, its window not yet created"
            );
            assert!(
                !space_windows.any_window_to_show(&[label.as_str()]),
                "open in its window"
            );
            let _close = space_windows.begin_close(&label, false);
            assert!(
                !space_windows.any_window_to_show(&[]),
                "closing has no window to show"
            );
        }

        #[test]
        fn a_directory_still_starting_is_not_started_twice() {
            let mut space_windows: SpaceWindows<&str> = SpaceWindows::default();
            let label = label_of(space_windows.reserve(&folder("/spaces/rust")));
            assert_eq!(
                space_windows.reserve(&folder("/spaces/rust")),
                Reserved::Existing(label),
                "a directory whose server is starting should not start another"
            );
        }
    }

    mod given_a_window_closing {
        use super::*;

        #[test]
        fn the_first_request_stops_its_server() {
            let (mut space_windows, label) = open("/spaces/rust", "server");
            assert_eq!(
                space_windows.begin_close(&label, false),
                Close::Stop {
                    server: "server",
                    source: folder("/spaces/rust")
                },
                "closing an open Aggregate should stop its server"
            );
        }

        #[test]
        fn a_repeated_request_keeps_the_window_while_the_server_writes() {
            let (mut space_windows, label) = open("/spaces/rust", "server");
            let _ = space_windows.begin_close(&label, false);
            assert_eq!(
                space_windows.begin_close(&label, false),
                Close::StillClosing,
                "a second close request should still be held"
            );
        }

        #[test]
        fn its_directory_is_not_opened_again_until_the_server_has_stopped() {
            let (mut space_windows, label) = open("/spaces/rust", "server");
            let _ = space_windows.begin_close(&label, false);
            assert_eq!(
                space_windows.reserve(&folder("/spaces/rust")),
                Reserved::Existing(label.clone()),
                "a directory still being written should not be read by a new server"
            );
            space_windows.closed(&label);
            assert!(
                matches!(
                    space_windows.reserve(&folder("/spaces/rust")),
                    Reserved::New(_)
                ),
                "a closed directory should open again"
            );
        }

        #[test]
        fn a_closing_aggregate_is_not_stopped_again_on_quit() {
            let (mut space_windows, label) = open("/spaces/rust", "server");
            let _ = space_windows.begin_close(&label, false);
            assert!(
                space_windows.take_all().is_empty(),
                "quitting should not take a server a close already took"
            );
        }

        #[test]
        fn it_is_closing_until_its_server_has_stopped_and_no_open_aggregate_is() {
            let (mut space_windows, label) = open("/spaces/rust", "server");
            assert!(
                !space_windows.is_closing(&label),
                "an open Aggregate is not closing"
            );
            let _ = space_windows.begin_close(&label, false);
            assert!(
                space_windows.is_closing(&label),
                "its server is being stopped"
            );
            space_windows.closed(&label);
            assert!(
                !space_windows.is_closing(&label),
                "a closed Aggregate is gone"
            );
        }

        #[test]
        fn holds_an_aggregate_from_starting_until_it_has_closed() {
            let mut space_windows: SpaceWindows<&str> = SpaceWindows::default();
            assert!(space_windows.is_empty(), "nothing is open at first");
            let Reserved::New(label) = space_windows.reserve(&folder("/spaces/rust")) else {
                panic!("a new directory should be reserved");
            };
            assert!(!space_windows.is_empty(), "a starting Aggregate counts");
            space_windows.opened(&label, "server", "Space").unwrap();
            let _ = space_windows.begin_close(&label, false);
            assert!(!space_windows.is_empty(), "a closing Aggregate counts");
            space_windows.closed(&label);
            assert!(space_windows.is_empty(), "a closed Aggregate is gone");
        }

        #[test]
        fn a_window_that_is_no_aggregate_closes() {
            let mut space_windows: SpaceWindows<&str> = SpaceWindows::default();
            assert_eq!(
                space_windows.begin_close("closing-0", false),
                Close::NotOpen,
                "a question window should close at once"
            );
        }
    }

    mod given_a_close_whose_last_write_ends {
        use super::*;

        #[test]
        fn a_failure_after_a_window_close_is_shown_in_a_dialog() {
            let (mut space_windows, label) = open("/spaces/rust", "server");
            let _ = space_windows.begin_close(&label, false);
            assert_eq!(
                space_windows.stopped(&label),
                ReportIn::Dialog,
                "the presenter who closed the window should hear its last write failed"
            );
        }

        #[test]
        fn a_failure_after_a_quit_goes_to_standard_error() {
            let (mut space_windows, label) = open("/spaces/rust", "server");
            let _taken = space_windows.take_all();
            assert_eq!(
                space_windows.stopped(&label),
                ReportIn::StandardError,
                "a quit waits for the write, never for a dialog reporting it"
            );
        }

        #[test]
        fn a_failure_after_close_without_saving_goes_to_standard_error() {
            let (mut space_windows, label) = open("/spaces/rust", "server");
            let _ = space_windows.begin_close(&label, false);
            space_windows.abandon_close(&label);
            assert_eq!(
                space_windows.stopped(&label),
                ReportIn::StandardError,
                "a write the presenter gave up on is reported on standard error only (ST-122)"
            );
        }

        #[test]
        fn a_failure_of_a_window_close_a_quit_overtook_goes_to_standard_error() {
            let (mut space_windows, label) = open("/spaces/rust", "server");
            let _ = space_windows.begin_close(&label, false);
            let _taken = space_windows.take_all();
            assert_eq!(
                space_windows.stopped(&label),
                ReportIn::StandardError,
                "once a quit has begun, it waits for every write and never for a dialog"
            );
        }

        #[test]
        fn its_directory_stays_refused_until_the_report_is_done() {
            let (mut space_windows, label) = open("/spaces/rust", "server");
            let _ = space_windows.begin_close(&label, false);
            let _report = space_windows.stopped(&label);
            assert_eq!(
                space_windows.reserve(&folder("/spaces/rust")),
                Reserved::Existing(label.clone()),
                "the directory opens again only once its close has ended"
            );
            space_windows.closed(&label);
            assert!(
                matches!(
                    space_windows.reserve(&folder("/spaces/rust")),
                    Reserved::New(_)
                ),
                "a closed directory should open again"
            );
        }
    }

    mod given_a_dock_quit {
        use super::*;
        use std::sync::mpsc::channel;

        #[test]
        fn it_takes_every_open_server_and_waits_for_every_close_under_way() {
            let (mut space_windows, closing) = open("/spaces/rust", "first");
            let second = label_of(space_windows.reserve(&folder("/spaces/go")));
            space_windows.opened(&second, "second", "Space").unwrap();
            let _ = space_windows.begin_close(&closing, false);
            let (landed, written) = channel();
            space_windows.stopping(&closing, written);

            let exit = space_windows.take_for_exit();

            let open: Vec<_> = exit.open.iter().map(|(_, server)| *server).collect();
            assert_eq!(
                open,
                vec!["second"],
                "the open Aggregate is stopped by the exit"
            );
            assert_eq!(
                exit.writing.len(),
                1,
                "the closing one's write is waited for"
            );
            landed.send(()).unwrap();
            assert_eq!(
                exit.writing[0].try_recv(),
                Ok(()),
                "the signal waited for is the one its stop sends on"
            );
            assert_eq!(
                space_windows.reserve(&folder("/spaces/zig")),
                Reserved::Quitting,
                "nothing opens once the exit has collected what it waits for"
            );
        }

        #[test]
        fn it_does_not_wait_for_a_close_without_saving() {
            let (mut space_windows, label) = open("/spaces/rust", "server");
            let _ = space_windows.begin_close(&label, false);
            let (_landed, written) = channel();
            space_windows.stopping(&label, written);
            space_windows.abandon_close(&label);

            assert!(
                space_windows.take_for_exit().writing.is_empty(),
                "the presenter gave up on that write, so the exit does not wait for it"
            );
        }

        #[test]
        fn a_signal_kept_after_close_without_saving_is_not_waited_for() {
            let (mut space_windows, label) = open("/spaces/rust", "server");
            let _ = space_windows.begin_close(&label, false);
            space_windows.abandon_close(&label);
            let (_landed, written) = channel();
            space_windows.stopping(&label, written);

            assert!(
                space_windows.take_for_exit().writing.is_empty(),
                "the presenter gave up on that write before its signal came"
            );
        }

        #[test]
        fn a_stop_that_ended_before_its_signal_was_kept_is_not_waited_for() {
            let (mut space_windows, label) = open("/spaces/rust", "server");
            let _ = space_windows.begin_close(&label, false);
            let _report = space_windows.stopped(&label);
            space_windows.closed(&label);
            let (_landed, written) = channel();
            space_windows.stopping(&label, written);

            assert!(
                space_windows.take_for_exit().writing.is_empty(),
                "a close already over has nothing left to wait for"
            );
        }
    }

    mod given_a_quit_that_took_an_aggregate_whose_window_then_failed {
        use super::*;
        use std::sync::mpsc::channel;

        #[test]
        fn abandoning_it_keeps_the_close_its_stop_is_writing() {
            let (mut space_windows, label) = open("/spaces/rust", "server");
            let _taken = space_windows.take_all();
            let (_landed, written) = channel();
            space_windows.stopping(&label, written);

            assert_eq!(
                space_windows.abandon(&label),
                None,
                "the quit already took its server"
            );
            assert_eq!(
                space_windows.take_for_exit().writing.len(),
                1,
                "an exit still waits for the write its stop is making"
            );
            assert!(
                space_windows.is_closing(&label),
                "its directory stays taken until the stop has ended"
            );
        }
    }

    mod given_two_aggregates_open {
        use super::*;

        #[test]
        fn quitting_takes_every_open_server() {
            let (mut space_windows, _) = open("/spaces/rust", "first");
            let second = label_of(space_windows.reserve(&folder("/spaces/go")));
            assert_eq!(
                space_windows.opened(&second, "second", "Space"),
                Ok(()),
                "a second directory should open beside the first"
            );
            let mut taken: Vec<_> = space_windows
                .take_all()
                .into_iter()
                .map(|(_, _, s)| s)
                .collect();
            taken.sort_unstable();
            assert_eq!(
                taken,
                vec!["first", "second"],
                "quitting should stop every open Aggregate"
            );
        }
    }

    mod given_a_space_renamed_after_it_opened {
        use super::*;

        #[test]
        fn the_set_to_reopen_carries_its_new_title() {
            let (mut space_windows, label) = open("/spaces/rust", "first");
            space_windows.retitled(&label, "Renamed");
            assert_eq!(
                space_windows.open_space(&label).map(|(_, title)| title),
                Some("Renamed"),
                "focusing the window again should record the Title it shows now"
            );
            assert_eq!(
                space_windows.begin_quit(false),
                Some(vec![Entry {
                    data_source: folder("/spaces/rust"),
                    title: "Renamed".to_owned(),
                }]),
                "a quit should record the Title the window shows, not the one it opened with"
            );
        }
    }

    mod given_a_quit_begun {
        use super::*;

        #[test]
        fn opening_another_directory_is_refused() {
            let (mut space_windows, _label) = open("/spaces/rust", "first");
            let _taken = space_windows.take_all();
            assert_eq!(
                space_windows.reserve(&folder("/spaces/go")),
                Reserved::Quitting,
                "a directory opened once a quit has collected the open Aggregates would not be waited for"
            );
        }

        #[test]
        fn an_aggregate_still_starting_does_not_open() {
            let mut space_windows = SpaceWindows::default();
            let label = label_of(space_windows.reserve(&folder("/spaces/rust")));
            let _taken = space_windows.take_all();
            assert_eq!(
                space_windows.opened(&label, "late", "Space"),
                Err("late"),
                "an Aggregate that finished starting after the quit collected the open ones would not be waited for"
            );
        }
    }
}
