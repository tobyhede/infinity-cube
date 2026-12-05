//! Tests of Recent and the set to reopen: their rules, the files they are
//! kept in, and what the Start window's page is handed (Storage ST-131).
//! They include how a Space window's close ([`crate::launch::record_close`]
//! with the Aggregate registry) and a quit change the set to reopen.

#![allow(
    clippy::unwrap_used,
    clippy::expect_used,
    clippy::panic,
    reason = "a test fails by panicking"
)]

use super::*;

fn folder(path: &str) -> DataSource {
    DataSource::Folder(PathBuf::from(path))
}

fn entry(path: &str) -> Entry {
    Entry {
        data_source: folder(path),
        title: path.trim_start_matches('/').to_owned(),
    }
}

fn data_sources(recent: &[Entry]) -> Vec<DataSource> {
    recent
        .iter()
        .map(|entry| entry.data_source.clone())
        .collect()
}

mod given_a_space_that_opens {
    use super::*;

    #[test]
    fn it_goes_first_in_recent() {
        let mut recent = vec![entry("/a"), entry("/b")];
        opened(&mut recent, entry("/c"));
        assert_eq!(
            data_sources(&recent),
            [folder("/c"), folder("/a"), folder("/b")]
        );
    }

    #[test]
    fn one_already_in_recent_moves_first_and_takes_its_new_title() {
        let mut recent = vec![entry("/a"), entry("/b")];
        opened(
            &mut recent,
            Entry {
                data_source: folder("/b"),
                title: "Renamed".to_owned(),
            },
        );
        assert_eq!(data_sources(&recent), [folder("/b"), folder("/a")]);
        assert_eq!(recent[0].title, "Renamed");
    }

    #[test]
    fn recent_keeps_the_ten_most_recent() {
        let mut recent = Vec::new();
        for index in 0..12 {
            opened(&mut recent, entry(&format!("/{index}")));
        }
        assert_eq!(recent.len(), 10, "Recent holds ten at most");
        assert_eq!(recent[0].data_source, folder("/11"));
        assert_eq!(
            recent[9].data_source,
            folder("/2"),
            "the two oldest are dropped"
        );
    }
}

mod given_remove {
    use super::*;

    #[test]
    fn it_drops_that_entry_alone() {
        let mut recent = vec![entry("/a"), entry("/b"), entry("/c")];
        removed(&mut recent, &folder("/b"));
        assert_eq!(data_sources(&recent), [folder("/a"), folder("/c")]);
    }
}

mod given_the_files {
    use super::*;

    #[test]
    fn recent_and_the_set_to_reopen_read_back_as_written() {
        let directory = tempfile::tempdir().unwrap();
        let recent = vec![
            entry("/spaces/a"),
            Entry {
                data_source: DataSource::SqliteFile(PathBuf::from("/spaces/cube.db")),
                title: "Cube".to_owned(),
            },
            Entry {
                data_source: DataSource::postgres("postgres://cube@db.example.com:5432/cube")
                    .unwrap(),
                title: "Database".to_owned(),
            },
        ];
        let reopen = vec![
            entry("/spaces/a"),
            Entry {
                data_source: DataSource::SqliteFile(PathBuf::from("/x.db")),
                title: "X".to_owned(),
            },
        ];
        let kept = Kept::new(directory.path().to_path_buf());
        kept.write_recent(&recent).unwrap();
        kept.write_reopen(&reopen).unwrap();
        assert_eq!(kept.read_recent(), recent);
        assert_eq!(kept.read_reopen(), reopen);
    }

