# A Mermaid Resource shows its whole diagram

Status: accepted
Date: 2026-12-05
Refines: 0149, 0158, 0178
Refined by: 0203

In user testing, a Mermaid Resource did not show its diagram when an author most expected to see it ([issue #680](https://github.com/tobyhede/infinity-cube/issues/680), [issue #685](https://github.com/tobyhede/infinity-cube/issues/685)):

- ADR 0149 clips Open content that does not fit its rect on the canvas and does not shrink it. ADR 0158 has the Mermaid plugin insert the SVG that Mermaid draws, and Mermaid draws a diagram at its own size: no wider than the width it was laid out at, and as tall as that width makes it. An Open Mermaid Resource made larger kept its diagram small in the top-left of its rect, with a large empty area beside it, and one smaller than its diagram cut the diagram off.
- A new one was Closed and drew only its Title, because a Mermaid Resource is Closed where a Map stores nothing (ADR 0158).
- After Save, it was drawn Closed again if it was Closed when Edit began, because Edit no longer composes Open (ADR 0178).

The maintainer decided that a Mermaid diagram should fill its Resource, and that a Mermaid Resource shows its diagram when it is created and after Save. This applies to Mermaid only.

## The decision

### The diagram is scaled to fit its rect

- **An Open Mermaid Resource's diagram is scaled to fit the room below its Title, keeping its proportions.** It meets the room on its limiting axis and is centred on the other. A diagram larger than the room is scaled down and drawn whole, not clipped. A diagram smaller than the room is scaled up.
- **Every Resize scales it again.** Scaling is drawing: it writes no Edit, so a Resize is still the only Edit a Resize writes, and no size hint is sent (ADR 0178).
- **It holds wherever the plugin draws its Open content in a rect**: on the canvas, and where a Reference Resource embeds the Mermaid Resource in its own rect.
- **Where the room has no height of its own**, as a list of presented notes, the diagram is scaled to the room's width at the height that width gives it, and it is drawn in flow.
- **Open Markdown and a drawn Map keep ADR 0149**: what does not fit is clipped, at its own size.

### Creating a Mermaid Resource commits it Open

- **The new Resource's Map entry stores `{ open: true }`** on the Map it is created on, in the same Edit that creates it. A plugin's Map content declaration may name `created`, the Map content a new Resource of its kind stores, and the host writes it wherever it creates a Resource of that kind in a Map. Mermaid names `{ open: true }`; every other bundled plugin names none, so their new Resources store no Map content, as before.
- **An entry that stores nothing is still Closed**, so no existing Map changes.
- **Opening still sends no size hint and changes no size** (ADR 0178), so a new Mermaid Resource keeps the size every new Resource has.
- **A new Mermaid Resource draws a note that offers Edit.** It is created empty, so when Open it has no diagram to draw. It draws the note ADR 0158 gives an empty source, which names Edit where Edit is offered, not a blank rect.

### Save leaves a Mermaid Resource Open

- **Where the edit began Closed, Save commits the source and then commits Open**, so the author sees the diagram they saved. This is two Edits: the source, then Open, so one Undo after a Save Closes the Resource and a second restores the earlier source. Save commits Open even when the source is unchanged.
- **Where the edit began Open, Save commits no Open.**
- **If the Open is refused**, the source stays saved, the edit ends, and the refusal is said as a refused Open from the rail would be.
- **Where the surface offers no Map commit**, it offers no Open on the rail either, so Save commits no Open and leaves the Resource as that surface draws it. Nothing is refused, so nothing is said.
- **Cancel and `Escape` still leave the Resource Open or Closed** as it was before the edit, and Edit still begins from Closed without committing Open (ADR 0178).
- **Markdown keeps ADR 0178.** A Markdown Resource is created Closed and is drawn Closed again after Save if it was Closed when Edit began. A source-edited plugin opts in to Save leaving it Open; only Mermaid does.

## Considered options

- **Clip the diagram at its natural size, as ADR 0149 does for Markdown.** Rejected. The author resizes a Mermaid Resource to see the diagram larger or to fit it in less room, and clipping does neither. A diagram is a picture of a whole. A clipped one loses the edges and nodes that give it meaning, and the author has nothing to scroll to reach them, since the wheel belongs to the canvas. Scaling keeps the whole diagram in view at any size, as a picture already does (ADR 0149 keeps a picture scaling down to its rect).
- **Scale only down, never up.** Rejected. A Resource made larger than its diagram would still leave the empty area that user testing found.
- **Stretch the diagram to fill both axes.** Rejected. It distorts the text and shapes Mermaid laid out.
- **Keeping ADR 0178's rule that the Resource is drawn Closed again after the edit.** Rejected for Mermaid. A Mermaid source is hard to read as text: the diagram is the only check an author has that what they wrote draws what they meant, and a syntax error shows only when it is drawn. Drawing it Closed after Save meant every edit needed a second command, Open, before the author could see whether it worked, and user testing found authors expected to see the diagram at that moment. Markdown text reads as itself in the editor, so ADR 0178's reason, that an edit should not change what the Map shows, still holds for it.
- **Committing Open when Edit begins, as ADR 0064 did.** Rejected. Cancel and `Escape` would then leave the Resource Open, changing the Map for an edit the author abandoned, which ADR 0178 exists to stop.
- **Opening a new Mermaid Resource without storing it, by making Mermaid Open where a Map stores nothing.** Rejected. Every existing Map stores nothing for its Closed Mermaid Resources, so they would all Open on load.
- **Saving the source and Open as one Edit.** Rejected. The Resource API gives a plugin one commit for its content and another for its Map content, and adding a combined commit for one plugin would grow the API every plugin is built against.
- **Keeping the change inside the Mermaid plugin, as issues #680 and #685 expected.** Rejected. The host, not a plugin, writes a new Resource's Map entry and decides what a Save commits, so neither rule can be kept in the plugin alone. The decision grows the plugin API by two optional fields instead: `created` on a Map content declaration and `opensOnSave` on a source-edited view. Both are values a plugin declares, which the host already reads beside `default` and `withoutMap`; neither is a new commit or a new way to change a Map. A plugin that names neither behaves as before. A combined Save-and-Open commit, by contrast, would be a new commit every host must carry out.

## Cost accepted

- A scaled diagram's text changes size with the rect, so a small rect can make a large diagram's labels hard to read. The author makes the Resource larger to read it, as they do now to see more of a clipped one. Text in a diagram and text in a Markdown Resource beside it are drawn at different scales.
- A Save from Closed is two Edits and two Undo steps.
- The plugin API every plugin is built against gains two optional fields, `created` and `opensOnSave`, for a rule only Mermaid uses.
- Mermaid and Markdown, which ADR 0158 describes as the same in every way but what they draw, now differ in how Open content that does not fit is drawn, in where a new one is Open, and in what Save leaves.

## Negative

- **Do not clip an Open Mermaid diagram at its natural size.**
- **Do not extend scaling to fit to Markdown.** Markdown longer than its rect stays clipped (ADR 0149).
- **Do not make Mermaid Open where a Map stores nothing.** It would Open every existing Closed Mermaid Resource.
- **Do not extend Open after Save to Markdown without a new decision.** ADR 0178 still binds there.
