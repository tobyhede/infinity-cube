# An Open Mermaid diagram is scaled to fit its rect

Status: accepted
Date: 2026-12-05
Refines: 0149, 0158

ADR 0149 clips Open content that does not fit its rect on the canvas and does not shrink it. ADR 0158 has the Mermaid plugin insert the SVG that Mermaid draws, and Mermaid draws a diagram at its own size: no wider than the width it was laid out at, and as tall as that width makes it. In user testing, an Open Mermaid Resource made larger kept its diagram small in the top-left of its rect, with a large empty area beside it, and one smaller than its diagram cut the diagram off. The maintainer decided in that testing that a Mermaid diagram should fill its Resource ([issue #680](https://github.com/tobyhede/infinity-cube/issues/680)).

## The decision

- **An Open Mermaid Resource's diagram is scaled to fit the room below its Title, keeping its proportions.** It meets the room on its limiting axis and is centred on the other. A diagram larger than the room is scaled down and drawn whole, not clipped. A diagram smaller than the room is scaled up.
- **Every Resize scales it again.** Scaling is drawing: it writes no Edit, so a Resize is still the only Edit a Resize writes, and no size hint is sent (ADR 0178).
- **It holds wherever the plugin draws its Open content in a rect**: on the canvas, and where a Reference Resource embeds the Mermaid Resource in its own rect.
- **Where the room has no height of its own**, as a list of presented notes, the diagram is scaled to the room's width at the height that width gives it, and it is drawn in flow.
- **Mermaid only.** Open Markdown and a drawn Map keep ADR 0149: what does not fit is clipped, at its own size.

## Considered options

- **Clip the diagram at its natural size, as ADR 0149 does for Markdown.** Rejected. The author resizes a Mermaid Resource to see the diagram larger or to fit it in less room, and clipping does neither. A diagram is a picture of a whole. A clipped one loses the edges and nodes that give it meaning, and the author has nothing to scroll to reach them, since the wheel belongs to the canvas. Scaling keeps the whole diagram in view at any size, as a picture already does (ADR 0149 keeps a picture scaling down to its rect).
- **Scale only down, never up.** Rejected. A Resource made larger than its diagram would still leave the empty area that user testing found.
- **Stretch the diagram to fill both axes.** Rejected. It distorts the text and shapes Mermaid laid out.

## Cost accepted

A scaled diagram's text changes size with the rect, so a small rect can make a large diagram's labels hard to read. The author makes the Resource larger to read it, as they do now to see more of a clipped one. Text in a diagram and text in a Markdown Resource beside it are drawn at different scales.

## Negative

- **Do not clip an Open Mermaid diagram at its natural size.**
- **Do not extend scaling to fit to Markdown.** Markdown longer than its rect stays clipped (ADR 0149).
