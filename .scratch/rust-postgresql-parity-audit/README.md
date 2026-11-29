# Independent parity audit of the Rust PostgreSQL store

**Status:** done, 2026-11-28. Ticket 14 of `.scratch/rust-postgresql-store/`.

**Read at:** `32d316f3` (`origin/feat/rust-postgresql-store-13-mutation-audit`, which holds every earlier ticket of the plan).

**Re-read at:** `5a0956f8`, this branch with `origin/feat/rust-postgresql-store-13-mutation-audit` at `a5375110` merged in. Each statement that depends on the ports test, its exemptions or the files it reads says what holds at `5a0956f8`. Everything else is as read at `32d316f3`: the mutants (not run again), the claims and the line numbers of the case map and the claims, unless a row says otherwise.

**Re-read again:** on 2026-11-29 at `b123bfb6` (`main` after #573–#577, which built tickets 01 to 04 and 07). The Answer, the second paragraph under it, the three parts and the findings rows for 01 to 04 and 07 say what holds there. A02, A04, A05, A09, A19, A22 and A24 were run again there (`mutants.md` › "The re-run at `b123bfb6`"); the other mutants were not. Every mutant but the two equivalent ones was run again at `72159dad`, the head of PR #598 (`mutants.md` › "The re-run at `72159dad`").

**Where it lives:** ticket 14 says its report goes to the plan's `reviews/`. This run was not allowed to write anything under `.scratch/rust-postgresql-store/`, so the report and its follow-up tickets are in this directory instead: the report here, and the tickets in `issues/` here rather than the plan's `issues/`.

**Inputs:** the code at that commit and the TypeScript tests. Not used: the plan's `case-map.md`, ticket 00's reviews, ticket 13's catalogue (read only to make sure no mutant here repeats one) and every ticket's Comments.

## Answer

**The Rust PostgreSQL store reaches test parity with the TypeScript PostgreSQL store, and no finding is a correctness gap.** Every one of the 153 TypeScript cases that runs on PostgreSQL has a Rust port running on PostgreSQL or an exemption whose reason holds against the code. At `32d316f3`, 16 of 24 fresh hand mutants were killed. Of the 8 survivors, 2 are equivalent, and 6 changed behaviour only when a writer outside the repository's own decisions changes rows, or when two writes overlap in a way no test arranged; each was put in a ticket. At `b123bfb6`, tests added by #574, #576 and #577 kill all 6, run again with each of them and A04 applied on 2026-11-29. At `72159dad`, every mutant but the 2 equivalent ones was run again on 2026-11-29 and all 22 were killed; the 2 equivalent ones were not run, and the reason each is equivalent still holds there.

The gate meant to keep this true holds it at `b123bfb6`. `test/unit/repository-contract-rust-ports.test.ts` reads every `postgres*.rs` test binary of `crates/host/tests` and every file of `crates/host/src/sql/postgres/` by pattern, and `crates/host/tests/postgres_wire.rs` and `crates/cli/tests/serve_postgres.rs` as shared files whose `// TypeScript case:` lines are its marks; "reads every Rust test file named for PostgreSQL, each once" fails a file it does not read. It exempts `test/integration/postgres-rows-across-runtimes.test.ts` as the TypeScript half of `postgres_rows.rs`, has no `pending` kind, and pins 178 runs ported, 11 owned elsewhere, 4 accepted differences and 3 TypeScript halves, so deleting a port from a file it reads fails it. Ticket 01 is resolved.

## The three parts

| Part | File | Result |
| --- | --- | --- |
| A case map built from the TypeScript files | `case-map.md` | 153 cases: 137 ported, 16 exempt (all judged true), 0 missing; every port carries a mark the ports test reads |
| Fresh hand mutants against every PostgreSQL test | `mutants.md` | 24 mutants: at `32d316f3`, 16 killed, 2 equivalent, 6 test gaps; at `b123bfb6`, the 6 and A04 killed, the rest not run; at `72159dad`, 22 killed, the 2 equivalent ones not run |
| Every claim of ADR 0177 and Storage's PostgreSQL text | `claims.md` | 38 ADR claims and 6 Storage claims: most confirmed; 3 imprecise, 1 partly wrong; at `32d316f3`, 4 code only (claims 9, 11, 13 and 27's pool size), at `b123bfb6` 1 (claim 27's pool size) |

## Findings

Most severe first, as found at `32d316f3`. None is a correctness gap: in each, the code at `32d316f3` does what ADR 0177 and the TypeScript store do. The first five are built at `b123bfb6`.

| Ticket | Finding | Kind |
| --- | --- | --- |
| `issues/01-the-ports-test-reads-every-postgresql-test-file.md` | Resolved (#575). The ports test reads every PostgreSQL test file by pattern, `postgres_wire.rs` and `serve_postgres.rs` as shared files, and fails one it does not read; `postgres-rows-across-runtimes.test.ts` is exempt as the TypeScript half of `postgres_rows.rs`; the `pending` kind is gone. Every per-value mark it reads names its value | parity gate |
| `issues/02-mark-the-five-unmarked-postgresql-ports.md` | Resolved (#573). At `b123bfb6`, four of the five ports (three `database-http-runtime` arms and the Vite host's unreachable-repository case) carry `// TypeScript case:` marks in `crates/cli/tests/serve_postgres.rs` (`:370`, `:406`, `:667`, `:154`), which the ports test reads as a shared file; "trims a configured DATABASE_URL" carries a `// Case:` mark on `crates/host/tests/postgres_url.rs` › `given_the_environment` › `trims_the_value` (`:73`) | parity gate |
| `issues/04-hold-the-fast-paths-row-lock-for-update.md` | Resolved (#574). At `32d316f3`, `hold_space`'s `FOR UPDATE` could be weakened to `FOR SHARE` (A05) with every test green; then two overlapping Edits to one Space deadlock into a 503 instead of a commit and a conflict. At `b123bfb6`, `postgres_concurrency.rs` › `given_concurrent_commits` › `conflicts_a_single_space_edit_that_waited_on_the_row_another_holds_for_update` kills A05 and A04 | mutation survivor |
| `issues/03-hold-the-postgresql-write-refusals-and-unlocked-write-isolation.md` | Built (#577), waiting on ADR 0183's acceptance. At `32d316f3`, the upsert's owner refusal (A09) and the rollback of a refused write (A22) had no PostgreSQL test, though SQLite has one; unlocked writes' `READ COMMITTED` (A19) was in neither the ADR nor a test; one initialization branch (A24) was unheld. At `b123bfb6`, tests in `postgres.rs` and `postgres_concurrency.rs` kill all four, and ADR 0183 (proposed) says unlocked writes run `READ COMMITTED` | mutation survivors |
| `issues/07-hold-the-meta-relocks-identity-comparison.md` | Resolved (#576). At `32d316f3`, the Meta relock could stop comparing the identity it read (A02) with every test green; then a replacement committed outside the repository between the identity read and the relock leaves a commit or replacement decided against the retired Meta Space. At `b123bfb6`, two `postgres_concurrency.rs` › `given_overlapping_replacements` tests kill A02 | mutation survivor |
| `issues/05-say-unreachable-in-the-rust-repository-error.md` | ADR 0177 says "the term is Unreachable"; the Rust type and its message still say `Unavailable` | vocabulary |
| `issues/06-fold-adr-0177-into-a-postgresql-host-section.md` | Storage has no PostgreSQL host section; ADR 0177 is pending; two sentences are imprecise | documentation |

## What this audit did not check

- The HTTP conformance ports (`crates/host/tests/postgres_wire.rs`): they carry HTTP case marks, which `test/unit/http-conformance-rust-ports.test.ts` holds, not this plan's ports test.
- PostgreSQL 17.5, which CI runs. The mutants ran against 14.19, as ticket 13's did, at `32d316f3`, and again at `b123bfb6` and `72159dad`. CI's `rust` job passes the tests that kill them, unmutated, on 17.5; `.scratch/mutation-testing/rust-postgresql-store.md` › "PostgreSQL 14.19 rather than 17.5" says why 14.19 is taken as equivalent for them.
- The store-independent start-up cases of `test/unit/database-startup.test.ts` (fakes, no PostgreSQL), which 00 already reported for #528.
- Ticket 15 (the desktop app reaching any backend), which comes after this one.

## Evidence

`evidence.md` holds what produced each part, as Markdown because `.gitignore` keeps runnable files under `.scratch/` untracked:

- the unmutated run, each mutant's summary line and failing tests, the probe test that showed A02 is not equivalent, and the ports test run at `32d316f3` with all 10 files listed (in a copy deleted afterwards);
- `cases.mjs` (the TypeScript AST walk), `map.mjs` (every Rust `// Case:` mark, matched to the cases) and `render.mjs` (the case map, with the hand verdicts for rows the marks do not settle);
- `mutate.py`, `run-pg.sh` and `nextest.toml`, the mutant runner. It needs `INFINITY_CUBE_POSTGRES_TEST_URL` naming a server whose role may create databases and roles, mutates the working tree and restores each file with `git checkout`, so nothing else may edit `crates/host/src` while it runs.

To run the mutants again, copy the three runner files into one directory and, from the repository root, run `python3 -I <dir>/mutate.py` for every mutant or `python3 -I <dir>/mutate.py A05` for one.

