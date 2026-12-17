# The Editor Pane shares space with the Map

Status: accepted
Date: 2026-12-16
Refines: 0192, 0193
Related: 0082

ADR 0192 chose an overlay to keep the canvas the same size. With several tabs an author may leave source edits open while consulting other Resources for much longer. An overlay keeps part of the Map hidden throughout that work.

## Decision

The Editor Pane replaces the Editor Drawer. The first source edit opens it and ending the last closes it. The author can resize the split and place the editor on the left or right. In a narrow workspace the editor sits below the Map with a movable divider. The Command Dock floats within the Map's share of the workspace.

We accept a smaller Map viewport while editing. Splitting the workspace leaves the stored Map unchanged. Keeping the overlay as a second mode would require two sets of rules for keeping the edited Resource and the Dock visible.

The browser remembers the side and separate sizes for side-by-side and stacked use. Each orientation starts with about 40% for the editor. When an edit begins, pan only as far as needed to reveal the Resource and toolbar at the current zoom. Dragging the divider leaves the camera alone. Closing the pane keeps the current camera.

The reveal keeps the Resource and its toolbar inside the Map's share. Beside the editor, it leaves 24px between them and the Editor Pane, or as much of that margin as fits. Up and down, it brings them into view; with the editor stacked below, it leaves the same 24px above the editor. Wherever the Command Dock is docked, the Resource and toolbar end clear of it, judged where the pan leaves them. When the Editor Pane takes the whole width, the camera stays still.

The Dock keeps its commands when the Map's share is narrow: it scrolls along its own axis rather than wrapping or hiding them, and each command keeps a target at least 24px wide and high (WCAG 2.2 SC 2.5.8).
