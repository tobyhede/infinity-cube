# The directory MCP server is one contract in both runtimes, and its words name no command

Status: accepted
Date: 2026-12-09
Refines: 0160
Refined by: 0202
Related: 0134, 0155, 0156, 0162

`pnpm cube mcp <dir>` serves an Aggregate directory's files to an MCP client over standard input and output (Storage ST-111, ST-112). ADR 0155 moves the server side to Rust, so the Rust CLI gains `infinity-cube mcp <dir>`, and for a time both runtimes serve the same directory to the same clients. No ADR said what the two owe each other, what a client may depend on in an answer, or what either does with a `<dir>` that is a symbolic link. ADR 0141 describes a different MCP server, one inside a run, and is proposed.

## The decision

- **A client configured for one runtime works with the other.** Both serve the same tool names, the same input schemas and the same answers. A difference between them is a defect unless this ADR names it.
- **One scripted session holds both to it.** `conformance/mcp/session.json` records each message and its answer, and each runtime's test runs the whole session against its own server: `test/unit/mcp-conformance.test.ts` and `crates/cli/tests/mcp.rs`. An answer is compared as a JSON value. A refusal is compared by its kind and the path it is about, not by its words, as ADR 0156 compares intake refusals.
- **A refusal carries its kind and its path as structured content, beside its text.** The kinds are `absolute`, `outside`, `dot-entry`, `symbolic-link`, `not-a-file`, `not-utf8`, `extension-missing`, `too-large`, `asset-held`, and `failed` for a read or write the filesystem refused. `check` carries its outcome the same way, as `infinity-cube check --json` writes it. A client may branch on a kind. The text is for a person and may change.
- **The instructions and tool descriptions name no command.** They say what to write and what `check` found, never `pnpm cube run` or `infinity-cube run`. What the server prints on standard error when it refuses to start is outside this rule, since no client reads it: a missing `<dir>` is still refused naming each runtime's own `init`.
- **A `<dir>` that is a symbolic link is refused at startup, and nothing is served.** The refusal names the link and says the server follows no link. Only the last segment of `<dir>` counts: a link among its ancestors is left alone, and `mcp linked/` is refused as `mcp linked` is. This decides what `mcp` does and nothing about Import, Running or Export.
- **A lone surrogate is the one difference kept.** A request whose JSON escapes a lone UTF-16 surrogate, such as `"\ud800"`, is answered by both runtimes, and both write U+FFFD to the file or path it names. Where an answer repeats the input, the TypeScript server repeats the lone surrogate and the Rust server repeats U+FFFD. The session compares the bytes written and no answer that repeats such input.

## Why

- **The client's configuration is the thing to protect.** An author's MCP client names a command and nothing else. If the two servers answered differently, moving that one line from `pnpm cube mcp` to `infinity-cube mcp` would change what the client's model sees, and nobody would know why its edits changed.
- **A kind is what a client can act on.** Before this, a refusal was a sentence, so a client could only show it. The conformance session also needs something to compare that is not wording, since the runtimes word a filesystem error differently.
- **A command in the instructions is wrong in one runtime.** The instructions reach the client's model, which repeats them to the author. "Run `pnpm cube run`" is false for a client of the Rust CLI, and the reverse is false for the other. A client of this server may also have no shell at all (ST-111).
- **A server that starts must be able to work.** With a linked `<dir>`, both runtimes used to start, list every file, and then refuse every read, write and delete as `symbolic-link`, naming the file and not the link. Refusing at startup says what is wrong once, where the author who typed the path sees it. Export already refuses to write into a linked directory (`rejectSymbolicLinks` checks the directory itself), so `mcp` now agrees with it.
- **Ancestors are not checked because the tools never checked them.** On macOS `/tmp` and `/var` are links, so checking ancestors would refuse most temporary directories.
- **The MCP line is not one of ADR 0160's two doors, and this ADR says so where ADR 0160 did not.** ADR 0160's rule reads as covering all JSON text in either runtime; this ADR narrows it to the texts InfinityCube stores, and for a request line it keeps the U+FFFD replacement ADR 0160 rejected for those. ADR 0160 refuses a lone surrogate at Import and in a commit body, because those texts are stored and must read back as written. Here the TypeScript server's transport is the MCP SDK's, which reads each line with `JSON.parse` before any InfinityCube code runs, and Node then writes the lone surrogate as U+FFFD. The Rust server rewrites the escape to `�` before `serde_json` reads the line (`without_lone_surrogates` in `crates/cli/src/mcp/protocol.rs`), so the bytes on disk are the same. `check` and Import still refuse a file that itself escapes a lone surrogate, as ADR 0160 says.

## Rejected

- **Each runtime's instructions naming its own command.** The two would then serve different instructions, the session could not hold them to one answer, and a client with no shell would still be told to run something.
- **Keeping the linked `<dir>` as it was.** The runtimes agreed, so the session passed, but the server was useless and its refusals named the wrong path.
- **Resolving a linked `<dir>` once at startup and serving what it names.** `mcp` would then write into a directory through a link that Export refuses to write through, and ADR 0134's reason, that a link can point outside what the author meant, applies to the root as much as to a file in it.
- **Refusing a lone surrogate in both runtimes, as ADR 0160 does at its doors.** The TypeScript server would need to inspect every string of every tool's input after the SDK has parsed it, and the Rust server would need to read an id out of a line its parser refuses, to answer it. No real client sends such input. The cost accepted is ADR 0160's own objection: the server accepts text whose value is then not the value written, without saying so.
- **Comparing refusals by their words.** Each runtime would have to copy the other's sentences, filesystem errors included.

## Consequences

- Storage ST-111 restates the startup refusal and the lone-surrogate difference, and cites this ADR.
- A new refusal kind, tool or input field is a change to both servers and to the session in one pull request.
- When the TypeScript server is retired, the session stays as the Rust server's record of the answers clients were given.
