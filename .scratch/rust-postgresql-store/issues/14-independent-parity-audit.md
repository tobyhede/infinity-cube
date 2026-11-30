# 14 — An independent parity audit after the last ticket

**Status:** resolved

**Blocked by:** 13.

**What to build:** A cold review, by agents given only the code at that commit and the TypeScript tests, none of this plan's reports, of whether the Rust PostgreSQL store reaches test parity. Its report goes to the project's `reviews/`, with evidence.

- [x] A case map built independently from the TypeScript files (not from `case-map.md`), each case marked ported (with the Rust test's `file:line`), exempt (with the reason, judged true or not) or missing.
- [x] A fresh set of hand mutants of `sql/postgres.rs` and the concurrency seam, none taken from 13's catalogue, run against every PostgreSQL test, with each survivor.
- [x] Every claim in Storage's PostgreSQL host section and in 01's ADR checked against code and tests.
- [x] Findings become tickets; this plan is closed only when none is a correctness gap.

**Named mutants:** none of its own; it makes fresh ones by design.

## Comments

**2026-11-28, implement-tickets run.** Not started. It waits on 13.

**2026-11-30, closed.** Merged in #571. The audit's own tickets were built in #573–#577, and its report was brought up to date in #598. The report is in `.scratch/rust-postgresql-parity-audit/`, not a `reviews/` directory. Its `README.md` says why. Each box checked on `main` at `c9ddffe6`:
- `case-map.md`: 153 cases, 137 ported, 16 exempt and judged true, 0 missing.
- `mutants.md`: 24 fresh hand mutants. In the re-run at `72159dad`, 22 were killed and 2 are equivalent. A07 and A08 are killed only by timeouts across whole binaries. That is open in `17-review-findings-left-open-at-merge.md`.
- `claims.md`: 38 claims of ADR 0177 and 6 of Storage, each checked.
- The findings are tickets 01–07 in `.scratch/rust-postgresql-parity-audit/issues/`, and the README judges none of them a correctness gap. 01, 02, 04 and 07 are resolved. 03 is `ready-for-human` until ADR 0183 is accepted. 05 and 06 are `needs-triage`.
