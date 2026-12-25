# A source edit is drawn in the Editor Drawer, not in its Resource

Status: accepted
Date: 2026-12-07
Supersedes: 0182
Refines: 0064, 0142, 0178
Refined by: 0193, 0196, 0198, 0203
Related: 0028, 0042, 0048, 0063, 0082, 0112, 0126, 0191

ADR 0178 made room to edit Markdown and Mermaid source in place: while the edit's Claim is held, the canvas draws the Resource at an Edit size the Map stores, displaces its neighbours, caps the editor at the visible canvas and pans to keep it in view. ADR 0182 had each plugin measure its hidden editor to suggest the first Edit size. The result still asks an author to write a document inside its Resource, and every edit rearranges the Map around it. Choosing another Map during an edit also unmounts the Resource's drawing, which releases its Claim and silently drops the draft.

The maintainer decided that a canvas is a surface for arranging ideas, that editing on it is a convenience, and that serious editing belongs in an editor. A Ladle prototype compared a docked split, a tool window and an overlay drawer, and the overlay drawer was chosen. The spec is [issue #712](https://github.com/tobyhede/infinity-cube/issues/712).

## The decision

**A source edit is drawn in the Editor Drawer.** The Editor Drawer is the surface over the canvas where one Resource's Editing is drawn. It floats over the canvas and takes no layout space. It is non-modal: the canvas behind it stays visible, and whatever the edit does not withdraw stays usable. It applies to every source-edited view, Markdown and Mermaid, wherever the Resource is drawn, including inside an Open Space Resource's Map (ADR 0112), where its edit nests under that Space Resource's Claim. Titles, an Ur Resource's Shape and authoring an embedded Map stay on the canvas. There is no setting to edit in place.

**The Editor Drawer is the edit, not a place documents stay open.** Edit means what it meant. It takes one Claim, and the Editor Drawer is drawn exactly as long as that Claim is held, with no way to hide it while the edit runs. One authoring surface runs at a time, so the Editor Drawer holds one edit and no tabs. The draft stays local to the edit (ADR 0042). The Editor Drawer's own dismissals are off: Escape stays the edit's Cancel and `Mod-Enter` its Save (ADR 0048, ADR 0063), a press on the canvas keeps the draft and the Editor Drawer, and blur commits nothing. When the edit ends from the keyboard, focus returns to the edited Resource. The Editor Drawer adds no commands of its own. Save and Cancel stay the plugin's commands, emitted as data and drawn by the host.

**The host decides where an editor is drawn.** The Resource API gives a source-edited view an editor outlet on its host, and the view draws its source editor through that outlet. The application draws the outlet in the Editor Drawer, and the Resource API's test host provides its own. A plugin still draws nothing outside its rect itself. This refines ADR 0142: what a plugin owns inside its rect is unchanged, and its editor is now drawn where the host puts it.

**Editing changes nothing on the canvas.** While a source edit runs, the Resource is drawn as the Map stores it: at its Display size, Open or Closed, with its neighbours where they are. Its toolbar stays drawn. When an edit begins, the camera pans the least distance that puts the edited Resource and its toolbar clear of the Editor Drawer, without zooming, and does not pan back when the edit ends. Beginning an edit is still not an Edit.

**The Edit size is retired.** A source-edited view takes its Claim without opting into an editor, and no plugin opts in. ADR 0178's Edit size, its size hint as the default Edit size, its cap at the visible canvas, its keep-in-view pan and its displacement while the editor is drawn no longer apply, and the canvas code for them is removed. ADR 0182 is superseded whole: no plugin suggests an editor size. `editSize` is no longer written. Every intake keeps accepting it as before, so a stored Space still loads. ADR 0178's other rules stand: Opening never changes a size, and Edit does not compose Open. ADR 0191's Open after Save for Mermaid stands.

**Leaving the Map is held while a source edit runs.** Choosing another Map, a product URL or Back or Forward that would move to another Map, and Entering or switching Space are held, as navigation is held during exclusive work (ADR 0126), so a draft can no longer vanish with its Editor Drawer. Full View is withdrawn, from the Space key and from the toolbar alike, so the Stage never sits over or under the Editor Drawer. Graph switching, pan, zoom and selection stay live. What an edit already withdrew stays withdrawn. A replacement of the Space still discards the draft and ends the edit.

**The Editor Drawer's layout and placement are owned by the browser, not the Space.** Where it docks and how wide it is are remembered per browser and never stored in the Space, because looking is not authoring (ADR 0028). The Editor Drawer is a labelled region naming the Resource being edited, with focus moved into the editor when it opens and no focus trap. Notices and the Command Dock stay above it. A refused Save shows in the Editor Drawer and keeps the draft and caret.

**This does not overturn ADR 0082.** ADR 0082 binds the Space's command surface: there is one, and it takes no layout space. The Editor Drawer is not a command surface and takes no layout space, so the Command Dock stays the one place a Space's commands live.

## Considered options

- **Keep editing in place, at an Edit size (ADR 0178, ADR 0182).** Rejected. Every edit rearranges the Map, the editor's room is limited by the canvas around it, and the sizing rules are the most intricate in the canvas.
- **A docked split that takes layout space beside the canvas.** Rejected. ADR 0082 and this product hold that the canvas is the product: an edit should not reflow it.
- **IDE-style editing: documents stay open, drafts persist, the canvas stays authorable, Escape only returns focus.** Rejected for now. It reverses one authoring surface at a time, makes a Claim no longer last an edit (holding one withdraws every other plugin's commits), needs a host store for drafts that outlives the drawing and handles content changed underneath it, and needs ADR 0042 reopened if drafts are to survive a reload. It is the proposal a future review will make again. This ADR is the answer until a decision weighs that cost.
- **Remember which editors were open, per Map.** Rejected. Stored in the Space, opening an editor would become an Edit (ADR 0028). Stored in the browser, returning to a Map would start edits, and their Claims, that the author did not ask for.
- **Let the edit survive changing Map by having the Editor Drawer own the draft and the Claim.** Rejected. A Claim belongs to a drawing, and a commit from a drawing that has gone is refused. Holding the Map change keeps both rules.
- **A modal Sheet.** Rejected. A modal makes the canvas inert, and the author loses sight of the Resource and its Map.
- **Keep the Edit size dormant for a future in-place editor.** Rejected. Code with no user is cost without a test of value, and the decision to edit in place again would be a new ADR anyway.

## Cost accepted

- The Editor Drawer covers part of the canvas, and with it whatever lies under it. The camera clears the edited Resource, not its neighbours.
- The author can no longer see an edit's draft drawn in its Resource while writing. A live preview is a separate decision.
- Changing Map, Entering a Space and Full View wait until the edit ends.
- Stored `editSize` values stay in existing Spaces with nothing reading them until a later cleanup removes the field from the schema and every intake.
- The Resource API changes for every source-edited plugin: an editor outlet replaces drawing in the rect, and editor sizing is removed.

## Negative

- **Do not draw a source editor in its Resource's rect again** without a new decision, and do not reintroduce an Edit size for it.
- **Do not let the Editor Drawer take layout space** or become a second place for a Space's commands.
- **Do not keep the Editor Drawer open without an edit**, hide it while an edit runs, or let it hold more than one edit.
- **Do not store the Editor Drawer's side, width or open state in the Space.**