    #[test]
    fn each_entry_names_its_data_source_by_its_own_term() {
        let directory = tempfile::tempdir().unwrap();
        let kept = Kept::new(directory.path().to_path_buf());
        kept.write_recent(&[
            entry("/a"),
            Entry {
                data_source: DataSource::SqliteFile(PathBuf::from("/cube.db")),
                title: "Cube".to_owned(),
            },
            Entry {
                data_source: DataSource::postgres("postgres://cube@db/cube").unwrap(),
                title: "Database".to_owned(),
            },
        ])
        .unwrap();
        let text = std::fs::read_to_string(directory.path().join(RECENT_FILE)).unwrap();
        assert_eq!(
            serde_json::from_str::<Value>(&text).unwrap(),
            json!([
                { "dataSource": { "folder": "/a" }, "title": "a" },
                { "dataSource": { "sqliteFile": "/cube.db" }, "title": "Cube" },
                { "dataSource": { "postgresDatabase": "postgres://cube@db/cube" }, "title": "Database" },
            ])
        );
    }

    #[test]
    fn a_missing_directory_is_made_by_the_first_write() {
        let directory = tempfile::tempdir().unwrap();
        let kept = Kept::new(directory.path().join("not").join("yet"));
        assert!(kept.read_recent().is_empty(), "a missing list is empty");
        assert!(kept.read_reopen().is_empty(), "a missing set is empty");
        kept.write_recent(&[entry("/a")]).unwrap();
        assert_eq!(data_sources(&kept.read_recent()), [folder("/a")]);
    }

    #[test]
    fn with_no_data_directory_nothing_is_read_or_written() {
        // The working directory a test runs in, which a data directory that
        // cannot be named must never stand in for.
        let kept = Kept::nowhere();
        let (recents, reopen) = RecentSpaces::load(kept.clone());
        assert!(reopen.is_empty(), "with no data directory the set is empty");
        recents.opened(folder("/a"), PathBuf::from("/a"), "A");
        recents.asked_for(&folder("/a"), Path::new("/a"), None);
        recents.quit_began();
        assert!(
            kept.read_recent().is_empty(),
            "with no data directory Recent is empty"
        );
        for file in [RECENT_FILE, REOPEN_FILE] {
            assert!(
                !Path::new(file).exists(),
                "{file} should not be written to the working directory",
            );
        }
    }

    #[test]
    fn a_corrupt_or_unreadable_list_is_an_empty_one() {
        let directory = tempfile::tempdir().unwrap();
        let kept = Kept::new(directory.path().to_path_buf());
        std::fs::write(directory.path().join(RECENT_FILE), "{ not json").unwrap();
        // A directory where the file goes cannot be read as one.
        std::fs::create_dir(directory.path().join(REOPEN_FILE)).unwrap();
        assert!(kept.read_recent().is_empty());
        assert!(kept.read_reopen().is_empty());
    }

    #[test]
    fn an_entry_it_cannot_read_is_skipped_and_the_rest_kept() {
        let directory = tempfile::tempdir().unwrap();
        let kept = Kept::new(directory.path().to_path_buf());
        std::fs::write(
            directory.path().join(RECENT_FILE),
            r#"[{"dataSource":{"floppy":"/a"},"title":"A"},
                {"dataSource":{"folder":"/b"},"title":"B"},
                {"dataSource":{"folder":"/c","sqliteFile":"/c"},"title":"C"},
                {"kind":"folder","location":"/d","title":"D"},
                {"dataSource":{"folder":"/e"}}]"#,
        )
        .unwrap();
        assert_eq!(data_sources(&kept.read_recent()), [folder("/b")]);
    }

    #[test]
    fn more_than_ten_read_back_as_the_first_ten() {
        let directory = tempfile::tempdir().unwrap();
        let kept = Kept::new(directory.path().to_path_buf());
        let many: Vec<Entry> = (0..12).map(|index| entry(&format!("/{index}"))).collect();
        kept.write_recent(&many).unwrap();
        assert_eq!(kept.read_recent().len(), 10);
    }
}

mod given_a_postgresql_database {
    use super::*;

    const URL: &str = "postgres://cube:hunter2@db.example.com:5432/cube?password=letmein&sslpassword=keyphrase&sslmode=require";

    fn secrets() -> [&'static str; 3] {
        ["hunter2", "letmein", "keyphrase"]
    }

