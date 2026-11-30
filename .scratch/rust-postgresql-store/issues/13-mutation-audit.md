# 13 — The mutation audit

**Status:** resolved

**Blocked by:** 05–12.

**What to build:** The gate Q12 sets, closed out. Each earlier ticket has recorded, in its PR, the test that kills each of its named mutants. This runs a tool over the result to find mutants nobody named.

- [x] `cargo-mutants`, at a pinned version, over `crates/host/src/sql.rs`, `crates/host/src/sql/postgres.rs` and `crates/host/src/commit.rs`, against every PostgreSQL test (`--run-ignored only` over `postgres*.rs`, `serve_postgres.rs`, the `sql::postgres` unit tests and 04's seam tests) with Compose's server, run locally or by a manually dispatched workflow, never a required check. (Run with `--run-ignored=all` plus the `commit::` unit tests, on PostgreSQL 14.19 rather than Compose's 17.5; both deviations are argued in `.scratch/mutation-testing/rust-postgresql-store.md` and no mutant has run on 17.5.)
- [x] Every surviving mutant gets a test that kills it or a written reason it is equivalent, in this ticket's PR. The command, the version and the summary line are recorded.
- [x] The hand-mutant catalogue of 02–12, collected in one file with the test that kills each, so a later change can re-run it.

## Comments

**2026-11-28, implement-tickets run.** Not started. It waits on 06 (#561, two minor findings open) and 11 (partly built). 02 (#557), 03 (#559) and 10 (#556) are built, with green CI and nothing open, and wait only on the maintainer to merge. 13's input, each earlier PR's record of which test kills each named mutant, is incomplete for 06 until its finding F2 is fixed (see 06's Comments).

**2026-11-30, closed.** Merged in #570. The deviations from this ticket are recorded in #598 (ticket 17). Each box checked on `main` at `c9ddffe6`:
- `scripts/mutants-rust-postgres.sh` pins cargo-mutants 27.1.0 and refuses any other version. `.cargo/mutants.toml` names the three files and the tests. No CI job runs it. Two deviations are argued in `.scratch/mutation-testing/rust-postgresql-store.md`. First, the config runs `--run-ignored=all` with the `sql::tests`, `sql::postgres` and `commit::` unit tests, because `only` would run none of the unit tests this ticket names. Second, the run used PostgreSQL 14.19, not Compose's 17.5 (section "PostgreSQL 14.19 rather than 17.5"). No mutant has been run on 17.5.
- The same file's "The survivors" gives a killing test for each of the 16 missed mutants except one, `commit.rs` `grouped`'s `position`, with the reason it is equivalent. It also records the command, the version and the summary line.
- "The hand-mutant catalogue" in the same file lists each mutant from tickets 02–12 with the test that kills it.
