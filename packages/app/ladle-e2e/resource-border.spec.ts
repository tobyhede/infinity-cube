import { expect, test } from '@playwright/test';

test('a dark system leaves the border menu and its Resource in the light theme', async ({
  page,
}) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto('/?story=review--resource-border--open&mode=preview');
  const menu = page.getByRole('menu');
  await expect(menu).toBeVisible();
  await expect(menu).toHaveCSS('color-scheme', 'light');
  await expect(page.getByRole('article', { name: 'Resource 1' })).toHaveCSS(
    'color-scheme',
    'light',
  );
});
