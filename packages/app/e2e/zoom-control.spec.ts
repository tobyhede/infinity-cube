import { expect, test, type Page } from './fixtures';
import { nodeByTitle, settled, viewportTransform, waitForInitialFit } from './graph';

const viewportZoom = async (page: Page): Promise<number> => {
  const match = /scale\(([\d.]+)\)/.exec(await viewportTransform(page));
  return Number(match?.[1] ?? Number.NaN);
};

test(
  'the themed zoom control operates the application canvas viewport',
  { tag: '@parity:canvas-zoom-control-operates-the-real-viewport' },
  async ({ page }) => {
    await page.goto('/');
    await expect(nodeByTitle(page, 'A').first()).toBeVisible();
    await waitForInitialFit(page);

    const zoomOut = page.getByRole('button', { name: 'Zoom out' });
    const zoomIn = page.getByRole('button', { name: 'Zoom in' });
    const zoomSlider = page.getByRole('slider', { name: 'Zoom' });
    const fitView = page.getByRole('button', { name: 'Fit view' });
    const opening = await viewportZoom(page);

    await zoomSlider.press('ArrowRight');
    await expect.poll(() => viewportZoom(page)).toBeGreaterThan(opening);
    await settled(page);
    const sliderZoom = await viewportZoom(page);

    await zoomOut.click();
    await expect.poll(() => viewportZoom(page)).toBeLessThan(sliderZoom);
    await settled(page);
    const zoomedOut = await viewportZoom(page);

    await zoomIn.click();
    await expect.poll(() => viewportZoom(page)).toBeGreaterThan(zoomedOut);

    await settled(page);

    // Fit view frames the Resources, so what it owes is one framing reached from
    // either side — not a direction. A direction held only by arithmetic
    // accident here: the fit zoom sits inside the range these clicks walk
    // through, so a run ending just below it read as a zoom *out*, and the
    // opening zoom is a different fit again (the camera's own overview options).
    await fitView.click();
    await settled(page);
    const fitted = await viewportZoom(page);

    await zoomIn.click();
    await expect.poll(() => viewportZoom(page)).toBeGreaterThan(fitted);
    await settled(page);

    await fitView.click();
    await expect.poll(() => viewportZoom(page)).toBeCloseTo(fitted, 2);
  },
);
