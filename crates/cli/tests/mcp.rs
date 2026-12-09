//! `infinity-cube mcp`, run as a process: the MCP conformance session
//! (`conformance/mcp/README.md`), whose answers `pnpm cube mcp` gave, each
//! reduced as `test/support/mcp-session.ts` reduces them; standard output
//! carrying nothing but protocol; and the directories the verb refuses.

#![allow(
    clippy::unwrap_used,
    clippy::expect_used,
    clippy::panic,
    reason = "a test fails by panicking"
)]

mod common;

use std::fs;
use std::io::{BufRead as _, BufReader, Write as _};
use std::path::Path;
use std::process::{Child, Command, Stdio};
use std::sync::mpsc;

use common::{BINARY, PATIENCE, copy_tree, repository, stderr};
use serde_json::{Map, Value, json};

/// The server for `directory`, its standard output read line by line on a
/// thread of its own.
struct Server {
    child: Child,
    lines: mpsc::Receiver<String>,
}

impl Server {
    fn start(directory: &Path) -> Self {
        let mut child = Command::new(BINARY)
            .arg("mcp")
            .arg(directory)
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::inherit())
            .spawn()
            .unwrap();
        let stdout = child.stdout.take().unwrap();
        let (send, lines) = mpsc::channel();
        let _reader = std::thread::spawn(move || {
            for line in BufReader::new(stdout).lines() {
                let Ok(line) = line else { return };
                if send.send(line).is_err() {
                    return;
                }
            }
        });
        Self { child, lines }
    }

    fn send(&mut self, message: &Value) {
        let stdin = self.child.stdin.as_mut().unwrap();
        writeln!(stdin, "{message}").unwrap();
        stdin.flush().unwrap();
    }

    fn send_line(&mut self, line: &str) {
        let stdin = self.child.stdin.as_mut().unwrap();
        writeln!(stdin, "{line}").unwrap();
        stdin.flush().unwrap();
    }

    /// Send `bytes`, which need not be UTF-8, as one line.
    fn send_bytes(&mut self, bytes: &[u8]) {
        let stdin = self.child.stdin.as_mut().unwrap();
        stdin.write_all(bytes).unwrap();
        stdin.write_all(b"\n").unwrap();
        stdin.flush().unwrap();
    }

    /// The next line on standard output, which must come within patience.
    fn next_line(&self, waiting_for: &str) -> String {
        self.lines
            .recv_timeout(PATIENCE)
            .unwrap_or_else(|error| panic!("no answer to {waiting_for}: {error}"))
    }

    /// Close standard input, and answer the exit code and every line written after.
    fn finish(mut self) -> (Option<i32>, Vec<String>) {
        drop(self.child.stdin.take());
        let status = self.child.wait().unwrap();
        (status.code(), self.lines.iter().collect())
    }
}

/// `value` with every occurrence of `directory` in a string written `{directory}`.
fn placed(value: Value, directory: &str) -> Value {
    match value {
        Value::String(text) => Value::String(text.replace(directory, "{directory}")),
        Value::Array(items) => Value::Array(
            items
                .into_iter()
                .map(|item| placed(item, directory))
                .collect(),
        ),
        Value::Object(entries) => Value::Object(
            entries
                .into_iter()
                .map(|(key, item)| (key, placed(item, directory)))
                .collect(),
        ),
        other => other,
    }
}

/// A check's refusals in one order, so two answers compare as multisets.
fn sorted_refusals(mut structured: Value) -> Value {
    if let Some(refusals) = structured.get_mut("refusals").and_then(Value::as_array_mut) {
        refusals.sort_by_key(Value::to_string);
    }
    structured
}

/// A reduced answer with its check's refusals in the order `sorted_refusals`
/// gives, which is not the order the session was written in, so an expected
/// answer and a received one compare as multisets.
fn comparable(mut reduced: Value) -> Value {
    if let Some(structured) = reduced.get_mut("structured") {
        *structured = sorted_refusals(structured.take());
    }
    reduced
}

/// A tool's answer as the runtimes must agree on it.
fn reduced_tool_result(result: &Value) -> Value {
    let is_error = result["isError"].as_bool() == Some(true);
    let text: String = result["content"]
        .as_array()
        .unwrap()
        .iter()
        .map(|item| item["text"].as_str().unwrap_or_default())
        .collect();
    if let Some(structured) = result.get("structuredContent") {
        let structured = sorted_refusals(structured.clone());
        return if is_error {
            json!({ "isError": true, "structured": structured })
        } else {
            json!({ "isError": false, "text": text, "structured": structured })
        };
    }
    if !is_error {
        return json!({ "isError": false, "text": text });
    }
    let code = text
        .strip_prefix("MCP error ")
        .and_then(|rest| rest.split_once(':'))
        .and_then(|(code, _)| code.parse::<i64>().ok());
    match code {
        Some(code) => json!({ "isError": true, "code": code }),
        None => json!({ "isError": true, "text": text }),
    }
}

