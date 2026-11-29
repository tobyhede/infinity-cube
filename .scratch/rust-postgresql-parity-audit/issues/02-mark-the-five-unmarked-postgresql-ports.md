# 02 — Mark the five unmarked PostgreSQL ports

**Status:** resolved

**Blocked by:** nothing; 01 then holds the marks.

**Kind:** parity gate.

## What is wrong

Five TypeScript PostgreSQL cases have a Rust test that ports them and no `// Case:` line, so the ports test cannot see them (`../case-map.md`, rows "ported, unmarked"):

| TypeScript case | Rust test |
| --- | --- |
| `test/integration/database-http-runtime.test.ts:102` "establishes Default Content and serves the collection and Meta Space" (PostgreSQL) | `crates/cli/tests/serve_postgres.rs:373` `initializes_it_from_default_content_and_serves_it` |
| `:135` "recovers through the shared retry after a transient startup failure" (PostgreSQL) | `serve_postgres.rs:402` `announces_before_the_database_answers_and_initializes_it_once_it_does` |
| `:179` "gives up through the shared retry after two confirmed invariant failures" (PostgreSQL) | `serve_postgres.rs:663` `gives_up_after_two_confirmed_invariant_failures_and_keeps_serving` |
| `test/unit/vite-hono-host.test.ts:974` "composes an application when the repository cannot be reached" | `serve_postgres.rs:156` `announces_and_answers_503_from_a_trimmed_database_url_in_the_nearest_env` |
| `test/unit/prisma-foundation.test.ts:53` "trims a configured DATABASE_URL" | `crates/host/tests/postgres_url.rs:74` `trims_the_value` |

The ports test calls the first four pending on 09 and the fifth pending on 09, though 09 has landed.

## What to build

- [x] Each Rust test above carries its case's mark, with `(PostgreSQL)` for the `describe.each` arms as the ports test's values name them, and the matching `pending` exemptions go.
- [x] Check before marking that each Rust test asserts what the TypeScript case asserts (`:135` asserts one report of the transient failure and a 200 listing; say in the comment above the Rust test where it differs).

**Named mutants:** removing any one of the five marks fails the ports test once 01 has landed.

## Comments

**2026-11-28, re-read at `5a0956f8`.** Partly done.

What holds now. Each of the five Rust tests carries its case's mark as `// TypeScript case:` in `crates/cli/tests/serve_postgres.rs`, which `test/unit/repository-contract-rust-ports.test.ts` reads as a shared file (`:744`, `:750`): `:371`, `:400` and `:661` for the three `database-http-runtime` arms, each with `(PostgreSQL)`; `:154` for "composes an application when the repository cannot be reached"; and `:155` for "trims a configured DATABASE_URL", on `announces_and_answers_503_from_a_trimmed_database_url_in_the_nearest_env` rather than on `postgres_url.rs` › `trims_the_value`, which carries no mark. No `pending` exemption is left (`:929-930`).

What is left: the comment above `announces_before_the_database_answers_and_initializes_it_once_it_does` (`serve_postgres.rs:398-399`) says it uses a real outage, but not that it does not assert the one report of the transient failure that the TypeScript case at `test/integration/database-http-runtime.test.ts:135` asserts. The test asserts the 503 before and the 200 listing of one Space after (`:416-428`).

**2026-11-29, at `b123bfb6`.** Resolved (#573). The last Comment put the trim mark in the wrong place and gave lines that have since moved. At `b123bfb6`:

- `crates/cli/tests/serve_postgres.rs` carries `// TypeScript case:` marks on `given_a_database_that_does_not_answer` › `announces_and_answers_503_from_a_trimmed_database_url_in_the_nearest_env` (`:154`, "composes an application when the repository cannot be reached"), and, each with `(PostgreSQL)`, on `given_a_migrated_database_holding_nothing` › `initializes_it_from_default_content_and_serves_it` (`:370`), `given_a_migrated_database_holding_nothing` › `announces_before_the_database_answers_and_initializes_it_once_it_does` (`:406`) and `given_an_unmigrated_database` › `gives_up_after_two_confirmed_invariant_failures_and_keeps_serving` (`:667`).
- "trims a configured DATABASE_URL" is a `// Case:` mark on `crates/host/tests/postgres_url.rs` › `given_the_environment` › `trims_the_value` (`:73`), not on `serve_postgres.rs`.
- `test/unit/repository-contract-rust-ports.test.ts` reads both files and has no `pending` kind; it passes (82 tests). Removing a mark fails its "ports or exempts every case and value".
- The second box, as PR #598 leaves it at `72159dad`: `announces_before_the_database_answers_and_initializes_it_once_it_does` (now marked at `serve_postgres.rs:411`) asserts what the TypeScript case asserts, the 503 before and, after, a listing of one Space titled `'New space'` (`:443`, "the new Space"), except the case's one report of the transient failure. The comment above the test (`:397-410`) records that difference and why: the outage is real, so how many attempts fail before the database answers depends on timing. It names the two tests that hold the report instead, `crates/host/tests/startup.rs` › `given_an_unreachable_store` › `backs_off_up_to_a_bound_it_then_holds` and `serve_postgres.rs` › `given_an_unmigrated_database` › `gives_up_after_two_confirmed_invariant_failures_and_keeps_serving`.

The named mutant (removing a mark) was not applied by hand for this Comment.
