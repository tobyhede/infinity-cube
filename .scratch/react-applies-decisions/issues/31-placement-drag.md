# Decide which placement drag a drop completes

Status: resolved
Blocked by: None

## What to build

Extract the drop decision in `useResourcePlacement` as described in the [audit](../spec.md). Use `completePlacementDrag(active drag, drop facts)` to return the matching drag or none. React clears the active drag before settlement, even when the drop does not match.

## Acceptance criteria

- React reads inputs and applies the outcome. The decision module imports no React.
- Direct unit tests cover the outcome and unchanged identity where the decision returns state.
- Existing component and browser tests pass unchanged.
- Lower each affected per-file ceiling in the same commit.
