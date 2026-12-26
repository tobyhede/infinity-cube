# HTTP conformance suite

Black-box tests that hold a host to the HTTP contract the browser application speaks (ADR 0155, ADR 0156, ADR 0202): every route, every commit outcome, the product addresses, body limits, transport policy headers, the single-page fallback, the `Host` check, and the directory a host leaves behind after an edit. The expected answers are written in the cases, so no other host has to run beside the one under test. The Rust CLI, `infinity-cube`, is the host the suite runs against.

The suite is written in TypeScript and runs under Vitest, but a host under test is reached only through HTTP, its standard streams and signals, so a host written in any language can be held to it. The contract below is what such a host must keep.

## Running it

| Against | Command | CI job |
| --- | --- | --- |
| The Rust CLI (`crates/cli`), as a process serving the suite's stand-in build | `cargo build -p infinity-cube --locked`, then `pnpm exec vitest run --config vitest.integration.config.ts` | `rust`, through `mise run rust:conformance` |
| The Rust CLI serving the browser application it embeds | `mise run rust:conformance`, which runs both ways | `rust` |
| Another host process | the first command, with `INFINITY_CUBE_HTTP_CONFORMANCE_HOST` set (below) | — |
| The Rust host's application (`crates/host`), as a `Request -> Response` function, by its Rust port | `cargo nextest run -p host --test wire` | `rust` |
| The desktop scheme handler (`packages/desktop/src-tauri`), as a `Request -> Response` function, by its Rust port | `cargo nextest run -p infinity-cube-desktop scheme::tests` | `rust` |

`INFINITY_CUBE_HTTP_CONFORMANCE_HOST` is JSON naming the host command: `{ "name": string, "argv": string[], "cwd"?: string, "env"?: { [name: string]: string } }`, where `env` sets variables over the suite's own environment, which the host otherwise inherits. An unknown key is refused. For example, a release build serving the application it embeds:

```json
{
  "name": "Rust CLI",
  "argv": ["target/release/infinity-cube", "run", "{directory}", "--port", "{port}", "--no-open"]
}
```

A relative program in `argv` is found from the suite's working directory, the repository root unless `cwd` says otherwise. The Rust CLI takes `--built <dir>` to serve a build from disk in place of the one it embeds, so appending `"--built", "{built}"` to its `argv` hands it the stand-in build and runs the built-file cases too, as the default command does.

## The host-command contract

**Invocation.** The suite starts the host as `argv`, after replacing three placeholders in any argument:

- `{directory}`: the Aggregate directory to run, always a temporary copy of `packages/app/fixture` (or a variant of it), never a tracked directory.
- `{port}`: a loopback port the suite found free. The suite closes it before starting the host, so another process can take it in between; a host that then cannot bind it fails the case rather than passing it. A host that picks its own port need not take it.
- `{built}`: a directory holding the suite's stand-in build (`index.html`, `assets/index-c0nf0rm4.js`, `favicon.svg`). A host that takes it serves that directory as its built application, and the suite checks which files it serves byte for byte. A host that does not take it carries its own build; the suite then checks only the shell's transport, not its files.

**Announcement.** Every conforming host writes one line to standard output once it can be reached, or once it knows it cannot run the directory, as JSON. The line is the startup message of `@project/host-process` (`packages/host-process/src/startup-message.ts`), which the browser suites' Rust hosts read too. The suite reads no other form, so the host's announcement is part of the contract, not something a caller adapts:

- `{"kind":"listening","port":<1–65535>}`;
- `{"kind":"refused","message":<string>}`, after which the host exits non-zero.

Lines before the announcement that do not parse as one are skipped, and a host whose standard output ends without an announcement has refused. A host that has neither announced nor exited 30 seconds after it was started fails the case and is killed, as is a host that cannot be spawned.

**Listening.** The host answers on `127.0.0.1:<port>` and nowhere else.

**The `Host` check.** Every host refuses a request whose `Host` header is not exactly `127.0.0.1:<port>` with **421**, before anything else, as `text/plain` with `Cache-Control: no-store`, so a page reached through DNS rebinding cannot use it (Storage ST-120).

