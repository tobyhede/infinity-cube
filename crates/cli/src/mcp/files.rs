//! The tools' work on the directory: paths confined to it, each file read,
//! written, listed or deleted as `src/mcp/aggregate-mcp-server.ts` does, in
//! its words, and `check` as the `check` verb reads the directory.
//!
//! Each refusal carries its kind, and the path it is about when there is
//! one, as structured content, so a client and the conformance session read
//! it without reading its wording.

use std::io;
use std::path::{Path, PathBuf};

use host::{ExportError, TokioFilesystem, replace_file};
use intake::ASSETS_DIRECTORY_NAME;
use intake::assets::{Base64, MAX_ASSET_BYTES, asset_file_hash, asset_hash_of, encode_base64};
use serde_json::{Value, json};

use crate::check::{Checked, checked};
use crate::describe::{refusal_json, refused};

/// How a file's bytes are carried as text.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(super) enum Encoding {
    Utf8,
    Base64,
}

/// What a tool refused, by kind (`src/mcp/aggregate-mcp-server.ts`'s
/// `RefusalKind`); `Failed` is a read or write the filesystem refused.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(super) enum RefusalKind {
    Absolute,
    Outside,
    DotEntry,
    SymbolicLink,
    NotAFile,
    NotUtf8,
    ExtensionMissing,
    TooLarge,
    AssetHeld,
    Failed,
}

impl RefusalKind {
    fn as_str(self) -> &'static str {
        match self {
            Self::Absolute => "absolute",
            Self::Outside => "outside",
            Self::DotEntry => "dot-entry",
            Self::SymbolicLink => "symbolic-link",
            Self::NotAFile => "not-a-file",
            Self::NotUtf8 => "not-utf8",
            Self::ExtensionMissing => "extension-missing",
            Self::TooLarge => "too-large",
            Self::AssetHeld => "asset-held",
            Self::Failed => "failed",
        }
    }
}

/// A tool's refusal: its kind, its sentence, and the path it is about.
#[derive(Debug, Clone, PartialEq, Eq)]
pub(super) struct Refusal {
    kind: RefusalKind,
    message: String,
    path: Option<String>,
}

impl Refusal {
    fn about(kind: RefusalKind, path: &str, message: String) -> Self {
        Self {
            kind,
            message,
            path: Some(path.to_owned()),
        }
    }

    fn of(kind: RefusalKind, message: &str) -> Self {
        Self {
            kind,
            message: message.to_owned(),
            path: None,
        }
    }

    /// A read or write of `path`, which names `target`, that failed.
    fn failed(path: &str, target: &Path, error: &io::Error) -> Self {
        Self::about(
            RefusalKind::Failed,
            path,
            format!("{error}: {}", target.display()),
        )
    }

    /// A replacement of the file `path` names that failed.
    fn not_replaced(path: &str, error: ExportError) -> Self {
        match error {
            ExportError::Io {
                path: target,
                source,
            } => Self::failed(path, &target, &source),
            other => Self::about(RefusalKind::Failed, path, other.to_string()),
        }
    }
}

/// A tool's answer: its text, whether it is an error, and its structured content.
#[derive(Debug, Clone, Default, PartialEq)]
pub(super) struct ToolAnswer {
    pub(super) text: String,
    pub(super) is_error: bool,
    pub(super) structured: Option<Value>,
}

impl ToolAnswer {
    fn text(text: String) -> Self {
        Self {
            text,
            is_error: false,
            structured: None,
        }
    }

    pub(super) fn refused(refusal: Refusal) -> Self {
        let mut located = json!({ "kind": refusal.kind.as_str() });
        if let (Some(path), Some(object)) = (refusal.path, located.as_object_mut()) {
            let _path = object.insert("path".to_owned(), json!(path));
        }
        Self {
            text: refusal.message,
            is_error: true,
            structured: Some(json!({ "refusal": located })),
        }
    }
}

type Answered = Result<ToolAnswer, Refusal>;

