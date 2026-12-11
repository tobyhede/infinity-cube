import { expect, test, type Locator, type Page } from '@playwright/test';

/**
 * Several source edits in the Editor Drawer (ADR 0193), on real Markdown
 * Resources over the application's one Claim chain: the behaviour that needs a
 * browser's focus, caret and pointer. The drawer's layout is the review
 * story's, in `editor-drawer.spec.ts`.
 */

const story = '/?story=components--resource--editing--several-edits&mode=preview';

const source = (page: Page, name: string): Locator =>
  page.getByRole('textbox', { name: `Markdown source of ${name}` });
const tab = (page: Page, name: string): Locator =>
  page.getByRole('tablist', { name: 'Edits' }).getByRole('tab', { name: new RegExp(`^${name}`) });

/**
 * A tab's close control: a pointer target alone, hidden from assistive
 * technology, so it is found with hidden elements included.
 */
const closeControl = (page: Page, name: string): Locator =>
  page.getByRole('button', { name: `Close ${name}`, includeHidden: true });

const edit = async (page: Page, name: string): Promise<void> => {
  await page.getByRole('button', { name: `Edit Resource ${name}` }).click();
  await expect(source(page, name)).toBeFocused();
};

/** Open edits of Field notes, then Reading list, which is selected. */
const editTwo = async (page: Page): Promise<void> => {
  await page.goto(story);
  await edit(page, 'Field notes');
  await edit(page, 'Reading list');
};

test(
  'Edit on another Resource while an edit is open opens a second tab, selected, with the caret',
  { tag: '@parity:editor-drawer-keeps-several-source-edits' },
  async ({ page }) => {
    await editTwo(page);

    await expect(tab(page, 'Reading list')).toHaveAttribute('aria-selected', 'true');
    await expect(tab(page, 'Field notes')).toHaveAttribute('aria-selected', 'false');
    await expect(page.getByRole('region', { name: 'Editing Reading list' })).toBeVisible();
  },
);

test('Escape discards nothing, and closing a changed edit asks first', async ({ page }) => {
  await page.goto(story);
  await edit(page, 'Field notes');

  await page.keyboard.type('A new first line. ');
  await page.keyboard.press('Escape');
  await expect(source(page, 'Field notes')).toContainText('A new first line.');

  await closeControl(page, 'Field notes').click();
  const question = page.getByRole('alertdialog', { name: 'Discard your changes to Field notes?' });
  await question.getByRole('button', { name: 'Keep editing' }).click();
  await expect(source(page, 'Field notes')).toContainText('A new first line.');

  await closeControl(page, 'Field notes').click();
  await question.getByRole('button', { name: 'Discard' }).click();
  await expect(page.getByRole('region', { name: /^Editing / })).toHaveCount(0);
});

test('an unchanged selected edit closes at once, and the tab beside it is selected', async ({
  page,
}) => {
  await editTwo(page);

  await closeControl(page, 'Reading list').click();
  await expect(tab(page, 'Reading list')).toHaveCount(0);
  await expect(tab(page, 'Field notes')).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('region', { name: 'Editing Field notes' })).toBeVisible();
});

test('the tab list holds only tabs, and Tab leaves it without stopping on a close control', async ({
  page,
}) => {
  await editTwo(page);

  const tabs = page.getByRole('tablist', { name: 'Edits' });
  await expect(tabs.getByRole('button')).toHaveCount(0);
  await expect(tab(page, 'Field notes')).toHaveAttribute('aria-keyshortcuts', 'Delete');

  await tab(page, 'Field notes').focus();
  await page.keyboard.press('Tab');
  await expect(tabs.locator(':focus')).toHaveCount(0);
});

test('Delete on a focused tab closes its edit, as its close control does', async ({ page }) => {
  await editTwo(page);

  await tab(page, 'Reading list').focus();
  await page.keyboard.press('Delete');
  await expect(tab(page, 'Reading list')).toHaveCount(0);
  await expect(tab(page, 'Field notes')).toHaveAttribute('aria-selected', 'true');
});

test('a parked edit keeps its draft and caret, and selecting its tab puts the caret back there', async ({
  page,
}) => {
  await page.goto(story);
  await edit(page, 'Field notes');
  await page.keyboard.press('ControlOrMeta+Home');
  await page.keyboard.type('Alpha ');
  await edit(page, 'Reading list');

  await tab(page, 'Field notes').click();
  await expect(source(page, 'Field notes')).toBeFocused();
  await page.keyboard.type('Beta ');
  await expect(source(page, 'Field notes')).toContainText('Alpha Beta # Field notes');
});

test('closing a parked edit leaves the selected edit selected', async ({ page }) => {
  await editTwo(page);
  await edit(page, 'Request flow');

  await closeControl(page, 'Field notes').click();
  await expect(tab(page, 'Field notes')).toHaveCount(0);
  await expect(tab(page, 'Request flow')).toHaveAttribute('aria-selected', 'true');
  await expect(tab(page, 'Reading list')).toHaveAttribute('aria-selected', 'false');
  await expect(page.getByRole('region', { name: 'Editing Request flow' })).toBeVisible();
});

test('Save stores the selected edit alone and selects the tab beside it', async ({ page }) => {
  await editTwo(page);
  await page.keyboard.type('Saved ');
  await tab(page, 'Field notes').click();
  await page.keyboard.type('Kept ');

  await page.keyboard.press('ControlOrMeta+Enter');
  await expect(tab(page, 'Field notes')).toHaveCount(0);
  await expect(tab(page, 'Reading list')).toHaveAttribute('aria-selected', 'true');
  await expect(source(page, 'Reading list')).toBeFocused();
  await expect(source(page, 'Reading list')).toContainText('Saved');
});

test('closing the first of three selected edits selects the next, whose editor takes the caret', async ({
  page,
}) => {
  await editTwo(page);
  await edit(page, 'Request flow');
  await tab(page, 'Field notes').click();
  await expect(source(page, 'Field notes')).toBeFocused();

  await closeControl(page, 'Field notes').click();
  await expect(tab(page, 'Reading list')).toHaveAttribute('aria-selected', 'true');
  await expect(source(page, 'Reading list')).toBeFocused();
});

test('Delete on a parked tab leaves the caret in the selected edit', async ({ page }) => {
  await editTwo(page);

  await tab(page, 'Field notes').focus();
  await page.keyboard.press('Delete');
  await expect(tab(page, 'Field notes')).toHaveCount(0);
  await expect(source(page, 'Reading list')).toBeFocused();
});

test('discarding a changed selected edit gives the caret to the edit beside it', async ({
  page,
}) => {
  await editTwo(page);
  await page.keyboard.type('Changed ');

  await closeControl(page, 'Reading list').click();
  await page
    .getByRole('alertdialog', { name: 'Discard your changes to Reading list?' })
    .getByRole('button', { name: 'Discard' })
    .click();
  await expect(tab(page, 'Reading list')).toHaveCount(0);
  await expect(source(page, 'Field notes')).toBeFocused();
});

test('discarding a changed parked edit leaves the caret in the selected edit', async ({ page }) => {
  await page.goto(story);
  await edit(page, 'Field notes');
  await page.keyboard.type('Changed ');
  await edit(page, 'Reading list');

  await closeControl(page, 'Field notes').click();
  await page
    .getByRole('alertdialog', { name: 'Discard your changes to Field notes?' })
    .getByRole('button', { name: 'Discard' })
    .click();
  await expect(tab(page, 'Field notes')).toHaveCount(0);
  await expect(source(page, 'Reading list')).toBeFocused();
});
