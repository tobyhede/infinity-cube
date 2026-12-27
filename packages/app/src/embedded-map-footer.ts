import { FOOTER_BORDER } from './embedded-open-space-resource';

/** Report footer clearance in canvas units as the room and Resource resize. */
export function observeEmbeddedMapFooter(
  element: HTMLElement | null,
  reportFooter: ((height: number | null) => void) | undefined,
): (() => void) | undefined {
  const resource = element?.closest<HTMLElement>('.canvas-resource') ?? null;
  if (element === null || resource === null || reportFooter === undefined) return;
  const measureFooter = () => {
    const resourceBox = resource.getBoundingClientRect();
    const box = element.getBoundingClientRect();
    // The canvas is drawn scaled: measure in the Resource's own units.
    const scale = resource.offsetHeight > 0 ? resourceBox.height / resource.offsetHeight : 1;
    if (scale <= 0) return null;
    return (resourceBox.bottom - box.bottom) / scale - FOOTER_BORDER;
  };
  let reportedFooter = measureFooter();
  if (reportedFooter !== null) reportFooter(reportedFooter);
  let frame = 0;
  const observer = new ResizeObserver(() => {
    cancelAnimationFrame(frame);
    const footer = measureFooter();
    if (footer === null || footer === reportedFooter) return;
    frame = requestAnimationFrame(() => {
      reportedFooter = footer;
      reportFooter(footer);
    });
  });
  observer.observe(element);
  observer.observe(resource);
  return () => {
    observer.disconnect();
    cancelAnimationFrame(frame);
    reportFooter(null);
  };
}