fn reduced(method: &str, response: &Value) -> Value {
    if let Some(error) = response.get("error") {
        return json!({ "error": { "code": error["code"] } });
    }
    if method == "tools/call" {
        reduced_tool_result(&response["result"])
    } else {
        response["result"].clone()
    }
}

/// A fresh directory for the session, as `test/support/mcp-session.ts` makes
/// one: `space`, holding the link `outside-link.txt` to `outside.txt` beside
/// it, and `empty`, which holds nothing.
fn session_directory() -> (tempfile::TempDir, std::path::PathBuf) {
    let parent = tempfile::tempdir().unwrap();
    let directory = parent.path().join("space");
    copy_tree(&repository().join("conformance/init/expected"), &directory);
    fs::write(parent.path().join("outside.txt"), "outside\n").unwrap();
    let link = directory.join("outside-link.txt");
    #[cfg(unix)]
    std::os::unix::fs::symlink(Path::new("..").join("outside.txt"), &link).unwrap();
    #[cfg(windows)]
    std::os::windows::fs::symlink_file(Path::new("..").join("outside.txt"), &link).unwrap();
    fs::create_dir(parent.path().join("empty")).unwrap();
    (parent, directory)
}

/// Send `steps` to a server started on `directory`, each answer held to its
/// step's `expect`, then close its standard input: standard output must carry
/// nothing else, and the server must exit zero.
fn run_steps(directory: &Path, steps: &[Value]) {
    let shown = directory.to_str().unwrap().to_owned();
    let mut server = Server::start(directory);
    let mut stray = Vec::new();
    for (index, step) in steps.iter().enumerate() {
        let note = step["note"].as_str().unwrap();
        let method = step["method"].as_str().unwrap();
        let notification = step["notification"].as_bool() == Some(true);
        let id = index + 1;
        let mut message = Map::new();
        let _version = message.insert("jsonrpc".to_owned(), json!("2.0"));
        if !notification {
            let _id = message.insert("id".to_owned(), json!(id));
        }
        let _method = message.insert("method".to_owned(), json!(method));
        if let Some(params) = step.get("params") {
            let _params = message.insert("params".to_owned(), params.clone());
        }
        match step.get("line").and_then(Value::as_str) {
            // Each character of a step's line is one byte, as Latin-1 writes it.
            Some(line) => server.send_bytes(
                &line
                    .chars()
                    .map(|character| u8::try_from(u32::from(character)).unwrap())
                    .collect::<Vec<u8>>(),
            ),
            None => server.send(&Value::Object(message)),
        }
        if notification {
            continue;
        }
        let response = loop {
            let line = server.next_line(note);
            match serde_json::from_str::<Value>(&line) {
                Ok(response) if response["id"] == json!(id) => break response,
                _ => stray.push(line),
            }
        };
        assert_eq!(
            placed(reduced(method, &response), &shown),
            comparable(step["expect"].clone()),
            "step {id}, {note}: {response}"
        );
    }
    let (code, after) = server.finish();
    stray.extend(after);
    assert_eq!(
        stray,
        Vec::<String>::new(),
        "standard output that answered nothing"
    );
    assert_eq!(code, Some(0), "the exit code once standard input closes");
}

mod given_a_check_with_two_refusals {
    use super::*;

    #[test]
    fn compares_the_expected_and_received_refusals_as_multisets() {
        // Sorted as `JSON.stringify` writes them, `kind` first, which is not
        // the order serde_json writes their keys in.
        let refusals = json!([
            { "kind": "a", "id": "z" },
            { "kind": "b", "id": "y" },
        ]);
        let expected = json!({
            "isError": true,
            "structured": { "outcome": "refused", "refusals": refusals },
        });
        let received = reduced_tool_result(&json!({
            "content": [{ "type": "text", "text": "refused" }],
            "isError": true,
            "structuredContent": { "outcome": "refused", "refusals": refusals },
        }));

        assert_eq!(received, comparable(expected), "the same multiset");
    }
}

mod given_the_conformance_session {
    use super::*;

