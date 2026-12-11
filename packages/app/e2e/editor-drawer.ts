import { expect, type Locator, type Page } from '@playwright/test';

/**
 * The Editor Drawer a source edit is drawn in (ADR 0193): its region is named
 * for the Resource whose source it edits.
 */
export function editorDrawer(page: Page, name: string): Locator {
  return page.getByRole('region', { name: `Editing ${name}` });
}

/** The drawer's Save, which commits the edit and closes it. */
export function editorDrawerSave(page: Page, name: string): Locator {
  return page.getByRole('button', { name: `Save Resource ${name}` });
}

/**
 * End an edit without committing it, as a keyboard user does: Delete on its
 * focused tab. A changed draft asks first, and `changed` says this one is
 * expected to ask, so the answer is Discard.
 */
export async function closeEdit(page: Page, name: string, changed: boolean): Promise<void> {
  const tab = editorDrawer(page, name).getByRole('tab').first();
  await tab.focus();
  await tab.press('Delete');
  const ask = page.getByRole('alertdialog', { name: `Discard your changes to ${name}?` });
  if (changed) await ask.getByRole('button', { name: 'Discard' }).click();
  else await expect(ask).toHaveCount(0);
  await expect(editorDrawer(page, name)).toHaveCount(0);
}
