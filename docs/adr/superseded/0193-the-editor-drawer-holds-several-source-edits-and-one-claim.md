# The Editor Drawer holds several source edits behind tabs, and one of them holds the Claim

Status: superseded
Superseded by: 0197
Date: 2026-12-09
Refines: 0142, 0192
Refined by: 0195
Related: 0028, 0042, 0048, 0063, 0064, 0112, 0126

ADR 0192 drew a source edit in the Editor Drawer and gave the drawer one edit and no tabs. It rejected "IDE-style editing" as one proposal with four parts: documents stay open, drafts persist, the canvas stays authorable, and Escape only returns focus. The costs it listed belong to the last three. An author who is writing one Resource and needs to change a line in another must still Save or Cancel the first, and loses the place.

The maintainer asked for several edits open at once, each behind a tab. Reading the code showed that this needs only the first of the four parts. A source-edited view already keeps a draft while it holds no Claim, between starting an edit and its editor being measured. The Claim chain already grants its first Claim to any drawing. What is missing is a way to move the Claim from one edit to another in one step.

This ADR refines ADR 0192, which says the Editor Drawer holds one edit and no tabs and that Escape stays the edit's Cancel, and ADR 0142, whose Claim chain grants a later Claim only to a drawing embedded in the deepest holder.

## The decision

**The Editor Drawer holds one or more source edits, each behind a tab, and exactly one is selected.** Edit on a source-edited Resource while a source edit runs opens that Resource's edit behind a new tab and selects it. Edit on a Resource whose edit is already open selects its tab. Markdown and Mermaid edits share the one drawer. One edit is one tab: the drawer draws a tab for every edit it holds, a single edit included, so it behaves the same with one edit as with several. The drawer is still drawn exactly as long as an edit is open, and still holds nothing but edits.

**The selected edit holds the Claim, and every other edit is parked.** A parked edit keeps its draft, its base text and its caret, and holds no Claim. It cannot Save, and its Resource stays drawn as the Map stores it. Selecting a tab parks the selected edit and gives the Claim to the chosen one in one step, so there is no moment with an edit open and no Claim held. One authoring surface still runs at a time: there is one caret, one Claim and one set of commands.

**The canvas stays withdrawn while any edit is open.** Because a Claim is held for as long as the drawer is drawn, everything ADR 0064 and ADR 0192 withdraw during a source edit stays withdrawn. One command is added back: Edit on another source-edited Resource. Nothing else on the canvas can change a Resource, so the text under a parked draft cannot change through the application, and a parked draft needs no merge and no conflict rule. Every other drawing of a Resource with an open edit is offered no commit, selected or parked.

**Save acts on the selected edit, and each tab closes its own edit.** Save and `Mod-Enter` store the selected draft and end that edit, as before. Cancel is no longer a command at the foot of the drawer: each tab carries a close control, which is that edit's Cancel drawn on its tab. Closing an edit whose draft is unchanged ends it at once. Closing one whose draft has changed asks first, and discards the draft only on that answer. A parked edit can be closed too, because discarding a draft commits nothing and needs no Claim. There is no command that saves or closes every edit.

**Escape discards nothing in the Editor Drawer.** ADR 0192 kept Escape as the edit's Cancel. With several drafts open, a stray Escape would discard one and select the next, and a second would discard that one too. Escape in the source editor now does nothing. The surface decides this, as ADR 0048 has it. Tab still moves focus out of the source editor (ADR 0063), so a keyboard author keeps a way out, and the drawer still traps no focus.

**Ending an edit closes its tab.** When the selected edit ends, the tab beside it is selected and takes the Claim. Closing a parked edit leaves the selection and the Claim where they are. Ending the last edit closes the drawer and returns focus to that Resource. A refused Save is shown in the drawer for the selected edit and keeps its draft and its tab.

**A draft stays with its drawing.** The draft is still local to the edit (ADR 0042) and lives with the drawing that began it. It is never stored in the Space or the browser, so a reload loses every draft, and a replacement of the Space discards every draft and ends every edit. Which edits are open is not remembered.

**What ADR 0192 holds for one edit is held for all of them.** Leaving the Map, Entering or switching Space, and Full View are held or withdrawn while any edit is open, selected or parked. Closing an Open Space Resource whose Map draws a parked or selected edit is withdrawn too, because Closing it would unmount the drawing and drop the draft. Graph switching, pan, zoom and selection stay live.

**An edit inside an Open Space Resource parks and returns with its whole chain.** Such an edit nests under that Space Resource's Claim (ADR 0112). Parking it releases both Claims, and selecting it takes both again, outermost first. The Claim chain gains one operation for this: replace every held Claim with the chain of another drawing. It is refused while exclusive work runs (ADR 0126).

## Considered options

- **Keep one edit and no tabs (ADR 0192).** Rejected. Moving between two Resources costs a Save or a discarded draft each time, which is the interruption the Editor Drawer was meant to remove.
- **Several Claims held at once, one per tab.** Rejected. The chain would become a forest, every rule that asks for the deepest holder would need a second answer, and two edits could commit in either order. One Claim that moves keeps every existing rule.
- **Keep the canvas authorable while edits are open.** Rejected. A parked draft's Resource could then be retitled, changed or removed under it, which needs the merge and conflict rules this decision avoids. ADR 0192 rejected the same thing for the same reason.
- **A host store that owns the drafts, so an edit survives its drawing.** Rejected for now. It lets an edit survive a change of Map, but a Claim belongs to a drawing, and a commit from a drawing that has gone is refused. Holding the Map change keeps both rules, as in ADR 0192.
- **Persist drafts and open tabs across a reload.** Rejected. It reopens ADR 0042, and starting Claims on load that the author did not ask for is what ADR 0192 rejected under "remember which editors were open".
- **Keep Escape as Cancel, with Cancel beside Save.** Rejected. It was a cheap way out of one edit. With several drafts open it is a way to lose them one key at a time, and a Cancel button at the foot does not say which of several tabs it would discard.
- **Discard a changed draft without asking.** Rejected. ADR 0192 could do this because Escape was a deliberate key in a single edit. A close control on a tab sits where a stray press lands.

## Cost accepted

- "A Claim lasts an edit" is no longer true. A Claim lasts for as long as its edit is selected, and an edit may hold and let go of its Claim many times.
- The rule that starting an authoring surface is withdrawn while another runs gains its one exception.
- More work can be lost at once: a reload or a replacement of the Space discards every open draft, not one.
- The edit lifecycle (draft, base text, Save under way, Claim) must leave the source-edited view's component, so the host can say which edit holds the Claim.
- Escape no longer leaves a source edit, which authors of ADR 0192's single edit may expect, and discarding a changed draft takes a second press.
- An author cannot leave the Map, or Close a Space Resource that draws an open edit, until every edit there has ended.

## Negative

- **Do not hold two Claims for two tabs.** One edit is selected and holds the Claim.
- **Do not make the canvas authorable while an edit is parked**, beyond Edit on another source-edited Resource.
- **Do not persist drafts or open tabs**, in the Space or in the browser.
- **Do not bind Escape to discarding a draft** in the Editor Drawer.
- **Do not discard a changed draft without asking.**
- **Do not add a command that saves or closes every edit.**
- **Do not put anything but a source edit behind a tab**: no preview, no read-only view and no command surface.
