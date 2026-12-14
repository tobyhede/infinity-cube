export function edgeChromePlacement(
  revealed: boolean,
  onLine: boolean,
  titleBox: HTMLDivElement | null,
  setTitleBox: (box: HTMLDivElement | null) => void,
  raisedZIndex: number,
) {
  return {
    titleZIndex: revealed ? raisedZIndex : undefined,
    titleRef: revealed && !onLine ? setTitleBox : undefined,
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
