//! The command line: one directory, never an option or the empty string,
//! each option that takes a value at most once, `--json` at most once, and
//! any number of `--no-open`, or a usage error. `serve` takes no directory
//! and requires `--store`; `import` and `export` require it beside their
//! directory.

use std::ffi::{OsStr, OsString};
use std::path::PathBuf;

use host::ImportMode;

/// What a command line asks for.
#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) enum Command {
    Help,
    /// `version`: the version, and the commit the binary was built from.
    Version,
    /// `init <dir>`: write a new aggregate to a missing or empty directory.
    Init(PathBuf),
    Run(RunCommand),
    Check(CheckCommand),
    /// `mcp <dir>`: serve a stdio MCP server that edits the directory's files.
    Mcp(PathBuf),
    Serve(ServeCommand),
    /// `migrate --store <sqlite|postgres>`: apply the plain-SQL migrations.
    Migrate(Store),
    Import(ImportCommand),
    Export(ExportCommand),
}

/// The store `--store` names.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) enum Store {
    /// The SQLite file `SQLITE_PATH` names.
    Sqlite,
    /// The PostgreSQL database `DATABASE_URL` names.
    Postgres,
}

/// `serve --store <sqlite|postgres> [--port <port>] [--built <dir>]`.
#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) struct ServeCommand {
    pub(crate) store: Store,
    /// The port `--port` names; without one the host takes the default or the next free one.
    pub(crate) port: Option<u16>,
    /// A built application to serve from disk in place of the one embedded.
    pub(crate) built: Option<PathBuf>,
}

/// `run <dir> [--port <port>] [--no-open] [--built <dir>]`.
#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) struct RunCommand {
    pub(crate) directory: PathBuf,
    /// The port `--port` names; without one the run takes the default or the next free one.
    pub(crate) port: Option<u16>,
    pub(crate) open: bool,
    /// A built application to serve from disk in place of the one embedded.
    pub(crate) built: Option<PathBuf>,
}

/// `check <dir> [--json]`.
#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) struct CheckCommand {
    pub(crate) directory: PathBuf,
    /// Write the answer to standard output as one JSON object.
    pub(crate) json: bool,
}

/// `import <dir> --store <sqlite|postgres> [--dangerous-replace]`.
#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) struct ImportCommand {
    pub(crate) directory: PathBuf,
    pub(crate) store: Store,
    /// The door the Import takes: `--dangerous-replace` replaces whatever
    /// the store holds (ADR 0094).
    pub(crate) mode: ImportMode,
}

/// `export <dir> --store <sqlite|postgres>`.
#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) struct ExportCommand {
    pub(crate) directory: PathBuf,
    pub(crate) store: Store,
}

pub(crate) const USAGE: &str = "Usage: infinity-cube <init|run|check|mcp|serve|migrate|import|export|version|help> [arguments]\n";

pub(crate) const HELP: &str = "\
Usage: infinity-cube <verb> [arguments]

  init <dir>
      Write a new aggregate to a missing or empty directory
  run <dir> [--port <port>] [--no-open] [--built <dir>]
      Serve an Aggregate directory, writing edits back to it
  check <dir> [--json]
      Import an Aggregate directory as run does, serving and writing nothing
  mcp <dir>
      Serve an MCP server on standard input and output that edits a directory's files
  serve --store sqlite [--port <port>] [--built <dir>]
      Serve the migrated SQLite file SQLITE_PATH names
  serve --store postgres [--port <port>] [--built <dir>]
      Serve the migrated PostgreSQL database DATABASE_URL names
  migrate --store sqlite
      Apply every migration to the SQLite file SQLITE_PATH names, creating it
  migrate --store postgres
      Apply every migration to the PostgreSQL database DATABASE_URL names
  import <dir> --store <sqlite|postgres> [--dangerous-replace]
      Import an Aggregate directory into an empty database, or replace what it holds
  export <dir> --store <sqlite|postgres>
      Export a database's aggregate to a directory, in place
  version
      Show the version and the commit this build was made from
  help
      Show this help
";

/// Neither the empty string nor an option is a directory.
fn directory(argument: &OsStr) -> Option<PathBuf> {
    let bytes = argument.as_encoded_bytes();
    (!bytes.is_empty() && !bytes.starts_with(b"-")).then(|| PathBuf::from(argument))
}

fn port(value: Option<&OsString>) -> Option<u16> {
    let text = value?.to_str()?;
    if text.is_empty() || !text.bytes().all(|byte| byte.is_ascii_digit()) {
        return None;
    }
    // Leading zeros are digits too, as `/^\d+$/` reads them.
    let trimmed = text.trim_start_matches('0');
    let port: u32 = if trimmed.is_empty() {
        0
    } else if trimmed.len() > 5 {
        return None;
    } else {
        trimmed.parse().ok()?
    };
    u16::try_from(port).ok().filter(|port| *port > 0)
}