    #[test]
    fn it_is_kept_by_its_url_without_any_password() {
        let data_source = DataSource::postgres(URL).unwrap();
        assert_eq!(
            data_source.location(),
            "postgres://cube@db.example.com:5432/cube?sslmode=require"
        );
    }

    #[test]
    fn neither_list_nor_the_page_holds_a_password_or_passphrase() {
        let directory = tempfile::tempdir().unwrap();
        let kept = Kept::new(directory.path().to_path_buf());
        let data_source = DataSource::postgres(URL).unwrap();
        kept.write_recent(&[Entry {
            data_source: data_source.clone(),
            title: "cube".to_owned(),
        }])
        .unwrap();
        let kept_entry = Entry {
            data_source: data_source.clone(),
            title: "cube".to_owned(),
        };
        kept.write_reopen(std::slice::from_ref(&kept_entry))
            .unwrap();
        let page = recents_page(
            &kept.read_recent(),
            &[(kept_entry, Problem::NeedsPassword)],
            |_| false,
        )
        .to_string();
        for file in [RECENT_FILE, REOPEN_FILE] {
            let text = std::fs::read_to_string(directory.path().join(file)).unwrap();
            for secret in secrets() {
                assert!(!text.contains(secret), "{file} holds {secret}: {text}");
            }
        }
        for secret in secrets() {
            assert!(!page.contains(secret), "the page holds {secret}: {page}");
        }
    }

    #[test]
    fn one_written_with_a_password_by_hand_is_read_without_it() {
        let directory = tempfile::tempdir().unwrap();
        let kept = Kept::new(directory.path().to_path_buf());
        std::fs::write(
            directory.path().join(REOPEN_FILE),
            serde_json::json!([{ "dataSource": { "postgresDatabase": URL } }]).to_string(),
        )
        .unwrap();
        let read = kept.read_reopen();
        assert_eq!(read.len(), 1);
        for secret in secrets() {
            assert!(!read[0].data_source.location().contains(secret));
        }
    }
}

/// A Space window's close goes through [`crate::launch::record_close`] and
/// the Aggregate registry, as `main.rs` drives them, and the set to reopen
/// is read back after each close and quit.
mod given_a_desktop_quit {
    use super::*;
    use crate::aggregates::{Close, Registry, Reserved};
    use crate::launch::record_close;
    use crate::menu::Platform;

    struct Windows {
        registry: Registry<()>,
        recent: RecentSpaces,
        kept: Kept,
        _directory: tempfile::TempDir,
    }

    impl Windows {
        fn new() -> Self {
            let directory = tempfile::tempdir().unwrap();
            let kept = Kept::new(directory.path().to_owned());
            kept.write_reopen(&[entry("/previous")]).unwrap();
            let (recent, _) = RecentSpaces::load(kept.clone());
            Self {
                registry: Registry::default(),
                recent,
                kept,
                _directory: directory,
            }
        }

