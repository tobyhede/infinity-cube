# Extract sourceTextState

Status: resolved
Blocked by: None

## What to build

Extract the decision in `useText` as described in the [audit](../spec.md). Use `sourceTextState(previous read, URL, demand, cached text)` for the next read state and display. Use `sourceTextShouldRead(demand, latest cached text)` for read intent so the effect still checks the cache at the point of use.

## Acceptance criteria

- React reads inputs and applies the outcome. The decision module imports no React.
- Direct unit tests cover the outcome and unchanged identity where the decision returns state.
- Existing component and browser tests pass unchanged.
- Lower each affected per-file ceiling in the same commit.