fn run(args: &[OsString]) -> Option<RunCommand> {
    let mut found: Option<PathBuf> = None;
    let mut chosen_port = None;
    let mut open = true;
    let mut built = None;
    let mut rest = args.iter();
    while let Some(argument) = rest.next() {
        match argument.to_str() {
            Some("--no-open") => open = false,
            Some("--port") => {
                if chosen_port.is_some() {
                    return None;
                }
                chosen_port = Some(port(rest.next())?);
            }
            Some("--built") => {
                if built.is_some() {
                    return None;
                }
                built = Some(directory(rest.next()?)?);
            }
            _ => {
                if found.is_some() {
                    return None;
                }
                found = Some(directory(argument)?);
            }
        }
    }
    Some(RunCommand {
        directory: found?,
        port: chosen_port,
        open,
        built,
    })
}

fn check(args: &[OsString]) -> Option<CheckCommand> {
    let mut found: Option<PathBuf> = None;
    let mut json = false;
    for argument in args {
        if argument == "--json" {
            if json {
                return None;
            }
            json = true;
        } else {
            if found.is_some() {
                return None;
            }
            found = Some(directory(argument)?);
        }
    }
    Some(CheckCommand {
        directory: found?,
        json,
    })
}

/// `sqlite` or `postgres`.
fn store_named(value: &OsStr) -> Option<Store> {
    match value.to_str()? {
        "sqlite" => Some(Store::Sqlite),
        "postgres" => Some(Store::Postgres),
        _ => None,
    }
}

/// `--store <sqlite|postgres>` and nothing else.
fn migrate(args: &[OsString]) -> Option<Store> {
    match args {
        [option, value] if option == "--store" => store_named(value),
        _ => None,
    }
}

/// One directory, exactly one `--store <store>`, and each
/// `--dangerous-replace` that `replace` accepts.
fn database(
    args: &[OsString],
    mut replace: impl FnMut() -> Option<()>,
) -> Option<(PathBuf, Store)> {
    let mut found: Option<PathBuf> = None;
    let mut store = None;
    let mut rest = args.iter();
    while let Some(argument) = rest.next() {
        match argument.to_str() {
            Some("--store") => {
                if store.is_some() {
                    return None;
                }
                store = Some(store_named(rest.next()?)?);
            }
            Some("--dangerous-replace") => replace()?,
            _ => {
                if found.is_some() {
                    return None;
                }
                found = Some(directory(argument)?);
            }
        }
    }
    Some((found?, store?))
}

/// At most one `--dangerous-replace` beside the directory and the store.
fn import(args: &[OsString]) -> Option<ImportCommand> {
    let mut mode = ImportMode::Initialize;
    let (directory, store) = database(args, || {
        (mode == ImportMode::Initialize).then(|| mode = ImportMode::Replace)
    })?;
    Some(ImportCommand {
        directory,
        store,
        mode,
    })
}

fn export(args: &[OsString]) -> Option<ExportCommand> {
    let (directory, store) = database(args, || None)?;
    Some(ExportCommand { directory, store })
}

fn serve(args: &[OsString]) -> Option<ServeCommand> {
    let mut store = None;
    let mut chosen_port = None;
    let mut built = None;
    let mut rest = args.iter();
    while let Some(argument) = rest.next() {
        match argument.to_str()? {
            "--store" => {
                if store.is_some() {
                    return None;
                }
                store = Some(store_named(rest.next()?)?);
            }
            "--port" => {
                if chosen_port.is_some() {
                    return None;
                }
                chosen_port = Some(port(rest.next())?);
            }
            "--built" => {
                if built.is_some() {
                    return None;
                }
                built = Some(directory(rest.next()?)?);
            }
            _ => return None,
        }
    }
    Some(ServeCommand {
        store: store?,
        port: chosen_port,
        built,
    })
}

