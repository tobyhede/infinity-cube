import { encodeCompactUuid, uuidSchema } from '@project/core';
import { test, expect } from './fixtures';
import { boxOf, nodeByTitle, resourceControls, settled } from './graph';
import { editorDrawer } from './editor-drawer';
import { seedPositionedMap, storeText } from './seed';

const sources = [
  { kind: 'markdown', label: 'Markdown', text: 'Hi', media: 'text/markdown' },
  { kind: 'mermaid', label: 'Mermaid', text: 'graph LR\nA', media: 'text/vnd.mermaid' },
] as const;

for (const { kind, label, text, media } of sources) {
  test(`a ${label} source is edited in the Editor Drawer, leaving its Resource's wrapped Title as drawn`, async ({
    page,
  }) => {
    const url = await storeText(page, text, media);
    const id = uuidSchema.parse('00000000-0000-4000-8000-000000000095');
    const title = 'Three things to understand about how the presentation will change';
    const seeded = await seedPositionedMap(
      page,
      'Wide display',
      () => ({
        [id]: {
          x: 0,
          y: 0,
          size: { width: 900, height: 240 },
          editSize: { width: 400, height: 320 },
          content: { open: true },
        },
      }),
      [{ id, document: { title, kind, content: { url } } }],
    );
    await page.goto(`/spaces/${encodeCompactUuid(seeded.snapshot.id)}`);
    const resource = nodeByTitle(page, title);
    await settled(page);
    const heading = resource.getByRole('heading', { name: title });
    const before = await boxOf(heading, 'Title on the Display rect');
    await (
      await resourceControls(page, resource)
    )
      .getByRole('button', { name: `Edit Resource ${title}`, exact: true })
      .click();
    await expect(
      editorDrawer(page, title).getByRole('textbox', { name: `${label} source of ${title}` }),
    ).toBeFocused();
    await expect(resource.getByRole('textbox')).toHaveCount(0);
    const during = await boxOf(heading, 'Title while the source is edited');
    expect(during.height).toBeCloseTo(before.height, 0);
  });
}
