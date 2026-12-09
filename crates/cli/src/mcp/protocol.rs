//! The protocol: JSON-RPC 2.0 messages, the MCP methods the TypeScript
//! server answers (`initialize`, `ping`, `tools/list` and `tools/call`), and
//! each tool's input checked against the schema it lists before it runs.

use std::path::PathBuf;

use anyhow::Context as _;
use serde_json::{Map, Value, json};

use super::files::{self, Encoding, ToolAnswer};
use crate::output::say;

/// The protocol versions the TypeScript SDK speaks, newest first. A client
/// asking for another is answered with the newest. The conformance session's
/// `initialize` steps hold one version it speaks and one it does not.
const PROTOCOL_VERSIONS: &[&str] = &[
    "2025-11-25",
    "2025-06-18",
    "2025-03-26",
    "2024-11-05",
    "2024-10-07",
];

/// The JSON-RPC 2.0 error code for parameters a method refuses.
const INVALID_PARAMS: i64 = -32602;

/// The JSON-RPC 2.0 error code for a method the server does not answer.
const METHOD_NOT_FOUND: i64 = -32601;

const INSTRUCTIONS: &str = "This server edits one InfinityCube Aggregate directory: its Spaces, Maps, Graphs and Resources as JSON files, and the assets they name, such as a Markdown Resource's text, by paths relative to the directory. Write an asset with write_asset, which names it by its SHA-256 and answers the URL a Resource's content names it by. The format is https://github.com/tobyhede/infinity-cube/blob/main/docs/aggregate-directory.md. Edit only a directory no run of InfinityCube is serving, since a run overwrites what you write. Call list_files first; read aggregate.json and each space.json it lists before writing, and if it lists none the directory is empty and check says what to write. Call check after writing: it Imports the directory as a run does and answers what it refuses. Dot-entries and symbolic links are refused.";

const PATH_DESCRIPTION: &str = "A file path relative to the Aggregate directory";
const ENCODING_DESCRIPTION: &str = "How the file's bytes are carried as text: utf8, the default, or base64 for a binary file such as an image";

/// The tools, as `tools/list` lists them: the JSON Schema the TypeScript SDK
/// writes for each tool's input, word for word.
fn tools() -> Value {
    let path = json!({ "type": "string", "description": PATH_DESCRIPTION });
    let encoding = json!({ "type": "string", "enum": ["utf8", "base64"], "description": ENCODING_DESCRIPTION });
    let no_input = json!({ "type": "object", "properties": {} });
    let schema = |properties: Value, required: &[&str]| {
        json!({
            "type": "object",
            "properties": properties,
            "required": required,
            "additionalProperties": false,
            "$schema": "http://json-schema.org/draft-07/schema#",
        })
    };
    let tool = |name: &str, description: &str, input: Value, annotations: Value| {
        json!({
            "name": name,
            "description": description,
            "inputSchema": input,
            "annotations": annotations,
            "execution": { "taskSupport": "forbidden" },
        })
    };
    json!([
        tool(
            "list_files",
            "List every file in the Aggregate directory, by path relative to it",
            no_input.clone(),
            json!({ "readOnlyHint": true }),
        ),
        tool(
            "read_file",
            "Read a file's text, or its bytes as base64",
            schema(json!({ "path": path, "encoding": encoding }), &["path"]),
            json!({ "readOnlyHint": true }),
        ),
        tool(
            "write_file",
            "Create or replace a file, creating its parent directories",
            schema(
                json!({
                    "path": path,
                    "content": { "type": "string", "description": "The file's complete new text, or its bytes as base64" },
                    "encoding": encoding,
                }),
                &["path", "content"],
            ),
            json!({ "destructiveHint": true, "idempotentHint": true }),
        ),
        tool(
            "write_asset",
            "Write bytes as an asset, assets/<hash>.<extension>, named by their SHA-256, answering the URL a Resource's content names it by, such as a Markdown Resource's { \"url\": \"/assets/<hash>\" }",
            schema(
                json!({
                    "content": { "type": "string", "description": "The asset's text, or its bytes as base64" },
                    "encoding": encoding,
                    "extension": {
                        "type": "string",
                        "pattern": "^[A-Za-z0-9]+$",
                        "description": "The file extension, which names its media type: md, the default for text, for Markdown, and mmd for Mermaid source. Bytes carried as base64 name theirs.",
                    },
                }),
                &["content"],
            ),
            json!({ "destructiveHint": false, "idempotentHint": true }),
        ),
        tool(
            "delete_file",
            "Delete one file",
            schema(json!({ "path": path }), &["path"]),
            json!({ "destructiveHint": true }),
        ),
        tool(
            "check",
            "Import the Aggregate directory as a run does, answering whether it is accepted and, if not, why",
            no_input,
            json!({ "readOnlyHint": true }),
        ),
    ])
}

