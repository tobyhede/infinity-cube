const REVEALED_EDGE_Z_INDEX = 2000;

export function edgeChromePlacement(
  revealed: boolean,
  onLine: boolean,
  titleBox: HTMLDivElement | null,
) {
  return {
    titleZIndex: revealed ? REVEALED_EDGE_Z_INDEX : undefined,
    toolbarZIndex: REVEALED_EDGE_Z_INDEX,
    toolbarAnchor: onLine ? undefined : titleBox,
  };
}

export function edgeToolbarWithdrawal(
  hasFocus: boolean,
  edge: SVGElement | null,
  hovered: string | null,
  edgeId: string,
  clearHover: (edgeId: string) => void,
) {
  return {
    focusTarget: hasFocus ? edge : null,
    releaseHover: hovered === edgeId ? clearHover : undefined,
  };
}