        fn reserve(&mut self, path: &str) -> String {
            let Reserved::New(label) = self.registry.reserve(&folder(path)) else {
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
            self.registry.opened(label, ()).unwrap();
            let entry = entry(path);
            self.recent
                .opened(entry.data_source, path.into(), &entry.title);
        }

        /// The start reserved as `label` fails: its window never opens.
        fn abandon_start(&mut self, label: &str) {
            assert!(
                self.registry.abandon(label).is_none(),
                "{label} was still starting, so it had no server"
            );
            assert!(!self.registry.any_starting(), "nothing is left starting");
        }

        fn close(&mut self, platform: Platform, label: &str, path: &str, visible: &[&str]) {
            assert!(
                matches!(self.registry.begin_close(label), Close::Stop { .. }),
                "{label} is an open Space window, so its close stops its server"
            );
            record_close(
                platform,
                visible.iter().copied(),
                &mut self.registry,
                &self.recent,
                &folder(path),
            );
            self.registry.closed(label);
        }

        /// Close `/closed`, the last visible window, while `/starting` is
        /// still starting; returns the label reserved for `/starting`.
        fn close_while_another_starts(&mut self) -> String {
            let closing = self.open("/closed");
            let starting = self.reserve("/starting");
            self.close(Platform::Other, &closing, "/closed", &[&closing]);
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
        windows.close(Platform::Other, &z, "/z", &[&z, &middle, &a]);
        windows.close(Platform::Other, &a, "/a", &[&middle, &a]);
        assert_eq!(
            windows.kept.read_reopen(),
            [entry("/previous")],
            "a close with another window visible begins no quit"
        );
        windows.close(Platform::Other, &middle, "/middle", &[&middle]);
        assert_eq!(windows.kept.read_reopen(), [entry("/middle")]);
    }

    /// `open_folder`'s tests cover the same last close through `open`; this
    /// one drives `record_close` and also shows that the later exit leaves
    /// the set to reopen as the first quit recorded it.
    #[test]
    fn the_last_window_quit_keeps_only_the_remembered_window() {
        let mut windows = Windows::new();
        let starting = windows.close_while_another_starts();
        windows.finish_start(&starting, "/starting");
        windows.recent.last_window_quit();
        assert_eq!(windows.kept.read_reopen(), [entry("/closed")]);
        windows.recent.quit_began();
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
        windows.recent.start_window_closed();
        windows.recent.last_window_quit();
        assert!(windows.kept.read_reopen().is_empty());
    }

    #[test]
    fn closing_with_another_window_visible_forgets_the_last_visible_space() {
        let mut windows = Windows::new();
        let starting = windows.close_while_another_starts();
        windows.abandon_start(&starting);
        let remaining = windows.open("/remaining");
        let closing = windows.open("/next");
        windows.close(Platform::Other, &closing, "/next", &[&remaining, &closing]);
        windows.recent.last_window_quit();
        assert_eq!(windows.kept.read_reopen(), [entry("/remaining")]);
    }

    #[test]
    fn an_exit_requested_with_a_code_or_an_unasked_exit_records_only_open_windows() {
        let mut windows = Windows::new();
        let starting = windows.close_while_another_starts();
        windows.abandon_start(&starting);
        windows.open("/open");
        windows.recent.quit_began();
        assert_eq!(windows.kept.read_reopen(), [entry("/open")]);
    }

    #[test]
    fn the_last_close_on_macos_leaves_the_previous_set_until_quit() {
        let mut windows = Windows::new();
        let closing = windows.open("/closed");
        windows.close(Platform::MacOs, &closing, "/closed", &[&closing]);
        assert_eq!(windows.kept.read_reopen(), [entry("/previous")]);
        windows.recent.quit_began();
        assert!(windows.kept.read_reopen().is_empty());
    }
}

mod given_the_recent_spaces {
    use super::*;

    fn kept() -> (tempfile::TempDir, Kept) {
        let directory = tempfile::tempdir().unwrap();
        let kept = Kept::new(directory.path().to_path_buf());
        (directory, kept)
    }

    /// `name` opened in a window by an explicit request: File › Open…, the
    /// Start window, or the command line.
    fn asked_for(recents: &RecentSpaces, name: &str) {
        recents.opened(folder(name), PathBuf::from(name), name);
        recents.asked_for(&folder(name), Path::new(name), None);
    }

    #[test]
    fn a_launch_reads_the_set_to_reopen_and_keeps_it() {
        let (_directory, kept) = kept();
        kept.write_reopen(&[entry("/a"), entry("/b")]).unwrap();
        let (recents, reopen) = RecentSpaces::load(kept.clone());
        assert_eq!(reopen, [entry("/a"), entry("/b")]);
        recents.opened(folder("/b"), PathBuf::from("/b"), "b");
        assert_eq!(
            kept.read_reopen(),
            [entry("/a"), entry("/b")],
            "a restore cut short tries the same set again at the next launch"
        );
    }