/// What a JSON value is, as a schema check names it.
fn type_name(value: &Value) -> &'static str {
    match value {
        Value::Null => "null",
        Value::Bool(_) => "boolean",
        Value::Number(_) => "number",
        Value::String(_) => "string",
        Value::Array(_) => "array",
        Value::Object(_) => "object",
    }
}

/// A tool's input, checked: each problem is collected, as the TypeScript
/// SDK collects them, and none runs the tool.
struct Input<'a> {
    arguments: &'a Map<String, Value>,
    problems: Vec<String>,
}

impl<'a> Input<'a> {
    fn string(&mut self, key: &str) -> Option<&'a str> {
        match self.arguments.get(key) {
            None => {
                self.problems.push(format!("Required at {key}"));
                None
            }
            Some(value) => self.optional_string(key, Some(value)),
        }
    }

    fn optional_string(&mut self, key: &str, value: Option<&'a Value>) -> Option<&'a str> {
        match value? {
            Value::String(text) => Some(text),
            other => {
                self.problems.push(format!(
                    "Expected string, received {} at {key}",
                    type_name(other)
                ));
                None
            }
        }
    }

    fn encoding(&mut self) -> Encoding {
        match self.arguments.get("encoding") {
            None => Encoding::Utf8,
            Some(Value::String(text)) if text == "utf8" => Encoding::Utf8,
            Some(Value::String(text)) if text == "base64" => Encoding::Base64,
            Some(other) => {
                let received = match other {
                    Value::String(text) => format!("'{text}'"),
                    other => type_name(other).to_owned(),
                };
                self.problems.push(format!(
                    "Invalid enum value. Expected 'utf8' | 'base64', received {received} at encoding"
                ));
                Encoding::Utf8
            }
        }
    }

    fn extension(&mut self) -> Option<&'a str> {
        let extension = self.optional_string("extension", self.arguments.get("extension"))?;
        if !extension.is_empty() && extension.bytes().all(|byte| byte.is_ascii_alphanumeric()) {
            Some(extension)
        } else {
            self.problems.push("Invalid at extension".to_owned());
            None
        }
    }
}

/// A tool's answer: its text, whether it is an error, and what it carries as
/// structured content.
fn tool_result(answer: ToolAnswer) -> Value {
    let mut result = json!({
        "content": [{ "type": "text", "text": answer.text }],
        "isError": answer.is_error,
    });
    if let (Some(structured), Some(object)) = (answer.structured, result.as_object_mut()) {
        let _structured = object.insert("structuredContent".to_owned(), structured);
    }
    result
}

/// A protocol error answered as a tool error, as the TypeScript SDK answers
/// an unknown tool or input its schema refuses.
fn protocol_error(message: &str) -> Value {
    tool_result(ToolAnswer {
        text: format!("MCP error {INVALID_PARAMS}: {message}"),
        is_error: true,
        structured: None,
    })
}

/// A tool call whose input its schema accepts.
enum Call<'a> {
    ListFiles,
    ReadFile {
        path: &'a str,
        encoding: Encoding,
    },
    WriteFile {
        path: &'a str,
        content: &'a str,
        encoding: Encoding,
    },
    WriteAsset {
        content: &'a str,
        encoding: Encoding,
        extension: Option<&'a str>,
    },
    DeleteFile {
        path: &'a str,
    },
    Check,
}

/// The call `name` and `arguments` make, or the protocol error answering an
/// unknown tool or input its schema refuses. Keys a schema does not name are
/// ignored, as the SDK's schemas strip them;
/// `given_input_its_schema_refuses` holds that.
fn parse_call<'a>(name: &str, arguments: &'a Map<String, Value>) -> Result<Call<'a>, Value> {
    let mut input = Input {
        arguments,
        problems: Vec::new(),
    };
    let call = match name {
        "list_files" => Some(Call::ListFiles),
        "check" => Some(Call::Check),
        "read_file" => {
            let path = input.string("path");
            let encoding = input.encoding();
            path.map(|path| Call::ReadFile { path, encoding })
        }
        "write_file" => {
            let path = input.string("path");
            let content = input.string("content");
            let encoding = input.encoding();
            path.zip(content).map(|(path, content)| Call::WriteFile {
                path,
                content,
                encoding,
            })
        }
        "write_asset" => {
            let content = input.string("content");
            let encoding = input.encoding();
            let extension = input.extension();
            content.map(|content| Call::WriteAsset {
                content,
                encoding,
                extension,
            })
        }
        "delete_file" => input.string("path").map(|path| Call::DeleteFile { path }),
        _ => return Err(protocol_error(&format!("Tool {name} not found"))),
    };
    match call {
        Some(call) if input.problems.is_empty() => Ok(call),
        _ => Err(protocol_error(&format!(
            "Input validation error: Invalid arguments for tool {name}: {}",
            input.problems.join(", ")
        ))),
    }
}

