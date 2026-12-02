//! New Space's folder rules, with the Windows rules tested as data on every
//! platform.

#![allow(
    clippy::unwrap_used,
    clippy::expect_used,
    clippy::panic,
    reason = "a test fails by panicking"
)]

use std::collections::BTreeMap;
use std::io;
use std::path::{Path, PathBuf};

use super::*;

/// Folders by path, each with the names it holds; a path not listed is missing.
#[derive(Default)]
struct Folders(BTreeMap<PathBuf, Vec<String>>);

impl Folders {
    /// `folder` holding `names`, and listed in its parent, as on a disk.
    fn with(mut self, folder: &str, names: &[&str]) -> Self {
        let folder = PathBuf::from(folder);
        if let (Some(parent), Some(name)) = (folder.parent(), folder.file_name()) {
            let siblings = self.0.entry(parent.to_path_buf()).or_default();
            let name = name.to_string_lossy().into_owned();
            if !siblings.contains(&name) {
                siblings.push(name);
            }
        }
        let held = self.0.entry(folder).or_default();
        held.extend(names.iter().map(|&name| name.to_owned()));
        self
    }
}

impl Listing for Folders {
    fn names(&self, folder: &Path) -> io::Result<Option<Vec<String>>> {
        Ok(self.0.get(folder).cloned())
    }
}

fn folder(folders: &Folders, name: &str, platform: Platform) -> Result<PathBuf, Refused> {
    new_space_folder(folders, Path::new("/home/ada/Documents"), name, platform)
}

mod given_a_name_that_is_free {
    use super::*;

    #[test]
    fn answers_the_folder_of_that_name_in_the_location() {
        assert_eq!(
            folder(&Folders::default(), "Deck", Platform::Unix).unwrap(),
            PathBuf::from("/home/ada/Documents/deck")
        );
    }

    #[test]
    fn answers_a_folder_that_holds_only_dot_entries() {
        let folders = Folders::default().with("/home/ada/Documents/deck", &[".git", ".DS_Store"]);
        assert_eq!(
            folder(&folders, "Deck", Platform::Unix).unwrap(),
            PathBuf::from("/home/ada/Documents/deck")
        );
    }
}

mod given_a_folder_that_cannot_be_listed {
    use super::*;

    struct Unreadable;

    impl Listing for Unreadable {
        fn names(&self, _folder: &Path) -> io::Result<Option<Vec<String>>> {
            Err(io::Error::from(io::ErrorKind::PermissionDenied))
        }
    }

    #[test]
    fn refuses_it_naming_the_folder() {
        let refused = folder_in(&Unreadable, "Deck").unwrap_err();
        assert!(
            matches!(&refused, Refused::Unlisted { folder, .. } if folder == Path::new("/home/ada/Documents/deck")),
            "{refused:?}"
        );
    }

    fn folder_in(listing: &impl Listing, name: &str) -> Result<PathBuf, Refused> {
        new_space_folder(
            listing,
            Path::new("/home/ada/Documents"),
            name,
            Platform::Unix,
        )
    }
}

mod the_folders_on_disk {
    use super::*;

    #[test]
    fn list_a_missing_folder_as_nothing_there() {
        let root = tempfile::tempdir().unwrap();
        assert_eq!(
            FolderListing.names(&root.path().join("missing")).unwrap(),
            None
        );
    }

    #[test]
    fn list_the_names_a_folder_holds() {
        let root = tempfile::tempdir().unwrap();
        std::fs::create_dir(root.path().join(".git")).unwrap();
        std::fs::write(root.path().join("notes.md"), "mine\n").unwrap();
        let mut names = FolderListing.names(root.path()).unwrap().unwrap();
        names.sort();
        assert_eq!(names, [".git", "notes.md"]);
    }
}

mod the_default_name {
    use super::*;

    fn default(folders: &Folders) -> String {
        default_name(folders, Path::new("/home/ada/Documents")).unwrap()
    }

    #[test]
    fn is_untitled_space_when_that_folder_is_free() {
        assert_eq!(default(&Folders::default()), "Untitled Space");
    }

    #[test]
    fn is_untitled_space_when_that_folder_holds_only_dot_entries() {
        let folders = Folders::default().with("/home/ada/Documents/untitled-space", &[".git"]);
        assert_eq!(default(&folders), "Untitled Space");
    }

    #[test]
    fn is_untitled_space_2_when_untitled_space_is_taken() {
        let folders =
            Folders::default().with("/home/ada/Documents/untitled-space", &["aggregate.json"]);
        assert_eq!(default(&folders), "Untitled Space 2");
    }

    #[test]
    fn is_untitled_space_3_when_untitled_space_2_is_taken_too() {
        let folders = Folders::default()
            .with("/home/ada/Documents/untitled-space", &["aggregate.json"])
            .with("/home/ada/Documents/untitled-space-2", &["notes.md"]);
        assert_eq!(default(&folders), "Untitled Space 3");
    }

    #[test]
    fn is_untitled_space_2_when_a_file_holds_its_folder_name() {
        let root = tempfile::tempdir().unwrap();
        std::fs::write(root.path().join("untitled-space"), "mine\n").unwrap();
        assert_eq!(
            default_name(&FolderListing, root.path()).unwrap(),
            "Untitled Space 2"
        );
    }

    /// Folders looked up by path in any case, as on a case-insensitive
    /// volume (the macOS and Windows default).
    struct CaseInsensitive(Folders);

    impl Listing for CaseInsensitive {
        fn names(&self, folder: &Path) -> io::Result<Option<Vec<String>>> {
            let wanted = folder.to_string_lossy().to_lowercase();
            Ok(self
                .0
                .0
                .iter()
                .find(|(path, _)| path.to_string_lossy().to_lowercase() == wanted)
                .map(|(_, names)| names.clone()))
        }
    }

