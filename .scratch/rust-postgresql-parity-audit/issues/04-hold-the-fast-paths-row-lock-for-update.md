# 04 — Hold the fast path's row lock `FOR UPDATE` by a test

**Status:** resolved

**Blocked by:** nothing.

**Kind:** mutation survivor. Not a correctness gap at `32d316f3`: the code takes `FOR UPDATE` (`crates/host/src/sql/postgres.rs:395-404`). No test fails if it stops.

## What is wrong

Fresh mutant A05 (`../mutants.md`) makes `hold_space` take `FOR SHARE` instead of `FOR UPDATE`, and every PostgreSQL test passes. The code's own comment says why it matters: two fast-path commits on one Space would each hold a share lock, each then ask for the update lock in `lock_space` (`crates/host/src/sql.rs:760-763`), and PostgreSQL would abort one with `40P01`, which `classify` answers Unreachable (503). Under `FOR UPDATE` the second waits at `hold_space`, reads the first's revision and answers a conflict (409), as TypeScript does. So the mutant turns a conflict into a retried outage for overlapping Edits to one Space.

## What to build

- [x] A test in `crates/host/tests/postgres_concurrency.rs`: two single-Space Edits to one Space at the same expected revision; the first paused by the probe at `Step::RowLock` (after `hold_space`, before `lock_space`); the second shown waiting on a row lock in `pg_locks` before the first is released; then one answers `Committed` and the other `Conflict` carrying the first's write, and neither answers `Unavailable`.
- [x] The test fails with `FOR SHARE` (A05) and with no row lock (A04).

**Named mutants:** A05 (`FOR SHARE`), A04 (no row lock).

## Comments

**2026-11-28, re-read at `5a0956f8`.** Untouched.

`hold_space` still takes `FOR UPDATE` (`crates/host/src/sql/postgres.rs:396-399`). `crates/host/tests/postgres_concurrency.rs` changed since `32d316f3` only in three marks; no test pauses one single-Space Edit at `Step::RowLock` while a second Edit to the same Space waits. The `Step::RowLock` pauses in `postgres_races.rs` (`:402`, `:485`, `:583`) overlap an Edit with a Graph deletion, a replacement or an Edit to another Space. The mutants were not run again.

**2026-11-29, at `b123bfb6`.** Resolved (#574). `crates/host/tests/postgres_concurrency.rs` › `given_concurrent_commits` › `conflicts_a_single_space_edit_that_waited_on_the_row_another_holds_for_update` is the test the first box asks for. Each mutant was applied by hand, as `../evidence.md` › `mutate.py` writes it, the named tests run with `cargo nextest run -p host --test <binary> --run-ignored all -E 'test(<name>)'` against a throwaway PostgreSQL 14.19 cluster, and the file restored; unmutated, every named test passed there (`../mutants.md` › "The re-run at `b123bfb6`").

- With A05 (`FOR SHARE`) applied, it fails "the second Edit waits on the row before it reads the Space, not at the update lock beside the first": under a share lock the second Edit reached the row-lock step beside the first.
- With A04 (no row lock) applied, it fails "the second Edit finished without waiting for a row lock": the second Edit committed at once.
