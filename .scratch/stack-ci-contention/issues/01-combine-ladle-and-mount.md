# 01 — Run Ladle and Mount on one runner

**What to build:** Run both browser proofs in the same CI job and share setup without changing either suite.

**Blocked by:** None — can start immediately.

**Status:** ready-for-agent

- [ ] One runner job runs both existing suites with separately named steps.
- [ ] Both suites run if one fails, and their failure reports stay separate.
- [ ] The full CI gate fails when either suite fails. Verify on a draft PR.
