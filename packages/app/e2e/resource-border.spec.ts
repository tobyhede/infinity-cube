import { encodeCompactUuid, spaceSnapshotSchema, uuidSchema } from '@project/core';
import { z } from 'zod';
import { expect, test, type Locator, type Page } from './fixtures';
import {
  authoringHandle,
  nodeByTitle,
  persistedAt,
  persistedRevision,
  resourceControls,
  settled,
} from './graph';
import { seedPositionedMap } from './seed';

const RECTANGLE = uuidSchema.parse('00000000-0000-4000-8000-0000000000a1');
const DIAMOND = uuidSchema.parse('00000000-0000-4000-8000-0000000000a2');
const DASHED_BORDER = { shown: true, width: 'thick', style: 'dashed', opacity: 50 } as const;

async function openBorder(page: Page, node: Locator): Promise<Locator> {
  await (
    await resourceControls(page, node)
  )
    .getByRole('button', { name: 'Border', exact: true })
    .click();
  return page.getByRole('menuitemcheckbox', { name: 'Show border' });
}

const rectPaint = (face: Locator) =>
  face.evaluate((el) => getComputedStyle(el, '::before').opacity);

async function drawingGeometry(page: Page, node: Locator) {
  return {
    rect: await node.getByTestId('resource').boundingBox(),
    content: await node.locator('.canvas-resource__plugin').boundingBox(),
    left: await authoringHandle(node, 'target', 'left').boundingBox(),
    right: await authoringHandle(node, 'source', 'right').boundingBox(),
    edge: await page.locator('.react-flow__edge-path').getAttribute('d'),
  };
}

async function borderMap(page: Page, opacity: 0 | 50, thickRectangle = false) {
  const seeded = await seedPositionedMap(
    page,
    'Borders',
    () => ({
      [RECTANGLE]: { x: 0, y: 0, ...(thickRectangle && { border: DASHED_BORDER }) },
      [DIAMOND]: {
        x: 380,
        y: 100,
        content: { shape: 'diamond' },
        border: { ...DASHED_BORDER, opacity },
      },
    }),
    [
      { id: RECTANGLE, document: { title: 'Rectangle', kind: 'ur', content: {} } },
      { id: DIAMOND, document: { title: 'Diamond', kind: 'ur', content: {} } },
    ],
    [{ from: RECTANGLE, to: DIAMOND }],
  );
  await page.goto(`/spaces/${encodeCompactUuid(seeded.snapshot.id)}`);
  await expect(page.locator('.react-flow__edge-path')).toBeVisible();
  await settled(page);
  return seeded;
}

test(
  'Border toggles immediately while a rectangle and a diamond keep their drawing geometry and attached Edge',
  { tag: '@parity:resource-border-toggle' },
  async ({ page }) => {
    await borderMap(page, 50);
    const rectangle = nodeByTitle(page, 'Rectangle');
    const diamond = nodeByTitle(page, 'Diamond');
    const rect = rectangle.getByTestId('resource');
    const outline = diamond.locator('.canvas-resource__outline-edge');
    const ring = diamond.locator('.canvas-resource__outline-ring');
    const rectangleBox = await drawingGeometry(page, rectangle);
    const diamondBox = await drawingGeometry(page, diamond);
    expect(rectangleBox.edge).toBeTruthy();
    expect(rectangleBox.content).not.toBeNull();
    expect(diamondBox.content).not.toBeNull();

    const revision = await persistedRevision(page);
    const rectToggle = await openBorder(page, rectangle);
    await expect(rectToggle).toBeChecked();
    await persistedAt(page, revision);
    await expect(page.getByRole('menuitemradio')).toHaveCount(0);
    await rectToggle.click();
    await expect(rectToggle).not.toBeChecked();
    await expect.poll(() => rectPaint(rect)).toBe('0');
    await expect(rect).toHaveAttribute('data-state', 'selected');
    await expect(rect).not.toHaveCSS('box-shadow', 'none');
    await page.keyboard.press('Escape');
    await expect(rectToggle).toHaveCount(0);
    await expect.poll(() => drawingGeometry(page, rectangle)).toEqual(rectangleBox);
    await persistedAt(page, revision + 1);

    const diamondToggle = await openBorder(page, diamond);
    await expect(rect).toHaveAttribute('data-state', 'rest');
    await expect.poll(() => rectPaint(rect)).toBe('0');
    await expect(rect).toHaveCSS('box-shadow', 'none');
    await expect(outline).toHaveCSS('stroke-opacity', '0.5');
    await expect(outline).not.toHaveCSS('stroke-dasharray', 'none');
    await expect(outline).toHaveCSS('stroke-width', '8px');
    await diamondToggle.click();
    await expect(outline).toHaveCSS('stroke-opacity', '0');
    await expect(ring).toBeVisible();
    await expect(ring).toHaveCSS('stroke-opacity', '1');
    await expect(ring).toHaveCSS('stroke-dasharray', 'none');
    await expect(diamond.locator('.rf-resource-node__resize-frame')).toHaveCSS(
      'border-top-width',
      '1px',
    );
    await expect.poll(() => drawingGeometry(page, diamond)).toEqual(diamondBox);

    await diamondToggle.click();
    await expect(outline).toHaveCSS('stroke-opacity', '0.5');
    await expect(outline).toHaveCSS('stroke-width', '8px');
    await expect(outline).not.toHaveCSS('stroke-dasharray', 'none');
    await page.keyboard.press('Escape');
    await expect(diamondToggle).toHaveCount(0);
    await expect.poll(() => drawingGeometry(page, diamond)).toEqual(diamondBox);
  },
);

