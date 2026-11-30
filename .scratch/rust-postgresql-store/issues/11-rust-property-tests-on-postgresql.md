# 11 — Property tests on PostgreSQL

**Status:** resolved

**Blocked by:** 06.
**Waits on:** #528's 07 (its generators), which this reuses.

**What to build:** #528's 07's generated commit sequences against PostgreSQL too, and the port of `aggregate-commit-differential.test.ts:21` ("gives memory and PostgreSQL the same public outcome over generated aggregate changes"). They compare stores, so they come after the table's absolute assertions and cannot replace them.

- [x] Generated sequences (Space creation, linking, deletion, Resource moves in either order, revisions near the ceiling, Resources supplied out of id order, content whose keys `jsonb` reorders) give the same answer at every step and the same final aggregate on the memory store and on a PostgreSQL database reopened at the end; the ticket says which side normalises key and Resource order.
- [x] Few enough cases to keep the `rust` job's PostgreSQL step under five minutes; the PR records the time. (#568 recorded only the local time; the CI time is recorded in this ticket's 2026-11-30 Comment.)

**Named mutants:** none of its own: a property test that only compares stores is the wrong killer for a store defect (`spec.md`, Lessons). Its PR records which of 06's mutants it also kills, for information.

## Comments

**2026-11-28, implement-tickets run.** Partly built; the run stopped mid-build. The work is saved, unchecked, on `feat/rust-postgresql-store-11-rust-property-tests-on-postgresql` (no PR yet), on top of 06's branch at `35eb408b`:
- `894efe52`: a memory store that holds Spaces at revisions of their own, written test-first.
- `d6a0808e` (WIP, not compiled or run): a shared generator module `crates/host/tests/commit_sequences/mod.rs`, `crates/host/tests/store_properties.rs` rewritten to use it (−478/+109 lines), and a first `crates/host/tests/postgres_properties.rs` (184 lines).

To resume: check out that branch, merge 06's current head in (merge, never rebase), get the WIP commit compiling and green, then finish the boxes above. Use targeted local checks (`cargo nextest run -p host --test <file>`), with PostgreSQL through `INFINITY_CUBE_POSTGRES_TEST_URL`, and leave the full suite to CI.

**2026-11-30, closed.** Merged in #568, with the generator fixes from ticket 17 in #598. Each box checked on `main` at `c9ddffe6`:
- `crates/host/tests/commit_sequences/mod.rs` generates Space creation (`Create`), linking (`Refer`), deletion (`Delete`), moves listing either Space first (`Move`'s `receiver_first`), revisions below the ceiling, Resources out of id order, and content of no plugin out of `jsonb`'s order. `crates/host/tests/postgres_properties.rs` › `answers_every_commit_as_the_memory_store_does_and_ends_holding_the_same_aggregate` compares every step and the final aggregate, reading the database again through a new pool. The fixed scenarios beside it port the TypeScript differential.
- Which side normalises: neither store. The comparison puts every JSON object on both sides in ascending key order (`KeyOrder::Reordered`). Resource order is not normalised: each store's answers are asserted ascending by id (ST-21) before the two are compared. The module doc of `postgres_properties.rs` says the same.
- Time: 64 cases (`CASES`). In CI's `rust` job on #598's head (run 46262329213, the same tree as `main`), the PostgreSQL step ran 248 tests in 71.5 s, and the generated test took 35.6 s of that. #568 recorded only the local time.
- #568's body records which of 06's mutants the test kills.
