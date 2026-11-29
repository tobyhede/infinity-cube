# 02 — Compare two and three E2E shards

**What to build:** Compare the existing three-shard suite against two shards, then keep the configuration that reduces contention without an unacceptable quiet-run penalty.

**Blocked by:** None — can start immediately.

**Status:** ready-for-agent

- [ ] Run the same tests with both shard counts and compare test totals and failures.
- [ ] Measure queue delay, time to green, and runner minutes for quiet and stacked runs. Coordinate any burst so the experiment does not interfere with active work.
- [ ] Recommend a shard count from the evidence. Change the default only if the comparison supports it.
