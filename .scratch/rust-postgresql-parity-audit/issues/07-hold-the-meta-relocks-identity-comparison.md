# 07 — Hold the Meta relock's identity comparison by a test

**Status:** resolved

**Blocked by:** nothing.

**Kind:** mutation survivor. Not a correctness gap at `32d316f3`: `relock_meta` compares the identity it was handed (`crates/host/src/sql/postgres.rs:362-375`). No test fails if it stops.

## What is wrong

Fresh mutant A02 (`../mutants.md`) replaces `meta_space_id = $1` in `relock_meta` with `$1 IS NOT NULL`, so any Meta row is taken as the one `lock_meta_identity` read (`crates/host/src/sql.rs:612-632`). Every PostgreSQL test passes.

Under `READ COMMITTED` each statement takes a new snapshot. When a replacement commits after `lock_meta_identity` reads the identity (`Step::MetaRead`, `sql.rs:616`) and before the relock starts, the relock sees the new row. Unmutated, the comparison matches nothing, so the relock answers "moved", reads again and locks the new identity. Under A02 it matches the new row and hands back the retired identity, and the aggregate commit, `load_aggregate` or replacement goes on deciding against a Meta Space that no longer exists.

The tests arrange only the other overlap: `holding_the_meta_row` (`crates/host/tests/postgres_concurrency.rs:1073-1078`) holds the row so the relock waits on it, then `retiring` (`:1057-1071`) deletes it, which `FOR UPDATE` skips either way.

Reachable only through a writer outside the repository's decisions: every in-repository replacement holds the exclusive aggregate lock, as do the operations that call `lock_meta_identity`.

A probe test showed it (`../evidence.md` › `A02 probe`): an aggregate commit paused at `Step::MetaRead` while an outside session commits `retiring(OTHER_SPACE_ID, ...)` commits unmutated, and under A02 answers `AggregateRefused` with `MetaSpaceMissing` naming the retired Meta Space.

## What to build

- [x] A test in `crates/host/tests/postgres_concurrency.rs` › `given_overlapping_replacements`: an aggregate commit paused by the probe at `Step::MetaRead`, an outside connection committing `retiring(...)`, then the commit released; it answers `Committed`, judged against the identity the replacement established, and the stored Space carries the commit.
- [x] The same for a replacement paused at `Step::MetaRead`: expecting the retired identity, it answers a `Conflict` carrying the new one, and the stored aggregate is the one the outside replacement left.
- [x] Both fail with A02 applied.

**Named mutants:** A02.

## Comments

**2026-11-28, re-read at `5a0956f8`.** Untouched.

`relock_meta` still compares `meta_space_id = $1` (`crates/host/src/sql/postgres.rs:369`). `crates/host/tests/postgres_concurrency.rs` changed since `32d316f3` only in three marks, so `given_overlapping_replacements` still has no test committing a replacement between the identity read and the relock. The mutants were not run again.

**2026-11-29, at `b123bfb6`.** Resolved (#576). `crates/host/tests/postgres_concurrency.rs` › `given_overlapping_replacements` has the two tests the first two boxes ask for: `judges_a_complete_aggregate_commit_against_an_identity_a_replacement_retired_after_the_commit_read_it` and `conflicts_a_replacement_authorized_against_an_identity_a_replacement_retired_after_it_read_it`. Each mutant was applied by hand, as `../evidence.md` › `mutate.py` writes it, the named tests run with `cargo nextest run -p host --test <binary> --run-ignored all -E 'test(<name>)'` against a throwaway PostgreSQL 14.19 cluster, and the file restored; unmutated, every named test passed there (`../mutants.md` › "The re-run at `b123bfb6`").

With A02 applied, both fail:

- the commit test, "judged against the identity the replacement established": the commit answered `AggregateRefused` with `MetaSpaceMissing` for the retired Meta Space;
- the replacement test, "conflicts with the identity the outside replacement established": the replacement answered `Replaced` where a `Conflict` naming the new identity was expected.
