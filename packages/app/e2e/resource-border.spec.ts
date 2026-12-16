import { EMPTY_ASSET_REF, encodeCompactUuid, spaceSnapshotSchema, uuidSchema } from '@project/core';
import { z } from 'zod';
import { expect, test, type Locator, type Page } from './fixtures';
import {
  authoringHandle,
  confirmDeletion,
  connectHandles,
  dragBy,
  nodeByTitle,
  persistedAt,
  persistedRevision,
  resourceControls,
  selectCanvas,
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
    .getByRole('button', { name: /^Border of Resource .+/u })
    .click();
  return page.getByRole('menuitemcheckbox', { name: 'Show border' });
}

const rectPaint = (face: Locator) =>
  face.evaluate((el) => getComputedStyle(el, '::before').opacity);

const setting = (page: Page, name: string) =>
  page.getByRole('menuitemradio', { name, exact: true });

async function drawingGeometry(page: Page, node: Locator) {
  const [rect, content, left, right, edge] = await Promise.all([
    node.getByTestId('resource').boundingBox(),
    node.locator('.canvas-resource__plugin').boundingBox(),
    authoringHandle(node, 'target', 'left').boundingBox(),
    authoringHandle(node, 'source', 'right').boundingBox(),
    page.locator('.react-flow__edge-path').getAttribute('d'),
  ]);
  return { rect, content, left, right, edge };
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
  'Border settings apply immediately while a rectangle and a diamond keep their drawing geometry and attached Edge',
  { tag: '@parity:resource-border-settings' },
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
    await expect(setting(page, 'Medium')).toBeChecked();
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
    await setting(page, 'Thin').click();
    await expect(outline).toHaveCSS('stroke-width', '2px');
    await setting(page, 'Solid').click();
    await expect(outline).toHaveCSS('stroke-dasharray', 'none');
    await setting(page, '25%').click();
    await expect(outline).toHaveCSS('stroke-opacity', '0.25');
    await expect(ring).toHaveCSS('stroke-opacity', '1');
    await page.keyboard.press('Escape');
    await expect(outline).toHaveCSS('stroke-opacity', '0.25');
    await expect(diamondToggle).toHaveCount(0);
    await expect.poll(() => drawingGeometry(page, diamond)).toEqual(diamondBox);
  },
);

async function hitArea(node: Locator) {
  return node.evaluate((element) => {
    const { left, top, width } = element.getBoundingClientRect();
    const x = left + width / 4;
    return [-2, 2].map((offset) => element.contains(document.elementFromPoint(x, top + offset)));
  });
}

for (const title of ['Rectangle', 'Diamond']) {
  test(`the Border menu edits ${title} without moving content, handles or Edge`, async ({
    page,
  }) => {
    await borderMap(page, 50);
    const node = nodeByTitle(page, title);
    const before = await drawingGeometry(page, node);
    const hits = await hitArea(node);
    expect(hits).toEqual([false, true]);
    const toggle = await openBorder(page, node);
    for (const name of ['Thin', 'Solid', '100%', 'Dotted', 'Thick', 'Dashed', '0%']) {
      const option = setting(page, name);
      await option.click();
      await expect(option).toBeChecked();
      await expect(toggle).toBeChecked();
      await page.keyboard.press('Escape');
      await expect(toggle).toHaveCount(0);
      await expect.poll(() => hitArea(node)).toEqual(hits);
      await openBorder(page, node);
      await expect.poll(() => drawingGeometry(page, node)).toEqual(before);
    }
    await toggle.click();
    for (const [other, current] of [
      ['Thin', 'Thick'],
      ['Solid', 'Dashed'],
      ['50%', '0%'],
    ] as const) {
      const disabled = setting(page, other);
      await expect(disabled).toHaveAttribute('aria-disabled', 'true');
      await disabled.dispatchEvent('click');
      await expect(setting(page, current)).toBeChecked();
      await expect(toggle).not.toBeChecked();
    }
    await toggle.click();
    await expect(toggle).toBeChecked();
    const revision = await persistedRevision(page);
    await setting(page, '25%').click();
    await page.keyboard.press('Escape');
    await persistedAt(page, revision + 1);
    await page.reload();
    await settled(page);
    await openBorder(page, node);
    for (const name of ['Thick', 'Dashed', '25%']) {
      await expect(setting(page, name)).toBeChecked();
    }
  });
}

