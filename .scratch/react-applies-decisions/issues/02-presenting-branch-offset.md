# Share the presenting branch offset

Status: ready-for-agent
Blocked by: None

## What to build

Extract the decision in `NotesWindow and PresentingChrome` as described in the [audit](../spec.md). Keep forward, backward, zero and missing-selection offsets unchanged.

## Acceptance criteria

- React reads inputs and applies the outcome. The decision module imports no React.
- Direct unit tests cover the outcome and unchanged identity where the decision returns state.
- Existing component and browser tests pass unchanged.
- Lower each affected per-file ceiling in the same commit.