/// Whether `path` is absolute, as Node's `path.isAbsolute` reads it:
/// `given_a_path` › `refuses_an_absolute_path_as_node_reads_one` holds the
/// forms, and the conformance session's absolute-path step the answer.
fn is_absolute(path: &str) -> bool {
    path.starts_with('/')
        || (cfg!(windows) && path.starts_with('\\'))
        || Path::new(path).is_absolute()
}

fn segments(path: &str) -> impl Iterator<Item = &str> {
    path.split(move |c| c == '/' || (cfg!(windows) && c == '\\'))
}

/// Whether `segment` is one plain name. On Windows a segment such as `C:foo`
/// carries a drive prefix, and joining it to `root` would replace `root`.
fn is_one_name(segment: &str) -> bool {
    let mut components = Path::new(segment).components();
    matches!(
        (components.next(), components.next()),
        (Some(std::path::Component::Normal(_)), None)
    )
}

/// Whether two segments name the same entry of a directory above `root`. On
/// Windows Node's `path.relative` compares them without regard to case.
fn same_name(one: &str, other: &str) -> bool {
    if cfg!(windows) {
        one.to_lowercase() == other.to_lowercase()
    } else {
        one == other
    }
}

/// The file `path` names inside `root`, and its `/`-separated path relative
/// to `root`, refusing an absolute path, one that leaves `root`, one naming a
/// dot-entry, which Import does not read, and the directory itself. `..` is
/// resolved lexically against `root`'s own segments, as Node's
/// `path.resolve` resolves it: `given_a_path` ›
/// `resolves_dot_dot_against_the_directory_s_own_segments_as_node_does` holds
/// that, and the conformance session's steps through a Space the answers.
fn lexically_inside(root: &Path, path: &str) -> Result<(PathBuf, String), Refusal> {
    if is_absolute(path) {
        return Err(Refusal::about(
            RefusalKind::Absolute,
            path,
            format!("{path} is absolute; name a path inside the directory."),
        ));
    }
    let base: Vec<String> = root
        .components()
        .filter_map(|component| match component {
            std::path::Component::Normal(name) => Some(name.to_string_lossy().into_owned()),
            _ => None,
        })
        .collect();
    let mut resolved = base.clone();
    for segment in segments(path) {
        match segment {
            "" | "." => {}
            ".." => {
                let _parent = resolved.pop();
            }
            name if is_one_name(name) => resolved.push(name.to_owned()),
            _ => {
                return Err(Refusal::about(
                    RefusalKind::Outside,
                    path,
                    format!("{path} is not a file inside the directory."),
                ));
            }
        }
    }
    let inside = resolved.get(base.len()..).filter(|inside| {
        !inside.is_empty()
            && resolved
                .iter()
                .zip(&base)
                .all(|(one, other)| same_name(one, other))
    });
    let Some(inside) = inside else {
        return Err(Refusal::about(
            RefusalKind::Outside,
            path,
            format!("{path} is not a file inside the directory."),
        ));
    };
    if inside.iter().any(|segment| segment.starts_with('.')) {
        return Err(Refusal::about(
            RefusalKind::DotEntry,
            path,
            format!("{path} names a dot-entry, which this server does not touch."),
        ));
    }
    let target = inside
        .iter()
        .fold(root.to_path_buf(), |target, segment| target.join(segment));
    Ok((target, inside.join("/")))
}

/// The file `path` names inside `root`, refused unless it is inside and
/// reached through no link: `root` itself, the file, and each directory
/// between them are read without following one. What is missing is no link.
/// A link another process swaps in after this check is out of scope (ST-57).
fn file_inside(root: &Path, path: &str) -> Result<PathBuf, Refusal> {
    let (target, relative) = lexically_inside(root, path)?;
    let mut reached = root.to_path_buf();
    not_a_link(path, &reached)?;
    for segment in relative.split('/') {
        reached.push(segment);
        not_a_link(path, &reached)?;
    }
    Ok(target)
}