    #[test]
    fn a_quit_records_the_spaces_open_when_it_began() {
        let (_directory, kept) = kept();
        let (recents, _reopen) = RecentSpaces::load(kept.clone());
        for name in ["/a", "/b", "/c"] {
            recents.opened(folder(name), PathBuf::from(name), name);
        }
        recents.closing(Path::new("/b"));
        recents.quit_began();
        assert_eq!(
            kept.read_reopen(),
            [
                Entry {
                    data_source: folder("/a"),
                    title: "/a".to_owned()
                },
                Entry {
                    data_source: folder("/c"),
                    title: "/c".to_owned()
                },
            ]
        );
    }

    #[test]
    fn the_close_that_begins_a_quit_keeps_its_space_in_the_set() {
        let (_directory, kept) = kept();
        let (recents, _reopen) = RecentSpaces::load(kept.clone());
        recents.opened(folder("/a"), PathBuf::from("/a"), "A");
        recents.quit_began();
        recents.closing(Path::new("/a"));
        recents.quit_began();
        assert_eq!(
            data_sources(&kept.read_reopen()),
            [folder("/a")],
            "the quit's later steps do not record it again without the closed window"
        );
    }

    #[test]
    fn three_opened_in_turn_and_closed_on_macos_are_recent_and_none_reopens() {
        let (_directory, kept) = kept();
        kept.write_reopen(&[entry("/old")]).unwrap();
        let (recents, _reopen) = RecentSpaces::load(kept.clone());
        for name in ["/a", "/b", "/c"] {
            asked_for(&recents, name);
        }
        for name in ["/a", "/b", "/c"] {
            recents.closing(Path::new(name));
        }
        recents.quit_began();
        assert_eq!(
            data_sources(&kept.read_recent()),
            [folder("/c"), folder("/b"), folder("/a")]
        );
        assert!(kept.read_reopen().is_empty());
    }

    #[test]
    fn a_space_reopened_at_launch_leaves_recent_s_order_as_it_was() {
        let (_directory, kept) = kept();
        kept.write_recent(&[entry("/a"), entry("/b")]).unwrap();
        let (recents, _reopen) = RecentSpaces::load(kept.clone());
        recents.opened(folder("/b"), PathBuf::from("/b"), "B");
        assert_eq!(
            data_sources(&kept.read_recent()),
            [folder("/a"), folder("/b")]
        );
        assert_eq!(
            recents.page(|_| false)[0]["dataSource"]["folder"],
            "/a",
            "the page keeps the order too"
        );
    }

    #[test]
    fn asking_for_a_space_already_open_moves_it_first_with_its_window_s_title() {
        let (_directory, kept) = kept();
        kept.write_recent(&[entry("/a"), entry("/b")]).unwrap();
        let (recents, _reopen) = RecentSpaces::load(kept.clone());
        recents.opened(folder("/b"), PathBuf::from("/b"), "Bee");
        recents.asked_for(&folder("/b"), Path::new("/b"), None);
        let recent = kept.read_recent();
        assert_eq!(data_sources(&recent), [folder("/b"), folder("/a")]);
        assert_eq!(recent[0].title, "Bee");
    }

    #[test]
    fn remove_drops_an_entry_and_why_it_was_skipped_and_leaves_the_set() {
        let (_directory, kept) = kept();
        let directory = tempfile::tempdir().unwrap();
        let present = DataSource::Folder(directory.path().to_path_buf());
        let present_entry = Entry {
            data_source: present.clone(),
            title: "P".to_owned(),
        };
        kept.write_recent(std::slice::from_ref(&present_entry))
            .unwrap();
        kept.write_reopen(std::slice::from_ref(&present_entry))
            .unwrap();
        let (recents, _reopen) = RecentSpaces::load(kept.clone());
        recents.skipped(vec![(
            present_entry.clone(),
            Problem::NotOpened("no".to_owned()),
        )]);
        assert_eq!(recents.page(|_| false)[0]["problem"]["reason"], "no");
        recents.remove(&present).unwrap();
        assert!(kept.read_recent().is_empty());
        assert_eq!(recents.page(|_| false), serde_json::json!([]));
        assert_eq!(
            kept.read_reopen(),
            [present_entry],
            "Remove affects only Recent"
        );
    }

