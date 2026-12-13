# 01 — Draw and resize an editor from the same placement

**Status:** resolved

**Since retired:** ADR 0192 draws a source edit in the Editor Drawer and retires the Edit size. The editor drawing module (`packages/app/src/editor-drawing.ts`), `SnapshotEdit.resizeEditor`, the editor resize gesture and their tests are removed. This ticket records work that was finished and later taken out.

**Blocked by:** None. Work can start independently of the shared text-source edit session.

**What to build:** Give canvas rendering and editor resize one drawing module that uses the existing editor sizing input and camera cap. It supplies the drawn rectangle and uncapped starting dimensions and returns the resulting Edit size or no change. The render adapter owns the active gesture and submits its result through the existing authoring path.

- [x] Draw the editor at the Map entry’s top-left, taking its stored Edit size, plugin suggestion, or Display size in that order. Apply the camera cap to each drawn dimension.
- [x] Through the interface used by the canvas, open an editor whose suggested width exceeds the cap and resize only its bottom edge. The preview starts from the visible rectangle and changes only the subject. On release the Map entry receives the final drawn height and the uncapped suggested width. Verify the write through the adapter.
- [x] Preserve ADR 0182’s resize rules for stored dimensions, Closed Size and axes too small to resize. Returning both visible edges to their starting positions makes no Edit. Ordinary Resource resize still writes Display size.

**TDD evidence:** The bottom-edge resize test first failed at authoring completion. A 220-pixel suggestion was passed as the Edit width despite the 260-pixel Closed Size. The drawing module first applied the floor to the result, and all 68 render adapter tests passed. A later refactor removed that copy: `SnapshotEdit.resizeEditor` floors the Edit size, and the test now checks the stored Edit size through a real Space session.

A later case started with a visible width of 120 pixels and a 200-pixel cap. The preview incorrectly widened to 200 pixels even though the cap was below Closed Size. The preview now keeps the 120-pixel width, and returning the height to its start makes no Edit. All 149 targeted tests passed.