/// Refuse `path` when `reached`, on the way to it, is a symbolic link.
fn not_a_link(path: &str, reached: &Path) -> Result<(), Refusal> {
    match std::fs::symlink_metadata(reached) {
        Ok(metadata) if metadata.file_type().is_symlink() => Err(Refusal::about(
            RefusalKind::SymbolicLink,
            path,
            format!("{path} passes through a symbolic link, which this server does not follow."),
        )),
        Ok(_) => Ok(()),
        Err(error) if error.kind() == io::ErrorKind::NotFound => Ok(()),
        Err(error) => Err(Refusal::failed(path, reached, &error)),
    }
}

/// Every file under `directory` by `/`-separated path relative to `root`,
/// leaving out dot-entries and not following links.
fn files_under(root: &Path, prefix: &str, files: &mut Vec<String>) -> io::Result<()> {
    let directory = if prefix.is_empty() {
        root.to_path_buf()
    } else {
        root.join(prefix)
    };
    for entry in std::fs::read_dir(directory)? {
        let entry = entry?;
        let name = entry.file_name().to_string_lossy().into_owned();
        if name.starts_with('.') {
            continue;
        }
        let path = if prefix.is_empty() {
            name
        } else {
            format!("{prefix}/{name}")
        };
        let file_type = entry.file_type()?;
        if file_type.is_dir() {
            files_under(root, &path, files)?;
        } else if file_type.is_file() {
            files.push(path);
        }
    }
    Ok(())
}

/// `list_files`: every file, one per line, in the order JavaScript sorts them.
pub(super) fn list_files(root: &Path) -> Answered {
    let mut files = Vec::new();
    files_under(root, "", &mut files).map_err(|error| Refusal {
        kind: RefusalKind::Failed,
        message: format!("{error}: {}", root.display()),
        path: None,
    })?;
    // JavaScript's default sort compares UTF-16 code units, which orders a
    // character outside the Basic Multilingual Plane before U+E000 to U+FFFF.
    files.sort_by(|a, b| a.encode_utf16().cmp(b.encode_utf16()));
    Ok(ToolAnswer::text(files.join("\n")))
}

/// Bytes as UTF-8 text, refusing bytes that are not, and leaving out a
/// leading byte order mark, as `TextDecoder` does; the conformance session's
/// `marked.md` steps hold that.
fn strict_utf8(bytes: Vec<u8>) -> Option<String> {
    let text = String::from_utf8(bytes).ok()?;
    Some(match text.strip_prefix('\u{FEFF}') {
        Some(rest) => rest.to_owned(),
        None => text,
    })
}

/// `read_file`: a file's text, or its bytes as base64.
pub(super) fn read_file(root: &Path, path: &str, encoding: Encoding) -> Answered {
    let target = file_inside(root, path)?;
    let bytes = std::fs::read(&target).map_err(|error| Refusal::failed(path, &target, &error))?;
    if encoding == Encoding::Base64 {
        return Ok(ToolAnswer::text(encode_base64(&bytes, Base64::Standard)));
    }
    strict_utf8(bytes).map(ToolAnswer::text).ok_or_else(|| {
        Refusal::about(
            RefusalKind::NotUtf8,
            path,
            format!("{path} is not UTF-8 text; read it with encoding base64."),
        )
    })
}

/// The value of one base64 digit in either alphabet, as Node reads both.
fn base64_digit(byte: u8) -> Option<u8> {
    match byte {
        b'A'..=b'Z' => Some(byte - b'A'),
        b'a'..=b'z' => Some(byte - b'a' + 26),
        b'0'..=b'9' => Some(byte - b'0' + 52),
        b'+' | b'-' => Some(62),
        b'/' | b'_' => Some(63),
        _ => None,
    }
}

/// Text carried as base64, decoded as Node's `Buffer.from(text, 'base64')`
/// decodes it: each UTF-16 code unit read by its low byte, either alphabet,
/// any other byte skipped, the first `=` ending it, and a last lone digit
/// dropped.
fn decode_base64(text: &str) -> Vec<u8> {
    let mut bytes = Vec::with_capacity(text.len() / 4 * 3);
    let mut bits: u32 = 0;
    let mut count = 0u8;
    for byte in text.encode_utf16().map(|unit| unit.to_le_bytes()[0]) {
        if byte == b'=' {
            break;
        }
        let Some(digit) = base64_digit(byte) else {
            continue;
        };
        bits = (bits << 6) | u32::from(digit);
        count += 1;
        if count == 4 {
            bytes.extend_from_slice(&[(bits >> 16) as u8, (bits >> 8) as u8, bits as u8]);
            bits = 0;
            count = 0;
        }
    }
    match count {
        2 => bytes.push((bits >> 4) as u8),
        3 => bytes.extend_from_slice(&[(bits >> 10) as u8, (bits >> 2) as u8]),
        _ => {}
    }
    bytes
}