    #[test]
    fn a_skipped_space_outside_recent_is_listed_after_it() {
        let (_directory, kept) = kept();
        let recent: Vec<Entry> = (0..10).map(|index| entry(&format!("/{index}"))).collect();
        kept.write_recent(&recent).unwrap();
        let (recents, _reopen) = RecentSpaces::load(kept);
        let database = Entry {
            data_source: DataSource::postgres("postgres://cube@db.example.com/cube").unwrap(),
            title: "Cube".to_owned(),
        };
        recents.skipped(vec![(database, Problem::NeedsPassword)]);
        let page = recents.page(|_| false);
        let page = page.as_array().unwrap();
        assert_eq!(page.len(), 11, "every skipped Space is accounted for");
        assert_eq!(page[10]["title"], "Cube");
        assert_eq!(
            page[10]["dataSource"],
            serde_json::json!({ "postgresDatabase": "postgres://cube@db.example.com/cube" })
        );
        assert_eq!(page[10]["problem"]["kind"], "failed");
    }

    #[test]
    fn one_database_opened_by_two_urls_is_one_entry_kept_by_the_newer_url() {
        let (_directory, kept) = kept();
        let (recents, _reopen) = RecentSpaces::load(kept.clone());
        let required =
            DataSource::postgres("postgres://cube@db.example.com/cube?sslmode=require").unwrap();
        let disabled =
            DataSource::postgres("postgres://cube@db.example.com/cube?sslmode=disable").unwrap();
        let registered = required.spelling();
        assert_eq!(disabled.spelling(), registered);
        recents.opened(required.clone(), registered.clone(), "cube");
        recents.asked_for(&required, &registered, None);
        recents.asked_for(&disabled, &registered, None);
        assert_eq!(data_sources(&kept.read_recent()), [disabled]);
    }

    #[test]
    fn a_space_open_in_a_window_is_marked_open() {
        let (_directory, kept) = kept();
        let (recents, _reopen) = RecentSpaces::load(kept);
        asked_for(&recents, "/a");
        let page = recents.page(|registered| registered == Path::new("/a"));
        assert_eq!(page[0]["open"], true);
    }
}

mod given_the_page {
    use super::*;
    use serde_json::json;

    #[test]
    fn each_entry_carries_its_data_source_and_title_most_recent_first() {
        let directory = tempfile::tempdir().unwrap();
        let space = directory.path().join("space");
        std::fs::create_dir(&space).unwrap();
        let file = directory.path().join("cube.db");
        std::fs::write(&file, "").unwrap();
        let recent = vec![
            Entry {
                data_source: DataSource::Folder(space.clone()),
                title: "Space".to_owned(),
            },
            Entry {
                data_source: DataSource::SqliteFile(file.clone()),
                title: "Cube".to_owned(),
            },
            Entry {
                data_source: DataSource::postgres("postgres://cube@db/cube").unwrap(),
                title: "Database".to_owned(),
            },
        ];
        assert_eq!(
            recents_page(&recent, &[], |data_source| *data_source
                == DataSource::Folder(space.clone())),
            json!([
                { "dataSource": { "folder": space.display().to_string() }, "title": "Space", "open": true },
                { "dataSource": { "sqliteFile": file.display().to_string() }, "title": "Cube" },
                { "dataSource": { "postgresDatabase": "postgres://cube@db/cube" }, "title": "Database" },
            ])
        );
    }

    #[test]
    fn refreshing_recent_recognizes_an_existing_folder_holding_no_space() {
        let dir = tempfile::tempdir().unwrap();
        let row = Entry {
            data_source: DataSource::folder(dir.path()),
            title: "Deck".to_owned(),
        };
        assert_eq!(
            recents_page(&[row], &[], |_| false)[0]["problem"]["reason"],
            "This folder holds no Space."
        );
    }

