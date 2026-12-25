# Open source edits allow independent Map authoring

Status: accepted
Date: 2026-12-16
Refines: 0193
Refined by: 0203
Related: 0195, 0196, 0198

ADR 0193 withdrew other authoring to avoid conflicts with parked drafts. That rule also prevents an author from adding an idea to the Map while writing about it.

## Decision

While the Editor Pane is open, the author may create, arrange and rename Resources, change independent properties, author Edges and remove or delete unrelated Resources. A Title change updates the tab name and leaves its source draft intact. These Edits stand even if the author later discards the draft.

Protect every open source edit, selected or parked. An independent Map action must preserve the source being edited and the drawing that owns the draft. Choosing another Map stays unavailable.

This requires checking dependencies across all tabs. We accept that cost to keep the Map useful without moving drafts out of their drawings or introducing a merge when two edits change the same source.

A temporary interaction such as a Title edit owns the keyboard while it runs. Escape cancels that interaction alone. The selected source tab keeps its draft, caret and scroll position. Escape does not close a source edit.

Protection applies even to unchanged drafts. Keep the originating drawing and every enclosing Resource mounted. A Reference that only returns to an edit acquires no ownership. Disable destructive commands that would invalidate any edit and explain which Resource requires its tab closed first. Refuse a mixed selection as a whole. Leaving the Space, presenting and entering Full View remain unavailable during source editing.
