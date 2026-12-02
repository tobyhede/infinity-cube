//! Tests of Recent and the set to reopen: their rules, the files they are
//! kept in, and what the Start window's page is handed (Storage ST-131).

#![allow(
    clippy::unwrap_used,
    clippy::expect_used,
    clippy::panic,
    reason = "a test fails by panicking"
)]

use super::*;

fn folder(path: &str) -> Place {
    Place::Folder(PathBuf::from(path))
}

fn entry(path: &str) -> Entry {
    Entry {
        place: folder(path),
        title: path.trim_start_matches('/').to_owned(),
    }
}

fn places(recent: &[Entry]) -> Vec<Place> {
    recent.iter().map(|entry| entry.place.clone()).collect()
}

mod given_a_space_that_opens {
    use super::*;

    #[test]
    fn it_goes_first_in_recent() {
        let mut recent = vec![entry("/a"), entry("/b")];
        opened(&mut recent, entry("/c"));
        assert_eq!(places(&recent), [folder("/c"), folder("/a"), folder("/b")]);
    }

    #[test]
    fn one_already_in_recent_moves_first_and_takes_its_new_title() {
        let mut recent = vec![entry("/a"), entry("/b")];
        opened(
            &mut recent,
            Entry {
                place: folder("/b"),
                title: "Renamed".to_owned(),
            },
        );
        assert_eq!(places(&recent), [folder("/b"), folder("/a")]);
        assert_eq!(recent[0].title, "Renamed");
    }

    #[test]
    fn recent_keeps_the_ten_most_recent() {
        let mut recent = Vec::new();
        for index in 0..12 {
            opened(&mut recent, entry(&format!("/{index}")));
        }
        assert_eq!(recent.len(), 10, "Recent holds ten at most");
        assert_eq!(recent[0].place, folder("/11"));
        assert_eq!(recent[9].place, folder("/2"), "the two oldest are dropped");
    }
}

mod given_remove {
    use super::*;

    #[test]
    fn it_drops_that_entry_alone() {
        let mut recent = vec![entry("/a"), entry("/b"), entry("/c")];
        removed(&mut recent, &folder("/b"));
        assert_eq!(places(&recent), [folder("/a"), folder("/c")]);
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
                place: Place::SqliteFile(PathBuf::from("/spaces/cube.db")),
                title: "Cube".to_owned(),
            },
            Entry {
                place: Place::postgres("postgres://cube@db.example.com:5432/cube").unwrap(),
                title: "Database".to_owned(),
            },
        ];
        let reopen = vec![
            folder("/spaces/a"),
            Place::SqliteFile(PathBuf::from("/x.db")),
        ];
        let kept = Kept::new(directory.path().to_path_buf());
        kept.write_recent(&recent).unwrap();
        kept.write_reopen(&reopen).unwrap();
        assert_eq!(kept.read_recent(), recent);
        assert_eq!(kept.read_reopen(), reopen);
    }

    #[test]
    fn a_missing_directory_is_made_by_the_first_write() {
        let directory = tempfile::tempdir().unwrap();
        let kept = Kept::new(directory.path().join("not").join("yet"));
        assert!(kept.read_recent().is_empty(), "a missing list is empty");
        assert!(kept.read_reopen().is_empty(), "a missing set is empty");
        kept.write_recent(&[entry("/a")]).unwrap();
        assert_eq!(places(&kept.read_recent()), [folder("/a")]);
    }

    #[test]
    fn with_no_data_directory_nothing_is_read_or_written() {
        // The working directory a test runs in, which a data directory that
        // cannot be named must never stand in for.
        let kept = Kept::nowhere();
        let (recents, reopen) = RecentSpaces::load(kept.clone());
        assert!(reopen.is_empty(), "with no data directory the set is empty");
        recents.opened(folder("/a"), PathBuf::from("/a"), "A");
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
            r#"[{"kind":"floppy","location":"/a","title":"A"},
                {"kind":"folder","location":"/b","title":"B"},
                {"kind":"folder"}]"#,
        )
        .unwrap();
        assert_eq!(places(&kept.read_recent()), [folder("/b")]);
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
        let place = Place::postgres(URL).unwrap();
        assert_eq!(
            place.location(),
            "postgres://cube@db.example.com:5432/cube?sslmode=require"
        );
    }

    #[test]
    fn neither_list_nor_the_page_holds_a_password_or_passphrase() {
        let directory = tempfile::tempdir().unwrap();
        let kept = Kept::new(directory.path().to_path_buf());
        let place = Place::postgres(URL).unwrap();
        kept.write_recent(&[Entry {
            place: place.clone(),
            title: "cube".to_owned(),
        }])
        .unwrap();
        kept.write_reopen(std::slice::from_ref(&place)).unwrap();
        let page = recents_page(
            &kept.read_recent(),
            &[(place.clone(), Problem::NeedsPassword)],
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
            serde_json::json!([{ "kind": "postgres", "location": URL }]).to_string(),
        )
        .unwrap();
        let read = kept.read_reopen();
        assert_eq!(read.len(), 1);
        for secret in secrets() {
            assert!(!read[0].location().contains(secret));
        }
    }
}

mod given_the_recent_spaces {
    use super::*;

    fn kept() -> (tempfile::TempDir, Kept) {
        let directory = tempfile::tempdir().unwrap();
        let kept = Kept::new(directory.path().to_path_buf());
        (directory, kept)
    }

