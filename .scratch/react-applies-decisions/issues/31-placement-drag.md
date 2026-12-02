# Decide which placement drag a drop completes

Status: resolved
Blocked by: None

## Original change

The [audit](../spec.md) proposed extracting the drop decision from `useResourcePlacement`. The original implementation used `completePlacementDrag` to match the drop and left the hook to clear the drag before settlement.

## Follow-up

[Issue #654](https://github.com/tobyhede/infinity-cube/issues/654) moved ownership of the pending drag into `createPendingDrag`. Its `take` operation clears the drag on every drop and returns the row only when the kind, id and Map match. The hook settles the returned row.

## Acceptance criteria

- React reads inputs and applies the outcome. The decision module imports no React.
- Direct unit tests cover the outcome and unchanged identity where the decision returns state.
- Existing component and browser tests pass unchanged.
- Lower each affected per-file ceiling in the same commit.
