# The canvas and editor tabs are independent authoring surfaces

Status: accepted
Date: 2026-12-14
Supersedes: 0193
Refines: 0192, 0195, 0196
Related: 0042, 0064, 0126, 0142

The canvas authors the Map and its Resources. A source tab owns a draft for one Resource in its Space. Opening, selecting or closing a tab takes no Claim. Canvas commands follow canvas focus and ordinary authoring availability. An open tab neither cancels a gesture nor prevents starting one, including on the Resource whose source is being edited.

While a Title is being renamed inside an Open Space Resource, Edit on the outer canvas stays available. It completes the rename before opening or selecting a source tab. A refusal keeps focus and the draft in the Title field.

The Edit command returns to an existing draft for the Resource or opens a new tab. Switching tabs preserves each draft and caret. Save and Mod-Enter apply to the selected tab. Closing a dirty tab asks before discarding its text. Escape and moving focus to the canvas discard nothing. Closing the selected tab selects the next tab, or the preceding one if it was last. Exclusive work permits tab selection and typing but refuses Save. Switching Maps or entering Full View keeps the tabs. Each Space keeps its own tabs: Entering or switching Space hides them with their Space and keeps their drafts and carets until that Space is shown again. Exiting a Space ends the tabs in its Editor Drawer, so Exit asks before discarding their unsaved drafts, in the same question as any warning about rejected work (ADR 0068). Accepting a replacement for the stored Space ends all its edits and discards their drafts (ADR 0042). Drafts stay local to the session.

An authorable Open Reference Resource can select its Target’s existing tab. Only the Target can start that draft, and only the selected tab can save it.

Removing a drawing leaves the tab and its text available. Save addresses the Resource in its owning Space. Deleting the Resource keeps both clean and dirty tabs available to copy. Save refuses while the Resource is gone. Moving, resizing or renaming the Resource leaves the draft intact. The selected tab may save when its Resource still exists, its source matches the version the tab opened or last saved, and exclusive work is idle. A source conflict refuses Save and retains the draft. The source Edit preserves the current Title, placement, size and Open state. Where saving Mermaid source also opens the original drawing, that is a separate Map Edit.

ADR 0193 prevented conflicting writes by withdrawing canvas authoring for the lifetime of any source edit. That made unrelated canvas work depend on closing every tab. We accept checking the target when saving and keeping a draft alive beyond its drawing so that an author can work on either surface without interrupting the other.