/// The surrogate code unit a `\uXXXX` escape at the start of `text` names,
/// if it names one.
fn surrogate_escape(text: &str) -> Option<u16> {
    let digits = text.strip_prefix("\\u")?.get(..4)?;
    let unit = u16::from_str_radix(digits, 16).ok()?;
    (0xD800..=0xDFFF).contains(&unit).then_some(unit)
}

/// `line` with each `\uXXXX` escape of a lone surrogate written `\uFFFD`.
/// `JSON.parse` accepts a lone surrogate and Node writes it to a file or a
/// path as a replacement character, while serde_json refuses the message, so
/// the TypeScript server answers a request this server would not. The bytes
/// written then agree; an answer that repeats the input does not, the one
/// difference ADR 0194 keeps. `given_a_line_holding_a_surrogate_escape`
/// holds the rewrite, and the conformance session's `surrogate.md` steps the
/// bytes.
fn without_lone_surrogates(line: &str) -> std::borrow::Cow<'_, str> {
    if !line.contains("\\u") {
        return std::borrow::Cow::Borrowed(line);
    }
    let mut written = String::with_capacity(line.len());
    let mut rest = line;
    while let Some(at) = rest.find('\\') {
        written.push_str(&rest[..at]);
        rest = &rest[at..];
        match surrogate_escape(rest) {
            Some(0xD800..=0xDBFF)
                if surrogate_escape(&rest[6..]).is_some_and(|low| low >= 0xDC00) =>
            {
                written.push_str(&rest[..12]);
                rest = &rest[12..];
            }
            Some(_) => {
                written.push_str("\\uFFFD");
                rest = &rest[6..];
            }
            None => {
                // Any other escape is two characters, so `\\u` is a
                // backslash followed by a `u`, not an escape.
                let end = rest[1..]
                    .chars()
                    .next()
                    .map_or(1, |escaped| 1 + escaped.len_utf8());
                written.push_str(&rest[..end]);
                rest = &rest[end..];
            }
        }
    }
    written.push_str(rest);
    std::borrow::Cow::Owned(written)
}

/// The server for one directory.
pub(crate) struct Server {
    directory: PathBuf,
    runtime: tokio::runtime::Runtime,
}

impl Server {
    /// The server for the absolute path `directory`.
    pub(crate) fn new(directory: PathBuf) -> anyhow::Result<Self> {
        let runtime = tokio::runtime::Builder::new_current_thread()
            .enable_all()
            .build()
            .context("could not start the async runtime")?;
        Ok(Self { directory, runtime })
    }

    /// The line answering one line of input, or `None` for a notification,
    /// a response, or a line that is not a JSON-RPC message.
    pub(crate) fn answer(&self, line: &str) -> Option<String> {
        let message: Value = match serde_json::from_str(&without_lone_surrogates(line)) {
            Ok(message) => message,
            Err(error) => {
                say(&format!("Not a JSON-RPC message, so not answered: {error}"));
                return None;
            }
        };
        if message.get("jsonrpc").and_then(Value::as_str) != Some("2.0") {
            say("Not a JSON-RPC 2.0 message, so not answered.");
            return None;
        }
        let id = message.get("id")?.clone();
        let method = message.get("method")?.as_str()?;
        let params = message.get("params").unwrap_or(&Value::Null);
        let response = match self.method(method, params) {
            Ok(result) => json!({ "jsonrpc": "2.0", "id": id, "result": result }),
            Err((code, text)) => {
                json!({ "jsonrpc": "2.0", "id": id, "error": { "code": code, "message": text } })
            }
        };
        Some(response.to_string())
    }

    fn method(&self, method: &str, params: &Value) -> Result<Value, (i64, &'static str)> {
        match method {
            "initialize" => {
                let asked = params
                    .get("protocolVersion")
                    .and_then(Value::as_str)
                    .ok_or((INVALID_PARAMS, "Invalid params"))?;
                let version = PROTOCOL_VERSIONS
                    .iter()
                    .find(|version| **version == asked)
                    .or(PROTOCOL_VERSIONS.first())
                    .copied()
                    .unwrap_or(asked);
                Ok(json!({
                    "protocolVersion": version,
                    "capabilities": { "tools": { "listChanged": true } },
                    "serverInfo": { "name": "infinity-cube", "version": "0.0.0" },
                    "instructions": INSTRUCTIONS,
                }))
            }
            "ping" => Ok(json!({})),
            "tools/list" => Ok(json!({ "tools": tools() })),
            "tools/call" => {
                let name = params
                    .get("name")
                    .and_then(Value::as_str)
                    .ok_or((INVALID_PARAMS, "Invalid params"))?;
                let empty = Map::new();
                let arguments = match params.get("arguments") {
                    None | Some(Value::Null) => &empty,
                    Some(Value::Object(arguments)) => arguments,
                    Some(_) => return Err((INVALID_PARAMS, "Invalid params")),
                };
                Ok(self.call(name, arguments))
            }
            _ => Err((METHOD_NOT_FOUND, "Method not found")),
        }
    }