fn carried(content: &str, encoding: Encoding) -> Vec<u8> {
    match encoding {
        Encoding::Utf8 => content.as_bytes().to_vec(),
        Encoding::Base64 => decode_base64(content),
    }
}

/// Create `target`'s parent directories and replace it with `bytes`, through
/// a temporary file renamed over it as Export writes a file.
async fn write_through(path: &str, target: &Path, bytes: &[u8]) -> Result<(), Refusal> {
    if let Some(parent) = target.parent() {
        std::fs::create_dir_all(parent).map_err(|error| Refusal::failed(path, parent, &error))?;
    }
    replace_file(&TokioFilesystem, target, bytes)
        .await
        .map_err(|error| Refusal::not_replaced(path, error))
}

/// `write_file`: create or replace a file, creating its parent directories.
pub(super) async fn write_file(
    root: &Path,
    path: &str,
    content: &str,
    encoding: Encoding,
) -> Answered {
    let target = file_inside(root, path)?;
    write_through(path, &target, &carried(content, encoding)).await?;
    Ok(ToolAnswer::text(format!("Wrote {path}.")))
}

/// Markdown text or Mermaid source as its plugin stores what it saves: UTF-8
/// with `\n` line endings, refusing bytes that are not UTF-8.
fn line_feed_text(given: Vec<u8>) -> Result<Vec<u8>, Refusal> {
    let text = strict_utf8(given).ok_or_else(|| {
        Refusal::of(
            RefusalKind::NotUtf8,
            "Markdown and Mermaid source are UTF-8 text, and these bytes are not.",
        )
    })?;
    Ok(text.replace("\r\n", "\n").replace('\r', "\n").into_bytes())
}

/// `write_asset`: bytes as `assets/<hash>.<extension>`, answering the URL a
/// Resource names them by.
pub(super) async fn write_asset(
    root: &Path,
    content: &str,
    encoding: Encoding,
    named: Option<&str>,
) -> Answered {
    // Bytes carry no media type of their own, so they name the extension
    // that gives them one rather than being taken for Markdown.
    if encoding == Encoding::Base64 && named.is_none() {
        return Err(Refusal::of(
            RefusalKind::ExtensionMissing,
            "Name the extension of bytes carried as base64, such as png for a PNG image.",
        ));
    }
    let extension = named.unwrap_or("md");
    let given = carried(content, encoding);
    let bytes = if matches!(extension.to_ascii_lowercase().as_str(), "md" | "mmd") {
        line_feed_text(given)?
    } else {
        given
    };
    if bytes.len() > MAX_ASSET_BYTES {
        return Err(Refusal::of(
            RefusalKind::TooLarge,
            &format!(
                "An asset is at most {} MiB, and these bytes are more.",
                MAX_ASSET_BYTES / (1024 * 1024)
            ),
        ));
    }
    let hash = asset_hash_of(&bytes);
    // The empty asset always exists, so no file is written for it.
    if hash == host::EMPTY_ASSET_HASH {
        return Ok(ToolAnswer::text(format!(
            "Name it as /assets/{hash}; it needs no file."
        )));
    }
    let name = format!("{hash}.{extension}");
    let file = format!("{ASSETS_DIRECTORY_NAME}/{name}");
    let target = file_inside(root, &file)?;
    let assets = target.parent().unwrap_or(root);
    std::fs::create_dir_all(assets).map_err(|error| Refusal::failed(&file, assets, &error))?;
    // One hash names one file: a file of another extension, or of none,
    // holding these bytes is the asset already, and Import refuses a second.
    // A directory of such a name is none, as Import reads none there. Of
    // several, the first in the order `list_files` sorts by is named.
    let entries =
        std::fs::read_dir(assets).map_err(|error| Refusal::failed(&file, assets, &error))?;
    let mut holders = Vec::new();
    for entry in entries {
        let entry = entry.map_err(|error| Refusal::failed(&file, assets, &error))?;
        let other = entry.file_name().to_string_lossy().into_owned();
        if other == name || asset_file_hash(&other) != Some(hash.as_str()) {
            continue;
        }
        let file_type = entry
            .file_type()
            .map_err(|error| Refusal::failed(&file, &entry.path(), &error))?;
        if file_type.is_file() || file_type.is_symlink() {
            holders.push(other);
        }
    }
    holders.sort_by(|a, b| a.encode_utf16().cmp(b.encode_utf16()));
    if let Some(other) = holders.first() {
        let held = format!("{ASSETS_DIRECTORY_NAME}/{other}");
        return Err(Refusal::about(
            RefusalKind::AssetHeld,
            &held,
            format!(
                "{held} already holds these bytes; name them as /assets/{hash}, or delete {held} first."
            ),
        ));
    }
    replace_file(&TokioFilesystem, &target, &bytes)
        .await
        .map_err(|error| Refusal::not_replaced(&file, error))?;
    Ok(ToolAnswer::text(format!(
        "Wrote {file}. Name it as /assets/{hash}."
    )))
}

