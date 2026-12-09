//! `mcp <dir>`: a local MCP server over standard input and output whose
//! tools list, read, write and delete the directory's files and check it as
//! `check` does (Storage ST-111, ST-112), with the tool names, input schemas
//! and answers of `pnpm cube mcp` (`src/mcp/aggregate-mcp-server.ts`), so a
//! client configured for one works with the other. The conformance session
//! (`conformance/mcp/README.md`) holds the two to the same answers.
//!
//! Each line of standard input is one JSON-RPC message, and each request is
//! answered with one line on standard output, which carries nothing else.
//! A line that is not a message is said on standard error and answered with
//! nothing, as the TypeScript server's transport does.

mod files;
mod protocol;

use std::io::{self, BufRead as _, Write as _};
use std::path::{Path, PathBuf};
use std::process::ExitCode;

use crate::describe::shell_word;
use crate::output::say;

pub(crate) use protocol::Server;

/// Serve `directory` until standard input closes or standard output fails
/// because the client has gone. A missing directory, a file, or a symbolic
/// link (ADR 0194) is refused and nothing is served; an empty one is served,
/// since the client may write an aggregate into it.
pub(crate) fn mcp(given: &Path) -> anyhow::Result<ExitCode> {
    // Collecting the components drops a trailing slash, which would make
    // `symlink_metadata` read what a link names instead of the link.
    let directory: PathBuf = std::path::absolute(given)
        .unwrap_or_else(|_| given.to_path_buf())
        .components()
        .collect();
    match std::fs::symlink_metadata(&directory) {
        Err(error) if error.kind() == io::ErrorKind::NotFound => {
            let shown = directory.display().to_string();
            say(&format!(
                "{shown} does not exist. To create an aggregate there: infinity-cube init {}",
                shell_word(&shown)
            ));
            return Ok(ExitCode::FAILURE);
        }
        Err(error) => {
            say(&format!("Could not serve {}: {error}", directory.display()));
            return Ok(ExitCode::FAILURE);
        }
        Ok(metadata) if metadata.is_symlink() => {
            say(&format!(
                "{} is a symbolic link, which the MCP server does not follow. Name the directory it links to.",
                directory.display()
            ));
            return Ok(ExitCode::FAILURE);
        }
        Ok(metadata) if !metadata.is_dir() => {
            say(&format!("{} is not a directory.", directory.display()));
            return Ok(ExitCode::FAILURE);
        }
        Ok(_) => {}
    }
    let server = Server::new(directory)?;
    let mut stdin = io::stdin().lock();
    let mut bytes = Vec::new();
    loop {
        bytes.clear();
        match stdin.read_until(b'\n', &mut bytes) {
            Ok(0) | Err(_) => break,
            Ok(_) => {}
        }
        // Bytes that are not UTF-8 are decoded with replacement characters,
        // as the TypeScript transport decodes them, rather than ending the
        // session.
        let line = String::from_utf8_lossy(&bytes);
        let line = line.strip_suffix('\n').unwrap_or(&line);
        let line = line.strip_suffix('\r').unwrap_or(line);
        let Some(answer) = server.answer(line) else {
            continue;
        };
        let mut stdout = io::stdout().lock();
        if writeln!(stdout, "{answer}")
            .and_then(|()| stdout.flush())
            .is_err()
        {
            break;
        }
    }
    Ok(ExitCode::SUCCESS)
}
