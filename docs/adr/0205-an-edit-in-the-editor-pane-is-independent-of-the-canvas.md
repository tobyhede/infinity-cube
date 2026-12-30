# An edit in the Editor Pane is independent of the canvas, and authoring in place depends on its drawing

Status: accepted
Date: 2026-12-25
Refines: 0178, 0191, 0192, 0199
Related: 0112, 0142, 0193

While a Markdown or Mermaid Resource is edited, its Open and Close control is drawn but unavailable. ADR 0178 decided that when the editor was drawn inside the Resource, where Closing it would have collapsed the editor under a live draft. ADR 0192 moved the editor into a side panel, now the Editor Pane (ADR 0198), and ADR 0199 let the author Open and Close every other Resource while it is open. The edited Resource kept a restriction whose reason had gone.

Mermaid has the opposite exception: Save on a Closed Mermaid Resource also Opens it (ADR 0191). There an edit in the Editor Pane changes the canvas, for one kind only.

## The decision

**How a Resource is edited decides how its edit and the canvas affect each other.** This is the core distinction between kinds of Resource, and it holds alike for every kind on each side of it.

- **Edited in the Editor Pane** (Markdown, Mermaid and any other source-edited kind): the edit is independent of the canvas. Beginning, saving or discarding it changes nothing about how the Resource is drawn except the saved content, and Opening or Closing the Resource changes nothing about the edit.
- **Authored in place** (the Map drawn by a Space Resource): the edit depends on the Resource's own drawing on the canvas. Closing the Resource ends the edit, as it does today.

**Open and Close stay available on a source-edited Resource throughout its edit**, whether the edit is selected or parked, and while a Save runs. The draft, its Claim, its tab and its caret are unaffected. An Open Resource draws its saved content, never the draft. Open and Close are ordinary Map Edits, undone like any other, and they stand if the draft is later discarded. A refused Open or Close is said on the Resource, and a refused Save in the Editor Pane; neither clears the other.

**Save never Opens a Resource.** Every source-edited kind is left Open or Closed as the author last set it, at every exit. ADR 0191's rule that Save leaves a Mermaid Resource Open is withdrawn, and `opensOnSave` leaves the Resource API. The rest of ADR 0191 stands: a new Mermaid Resource is still created Open, because that is a default of creation and not an effect of an edit.

**Authoring a Map in place still withdraws controls from the surrounding canvas.** While a Space Resource's Map is authored in place, the canvas around it offers no Open or Close, including on a Resource there whose source edit is parked.

## The known limit

A Resource drawn inside an Open Space Resource's Map can be edited in the Editor Pane too. By the rule above, Closing that Space Resource should leave the edit running. It cannot yet: a draft lives with the drawing that began it (ADR 0193), and Closing the Space Resource unmounts that drawing. So its Close stays unavailable while such an edit is open, and names the tab to close first (ADR 0199). Choosing another Map is held for the same reason.

Removing the limit means the application, not the drawing, owns drafts and their Save. That is a separate decision.

## Considered options

- **Keep the control unavailable during an edit.** Rejected. It protected an editor that is no longer drawn in the Resource.
- **Allow it on the selected edit only.** Rejected. The control would come and go as the author changed tabs.
- **Keep Open on Save for Mermaid.** Rejected. User testing asked for it ([issue #680](https://github.com/tobyhede/infinity-cube/issues/680), [issue #685](https://github.com/tobyhede/infinity-cube/issues/685)) when a Mermaid Resource could not be Opened during its edit. It would now override a Close the author had just made, and make one kind's edit act on the canvas.
- **Open every kind on Save.** Rejected. It is consistent, but every edit would then change the Map, which ADR 0178 exists to stop.
- **Move drafts out of their drawings now.** Deferred, as ADRs 0192, 0193 and 0199 deferred it. It is a much larger change, and only the limit above needs it.

## Cost accepted

- After saving a Closed Mermaid Resource the author presses Open to see the diagram. They can also Open it first and leave it Open.
- An Open Resource beside its editor shows saved text that differs from the draft.
- The Resource API loses an option, so a plugin written against `opensOnSave` must drop it.

## Negative

- **Do not make Open or Close wait for an edit in the Editor Pane**, apart from the known limit.
- **Do not let a Save in the Editor Pane change Map content**, for any kind.
- **Do not draw the draft in the Open Resource** under this decision. A live preview is a separate one.