/// `delete_file`: delete one file.
pub(super) fn delete_file(root: &Path, path: &str) -> Answered {
    let target = file_inside(root, path)?;
    let metadata = std::fs::symlink_metadata(&target)
        .map_err(|error| Refusal::failed(path, &target, &error))?;
    if !metadata.is_file() {
        return Err(Refusal::about(
            RefusalKind::NotAFile,
            path,
            format!("{path} is not a file."),
        ));
    }
    std::fs::remove_file(&target).map_err(|error| Refusal::failed(path, &target, &error))?;
    Ok(ToolAnswer::text(format!("Deleted {path}.")))
}

/// What `check` says of an empty directory: what to write, naming no command.
const EMPTY: &str = "The directory holds no aggregate yet. Write aggregate.json and its Meta Space's directory as the format reference describes, then check again.";

/// `check`: Import the directory as the `check` verb does, answering its
/// sentence and, as structured content, what `check --json` answers.
pub(super) async fn check(root: &Path) -> ToolAnswer {
    let shown = root.display();
    let (text, is_error, structured) = match checked(root).await {
        Checked::Valid { absent } => {
            let mut text = format!("{shown} is a valid aggregate.\n");
            for hash in &absent {
                text.push_str(&format!(
                    "/assets/{hash} has no file: write its bytes to assets/{hash}.<extension>, such as assets/{hash}.md for Markdown text.\n"
                ));
            }
            (
                text,
                false,
                json!({ "outcome": "accepted", "absentAssets": absent }),
            )
        }
        Checked::Empty => (EMPTY.to_owned(), true, json!({ "outcome": "empty" })),
        Checked::Refused(refusals) => (
            format!("{}\n", refused(root, &refusals)),
            true,
            json!({
                "outcome": "refused",
                "refusals": refusals.as_slice().iter().map(refusal_json).collect::<Vec<_>>(),
            }),
        ),
        Checked::Failed(reason) => (
            format!("Could not check {shown}: {reason}\n"),
            true,
            json!({ "outcome": "failed" }),
        ),
    };
    ToolAnswer {
        text,
        is_error,
        structured: Some(structured),
    }
}

#[cfg(test)]
mod tests {
    #![allow(clippy::unwrap_used, reason = "a test fails by panicking")]

    use super::*;

    fn kind_of(answered: Answered) -> Option<RefusalKind> {
        answered.err().map(|refusal| refusal.kind)
    }

    /// `work` run to completion on a runtime of its own.
    fn finished<T>(work: impl std::future::Future<Output = T>) -> T {
        tokio::runtime::Builder::new_current_thread()
            .enable_all()
            .build()
            .unwrap()
            .block_on(work)
    }

