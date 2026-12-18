import { RAISED_EDGE_CHROME_Z_INDEX } from '@project/react-flow-adapter';

export function edgeChromePlacement(
  revealed: boolean,
  onLine: boolean,
  titleBox: HTMLDivElement | null,
) {
  return {
    titleZIndex: revealed ? RAISED_EDGE_CHROME_Z_INDEX : undefined,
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