**Stopping.** On **SIGINT** the host stops serving, writes any edit not yet on disk, and exits **zero** (non-zero only if that write failed). A host the suite has finished with is killed.

**Export.** After an accepted commit the host writes the directory once edits have been quiet for about a second, and on stop; the directory is still unchanged when the commit is answered and a quarter of a second later. What it writes is held byte for byte to the files `expected-files.ts` states. A read never writes, even one that initializes a Space (ST-65), so a second run on a directory the first left unchanged initializes that Space again.

**Bodies.** A commit body is measured as it arrives, never by a declared length: one sent chunked, declaring no length, is read and committed, and one over 1 MiB is **413** `payload-too-large` and commits nothing. A length declared larger than the body sent has no case over the wire, where the host would wait for the rest; `packages/http/test/space-http-app.test.ts` holds it for the Fetch application.

## The cases, and what each is checked against

| Group | File | Runs against | Sources of truth |
| --- | --- | --- | --- |
| Routes, commits, assets, product addresses, the shell | `wire-cases.ts` | a process; ported to Rust for the Rust host's application and the desktop scheme handler | `packages/http/src/index.ts` (routes, limits, policy headers, which the page's own application answers by too), `packages/persistence/src/http-protocol.ts` (`COMMIT_OUTCOME_WIRE`, `problemCatalogue`, the browser's decoders), `packages/persistence/src/assets.ts` (hashing, served media types), `packages/http/src/product-destination.ts` (product addresses), `docs/requirements/storage.md` (ST-73–ST-82, ST-115, ST-123) |
| The `Host` check, refusal, a chunked body, Export on quiet and on stop, ST-65 | `process-cases.ts` | a process | `docs/requirements/storage.md` (ST-63–ST-65, ST-77, ST-120), `MAX_COMMIT_BODY_BYTES` in `packages/http/src/index.ts`, `expected-files.ts` |

Every status in `COMMIT_OUTCOME_WIRE` (200, 409, 422) is reached by a case, as is every status a product address answers over a directory's run (302, 400, 404, 405). A run over a directory always holds a valid aggregate, so the 500 and 503 a store that cannot serve answers have no case here: `crates/host/tests/wire.rs`, `sqlite_wire.rs` and `postgres_wire.rs` hold them. A path under `/assets/` that names no built file goes to the API, which answers it 400 `invalid-asset-hash` (ST-115, ST-76).

**The Rust ports.** The cases are ported to Rust by hand for two adapters: the Rust host's application and run, and the desktop scheme handler, which a TypeScript process cannot reach. A case both adapters run is written once, in the table `crates/http-conformance/src/cases.rs`, against an `Adapter`: a request-to-response function over a host that has Imported the tracked fixture and serves the stand-in build. Each adapter's tests invoke `http_conformance::cases!` once, which generates one test per case in the module `conformance`, so a failure names its case: `crates/host/tests/wire.rs` over `Application::handle`, and `packages/desktop/src-tauri/src/scheme/tests.rs` over the scheme handler. A case only one adapter runs stays in its own files: those the scheme handler is exempt from in `crates/host/tests/wire.rs`, and the process cases' Export in `crates/host/tests/run.rs`. Each porting test carries the line `// Case: <name>`, the case's name as its `it` writes it with each template substitution written `*`. `test/unit/http-conformance-rust-ports.test.ts` reads the table once for both adapters and each adapter's own files, and fails when a case of the two lists has no port for an adapter, unless it exempts the case for that adapter with the reason it cannot run there; when a marker or an exemption names no case; when an adapter does not invoke the table; and when a case is ported both in the table and in an adapter's own files.

## Export bytes

`expected-files.ts` states the files a directory should hold after the edit a case sent. The tracked fixture is already in Export's canonical form, so renaming a Space changes the Title line of its `space.json` and no other byte. The `space.json` a Space's first working read initializes is written out whole, with the ids that read minted numbered in the order they appear.
