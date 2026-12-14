# The canvas and editor tabs are independent authoring surfaces

Status: accepted
Date: 2026-12-14
Supersedes: 0193
Related: 0042, 0064, 0126, 0142, 0192, 0195, 0196

The canvas authors the Map and its Resources. A source tab owns a draft for one Resource in its Space. Opening, selecting or closing a tab takes no canvas Claim. Canvas commands follow canvas focus and ordinary authoring availability. An open tab neither cancels a gesture nor prevents starting one, including on the Resource whose source is being edited.

Edit returns to an existing draft for the Resource or opens a new tab. Switching tabs preserves each draft and caret. Save and Mod-Enter apply to the selected tab. Closing a dirty tab asks before discarding its text. Escape and moving focus to the canvas discard nothing. Ending the selected edit selects the adjacent tab. Drafts stay local to the session.

Removing a drawing leaves the tab and its text available. Save addresses the Resource in its owning Space. If the Resource has been deleted, Save refuses and keeps the draft available to copy. Moving, resizing or renaming the Resource leaves the draft intact. Saving source preserves intervening canvas edits. A tab must not overwrite a newer source revision silently.

ADR 0193 prevented conflicting writes by withdrawing canvas authoring for the lifetime of any source edit. That made unrelated canvas work depend on closing every tab. We accept checking the target when saving and keeping a draft alive beyond its drawing so that an author can work on either surface without interrupting the other.
