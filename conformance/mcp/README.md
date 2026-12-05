# MCP conformance session

One scripted MCP session that `pnpm --silent cube mcp <dir>` and the Rust CLI's `infinity-cube mcp <dir>` must answer alike (Storage ST-111, ST-112), so a client configured for one works with the other.

- The server is started on a copy of `conformance/init/expected` at `<parent>/space`, with `<parent>/outside.txt` beside it for paths that leave the directory. Nothing in the session may change that file.
- `session.json` lists each message in order: `initialize`, `tools/list`, then every tool, including writes that `check` then refuses, paths outside the directory, and input a tool's schema refuses. A message is sent as one line of standard input, with the id `index + 1` unless it is a `notification`, and the next is sent only once its answer has arrived.
- Each request's `expect` is its answer reduced to what both runtimes must agree on: a JSON-RPC error's `code` alone; a tool result's `isError` with its `structuredContent` when it carries one (a refusal's kind and path, or a check's outcome with its refusals as a multiset), its text when it succeeded, or the protocol error code its text begins with; and any other result whole. The absolute path of the directory is written `{directory}`. Wording is compared only where an answer succeeded.
- Standard output carries nothing but one answer to each request, and the server exits zero once standard input closes.

`test/unit/mcp-conformance.test.ts` (`test/support/mcp-session.ts`) runs the session against `pnpm --silent cube mcp`; `INFINITY_CUBE_WRITE_MCP_SESSION=1 pnpm exec vitest run test/unit/mcp-conformance.test.ts` rewrites every `expect` from what it answers. `crates/cli/tests/mcp.rs` runs it against the Rust binary and holds it to those answers. A change to a tool's answers changes this file and both servers in one change. `conformance/**` is `-text` in `.gitattributes` and ignored by Prettier, as the intake corpus is.
