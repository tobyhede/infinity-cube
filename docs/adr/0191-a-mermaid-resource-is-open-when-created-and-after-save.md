# A Mermaid Resource is Open when it is created and after Save

Status: accepted
Date: 2026-12-05
Refines: 0158, 0178

In user testing, a Mermaid Resource did not show its diagram at the two moments an author most expects to see it. A new one was Closed and drew only its Title, because a Mermaid Resource is Closed where a Map stores nothing (ADR 0158). After Save, it was drawn Closed again if it was Closed when Edit began, because Edit no longer composes Open (ADR 0178). The maintainer decided that a Mermaid Resource shows its diagram after both. This applies to Mermaid only.

**Creating a Mermaid Resource commits it Open.** The new Resource's Map entry stores `{ open: true }` on the Map it is created on, in the same Edit that creates it. A plugin's Map content declaration may name `created`, the Map content a new Resource of its kind stores, and the host writes it wherever it creates a Resource of that kind in a Map. Mermaid names `{ open: true }`; every other bundled plugin names none, so their new Resources store no Map content, as before. An entry that stores nothing is still Closed, so no existing Map changes. Opening still sends no size hint and changes no size (ADR 0178), so a new Mermaid Resource keeps the size every new Resource has.

**A new Mermaid Resource draws a note that offers Edit.** It is created empty, so when Open it has no diagram to draw. It draws the note ADR 0158 gives an empty source, which names Edit where Edit is offered, not a blank rect.

**Save leaves a Mermaid Resource Open.** Where the edit began Closed, Save commits the source and then commits Open, so the author sees the diagram they saved. This is two Edits: the source, then Open, so one Undo after a Save Closes the Resource and a second restores the earlier source. Save commits Open even when the source is unchanged. Where the edit began Open, Save commits no Open. If the Open is refused, the source stays saved, the edit ends, and the refusal is said as a refused Open from the rail would be. Cancel and `Escape` still leave the Resource Open or Closed as it was before the edit, and Edit still begins from Closed without committing Open (ADR 0178).

**Markdown keeps ADR 0178.** A Markdown Resource is created Closed and is drawn Closed again after Save if it was Closed when Edit began. A source-edited plugin opts in to Save leaving it Open; only Mermaid does.

## Rejected

- **Keeping ADR 0178's rule that the Resource is drawn Closed again after the edit.** Rejected for Mermaid. A Mermaid source is hard to read as text: the diagram is the only check an author has that what they wrote draws what they meant, and a syntax error shows only when it is drawn. Drawing it Closed after Save meant every edit needed a second command, Open, before the author could see whether it worked, and user testing found authors expected to see the diagram at that moment. Markdown text reads as itself in the editor, so ADR 0178's reason, that an edit should not change what the Map shows, still holds for it.
- **Committing Open when Edit begins, as ADR 0064 did.** Cancel and `Escape` would then leave the Resource Open, changing the Map for an edit the author abandoned, which ADR 0178 exists to stop.
- **Opening a new Mermaid Resource without storing it, by making Mermaid Open where a Map stores nothing.** Every existing Map stores nothing for its Closed Mermaid Resources, so they would all Open on load.
- **Saving the source and Open as one Edit.** The Resource API gives a plugin one commit for its content and another for its Map content, and adding a combined commit for one plugin would grow the API every plugin is built against.

## Cost accepted

A Save from Closed is two Edits and two Undo steps. Mermaid and Markdown, which ADR 0158 describes as the same in every way but what they draw, now differ in where a new one is Open and in what Save leaves.

## Negative

- **Do not make Mermaid Open where a Map stores nothing.** It would Open every existing Closed Mermaid Resource.
- **Do not extend Open after Save to Markdown without a new decision.** ADR 0178 still binds there.