    fn call(&self, name: &str, arguments: &Map<String, Value>) -> Value {
        let call = match parse_call(name, arguments) {
            Ok(call) => call,
            Err(error) => return error,
        };
        let directory = &self.directory;
        let answer = match call {
            Call::ListFiles => files::list_files(directory),
            Call::ReadFile { path, encoding } => files::read_file(directory, path, encoding),
            Call::WriteFile {
                path,
                content,
                encoding,
            } => self
                .runtime
                .block_on(files::write_file(directory, path, content, encoding)),
            Call::WriteAsset {
                content,
                encoding,
                extension,
            } => self
                .runtime
                .block_on(files::write_asset(directory, content, encoding, extension)),
            Call::DeleteFile { path } => files::delete_file(directory, path),
            Call::Check => Ok(self.runtime.block_on(files::check(directory))),
        };
        tool_result(answer.unwrap_or_else(ToolAnswer::refused))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    mod given_input_its_schema_refuses {
        use super::*;

        fn refusal(name: &str, arguments: &Value) -> String {
            let arguments = arguments.as_object().cloned().unwrap_or_default();
            match parse_call(name, &arguments) {
                Ok(_) => String::from("accepted"),
                Err(error) => error["content"][0]["text"]
                    .as_str()
                    .unwrap_or_default()
                    .to_owned(),
            }
        }

        #[test]
        fn names_the_type_it_received_as_the_sdk_does() {
            for (value, received) in [
                (json!(null), "null"),
                (json!(true), "boolean"),
                (json!(1), "number"),
                (json!([]), "array"),
                (json!({}), "object"),
            ] {
                assert_eq!(
                    refusal("delete_file", &json!({ "path": value })),
                    format!(
                        "MCP error -32602: Input validation error: Invalid arguments for tool delete_file: Expected string, received {received} at path"
                    ),
                    "a {received} path"
                );
            }
        }

        #[test]
        fn ignores_a_key_no_schema_names_as_the_sdk_strips_it() {
            assert_eq!(
                refusal(
                    "delete_file",
                    &json!({ "path": "notes.md", "recursive": true })
                ),
                "accepted",
                "an unknown key"
            );
        }

        #[test]
        fn names_a_string_it_received_for_an_enum_by_its_text() {
            assert_eq!(
                refusal(
                    "read_file",
                    &json!({ "path": "notes.md", "encoding": "latin1" })
                ),
                "MCP error -32602: Input validation error: Invalid arguments for tool read_file: Invalid enum value. Expected 'utf8' | 'base64', received 'latin1' at encoding",
                "a string encoding"
            );
            assert_eq!(
                refusal("read_file", &json!({ "path": "notes.md", "encoding": 7 })),
                "MCP error -32602: Input validation error: Invalid arguments for tool read_file: Invalid enum value. Expected 'utf8' | 'base64', received number at encoding",
                "a number encoding"
            );
        }
    }

    mod given_a_line_holding_a_surrogate_escape {
        use super::*;

        #[test]
        fn writes_a_lone_surrogate_as_a_replacement_character() {
            for (line, written) in [
                (r#""a\ud800b""#, r#""a\uFFFDb""#),
                (r#""a\uDC00b""#, r#""a\uFFFDb""#),
                (r#""\ud800\ud800""#, r#""\uFFFD\uFFFD""#),
                (r#""\udc00\ud800""#, r#""\uFFFD\uFFFD""#),
                (r#""\ud800""#, r#""\uFFFD""#),
            ] {
                assert_eq!(without_lone_surrogates(line), written, "{line}");
            }
        }

        #[test]
        fn keeps_a_pair_and_every_other_escape() {
            for line in [
                r#""\ud83d\ude00""#,
                r#""\\ud800""#,
                r#""\"\n\u00e9é\\""#,
                r#""trailing \"#,
            ] {
                assert_eq!(without_lone_surrogates(line), line, "{line}");
            }
        }

        #[test]
        fn answers_a_request_holding_one() {
            let parent = std::env::temp_dir();
            let server = Server::new(parent).unwrap();
            let answer = server
                .answer(r#"{"jsonrpc":"2.0","id":1,"method":"ping","params":{"_meta":{"note":"\ud800"}}}"#)
                .unwrap();
            assert_eq!(
                answer, r#"{"id":1,"jsonrpc":"2.0","result":{}}"#,
                "the answer"
            );
        }
    }

    #[test]
    fn names_a_string_as_a_string() {
        assert_eq!(type_name(&json!("text")), "string", "a string");
    }
}