    #[test]
    fn a_folder_or_file_that_is_gone_says_so() {
        let recent = vec![
            entry("/no/such/space"),
            Entry {
                data_source: DataSource::SqliteFile(PathBuf::from("/no/such/cube.db")),
                title: "Cube".to_owned(),
            },
        ];
        let page = recents_page(&recent, &[], |_| false);
        assert_eq!(
            page[0]["problem"],
            json!({ "kind": "gone", "reason": "This folder is no longer there." })
        );
        assert_eq!(
            page[1]["problem"],
            json!({ "kind": "gone", "reason": "This SQLite file is no longer there." })
        );
    }

    #[test]
    fn one_that_did_not_open_at_launch_says_why() {
        let directory = tempfile::tempdir().unwrap();
        let recent = vec![
            Entry {
                data_source: DataSource::Folder(directory.path().to_path_buf()),
                title: "Space".to_owned(),
            },
            Entry {
                data_source: DataSource::postgres("postgres://cube@db/cube").unwrap(),
                title: "Database".to_owned(),
            },
        ];
        let problems = [
            (
                recent[0].clone(),
                Problem::NotOpened("It is broken.".to_owned()),
            ),
            (recent[1].clone(), Problem::NeedsPassword),
        ];
        let page = recents_page(&recent, &problems, |_| false);
        assert_eq!(
            page[0]["problem"],
            json!({ "kind": "failed", "reason": "It is broken." })
        );
        assert_eq!(
            page[1]["problem"],
            json!({
                "kind": "failed",
                "reason": "This database needs its password, so it was not opened at launch."
            })
        );
    }
}

mod given_a_path_it_cannot_look_at {
    use super::*;

    #[test]
    fn a_file_where_a_folder_on_the_path_should_be_is_gone() {
        let directory = tempfile::tempdir().unwrap();
        let file = directory.path().join("file");
        std::fs::write(&file, "").unwrap();
        assert_eq!(
            DataSource::Folder(file.join("space")).gone(),
            Some("This folder is no longer there.")
        );
        assert_eq!(
            DataSource::SqliteFile(file.join("cube.db")).gone(),
            Some("This SQLite file is no longer there.")
        );
    }

    /// A folder below one the shell may not search is still there, so
    /// opening it says why rather than Recent calling it gone.
    #[cfg(unix)]
    #[test]
    fn one_below_a_folder_it_may_not_search_is_not_gone() {
        use std::os::unix::fs::PermissionsExt;

        let directory = tempfile::tempdir().unwrap();
        let locked = directory.path().join("locked");
        let space = locked.join("space");
        let file = locked.join("cube.db");
        std::fs::create_dir_all(&space).unwrap();
        std::fs::write(&file, "").unwrap();
        std::fs::set_permissions(&locked, std::fs::Permissions::from_mode(0o000)).unwrap();
        let folder_gone = DataSource::Folder(space).gone();
        let file_gone = DataSource::SqliteFile(file).gone();
        // Searchable again, so the temporary directory can be removed.
        std::fs::set_permissions(&locked, std::fs::Permissions::from_mode(0o755)).unwrap();
        assert_eq!(folder_gone, None, "a folder it cannot look at is not gone");
        assert_eq!(
            file_gone, None,
            "a SQLite file it cannot look at is not gone"
        );
    }
}

mod given_a_path_that_is_not_utf_8 {
    use super::*;