    mod given_a_path {
        use super::*;

        #[test]
        fn resolves_dot_dot_against_the_directory_s_own_segments_as_node_does() {
            let root = tempfile::tempdir().unwrap();
            let space = root.path().join("space");
            std::fs::create_dir(&space).unwrap();

            let (target, relative) = lexically_inside(&space, "../space/notes/x.md").unwrap();

            assert_eq!(relative, "notes/x.md", "back inside through its own name");
            assert_eq!(target, space.join("notes").join("x.md"), "the target");
            assert_eq!(
                lexically_inside(&space, "notes/../..")
                    .err()
                    .map(|refusal| refusal.kind),
                Some(RefusalKind::Outside),
                "above it"
            );
        }

        #[test]
        fn refuses_an_absolute_path_as_node_reads_one() {
            let root = tempfile::tempdir().unwrap();
            let mut absolute = vec!["/etc/passwd", "/"];
            if cfg!(windows) {
                absolute.extend(["\\etc\\passwd", "C:\\x", "C:/x", "\\\\server\\share\\x"]);
            }

            for path in absolute {
                assert_eq!(
                    lexically_inside(root.path(), path)
                        .err()
                        .map(|refusal| refusal.kind),
                    Some(RefusalKind::Absolute),
                    "{path}"
                );
            }
        }

        #[cfg(windows)]
        #[test]
        fn refuses_a_drive_relative_segment_touching_nothing() {
            let root = tempfile::tempdir().unwrap();
            let space = root.path().join("space");
            std::fs::create_dir(&space).unwrap();
            let drive = root
                .path()
                .to_string_lossy()
                .chars()
                .take(2)
                .collect::<String>();

            for path in [
                format!("{drive}foo"),
                format!("{drive}x\\y"),
                "C:foo".to_owned(),
                "C:x\\y".to_owned(),
            ] {
                assert_eq!(
                    lexically_inside(&space, &path)
                        .err()
                        .map(|refusal| refusal.kind),
                    Some(RefusalKind::Outside),
                    "{path}"
                );
                assert_eq!(
                    kind_of(finished(write_file(&space, &path, "x", Encoding::Utf8))),
                    Some(RefusalKind::Outside),
                    "write {path}"
                );
                assert_eq!(
                    kind_of(read_file(&space, &path, Encoding::Utf8)),
                    Some(RefusalKind::Outside),
                    "read {path}"
                );
                assert_eq!(
                    kind_of(delete_file(&space, &path)),
                    Some(RefusalKind::Outside),
                    "delete {path}"
                );
            }
        }

        #[cfg(windows)]
        #[test]
        fn reads_the_directory_s_own_name_in_any_case_as_node_does() {
            let root = tempfile::tempdir().unwrap();
            let space = root.path().join("space");
            std::fs::create_dir(&space).unwrap();

            for (path, inside) in [
                ("../space/note.md", Some("note.md")),
                ("../Space/note.md", Some("note.md")),
                ("../SPACE/notes/../note.md", Some("note.md")),
                ("../spaces/note.md", None),
                ("../SPACE", None),
            ] {
                assert_eq!(
                    lexically_inside(&space, path)
                        .map(|(_, relative)| relative)
                        .map_err(|refusal| refusal.kind),
                    inside.map(str::to_owned).ok_or(RefusalKind::Outside),
                    "{path}"
                );
            }
        }

