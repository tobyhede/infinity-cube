# `infinity-cube` is the one command and the one server

Status: accepted
Date: 2026-12-24
Refines: 0124, 0155, 0156, 0162, 0174, 0194, 0200
Related: 0030, 0034, 0119, 0130, 0133, 0176

ADR 0155 ends with the TypeScript server retired once the Rust host answers every server-side host. That point is reached: the desktop shell, the development scripts, the browser suites and both restart proofs run on the Rust host, and every verb `pnpm cube` answered has a Rust counterpart held to the same conformance cases. ADR 0124 still names `pnpm cube` as the one CLI, ADR 0156 and ADR 0194 hold two runtimes to each other, and ADR 0174 keeps the Prisma Next contract until this point. This ADR says what replaces each.

## The decision

- **`infinity-cube`, the Rust binary, is the one CLI (ADR 0124).** Its verbs are `init`, `run`, `check`, `mcp`, `import` and `export`, which `pnpm cube` had, and `serve`, `migrate`, `version` and `help`. `pnpm cube` is removed with no alias.
- **`import` and `export` require `--store`.** ADR 0124 let it default to `postgres`. A command that can replace a database names the database it means.
- **The Rust host is the only server.** The command modules, the Node hosts, the desktop sidecar, the TypeScript SQL repositories, the TypeScript Import, Export and MCP server, and the Prisma Next contract and its CI check (ADR 0174) are deleted.
- **TypeScript keeps what a page runs.** Mounting runs its host inside the page (ADR 0130), so the TypeScript intake, the memory store and the Fetch application of `@project/http` stay, with the wire contract the browser client reads. None of them listens on a port, reads a disk or writes a directory.
- **The intake corpus still holds both intakes (ADR 0156), for the kind of a refusal and where it is.** The bytes Export writes are held in the Rust host alone. The TypeScript runner compares the aggregate a case's `export/` or `next/` holds.
- **The recorded answers are the contract.** The HTTP conformance suite, `conformance/mcp/session.json`, `conformance/init/` and the corpus's Export bytes were recorded from the TypeScript server and are now held by the Rust host alone. A change to an answer edits the record by hand, in the pull request that changes the host.
- **The memory store in the page keeps the repository contract.** `test/support/repository-contract.ts` holds the part of it a mounted page uses. Each of its cases has a Rust port, and a test fails when one is missing.
- **A database or directory the TypeScript server wrote is still read.** The rows it wrote are frozen test fixtures. The lock is still SQLite's exclusive lock on `.infinity-cube.lock` (ADR 0162), now taken only by the Rust host.

## Why

- **One server has one answer.** Two servers cost a second implementation of every rule, a suite to hold them equal, and a sentence in every requirement saying which one it means.
- **An author needs no clone.** `pnpm cube` ran only inside a clone with Node, pnpm and the dependencies installed. The binary is one file, so the skills, an MCP client's configuration and the documentation can name one command that works anywhere.
- **Recording the answers first is what makes the deletion safe.** Until now a conformance case could ask the TypeScript server what the answer was. The expected files are independent of the host under test, which a suite run against one host needs.

## Rejected

- **Keeping `pnpm cube` as a thin name for the binary.** It would hide a Cargo build behind a script, need the clone, and leave two spellings in the documentation. ADR 0124 removed its own predecessors with no aliases for the same reason.
- **Keeping the TypeScript server as a test oracle.** An oracle no product runs still has to be maintained, and it can be wrong in a way no user reports.
- **Moving Mounting to the Rust host compiled to WebAssembly.** It would leave one intake, but ADR 0156 already weighs that cost, and Mounting works now.
- **Deleting the Fetch application's own tests because the Rust host has the same cases.** A mounted page answers its own API with that application, so it is product code.
- **Defaulting `--store` to `postgres` as before.** The Rust CLI has required it since it gained the verbs, and nothing asked for the default back.

## Consequences

- Working from a clone needs the Rust toolchain for every host, the development scripts included.
- A plugin's content rules still change in both intakes in one pull request, with corpus cases for both.
- `@project/host-process` (ADR 0200) stays, since the suites still drive a host as a process. The launch secret its startup message could carry went with the sidecar; `startupMessageReader` still lets a suite extend the message.
- The persistence cost benchmark measured the TypeScript SQL repository and is deleted with it.
