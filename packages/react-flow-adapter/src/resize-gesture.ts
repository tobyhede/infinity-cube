export function observeResizeRelease(
  canResize: boolean,
  finish: () => void,
  cancel: () => void,
): (() => void) | undefined {
  if (!canResize) return;
  window.addEventListener('pointerup', finish);
  window.addEventListener('pointercancel', cancel);
  window.addEventListener('blur', cancel);
  return () => {
    window.removeEventListener('pointerup', finish);
    window.removeEventListener('pointercancel', cancel);
    window.removeEventListener('blur', cancel);
    cancel();
  };
}