    #[test]
    fn a_launch_takes_the_set_to_reopen_and_keeps_it_empty_until_a_space_opens() {
        let (_directory, kept) = kept();
        kept.write_reopen(&[folder("/a"), folder("/b")]).unwrap();
        let (recents, reopen) = RecentSpaces::load(kept.clone());
        assert_eq!(reopen, [folder("/a"), folder("/b")]);
        assert!(
            kept.read_reopen().is_empty(),
            "a Space that does not reopen is not reopened by the launch after"
        );
        recents.opened(folder("/b"), PathBuf::from("/b"), "B");
        assert_eq!(kept.read_reopen(), [folder("/b")]);
    }

    #[test]
    fn three_opened_in_turn_and_closed_on_macos_are_recent_and_none_reopens() {
        let (_directory, kept) = kept();
        let (recents, _reopen) = RecentSpaces::load(kept.clone());
        for name in ["/a", "/b", "/c"] {
            recents.opened(folder(name), PathBuf::from(name), name);
        }
        for name in ["/a", "/b", "/c"] {
            recents.closing(Path::new(name), false);
        }
        assert_eq!(
            places(&kept.read_recent()),
            [folder("/c"), folder("/b"), folder("/a")]
        );
        assert!(kept.read_reopen().is_empty());
    }

    #[test]
    fn the_close_that_begins_a_quit_keeps_its_space_in_the_set() {
        let (_directory, kept) = kept();
        let (recents, _reopen) = RecentSpaces::load(kept.clone());
        recents.opened(folder("/a"), PathBuf::from("/a"), "A");
        recents.closing(Path::new("/a"), true);
        assert_eq!(kept.read_reopen(), [folder("/a")]);
    }

    #[test]
    fn remove_drops_an_entry_and_why_it_was_skipped() {
        let (_directory, kept) = kept();
        let (recents, _reopen) = RecentSpaces::load(kept.clone());
        let directory = tempfile::tempdir().unwrap();
        let present = Place::Folder(directory.path().to_path_buf());
        recents.opened(present.clone(), directory.path().to_path_buf(), "P");
        recents.closing(directory.path(), false);
        recents.skipped(vec![(present.clone(), Problem::NotOpened("no".to_owned()))]);
        assert_eq!(recents.page(|_| false)[0]["problem"]["reason"], "no");
        recents.remove(&present);
        assert!(kept.read_recent().is_empty());
        assert_eq!(recents.page(|_| false), serde_json::json!([]));
    }

    #[test]
    fn one_database_opened_by_two_urls_is_one_entry_kept_by_the_newer_url() {
        let (_directory, kept) = kept();
        let (recents, _reopen) = RecentSpaces::load(kept.clone());
        let required =
            Place::postgres("postgres://cube@db.example.com/cube?sslmode=require").unwrap();
        let disabled =
            Place::postgres("postgres://cube@db.example.com/cube?sslmode=disable").unwrap();
        let registered = required.registered_as().unwrap();
        assert_eq!(disabled.registered_as(), Some(registered.clone()));
        recents.opened(required, registered.clone(), "cube");
        recents.opened(disabled.clone(), registered, "cube");
        assert_eq!(places(&kept.read_recent()), [disabled]);
    }

    #[test]
    fn a_space_open_in_a_window_is_marked_open() {
        let (_directory, kept) = kept();
        let (recents, _reopen) = RecentSpaces::load(kept);
        recents.opened(folder("/a"), PathBuf::from("/a"), "A");
        let page = recents.page(|registered| registered == Path::new("/a"));
        assert_eq!(page[0]["open"], true);
    }
}

mod given_the_page {
    use super::*;
    use serde_json::json;

    #[test]
    fn each_entry_carries_its_kind_title_and_location_most_recent_first() {
        let directory = tempfile::tempdir().unwrap();
        let space = directory.path().join("space");
        std::fs::create_dir(&space).unwrap();
        let file = directory.path().join("cube.db");
        std::fs::write(&file, "").unwrap();
        let recent = vec![
            Entry {
                place: Place::Folder(space.clone()),
                title: "Space".to_owned(),
            },
            Entry {
                place: Place::SqliteFile(file.clone()),
                title: "Cube".to_owned(),
            },
            Entry {
                place: Place::postgres("postgres://cube@db/cube").unwrap(),
                title: "Database".to_owned(),
            },
        ];
        assert_eq!(
            recents_page(&recent, &[], |place| *place == Place::Folder(space.clone())),
            json!([
                { "kind": "folder", "title": "Space", "folder": space.display().to_string(), "open": true },
                { "kind": "sqlite", "title": "Cube", "folder": file.display().to_string() },
                { "kind": "postgres", "title": "Database", "folder": "postgres://cube@db/cube" },
            ])
        );
    }

    #[test]
    fn a_folder_or_file_that_is_gone_says_so() {
        let recent = vec![
            entry("/no/such/space"),
            Entry {
                place: Place::SqliteFile(PathBuf::from("/no/such/cube.db")),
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
                place: Place::Folder(directory.path().to_path_buf()),
                title: "Space".to_owned(),
            },
            Entry {
                place: Place::postgres("postgres://cube@db/cube").unwrap(),
                title: "Database".to_owned(),
            },
        ];
        let problems = [
            (
                Place::Folder(directory.path().to_path_buf()),
                Problem::NotOpened("It is broken.".to_owned()),
            ),
            (
                Place::postgres("postgres://cube@db/cube").unwrap(),
                Problem::NeedsPassword,
            ),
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
