# 02 — Keep moved neighbours at their drop points for the rest of the edit

**Status:** resolved

**Since retired:** ADR 0192 draws a source edit in the Editor Drawer and retires the Edit size. The editor drawing module (`packages/app/src/editor-drawing.ts`), the displacement of neighbours while an editor is drawn and their tests are removed. This ticket records work that was finished and later taken out.

**Blocked by:** [01 — Draw and resize an editor from the same placement](01-draw-and-resize-an-editor.md)

**What to build:** Give editor drawing ownership of which neighbours move aside during an edit. The render adapter distinguishes a click from a drag and reports accepted moves. It can do so without reading or modifying the drawing module’s neighbour set.

- [x] Open an editor that displaces a neighbour. Verify through the adapter that a click produces no move and a refused drop preserves displacement.
- [x] Through the canvas drawing interface, verify that an accepted move keeps the neighbour at its authored drop point. This lasts for the rest of the edit, even when the editor cap changes. A Resource created at the pointer during the edit also stays at its authored position.
- [x] Ending the edit clears temporary displacement from untouched neighbours. A subsequent edit draws from the updated Map.
- [x] Begin another edit before processing the earlier edit’s accepted move. Verify that the late result leaves the neighbour eligible for displacement in the current edit.

**TDD evidence:** Before the fix, two accepted drops in the same edit left the first Resource at x = 590 instead of its authored x = 350. After the drawing module separated session identity from neighbour eligibility, the Resource stayed at x = 350. The companion case confirmed that a result from an earlier edit leaves the Resource eligible for displacement in a later edit.

A refused-drop test also failed because the live node stayed at x = 350 instead of returning to its drawn x = 680. After the adapter restored the drawn position, the 146 targeted tests passed.

A queued drop in the same edit also failed at x = 590 instead of x = 350. The adapter now applies the eventual result to its original drawing session. Both queued cases passed, along with 148 targeted tests.
