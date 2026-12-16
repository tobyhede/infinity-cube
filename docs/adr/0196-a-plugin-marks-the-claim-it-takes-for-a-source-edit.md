# A plugin marks the Claim it takes for a source edit

Status: accepted
Date: 2026-12-13
Refines: 0192
Refined by: 0198
Related: 0126, 0142, 0193

ADR 0192 retired the Edit size and said that a source-edited view takes its Claim without opting into an editor, and that no plugin opts in. That opt-in asked the canvas to draw the Resource at an Edit size. ADR 0192 also holds leaving the Map while a source edit runs, and ADR 0193 parks every source edit but the selected one. Both need the host to know which Claim is a source edit, and a Claim does not say. The Resource API kept the option on a Claim for that, with no size in it. This ADR records why it stays, against ADR 0192's sentence, and under what name.

## Decision

**A plugin marks the Claim it takes for a source edit.** `ClaimOptions` carries one field, `sourceEdit: true`, and a source-edited view passes it when it takes its Claim to begin an edit. A Claim the host offers for another edit beside an open one is marked by the host. The mark carries no size and asks for no drawing: the edit is drawn in the Editor Drawer and the Resource stays drawn as the Map stores it (ADR 0192).

**The host reads the mark and nothing else to know a source edit.** While a marked Claim is held, the host holds leaving the Map and withdraws Full View (ADR 0192). While an edit is open, the only new Claim it grants is a marked one, which parks the selected edit (ADR 0193). A Claim taken without the mark is an ordinary Claim (ADR 0142).

This replaces ADR 0192's sentence that a source-edited view takes its Claim without opting into an editor and that no plugin opts in. The rest of ADR 0192 stands, the Edit size retired with it.

## Considered options

- **Remove the option and let the host infer a source edit**, from the plugin kind or from the drawing having an editor outlet. Rejected. The host would guess at what a plugin is doing, and a plugin that takes a Claim for some other work could be parked and could hold the Map.
- **Keep the field named `editor`.** Rejected. It named the in-place editor that ADR 0192 retired, and `CONTEXT.md` calls the thing a Source edit.
- **Record the reason only in the pull request that retired the Edit size.** Rejected. ADR 0192's sentence binds, and a reader who trusts it would delete the mark and break parking and the Map hold.

## Consequences

- Every source-edited plugin passes `{ sourceEdit: true }` when it takes its Claim; a plugin that forgets it is not parked and does not hold the Map.
- Issue #721's criterion that the Resource API offers no "editor options on a Claim" is met as no editor sizing: the one option left marks a source edit.

## Guardrails

- **Do not put a size, a position or a drawing request back on the mark.**
- **Do not infer a source edit in the host** in place of the mark.