    #[cfg(unix)]
    #[test]
    fn recent_and_the_set_to_reopen_keep_the_exact_path() {
        use std::ffi::OsStr;
        use std::os::unix::ffi::OsStrExt;

        let directory = tempfile::tempdir().unwrap();
        let kept = Kept::new(directory.path().to_path_buf());
        let path = PathBuf::from(OsStr::from_bytes(b"/spaces/caf\xe9"));
        let data_source = DataSource::Folder(path.clone());
        assert_eq!(
            DataSource::from_value(&data_source.to_value()),
            Some(data_source.clone())
        );
        let (recents, _reopen) = RecentSpaces::load(kept.clone());
        recents.opened(data_source.clone(), path.clone(), "Cafe");
        recents.asked_for(&data_source, &path, None);
        recents.quit_began();
        assert_eq!(
            data_sources(&kept.read_recent()),
            std::slice::from_ref(&data_source)
        );
        assert_eq!(data_sources(&kept.read_reopen()), [data_source]);
    }
}

mod given_another_write {
    use super::*;

    /// Each write goes through a file of its own, so what another write left
    /// beside the list, as one of the shell's processes writing at once
    /// would, neither stops nor spoils it.
    #[test]
    fn what_it_left_beside_the_list_does_not_stop_a_write() {
        let directory = tempfile::tempdir().unwrap();
        let kept = Kept::new(directory.path().to_path_buf());
        std::fs::create_dir(directory.path().join(format!("{RECENT_FILE}.partial"))).unwrap();
        kept.write_recent(&[entry("/a")]).unwrap();
        kept.write_recent(&[entry("/b"), entry("/a")]).unwrap();
        assert_eq!(
            data_sources(&kept.read_recent()),
            [folder("/b"), folder("/a")]
        );
        let left: Vec<_> = std::fs::read_dir(directory.path())
            .unwrap()
            .map(|file| file.unwrap().file_name())
            .filter(|name| name.to_string_lossy().ends_with(".partial"))
            .collect();
        assert_eq!(
            left.len(),
            1,
            "a write leaves no file of its own behind: {left:?}"
        );
    }
}

mod given_two_processes {
    use super::*;

    fn kept() -> (tempfile::TempDir, Kept) {
        let directory = tempfile::tempdir().unwrap();
        let kept = Kept::new(directory.path().to_path_buf());
        (directory, kept)
    }

    #[test]
    fn a_removal_one_kept_is_not_undone_by_the_other_opening_a_space() {
        let (_directory, kept) = kept();
        kept.write_recent(&[entry("/x")]).unwrap();
        let (first, _reopen) = RecentSpaces::load(kept.clone());
        let (second, _reopen) = RecentSpaces::load(kept.clone());
        first.remove(&folder("/x")).unwrap();
        second.opened(folder("/y"), PathBuf::from("/y"), "y");
        second.asked_for(&folder("/y"), Path::new("/y"), None);
        assert_eq!(data_sources(&kept.read_recent()), [folder("/y")]);
    }

    #[test]
    fn a_space_one_added_is_not_dropped_by_the_other_removing_another() {
        let (_directory, kept) = kept();
        kept.write_recent(&[entry("/x")]).unwrap();
        let (first, _reopen) = RecentSpaces::load(kept.clone());
        let (second, _reopen) = RecentSpaces::load(kept.clone());
        first.opened(folder("/y"), PathBuf::from("/y"), "y");
        first.asked_for(&folder("/y"), Path::new("/y"), None);
        second.remove(&folder("/x")).unwrap();
        assert_eq!(data_sources(&kept.read_recent()), [folder("/y")]);
    }
}

mod given_no_data_directory {
    use super::*;

    /// A removal takes effect once it is kept (ADR 0189), and with no data
    /// directory nothing is, so the page keeps the entry.
    #[test]
    fn remove_says_it_kept_nothing_and_leaves_recent_as_it_was() {
        let (recents, _reopen) = RecentSpaces::load(Kept::nowhere());
        recents.opened(folder("/a"), PathBuf::from("/a"), "A");
        recents.asked_for(&folder("/a"), Path::new("/a"), None);
        assert!(
            recents.remove(&folder("/a")).is_err(),
            "a removal with nowhere to keep it should not be reported kept"
        );
        assert_eq!(recents.page(|_| false)[0]["title"], "A");
    }
}
