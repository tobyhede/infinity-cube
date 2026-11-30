# Decide Resource sorting and overflow outside React

Status: ready-for-agent
Blocked by: None

## What to build

Extract the decision in `ResourcesPopover` as described in the [audit](../spec.md). Keep ordering, tie breaking and the count at the overflow boundary.

## Acceptance criteria

- React reads inputs and applies the outcome. The decision module imports no React.
- Direct unit tests cover the outcome and unchanged identity where the decision returns state.
- Existing component and browser tests pass unchanged.
- Lower each affected per-file ceiling in the same commit.
