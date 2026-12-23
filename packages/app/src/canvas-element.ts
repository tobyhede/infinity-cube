/**
 * The canvas of the Space showing, where the caret rests when an Edit leaves it
 * no subject to land on: programmatically focusable and never a tab stop
 * (`SpaceCanvas`'s `tabIndex={-1}`).
 *
 * Every open Space stays mounted and all but one is `hidden`
 * (`OpenSpacesApplication`), so the first canvas in the document can be one
 * nobody sees (`space-resource-embedded-map.test.tsx`, `returns the caret within
 * the Space showing, while the Space it was entered from stays mounted`).
 */
export const canvasElement = (): HTMLElement | null =>
  [...document.querySelectorAll<HTMLElement>('.react-flow')].find(
    (canvas) => canvas.closest('[hidden]') === null,
  ) ?? null;