test('a Resource keeps independent border settings on two Maps', async ({ page }) => {
  await page.goto('/');
  await selectCanvas(page, 'Collection 1');
  await settled(page);
  const node = nodeByTitle(page, 'B');
  await openBorder(page, node);
  await setting(page, 'Dashed').click();
  await page.keyboard.press('Escape');
  await selectCanvas(page, 'Collection 2');
  await page.getByRole('button', { name: 'Resources', exact: true }).click();
  await page.getByRole('button', { name: 'Add B to Map' }).click();
  await page.keyboard.press('Escape');
  await settled(page);
  await openBorder(page, node);
  await expect(setting(page, 'Solid')).toBeChecked();
  await setting(page, 'Dotted').click();
  await page.keyboard.press('Escape');
  await selectCanvas(page, 'Collection 1');
  await settled(page);
  await openBorder(page, node);
  await expect(setting(page, 'Dashed')).toBeChecked();
});

test('a Reference keeps its authored style through interaction and Graph membership changes', async ({
  page,
}) => {
  const seeded = await seedPositionedMap(
    page,
    'References',
    () => ({
      [RECTANGLE]: { x: 0, y: 0 },
      [DIAMOND]: { x: 380, y: 0 },
    }),
    [
      {
        id: RECTANGLE,
        document: { title: 'Target', kind: 'markdown', content: { url: EMPTY_ASSET_REF } },
      },
      {
        id: DIAMOND,
        document: { title: 'Pointer', kind: 'reference', content: { target: RECTANGLE } },
      },
    ],
  );
  await page.goto(`/spaces/${encodeCompactUuid(seeded.snapshot.id)}`);
  const node = nodeByTitle(page, 'Pointer');
  await expect(node).toBeVisible();
  await settled(page);
  await openBorder(page, node);
  await expect(setting(page, 'Dotted')).toBeChecked();
  await setting(page, 'Dashed').click();
  await setting(page, 'Thick').click();
  await setting(page, '50%').click();
  await page.keyboard.press('Escape');
  const face = node.getByTestId('resource');
  await expect(face).toHaveAttribute('data-state', 'selected');
  const paint = () =>
    face.evaluate((el) => {
      const stroke = getComputedStyle(el, '::before');
      return {
        style: stroke.borderLeftStyle,
        color: stroke.borderLeftColor,
        width: stroke.borderLeftWidth,
        opacity: stroke.opacity,
      };
    });
  const settings = { style: 'dashed', width: '8px', opacity: '0.5' };
  await expect.poll(paint).toMatchObject(settings);
  await node.hover();
  await expect.poll(paint).toMatchObject(settings);
  const selected = await paint();
  await dragBy(page, node, 0, 40, async () => expect(await paint()).toEqual(selected));
  await settled(page);
  const source = nodeByTitle(page, 'Target');
  const restPaint = async () => {
    await source.click();
    await expect(face).toHaveAttribute('data-state', 'rest');
    return paint();
  };
  const initial = await restPaint();
  expect(initial).toMatchObject(settings);
  const handle = authoringHandle(source, 'source', 'right');
  await expect(handle).toHaveCSS('opacity', '1');
  await connectHandles(page, handle, authoringHandle(node, 'target', 'left'));
  const edge = page.locator('.react-flow__edge[tabindex]');
  await expect(edge).toBeVisible();
  await restPaint();
  await expect.poll(async () => (await paint()).color).not.toBe(initial.color);
  expect(await paint()).toMatchObject(settings);
  await edge.focus();
  await page.keyboard.press('Delete');
  await confirmDeletion(page, 'Delete Edge Target → Pointer?');
  await expect(edge).toHaveCount(0);
  await restPaint();
  await expect.poll(paint).toEqual(initial);
});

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
