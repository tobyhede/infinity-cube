import { expect, test } from '@playwright/test';

test('the narrow split keeps its launchers clear of the Map and the Dock reachable', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await page.goto('/?story=review--editor-split--narrow&mode=preview');

  const launchers = page.getByRole('group', { name: 'Review editor launchers' });
  const viewport = page.getByRole('region', { name: 'Map viewport' });
  const dock = viewport.getByRole('toolbar', { name: 'Command Dock' });
  const editor = page.getByRole('region', { name: 'Source editor' });

  const expectReachableControls = async () => {
    await expect(dock).toBeVisible();
    const launcherBounds = await launchers.boundingBox();
    const mapBounds = await viewport.boundingBox();
    if (launcherBounds === null || mapBounds === null) throw new Error('Review layout is missing.');
    expect(launcherBounds.height).toBeLessThan(50);
    expect(launcherBounds.y + launcherBounds.height).toBeLessThanOrEqual(mapBounds.y);

    for (const name of [
      /^Move Command Dock/,
      /^Spaces\./,
      /^Space:/,
      /^Map:/,
      /^Active Graph:/,
      'Resources',
    ]) {
      await dock.getByRole('button', { name }).click({ trial: true });
    }
  };

  for (const width of [390, 320]) {
    await page.setViewportSize({ width, height: 800 });
    await expect(editor).toBeVisible();
    await expectReachableControls();

    await page.getByRole('button', { name: 'Close Markdown' }).click();
    const closeMermaid = page.getByRole('button', { name: 'Close Mermaid' });
    if (await closeMermaid.isVisible()) await closeMermaid.click();
    await expect(editor).toHaveCount(0);
    await expectReachableControls();

    await launchers.getByRole('button', { name: 'Edit Markdown' }).click();
  }
});