/// The command a command line (without the program's name) names, or
/// `None` for a usage error.
pub(crate) fn parse(args: &[OsString]) -> Option<Command> {
    let (verb, rest) = args.split_first()?;
    match verb.to_str()? {
        "help" | "--help" => rest.is_empty().then_some(Command::Help),
        "version" | "--version" => rest.is_empty().then_some(Command::Version),
        "init" => match rest {
            [only] => directory(only).map(Command::Init),
            _ => None,
        },
        "run" => run(rest).map(Command::Run),
        "check" => check(rest).map(Command::Check),
        "mcp" => match rest {
            [only] => directory(only).map(Command::Mcp),
            _ => None,
        },
        "serve" => serve(rest).map(Command::Serve),
        "migrate" => migrate(rest).map(Command::Migrate),
        "import" => import(rest).map(Command::Import),
        "export" => export(rest).map(Command::Export),
        _ => None,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn parsed(args: &[&str]) -> Option<Command> {
        let args: Vec<OsString> = args.iter().map(OsString::from).collect();
        parse(&args)
    }

    mod given_run {
        use super::*;

        #[test]
        fn reads_a_directory_alone_as_opening_on_the_default_port() {
            assert_eq!(
                parsed(&["run", "space"]),
                Some(Command::Run(RunCommand {
                    directory: PathBuf::from("space"),
                    port: None,
                    open: true,
                    built: None,
                })),
                "a directory alone"
            );
        }

        #[test]
        fn reads_every_option_in_any_order() {
            assert_eq!(
                parsed(&[
                    "run",
                    "--no-open",
                    "--port",
                    "5300",
                    "space",
                    "--built",
                    "dist"
                ]),
                Some(Command::Run(RunCommand {
                    directory: PathBuf::from("space"),
                    port: Some(5300),
                    open: false,
                    built: Some(PathBuf::from("dist")),
                })),
                "every option"
            );
        }

        #[test]
        fn refuses_a_port_outside_one_to_65535() {
            for bad in ["0", "65536", "-1", "80a", "", "999999"] {
                assert_eq!(
                    parsed(&["run", "space", "--port", bad]),
                    None,
                    "port {bad:?}"
                );
            }
            assert!(
                parsed(&["run", "space", "--port", "065535"]).is_some(),
                "a leading zero is still a port"
            );
        }

        #[test]
        fn refuses_a_second_directory_a_second_port_or_no_directory() {
            for args in [
                &["run", "a", "b"][..],
                &["run", "a", "--port", "1", "--port", "2"],
                &["run"],
                &["run", ""],
                &["run", "--port"],
                &["run", "-x"],
            ] {
                assert_eq!(parsed(args), None, "{args:?}");
            }
        }
    }

    mod given_check {
        use super::*;

        #[test]
        fn reads_a_directory_and_json() {
            assert_eq!(
                parsed(&["check", "--json", "space"]),
                Some(Command::Check(CheckCommand {
                    directory: PathBuf::from("space"),
                    json: true,
                })),
                "json"
            );
            assert_eq!(parsed(&["check", "space", "--port", "1"]), None, "no port");
        }
    }

    mod given_init {
        use super::*;

        #[test]
        fn reads_one_directory_and_nothing_else() {
            assert_eq!(
                parsed(&["init", "space"]),
                Some(Command::Init(PathBuf::from("space"))),
                "a directory"
            );
            for args in [
                &["init"][..],
                &["init", ""],
                &["init", "a", "b"],
                &["init", "--no-open"],
            ] {
                assert_eq!(parsed(args), None, "{args:?}");
            }
        }
    }

    mod given_mcp {
        use super::*;

        #[test]
        fn reads_one_directory_and_nothing_else() {
            assert_eq!(
                parsed(&["mcp", "space"]),
                Some(Command::Mcp(PathBuf::from("space"))),
                "a directory"
            );
            for args in [
                &["mcp"][..],
                &["mcp", ""],
                &["mcp", "a", "b"],
                &["mcp", "space", "--no-open"],
                &["mcp", "space", "--store", "sqlite"],
            ] {
                assert_eq!(parsed(args), None, "{args:?}");
            }
        }
    }

    mod given_version {
        use super::*;

        #[test]
        fn reads_the_verb_and_the_option_alone() {
            assert_eq!(parsed(&["version"]), Some(Command::Version), "verb");
            assert_eq!(parsed(&["--version"]), Some(Command::Version), "option");
            assert_eq!(parsed(&["--version", "x"]), None, "with more");
        }
    }

    mod given_serve {
        use super::*;

        #[test]
        fn reads_the_sqlite_store_alone_as_serving_on_the_default_port() {
            assert_eq!(
                parsed(&["serve", "--store", "sqlite"]),
                Some(Command::Serve(ServeCommand {
                    store: Store::Sqlite,
                    port: None,
                    built: None,
                })),
                "the store alone"
            );
        }

        #[test]
        fn reads_the_postgres_store() {
            assert_eq!(
                parsed(&["serve", "--port", "5300", "--store", "postgres"]),
                Some(Command::Serve(ServeCommand {
                    store: Store::Postgres,
                    port: Some(5300),
                    built: None,
                })),
            );
        }

        #[test]
        fn reads_every_option_in_any_order() {
            assert_eq!(
                parsed(&[
                    "serve", "--built", "dist", "--port", "5300", "--store", "sqlite"
                ]),
                Some(Command::Serve(ServeCommand {
                    store: Store::Sqlite,
                    port: Some(5300),
                    built: Some(PathBuf::from("dist")),
                })),
                "every option"
            );
        }

        #[test]
        fn refuses_no_store_another_store_a_directory_or_a_repeated_option() {
            for args in [
                &["serve"][..],
                &["serve", "--store"],
                &["serve", "--store", "memory"],
                &["serve", "--store", "sqlite", "--store", "postgres"],
                &["serve", "--store", "sqlite", "--store", "sqlite"],
                &["serve", "--store", "sqlite", "space"],
                &["serve", "--store", "sqlite", "--port", "0"],
                &["serve", "--store", "sqlite", "--port", "1", "--port", "2"],
                &["serve", "--store", "sqlite", "--no-open"],
                &["serve", "--store", "sqlite", "--built"],
            ] {
                assert_eq!(parsed(args), None, "{args:?}");
            }
        }
    }

    mod given_migrate {
        use super::*;

        #[test]
        fn reads_either_store() {
            assert_eq!(
                parsed(&["migrate", "--store", "sqlite"]),
                Some(Command::Migrate(Store::Sqlite))
            );
            assert_eq!(
                parsed(&["migrate", "--store", "postgres"]),
                Some(Command::Migrate(Store::Postgres))
            );
        }

        #[test]
        fn refuses_no_store_another_store_or_anything_more() {
            for args in [
                &["migrate"][..],
                &["migrate", "--store"],
                &["migrate", "--store", "memory"],
                &["migrate", "--store", "sqlite", "--store", "sqlite"],
                &["migrate", "--store", "sqlite", "--port", "5300"],
                &["migrate", "sqlite"],
            ] {
                assert_eq!(parsed(args), None, "{args:?}");
            }
        }
    }

    mod given_import {
        use super::*;

        #[test]
        fn reads_a_directory_and_either_store_initializing_unless_told_to_replace() {
            assert_eq!(
                parsed(&["import", "space", "--store", "sqlite"]),
                Some(Command::Import(ImportCommand {
                    directory: PathBuf::from("space"),
                    store: Store::Sqlite,
                    mode: ImportMode::Initialize,
                })),
                "sqlite"
            );
            assert_eq!(
                parsed(&[
                    "import",
                    "--dangerous-replace",
                    "--store",
                    "postgres",
                    "space"
                ]),
                Some(Command::Import(ImportCommand {
                    directory: PathBuf::from("space"),
                    store: Store::Postgres,
                    mode: ImportMode::Replace,
                })),
                "every option in any order"
            );
        }

        #[test]
        fn refuses_no_store_no_directory_or_a_repeated_option() {
            for args in [
                &["import", "space"][..],
                &["import", "--store", "sqlite"],
                &["import", "", "--store", "sqlite"],
                &["import", "a", "b", "--store", "sqlite"],
                &["import", "space", "--store"],
                &["import", "space", "--store", "memory"],
                &["import", "space", "--store", "sqlite", "--store", "sqlite"],
                &[
                    "import",
                    "space",
                    "--store",
                    "sqlite",
                    "--dangerous-replace",
                    "--dangerous-replace",
                ],
                &["import", "space", "--store", "sqlite", "--port", "1"],
            ] {
                assert_eq!(parsed(args), None, "{args:?}");
            }
        }
    }

    mod given_export {
        use super::*;

        #[test]
        fn reads_a_directory_and_either_store() {
            assert_eq!(
                parsed(&["export", "--store", "postgres", "out"]),
                Some(Command::Export(ExportCommand {
                    directory: PathBuf::from("out"),
                    store: Store::Postgres,
                })),
            );
        }

        #[test]
        fn refuses_dangerous_replace_no_store_or_no_directory() {
            for args in [
                &["export", "out", "--store", "sqlite", "--dangerous-replace"][..],
                &["export", "out"],
                &["export", "--store", "sqlite"],
                &["export", "-x", "--store", "sqlite"],
            ] {
                assert_eq!(parsed(args), None, "{args:?}");
            }
        }
    }

    mod given_an_unknown_verb_or_help {
        use super::*;

        #[test]
        fn refuses_an_unknown_verb_and_reads_help_alone() {
            assert_eq!(parsed(&["publish", "space"]), None, "unknown verb");
            assert_eq!(parsed(&[]), None, "nothing");
            assert_eq!(parsed(&["help"]), Some(Command::Help), "help");
            assert_eq!(parsed(&["help", "x"]), None, "help with more");
        }
    }
}