    #[test]
    fn is_untitled_space_2_when_a_folder_differing_only_in_case_is_taken() {
        let folders = CaseInsensitive(
            Folders::default().with("/home/ada/Documents/Untitled-Space", &["aggregate.json"]),
        );
        assert_eq!(
            default_name(&folders, Path::new("/home/ada/Documents")).unwrap(),
            "Untitled Space 2"
        );
    }

    #[test]
    fn refuses_a_location_that_is_a_file_naming_it() {
        let root = tempfile::tempdir().unwrap();
        let location = root.path().join("notes.md");
        std::fs::write(&location, "mine\n").unwrap();
        assert!(matches!(
            default_name(&FolderListing, &location),
            Err(Refused::Unlisted { folder, .. }) if folder == location
        ));
    }
}

mod given_a_folder_that_holds_something {
    use super::*;

    #[test]
    fn refuses_it_naming_the_folder() {
        let folders = Folders::default().with("/home/ada/Documents/deck", &[".git", "notes.md"]);
        let refused = folder(&folders, "Deck", Platform::Unix).unwrap_err();
        assert!(
            matches!(&refused, Refused::NotEmpty(at) if at == Path::new("/home/ada/Documents/deck")),
            "{refused:?}"
        );
    }
}

mod the_folder_name {
    use super::*;

    /// The cases the page's preview is held to as well
    /// (`packages/app/test/start-form.test.ts`).
    fn cases() -> Vec<(String, String)> {
        let cases: Vec<serde_json::Value> =
            serde_json::from_str(include_str!("folder_names.json")).unwrap();
        cases
            .iter()
            .map(|case| {
                (
                    case["name"].as_str().unwrap().to_owned(),
                    case["folder"].as_str().unwrap().to_owned(),
                )
            })
            .collect()
    }

    #[test]
    fn is_the_name_in_lower_case_with_words_joined_by_dashes() {
        for (name, folder) in cases() {
            assert_eq!(folder_name(&name), folder, "{name:?}");
        }
    }

    #[test]
    fn names_the_folder_new_space_writes() {
        assert_eq!(
            folder(&Folders::default(), "Q3/Q4 Review", Platform::Unix).unwrap(),
            PathBuf::from("/home/ada/Documents/q3-q4-review")
        );
    }

    #[test]
    fn needs_a_letter_or_a_digit_on_every_platform() {
        for platform in [Platform::Unix, Platform::Windows] {
            for name in ["", ".", "..", "/", "\\", "  ", "?!*"] {
                let refused = folder(&Folders::default(), name, platform).unwrap_err();
                assert!(
                    matches!(refused, Refused::NoLettersOrDigits),
                    "{name:?} on {platform:?}: {refused:?}"
                );
            }
        }
    }

    #[test]
    fn leaves_out_every_character_windows_forbids() {
        assert_eq!(
            folder(&Folders::default(), "a<b>c:d\"e|f?g*h. ", Platform::Windows).unwrap(),
            PathBuf::from("/home/ada/Documents/a-b-c-d-e-f-g-h")
        );
    }
}

mod given_a_name_windows_reserves {
    use super::*;

    const NAMES: [&str; 8] = ["CON", "con", "Prn", "AUX", "NUL", "COM1", "com9", "LPT1"];

    #[test]
    fn refuses_it_for_windows_in_any_case() {
        for name in NAMES {
            let refused = folder(&Folders::default(), name, Platform::Windows).unwrap_err();
            assert!(
                matches!(refused, Refused::Reserved),
                "{name:?}: {refused:?}"
            );
        }
    }

    #[test]
    fn refuses_a_superscript_digit_one_to_three_for_windows() {
        for name in ["COM\u{b9}", "com\u{b2}!", "LPT\u{b3}", "lpt\u{b9}"] {
            let refused = folder(&Folders::default(), name, Platform::Windows);
            assert!(
                matches!(refused, Err(Refused::Reserved)),
                "{name:?}: {refused:?}"
            );
        }
    }

    #[test]
    fn accepts_it_elsewhere() {
        for name in NAMES {
            assert!(
                folder(&Folders::default(), name, Platform::Unix).is_ok(),
                "{name:?}"
            );
        }
    }

    #[test]
    fn accepts_a_name_whose_folder_only_begins_like_one_for_windows() {
        for name in [
            "CONSOLE",
            "COM10",
            "LPT0x",
            "nul-deck",
            "Auxiliary",
            "con.txt",
            "COM0",
            "COM\u{2074}",
            "LPT\u{b9}0",
        ] {
            assert!(
                folder(&Folders::default(), name, Platform::Windows).is_ok(),
                "{name:?}"
            );
        }
    }
}

mod given_a_file_on_disk {
    use super::*;

    #[test]
    fn refuses_a_file_holding_the_name_as_a_file() {
        let documents = tempfile::tempdir().unwrap();
        std::fs::write(documents.path().join("deck"), "mine\n").unwrap();
        let refused =
            new_space_folder(&FolderListing, documents.path(), "Deck", Platform::Unix).unwrap_err();
        assert!(
            matches!(&refused, Refused::IsAFile(at) if *at == documents.path().join("deck")),
            "{refused:?}"
        );
    }

    #[test]
    fn refuses_a_location_that_is_a_file_as_unlisted() {
        let file = tempfile::NamedTempFile::new().unwrap();
        let refused =
            new_space_folder(&FolderListing, file.path(), "Deck", Platform::Unix).unwrap_err();
        assert!(matches!(&refused, Refused::Unlisted { .. }), "{refused:?}");
    }
}