test('a shown border at 0% stays checked and transparent after save and reload', async ({
  page,
}) => {
  const seeded = await borderMap(page, 0);
  const diamond = nodeByTitle(page, 'Diamond');
  const outline = diamond.locator('.canvas-resource__outline-edge');
  const toggle = await openBorder(page, diamond);
  await expect(toggle).toBeChecked();
  await expect(outline).toHaveCSS('stroke-opacity', '0');

  await toggle.click();
  await expect(toggle).not.toBeChecked();
  await persistedAt(page, Number(seeded.revision) + 1);
  await toggle.click();
  await expect(toggle).toBeChecked();
  await persistedAt(page, Number(seeded.revision) + 2);
  await page.keyboard.press('Escape');

  const response = await page.request.get(`/api/spaces/${seeded.snapshot.id}`);
  expect(response.ok()).toBe(true);
  const { snapshot } = z.object({ snapshot: spaceSnapshotSchema }).parse(await response.json());
  expect(snapshot.document.maps?.[0]?.positions[DIAMOND]?.border).toEqual({
    ...DASHED_BORDER,
    opacity: 0,
  });
  await page.reload();
  await expect(diamond).toBeVisible();
  await settled(page);
  await expect(await openBorder(page, diamond)).toBeChecked();
  await expect(outline).toHaveCSS('stroke-opacity', '0');
  await expect(outline).not.toHaveCSS('stroke-dasharray', 'none');
});

test('a thick rectangle border leaves the plugin content clear', async ({ page }) => {
  await borderMap(page, 50, true);
  const rect = nodeByTitle(page, 'Rectangle').getByTestId('resource');
  const paint = await rect.evaluate((el) => {
    const stroke = getComputedStyle(el, '::before');
    return {
      width: parseFloat(stroke.borderLeftWidth),
      innerEdge: parseFloat(stroke.left) + parseFloat(stroke.borderLeftWidth),
    };
  });
  const inset = await rect
    .locator('.canvas-resource__plugin')
    .evaluate((el) => parseFloat(getComputedStyle(el).left));
  expect(paint.width).toBe(8);
  expect(paint.innerEdge).toBeLessThanOrEqual(inset);
  await expect(rect).toHaveCSS('overflow', 'visible');
  const toggle = await openBorder(page, nodeByTitle(page, 'Rectangle'));
  await expect(rect).toHaveCSS('outline-offset', '4px');
  await toggle.click();
  await expect.poll(() => rectPaint(rect)).toBe('0');
  await expect(rect).toHaveCSS('outline-style', 'solid');
  await expect(rect).toHaveCSS('outline-width', '3px');
});