    #[test]
    fn answers_every_step_as_pnpm_cube_mcp_did() {
        let session: Value = serde_json::from_slice(
            &fs::read(repository().join("conformance/mcp/session.json")).unwrap(),
        )
        .unwrap();
        let (parent, directory) = session_directory();
        run_steps(&directory, session["steps"].as_array().unwrap());
        run_steps(
            &parent.path().join("empty"),
            session["emptyDirectorySteps"].as_array().unwrap(),
        );
        assert_eq!(
            fs::read_to_string(parent.path().join("outside.txt")).unwrap(),
            "outside\n",
            "the file outside the directory"
        );
    }
}

mod given_standard_output {
    use super::*;

    #[test]
    fn carries_nothing_but_a_json_rpc_response_to_each_request() {
        let (_parent, directory) = session_directory();
        let mut server = Server::start(&directory);
        // A line that is not JSON, a notification and a response from the
        // client are each answered with nothing on standard output.
        server.send_line("not json");
        server.send(&json!({ "jsonrpc": "2.0", "method": "notifications/initialized" }));
        server.send(&json!({ "jsonrpc": "2.0", "id": 99, "result": {} }));
        server.send(&json!({ "jsonrpc": "2.0", "id": 1, "method": "tools/call", "params": { "name": "check" } }));
        server.send(&json!({ "jsonrpc": "2.0", "id": 2, "method": "tools/call", "params": { "name": "read_file", "arguments": { "path": "missing" } } }));
        let first: Value = serde_json::from_str(&server.next_line("check")).unwrap();
        let second: Value = serde_json::from_str(&server.next_line("read_file")).unwrap();
        let (code, after) = server.finish();

        assert_eq!(first["jsonrpc"], "2.0", "a JSON-RPC response: {first}");
        assert_eq!(first["id"], 1, "the check answered first: {first}");
        assert_eq!(second["id"], 2, "then the read: {second}");
        assert_eq!(
            after,
            Vec::<String>::new(),
            "nothing else on standard output"
        );
        assert_eq!(code, Some(0), "exits zero once standard input closes");
    }
}

mod given_a_directory_it_cannot_serve {
    use super::*;

    #[test]
    fn refuses_a_missing_directory_naming_init_and_serves_nothing() {
        let parent = tempfile::tempdir().unwrap();
        let missing = parent.path().join("missing");

        let output = Command::new(BINARY)
            .arg("mcp")
            .arg(&missing)
            .stdin(Stdio::null())
            .output()
            .unwrap();

        assert_eq!(output.status.code(), Some(1), "exit code");
        assert!(output.stdout.is_empty(), "nothing on standard output");
        let said = stderr(&output);
        assert!(
            said.contains("does not exist") && said.contains("infinity-cube init"),
            "names init: {said}"
        );
    }

    #[test]
    fn refuses_a_file_and_serves_nothing() {
        let parent = tempfile::tempdir().unwrap();
        let file = parent.path().join("space.json");
        fs::write(&file, "{}\n").unwrap();

        let output = Command::new(BINARY)
            .arg("mcp")
            .arg(&file)
            .stdin(Stdio::null())
            .output()
            .unwrap();

        assert_eq!(output.status.code(), Some(1), "exit code");
        assert!(output.stdout.is_empty(), "nothing on standard output");
        assert!(
            stderr(&output).contains("is not a directory"),
            "says so: {}",
            stderr(&output)
        );
    }

    /// A trailing slash makes `lstat` follow the link, so it is given both
    /// ways.
    #[cfg(unix)]
    #[test]
    fn refuses_a_linked_directory_naming_the_link_and_serves_nothing() {
        let parent = tempfile::tempdir().unwrap();
        let parent = parent.path().canonicalize().unwrap();
        fs::create_dir(parent.join("served")).unwrap();
        let link = parent.join("linked");
        std::os::unix::fs::symlink(parent.join("served"), &link).unwrap();

        for given in ["linked", "linked/"] {
            let output = Command::new(BINARY)
                .arg("mcp")
                .arg(given)
                .current_dir(&parent)
                .stdin(Stdio::null())
                .output()
                .unwrap();

            assert_eq!(output.status.code(), Some(1), "exit code for {given}");
            assert!(
                output.stdout.is_empty(),
                "nothing on standard output for {given}"
            );
            assert_eq!(
                stderr(&output),
                format!(
                    "{} is a symbolic link, which the MCP server does not follow. Name the directory it links to.\n",
                    link.display()
                ),
                "names the link for {given}"
            );
        }
    }
}