        #[cfg(unix)]
        #[test]
        fn refuses_one_through_a_symbolic_link_touching_nothing() {
            let outside = tempfile::tempdir().unwrap();
            std::fs::write(outside.path().join("secret.txt"), "secret\n").unwrap();
            let root = tempfile::tempdir().unwrap();
            std::os::unix::fs::symlink(outside.path(), root.path().join("linked")).unwrap();
            std::os::unix::fs::symlink(
                outside.path().join("missing"),
                root.path().join("dangling"),
            )
            .unwrap();

            for (answered, what) in [
                (
                    read_file(root.path(), "linked/secret.txt", Encoding::Utf8),
                    "read",
                ),
                (
                    finished(write_file(
                        root.path(),
                        "linked/new/file.txt",
                        "x",
                        Encoding::Utf8,
                    )),
                    "write",
                ),
                (
                    finished(write_file(
                        root.path(),
                        "dangling/file.txt",
                        "x",
                        Encoding::Utf8,
                    )),
                    "write through a dangling link",
                ),
                (delete_file(root.path(), "linked/secret.txt"), "delete"),
                (delete_file(root.path(), "linked"), "delete the link itself"),
            ] {
                assert_eq!(kind_of(answered), Some(RefusalKind::SymbolicLink), "{what}");
            }
            assert_eq!(
                std::fs::read_to_string(outside.path().join("secret.txt")).unwrap(),
                "secret\n",
                "the file outside"
            );
            assert!(
                !outside.path().join("new").exists(),
                "nothing written outside"
            );
            assert!(
                root.path().join("linked").symlink_metadata().is_ok(),
                "the link is kept"
            );
        }

        #[cfg(unix)]
        #[test]
        fn lists_no_file_behind_a_symbolic_link() {
            let outside = tempfile::tempdir().unwrap();
            std::fs::write(outside.path().join("secret.txt"), "secret\n").unwrap();
            let root = tempfile::tempdir().unwrap();
            std::fs::write(root.path().join("aggregate.json"), "{}").unwrap();
            std::os::unix::fs::symlink(outside.path(), root.path().join("linked")).unwrap();

            assert_eq!(list_files(root.path()).unwrap().text, "aggregate.json");
        }
    }

    mod given_files_to_list {
        use super::*;

        #[test]
        fn sorts_them_as_javascript_does_by_utf_16_code_unit() {
            let root = tempfile::tempdir().unwrap();
            for name in ["\u{FFFD}.md", "\u{1F600}.md", "z.md", "\u{E9}.md"] {
                std::fs::write(root.path().join(name), "").unwrap();
            }

            assert_eq!(
                list_files(root.path()).unwrap().text,
                "z.md\n\u{E9}.md\n\u{1F600}.md\n\u{FFFD}.md",
                "a character outside the Basic Multilingual Plane sorts by its surrogates"
            );
        }
    }

    mod given_text_with_a_byte_order_mark {
        use super::*;

        #[test]
        fn reads_it_without_the_mark_as_a_text_decoder_does() {
            let root = tempfile::tempdir().unwrap();
            std::fs::write(root.path().join("note.md"), b"\xEF\xBB\xBFHello.\n").unwrap();

            assert_eq!(
                read_file(root.path(), "note.md", Encoding::Utf8)
                    .unwrap()
                    .text,
                "Hello.\n"
            );
        }

        #[test]
        fn writes_markdown_without_the_mark() {
            let root = tempfile::tempdir().unwrap();

            let answer = finished(write_asset(
                root.path(),
                "\u{FEFF}# Hi\n",
                Encoding::Utf8,
                None,
            ))
            .unwrap();

            let hash = asset_hash_of(b"# Hi\n");
            assert!(
                answer.text.contains(&hash),
                "named by the bytes without it: {}",
                answer.text
            );
            assert_eq!(
                std::fs::read(root.path().join(format!("assets/{hash}.md"))).unwrap(),
                b"# Hi\n"
            );
        }
    }

    mod given_bytes_carried_as_base64 {
        use super::*;

        #[test]
        fn decodes_them_as_node_s_buffer_does() {
            for (text, bytes, what) in [
                ("QUJD", &b"ABC"[..], "whole"),
                ("QUJ", b"AB", "unpadded"),
                ("QQ==QUJD", b"A", "ended by padding"),
                ("QU*JD", b"ABC", "another character skipped"),
                ("QU JD\n", b"ABC", "whitespace skipped"),
                ("-_-_", b"\xFB\xFF\xBF", "the URL alphabet"),
                ("+/+/", b"\xFB\xFF\xBF", "the standard alphabet"),
                ("Q", b"", "a lone digit dropped"),
            ] {
                assert_eq!(decode_base64(text), bytes, "{what}");
            }
        }

