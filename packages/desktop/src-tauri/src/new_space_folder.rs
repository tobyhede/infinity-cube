//! Where New Space would write (Storage ST-131, ADR 0188): the folder
//! `<location>/<folder name>`, the folder name being the Space's name made
//! URL-friendly by [`folder_name`], in a location where that folder is
//! missing or holds nothing but dot-entries, and the default name it offers.
//! The decisions are pure; what a folder holds is asked of a [`Listing`],
//! which a test fakes.

use std::collections::HashSet;
use std::io;
use std::path::{Path, PathBuf};

use unicode_normalization::UnicodeNormalization;
use unicode_normalization::char::is_combining_mark;

/// What a folder holds, by name.
pub trait Listing {
    /// The names of the entries directly in `folder`, or `None` when nothing
    /// is there.
    ///
    /// # Errors
    ///
    /// The failure to list a folder that exists.
    fn names(&self, folder: &Path) -> io::Result<Option<Vec<String>>>;
}

/// The folders on disk.
#[derive(Debug, Clone, Copy, Default)]
pub struct FolderListing;

impl Listing for FolderListing {
    fn names(&self, folder: &Path) -> io::Result<Option<Vec<String>>> {
        let entries = match std::fs::read_dir(folder) {
            Ok(entries) => entries,
            Err(error) if error.kind() == io::ErrorKind::NotFound => return Ok(None),
            Err(error) => return Err(error),
        };
        entries
            .map(|entry| Ok(entry?.file_name().to_string_lossy().into_owned()))
            .collect::<io::Result<_>>()
            .map(Some)
    }
}

/// The platform New Space writes on: only Windows reserves device names
/// ([`Refused::Reserved`]).
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Platform {
    /// macOS and Linux.
    Unix,
    /// Windows.
    Windows,
}

impl Platform {
    /// The platform this build runs on.
    pub const CURRENT: Self = if cfg!(windows) {
        Self::Windows
    } else {
        Self::Unix
    };
}

/// Why New Space would write nothing for a name. The page words each name
/// refusal itself, by code (`packages/app/src/start-refusal.ts`); this text
/// is shown only for [`Refused::Unlisted`].
#[derive(Debug, thiserror::Error)]
pub enum Refused {
    /// A name holding no letter or digit, so its folder name is empty.
    #[error("A name needs a letter or a digit to name its folder.")]
    NoLettersOrDigits,
    /// A folder name Windows reserves for a device, such as `con`.
    #[error("Windows reserves that name for a device.")]
    Reserved,
    /// The folder exists and holds something other than dot-entries.
    #[error(
        "{} is not empty. A new Space goes in an empty folder.",
        .0.display()
    )]
    NotEmpty(PathBuf),
    /// A file, not a folder, holds the name in a location that is a folder.
    #[error("{} is a file. A new Space goes in a folder.", .0.display())]
    IsAFile(PathBuf),
    /// What the folder holds could not be listed.
    #[error("Could not look in {}: {source}", .folder.display())]
    Unlisted {
        folder: PathBuf,
        #[source]
        source: io::Error,
    },
}

/// Whether `folder` is missing or holds nothing but dot-entries, as
/// `init_directory` decides.
///
/// # Errors
///
/// [`Refused::Unlisted`]: what `folder` holds could not be listed.
pub fn is_free(listing: &impl Listing, folder: &Path) -> Result<bool, Refused> {
    let names = listing
        .names(folder)
        .map_err(|source| unlisted(folder, source))?;
    Ok(holds_nothing(names.as_deref()))
}

/// Whether a listing is of nothing there, or of nothing but dot-entries.
fn holds_nothing(names: Option<&[String]>) -> bool {
    names.is_none_or(|names| names.iter().all(|name| name.starts_with('.')))
}

fn unlisted(folder: &Path, source: io::Error) -> Refused {
    Refused::Unlisted {
        folder: folder.to_path_buf(),
        source,
    }
}

/// Characters a folder name leaves out without separating words there, so
/// `Ada's notes` is `adas-notes`.
const APOSTROPHES: [char; 2] = ['\'', '\u{2019}'];

/// Whether a character is a combining mark that draws nothing, such as an emoji
/// variation selector: general category M and Unicode's
/// `Default_Ignorable_Code_Point`.
fn is_invisible_mark(character: char) -> bool {
    matches!(
        character,
        '\u{34F}'
            | '\u{17B4}'..='\u{17B5}'
            | '\u{180B}'..='\u{180D}'
            | '\u{180F}'
            | '\u{FE00}'..='\u{FE0F}'
            | '\u{E0100}'..='\u{E01EF}'
    )
}

