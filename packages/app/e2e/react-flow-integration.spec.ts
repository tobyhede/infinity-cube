import { expect, test } from './fixtures';
import { nodeByTitle, resourceControls, selectCanvas, settled } from './graph';

test('a focused Markdown Resource Opens from its rail and not on Enter, and Space reads it in Full View', async ({
  page,
}) => {
  await page.goto('/');
  await selectCanvas(page, 'Collection 1');
  const resource = nodeByTitle(page, 'A').first();
  await expect(resource).toBeVisible();
  await settled(page);

  // The guard that opening did not follow the pointer off the Resource when it
  // stopped being a gesture (ADR 0036).
  await resource.focus();
  await expect(resource).toBeFocused();
  // A Markdown Resource's Open is its Map content, which only its rail
  // commits (resource-plugins issue 05): Enter Opens nothing.
  await page.keyboard.press('Enter');
  await expect(resource).not.toContainText('entry point');

  // Open and Close are on the Resource's toolbar, drawn while it is selected (ADR 0102).
  const controls = await resourceControls(page, resource);
  await controls.getByRole('button', { name: 'Open Resource A' }).click();
  await expect(resource).toContainText('entry point');
  await controls.getByRole('button', { name: 'Close Resource A' }).click();
  await resource.focus();
  await expect(resource).toBeFocused();
  const scrollBefore = await page.evaluate(() => window.scrollY);
  await page.keyboard.press('Space');
  const fullView = page.getByRole('region', { name: 'Full View' });
  await expect(fullView).toContainText('entry point');
  await expect(resource).not.toContainText('entry point');
  expect(await page.evaluate(() => window.scrollY)).toBe(scrollBefore);
  await page.keyboard.press('Escape');
  await expect(fullView).toHaveCount(0);
  await expect(resource).toBeFocused();
});

test('the graph shows React Flow attribution', async ({ page }) => {
  await page.goto('/');
  await expect(nodeByTitle(page, 'A').first()).toBeVisible();

  await expect(page.locator('.react-flow__attribution a[href*="reactflow.dev"]')).toBeVisible();
});

test('Resources selected together by a Shift drag and a Cmd click move and leave the Map together', async ({
  page,
}) => {
  await page.goto('/');
  await selectCanvas(page, 'Collection 1');
  await expect(nodeByTitle(page, 'A').first()).toBeVisible();
  await settled(page);
  const [a, b, c, d] = ['A', 'B', 'C', 'D'].map((title) => nodeByTitle(page, title).first());
  if (a === undefined || b === undefined || c === undefined || d === undefined)
    throw new Error('missing a Resource');
  const before = await Promise.all([a, b, c, d].map((each) => each.boundingBox()));
  const [boxA, boxB] = before;
  if (boxA == null || boxB == null) throw new Error('missing a Resource box');

  // Shift and a drag draws a selection box: it takes A and B, not the Edge between them.
  await page.keyboard.down('Shift');
  await page.mouse.move(boxA.x - 20, boxA.y - 30);
  await page.mouse.down();
  await page.mouse.move(boxB.x + boxB.width + 20, boxB.y + boxB.height + 20, { steps: 12 });
  await page.mouse.up();
  await page.keyboard.up('Shift');
  await expect(page.locator('.react-flow__node.selected')).toHaveCount(2);
  await expect(page.locator('.react-flow__edge.selected')).toHaveCount(0);

  // Cmd adds C to it.
  await c.click({ modifiers: ['Meta'] });
  await expect(page.locator('.react-flow__node.selected')).toHaveCount(3);

  // Dragging one moves the three; D stays where it was.
  await page.mouse.move(boxB.x + 40, boxB.y + 30);
  await page.mouse.down();
  await page.mouse.move(boxB.x + 40, boxB.y + 230, { steps: 12 });
  await page.mouse.up();
  await expect
    .poll(async () => {
      const after = await Promise.all([a, b, c, d].map((each) => each.boundingBox()));
      return after.map((box, index) => Math.round((box?.y ?? 0) - (before[index]?.y ?? 0)) > 100);
    })
    .toEqual([true, true, true, false]);

  await b.click({ button: 'right' });
  await expect(page.locator('.react-flow__node.selected')).toHaveCount(3);
  await page.getByRole('menuitem', { name: 'Remove from Map' }).click();
  const menuQuestion = page.getByRole('alertdialog');
  await expect(menuQuestion).toHaveAccessibleName('Remove 3 Resources from “Collection 1”?');
  await menuQuestion.getByRole('button', { name: 'Cancel' }).click();
  await expect(menuQuestion).toHaveCount(0);

  // Delete removes the three from the Map, asking once because Edges go with
  // them, and naming each (UI-85).
  await page.keyboard.press('Delete');
  const question = page.getByRole('alertdialog', {
    name: 'Remove 3 Resources from “Collection 1”?',
  });
  await expect(question).toContainText(/Removes “[ABC]”, “[ABC]” and “[ABC]” from this Map/);
  for (const title of ['A', 'B', 'C']) await expect(question).toContainText(`“${title}”`);
  // Nothing has gone while it asks.
  await expect(page.locator('.react-flow__node.selected')).toHaveCount(3);
  await question.getByRole('button', { name: 'Remove from Map' }).click();
  await expect(nodeByTitle(page, 'A')).toHaveCount(0);
  await expect(nodeByTitle(page, 'B')).toHaveCount(0);
  await expect(nodeByTitle(page, 'C')).toHaveCount(0);
  await expect(d).toBeVisible();
});

test('Remove from Map on an unselected Resource leaves the selection on the Map', async ({
  page,
}) => {
  await page.goto('/');
  await selectCanvas(page, 'Collection 1');
  const a = nodeByTitle(page, 'A').first();
  const b = nodeByTitle(page, 'B').first();
  const c = nodeByTitle(page, 'C').first();
  await expect(a).toBeVisible();
  await settled(page);
  await b.click();
  await c.click({ modifiers: ['Meta'] });
  await expect(page.locator('.react-flow__node.selected')).toHaveCount(2);
  await a.click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Remove from Map' }).click();
  const question = page.getByRole('alertdialog', { name: 'Remove “A” from “Collection 1”?' });
  await question.getByRole('button', { name: 'Remove from Map' }).click();
  await expect(a).toHaveCount(0);
  await expect(b).toBeVisible();
  await expect(c).toBeVisible();
});