        #[test]
        fn reads_a_character_past_latin_1_by_the_low_byte_of_each_utf_16_code_unit_as_node_does() {
            for (text, bytes, what) in [
                ("QU\u{E9}JD", &b"ABC"[..], "a Latin-1 character skipped"),
                ("Y\u{151}==", b"a", "U+0151 read as Q"),
                (
                    "\u{151}\u{155}\u{14A}\u{144}",
                    b"ABC",
                    "four characters read as QUJD",
                ),
                ("QU\u{100}JD", b"ABC", "a low byte that is no digit skipped"),
                ("QQ\u{13D}QUJD", b"A", "a low byte that is = ending it"),
                (
                    "QU\u{1F04A}D",
                    b"ABC",
                    "a surrogate pair read as two code units, < skipped and J kept",
                ),
                (
                    "QU\u{1F600}JD",
                    b"A",
                    "a surrogate pair whose first low byte is = ending it",
                ),
            ] {
                assert_eq!(decode_base64(text), bytes, "{what}");
            }
        }

        #[test]
        fn refuses_an_asset_over_the_cap_writing_nothing() {
            let root = tempfile::tempdir().unwrap();
            let too_large = encode_base64(&vec![0; MAX_ASSET_BYTES + 1], Base64::Standard);

            let answered = finished(write_asset(
                root.path(),
                &too_large,
                Encoding::Base64,
                Some("bin"),
            ));

            assert_eq!(kind_of(answered), Some(RefusalKind::TooLarge));
            assert!(!root.path().join("assets").exists(), "nothing written");
        }
    }

    mod given_an_asset_another_name_holds {
        use super::*;

        const TEXT: &str = "Plain.\n";

        #[test]
        fn writes_it_beside_a_directory_named_by_its_hash_which_holds_no_bytes() {
            let root = tempfile::tempdir().unwrap();
            let hash = asset_hash_of(TEXT.as_bytes());
            let assets = root.path().join("assets");
            std::fs::create_dir_all(assets.join(format!("{hash}.txt"))).unwrap();

            let answered = finished(write_asset(root.path(), TEXT, Encoding::Utf8, None));

            assert_eq!(
                answered.map(|answer| answer.text),
                Ok(format!(
                    "Wrote assets/{hash}.md. Name it as /assets/{hash}."
                )),
                "a directory is no file holding the bytes"
            );
            assert_eq!(
                std::fs::read(assets.join(format!("{hash}.md"))).unwrap(),
                TEXT.as_bytes(),
                "the asset's file"
            );
        }

        #[test]
        fn names_the_first_of_several_holders_in_sorted_order() {
            let root = tempfile::tempdir().unwrap();
            let hash = asset_hash_of(TEXT.as_bytes());
            let assets = root.path().join("assets");
            std::fs::create_dir(&assets).unwrap();
            for extension in ["zzz", "txt", "png", "mmm", "csv", "bin", "b", "aaa"] {
                std::fs::write(assets.join(format!("{hash}.{extension}")), TEXT).unwrap();
            }

            let refusal =
                finished(write_asset(root.path(), TEXT, Encoding::Utf8, None)).unwrap_err();

            assert_eq!(refusal.kind, RefusalKind::AssetHeld, "{}", refusal.message);
            assert_eq!(
                refusal.path,
                Some(format!("assets/{hash}.aaa")),
                "the holder a sorted listing names first"
            );
        }
    }

    #[cfg(target_os = "linux")]
    mod given_a_directory_holding_only_a_name_that_is_not_utf_8 {
        use std::ffi::OsStr;
        use std::os::unix::ffi::OsStrExt as _;

        use super::*;

        #[test]
        fn checks_it_as_refused_not_as_empty() {
            let root = tempfile::tempdir().unwrap();
            std::fs::write(root.path().join(OsStr::from_bytes(b"note-\xFF.md")), "x").unwrap();

            let answer = finished(check(root.path()));

            assert_eq!(
                answer
                    .structured
                    .map(|structured| structured["outcome"].clone()),
                Some(json!("refused")),
                "an entry that is no dot-entry is content: {}",
                answer.text
            );
        }
    }
}