/// The folder name New Space gives a Space named `name` (ADR 0188, ADR 0201):
/// the name in lower case, then in Unicode Normalization Form C, its letters and
/// digits kept with the combining marks that follow them, apostrophes and
/// invisible marks dropped, and each run of anything else between two kept characters made one `-`, so
/// `Q3/Q4 Review!` is `q3-q4-review`. Letters and digits are Unicode's, so a
/// name in any script keeps its words. The page previews the same rule
/// (`packages/app/src/space-folder-name.ts`), and both are held to
/// `new_space_folder/folder_names.json`.
#[must_use]
pub fn folder_name(name: &str) -> String {
    let mut folder = String::with_capacity(name.len());
    let mut separated = false;
    let composed: String = name
        .to_lowercase()
        .chars()
        .filter(|&character| !is_invisible_mark(character))
        .nfc()
        .collect();
    for character in composed.chars() {
        if APOSTROPHES.contains(&character) {
            continue;
        }
        let marks_kept = is_combining_mark(character) && !separated && !folder.is_empty();
        if character.is_alphabetic() || character.is_numeric() || marks_kept {
            if separated && !folder.is_empty() {
                folder.push('-');
            }
            separated = false;
            folder.push(character);
        } else {
            separated = true;
        }
    }
    folder
}

/// Whether Windows reserves the folder name `folder` for a device: `con`,
/// `prn`, `aux`, `nul`, `com1`–`com9`, `com¹`–`com³`, `lpt1`–`lpt9` or
/// `lpt¹`–`lpt³`. A folder name is in lower case and holds no dot, so no case
/// or extension is weighed.
fn is_reserved_on_windows(folder: &str) -> bool {
    if matches!(folder, "con" | "prn" | "aux" | "nul") {
        return true;
    }
    folder
        .strip_prefix("com")
        .or_else(|| folder.strip_prefix("lpt"))
        .is_some_and(|digit| {
            let mut characters = digit.chars();
            matches!(
                (characters.next(), characters.next()),
                (Some('1'..='9' | '\u{b9}' | '\u{b2}' | '\u{b3}'), None)
            )
        })
}

/// The folder New Space would write for a Space named `name` in `location`:
/// `<location>/<folder name>` ([`folder_name`]).
///
/// # Errors
///
/// [`Refused`]: why it would write nothing.
pub fn new_space_folder(
    listing: &impl Listing,
    location: &Path,
    name: &str,
    platform: Platform,
) -> Result<PathBuf, Refused> {
    let folder_name = folder_name(name);
    if folder_name.is_empty() {
        return Err(Refused::NoLettersOrDigits);
    }
    if platform == Platform::Windows && is_reserved_on_windows(&folder_name) {
        return Err(Refused::Reserved);
    }
    let folder = location.join(folder_name);
    match is_free(listing, &folder) {
        Ok(true) => Ok(folder),
        Ok(false) => Err(Refused::NotEmpty(folder)),
        // Listing `<location>/<folder name>` also fails so when the location is a
        // file, which the location's own listing tells apart.
        Err(Refused::Unlisted { source, .. })
            if source.kind() == io::ErrorKind::NotADirectory
                && matches!(listing.names(location), Ok(Some(_))) =>
        {
            Err(Refused::IsAFile(folder))
        }
        Err(refused) => Err(refused),
    }
}

/// The name New Space offers in `location`: `Untitled Space`, or the first of
/// `Untitled Space 2`, `Untitled Space 3`, … whose folder (`untitled-space`,
/// `untitled-space-2`, …) is free, free as [`new_space_folder`] decides it. A
/// file holding a candidate's folder name takes that name, as a folder
/// holding something does. The location's names are compared in lower case:
/// a folder name is in lower case, and a case-insensitive volume finds a
/// folder whose name differs from it only in case, which is then looked in.
///
/// # Errors
///
/// [`Refused::Unlisted`]: the location, or a folder it looked at, could not
/// be listed. The location is listed first, so a location that is a file is
/// refused rather than passed over name after name.
pub fn default_name(listing: &impl Listing, location: &Path) -> Result<String, Refused> {
    let taken: HashSet<String> = listing
        .names(location)
        .map_err(|source| unlisted(location, source))?
        .unwrap_or_default()
        .into_iter()
        .map(|entry| entry.to_lowercase())
        .collect();
    let mut name = String::from(UNTITLED);
    let mut number: u64 = 1;
    loop {
        let folder = folder_name(&name);
        // A folder the location does not list is free without looking.
        if !taken.contains(&folder) {
            return Ok(name);
        }
        let candidate = location.join(folder);
        match listing.names(&candidate) {
            Ok(names) if holds_nothing(names.as_deref()) => return Ok(name),
            Ok(_) => {}
            Err(error) if error.kind() == io::ErrorKind::NotADirectory => {}
            Err(source) => return Err(unlisted(&candidate, source)),
        }
        number += 1;
        name = format!("{UNTITLED} {number}");
    }
}

/// The default name's stem, and the name offered when none can be worked
/// out.
pub const UNTITLED: &str = "Untitled Space";

#[cfg(test)]
mod tests;
