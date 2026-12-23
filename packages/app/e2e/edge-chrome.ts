import { expect, type Locator, type Page } from '@playwright/test';
import { boxOf, resourceToolbar, selectResource, zoomCamera } from './graph';

/**
 * Reading an Edge's Title and toolbar, shared by the application and Ladle
 * suites so the geometry reads cannot drift apart.
 */

export const edgeNamed = (page: Page, label: string): Locator =>
  page.locator(`.react-flow__edge[aria-label="${label}"]`);

/** An Edge's revealed toolbar, by the Edge's name: its Title, or `From → To`. */
export const edgeToolbar = (page: Page, name: string): Locator =>
  page.getByRole('toolbar', { name: `Edge ${name}`, exact: true });

/** Prove screen-size parity at the opening, smaller and larger canvas scales. */
export async function expectEdgeToolbarAtEveryZoom(
  page: Page,
  resource: Locator,
  edge: Locator,
  name: string,
  title?: Locator,
): Promise<void> {
  await selectResource(resource);
  const resourceBar = (await resourceToolbar(page, resource)).getByRole('toolbar');
  const resourceBox = await boxOf(resourceBar, 'the Resource toolbar');
  const resourceCommand = await boxOf(
    resourceBar.getByRole('button').first(),
    'a Resource command',
  );

  const toolbar = edgeToolbar(page, name);
  await edge.focus();
  const openingBox = await boxOf(toolbar, 'the Edge toolbar');
  const openingZoom = await canvasZoom(page);

  async function checkSize(): Promise<void> {
    await edge.focus();
    const box = await boxOf(toolbar, 'the Edge toolbar');
    expect(Math.abs(box.width - openingBox.width)).toBeLessThan(1);
    expect(Math.abs(box.height - resourceBox.height)).toBeLessThan(1);
    if (title !== undefined) {
      const titleBox = await boxOf(title, 'the Edge Title');
      expect(box.y + box.height).toBeLessThan(titleBox.y);
    }
    const sizes = await toolbar.getByRole('button').evaluateAll((buttons) =>
      buttons.map((button) => {
        const { width, height } = button.getBoundingClientRect();
        return { width, height };
      }),
    );
    expect(sizes).toHaveLength(3);
    for (const { width, height } of sizes) {
      expect(Math.abs(width - resourceCommand.width)).toBeLessThan(1);
      expect(Math.abs(height - resourceCommand.height)).toBeLessThan(1);
    }
  }

  await checkSize();
  await zoomCamera(page, 'Zoom out');
  expect(await canvasZoom(page)).toBeLessThan(openingZoom);
  await checkSize();
  await zoomCamera(page, 'Zoom in');
  await zoomCamera(page, 'Zoom in');
  expect(await canvasZoom(page)).toBeGreaterThan(openingZoom);
  await checkSize();
}

/** The anchor an Edge's Title is drawn on. */
export async function edgeChrome(page: Page, edge: Locator): Promise<Locator> {
  const id = await edge.getAttribute('data-id');
  if (id === null) throw new Error('The Edge carries no React Flow id.');
  return page.locator(`[data-edge-chrome="${id}"]`);
}

/** A Title drawn at rest — a box, not yet a control — by the whole Title in its tooltip. */
export const restingTitle = (chrome: Locator, title: string): Locator =>
  chrome.locator(`span.edge-title[title="${title}"]`);

/** A point `fraction` along the Edge's drawn path, in screen pixels. */
export async function pointOnEdge(
  edge: Locator,
  fraction: number,
): Promise<{ x: number; y: number }> {
  return edge.locator('.react-flow__edge-path').evaluate((geometry, along) => {
    if (!(geometry instanceof SVGPathElement)) throw new Error('The Edge draws no path.');
    const transform = geometry.getScreenCTM();
    if (transform === null) throw new Error('The Edge has no screen transform.');
    const at = geometry
      .getPointAtLength(geometry.getTotalLength() * along)
      .matrixTransform(transform);
    return { x: at.x, y: at.y };
  }, fraction);
}

/** The straight distance between the drawn line's ends, in canvas units: what a resting Title is fitted against. */
export async function edgeSpan(page: Page, edge: Locator): Promise<number> {
  const [start, end] = await Promise.all([pointOnEdge(edge, 0), pointOnEdge(edge, 1)]);
  return Math.hypot(end.x - start.x, end.y - start.y) / (await canvasZoom(page));
}

export async function canvasZoom(page: Page): Promise<number> {
  const transform = await page
    .locator('.react-flow__viewport')
    .first()
    .evaluate((element) => getComputedStyle(element).transform);
  const scale = /matrix\(([-\d.e]+)/u.exec(transform)?.[1];
  expect(scale, 'the viewport carries a scale').toBeDefined();
  return Number(scale);
}

/** The widest a Title's box is drawn, in canvas units, read off its stylesheet. */
export const edgeTitleCeiling = (title: Locator): Promise<number> =>
  title.evaluate((element) =>
    Number.parseFloat(getComputedStyle(element).getPropertyValue('--edge-title-ceiling')),
  );

export const isEllipsed = (text: Locator): Promise<boolean> =>
  text.evaluate((element) => element.scrollWidth > element.clientWidth);

/** Whether a press at the centre of `locator` would land inside it. */
export async function topmostIsWithin(page: Page, locator: Locator): Promise<boolean> {
  const box = await locator.boundingBox();
  if (box === null) throw new Error('The element has no box to press.');
  const handle = await locator.elementHandle();
  return page.evaluate(
    ([x, y, element]) => {
      const hit = document.elementFromPoint(x, y);
      return hit !== null && element?.contains(hit) === true;
    },
    [box.x + box.width / 2, box.y + box.height / 2, handle] as const,
  );
}
