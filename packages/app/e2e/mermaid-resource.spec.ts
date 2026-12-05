import type { Locator, Page } from '@playwright/test';
import { encodeCompactUuid, uuidSchema } from '@project/core';
import { decodeLoadedSpace } from '@project/persistence';
import { expect, test } from './fixtures';
import { PRIMARY_MODIFIER } from './markdown-source';
import {
  boxOf,
  createResource,
  nodeByTitle,
  openResource,
  persistedAt,
  persistedRevision,
  resourceControls,
  resourceToolbar,
  selectResource,
  selectedCanvas,
  settled,
} from './graph';
import { SEEDED_MAP_ID, seedPositionedMap } from './seed';

/**
 * Save the source being edited in `resource` on Mod-Enter, which leaves it
 * Open to draw it, as a new one already is (ADR 0191).
 */
async function save(resource: Locator, title: string): Promise<void> {
  const page = resource.page();
  const source = page.getByRole('textbox', { name: `Mermaid source of ${title}` });
  await source.press(`${PRIMARY_MODIFIER}+Enter`);
  await expect(source).toHaveCount(0);
  await expect(
    (await resourceControls(page, resource)).getByRole('button', {
      name: `Close Resource ${title}`,
    }),
  ).toBeVisible();
}

/**
 * Create a Mermaid Resource from the Command Dock, titled `title`, and Save
 * `text` as its source, answering the Resource.
 */
async function createSaved(page: Page, title: string, text: string): Promise<Locator> {
  await createResource(page, 'Mermaid Resource');
  const rename = page.getByRole('textbox', { name: 'Resource title' });
  await expect(rename).toBeFocused();
  await rename.fill(title);
  await rename.press('Enter');
  const resource = nodeByTitle(page, title).first();
  await (
    await resourceControls(page, resource)
  )
    .getByRole('button', { name: `Edit Resource ${title}` })
    .click();
  const source = page.getByRole('textbox', { name: `Mermaid source of ${title}` });
  await expect(source).toBeFocused();
  await source.fill(text);
  await save(resource, title);
  return resource;
}

/**
 * A Mermaid Resource drawn by the Mermaid library itself (ADR 0158), which no
 * unit test can run: jsdom has no layout for it to measure with.
 */
test('a Mermaid Resource draws its saved source with Mermaid, in the canvas’s colour scheme', async ({
  page,
}) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await page.goto('/');
  await settled(page);
  await createResource(page, 'Mermaid Resource');
  const title = page.getByRole('textbox', { name: 'Resource title' });
  await expect(title).toBeFocused();
  await title.fill('Flow');
  await title.press('Enter');

  const flow = nodeByTitle(page, 'Flow').first();
  // A new one is Open, and its empty source is drawn as a note offering Edit
  // (ADR 0191).
  await expect(flow.getByRole('note')).toHaveText(
    'This diagram is empty. Edit it to write its Mermaid source.',
  );
  await (
    await resourceControls(page, flow)
  )
    .getByRole('button', { name: 'Edit Resource Flow' })
    .click();
  const source = page.getByRole('textbox', { name: 'Mermaid source of Flow' });
  await expect(source).toBeFocused();
  await source.fill('flowchart LR\n  Edit --> Save');
  await save(flow, 'Flow');

  const nodes = flow.locator('svg[aria-roledescription] .node');
  await expect(nodes).toHaveCount(2, { timeout: 20_000 });
  // The SVG Mermaid draws names its kind of drawing in `aria-roledescription`.
  await expect(flow.locator('svg[aria-roledescription]')).toContainText('Edit');
  // Laid out inside the Resource, Mermaid never grows the page past its one
  // viewport.
  expect(
    await page.evaluate(() => (document.scrollingElement?.scrollHeight ?? 0) <= window.innerHeight),
  ).toBe(true);

  const fill = () =>
    nodes.first().evaluate((node) => {
      const box = node.querySelector('rect, polygon, path');
      return box === null ? '' : getComputedStyle(box).fill;
    });
  const light = await fill();
  await page.emulateMedia({ colorScheme: 'dark' });
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await expect.poll(fill).not.toBe(light);
});

test('a Mermaid source that chooses its own theme keeps it in either colour scheme', async ({
  page,
}) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await page.goto('/');
  await settled(page);
  await createResource(page, 'Mermaid Resource');
  const title = page.getByRole('textbox', { name: 'Resource title' });
  await expect(title).toBeFocused();
  await title.fill('Themed');
  await title.press('Enter');

  const themed = nodeByTitle(page, 'Themed').first();
  await (
    await resourceControls(page, themed)
  )
    .getByRole('button', { name: 'Edit Resource Themed' })
    .click();
  const source = page.getByRole('textbox', { name: 'Mermaid source of Themed' });
  await expect(source).toBeFocused();
  await source.fill('---\nconfig:\n  theme: forest\n---\nflowchart LR\n  A --> B');
  await save(themed, 'Themed');

  const nodes = themed.locator('svg[aria-roledescription] .node');
  await expect(nodes).toHaveCount(2, { timeout: 20_000 });
  const fill = () =>
    nodes.first().evaluate((node) => {
      const box = node.querySelector('rect, polygon, path');
      return box === null ? '' : getComputedStyle(box).fill;
    });
  // Mermaid's `forest` theme fills a node with this green in either scheme.
  const FOREST = 'rgb(205, 228, 152)';
  await expect.poll(fill).toBe(FOREST);
  await page.emulateMedia({ colorScheme: 'dark' });
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await expect.poll(fill).toBe(FOREST);
});

test('a Mermaid source that cannot be drawn is refused in Mermaid’s words, naming the author’s own line', async ({
  page,
}) => {
  await page.goto('/');
  await settled(page);
  await createResource(page, 'Mermaid Resource');
  const title = page.getByRole('textbox', { name: 'Resource title' });
  await expect(title).toBeFocused();
  await title.fill('Broken');
  await title.press('Enter');

  const broken = nodeByTitle(page, 'Broken').first();
  await (
    await resourceControls(page, broken)
  )
    .getByRole('button', { name: 'Edit Resource Broken' })
    .click();
  const source = page.getByRole('textbox', { name: 'Mermaid source of Broken' });
  await expect(source).toBeFocused();
  // Three lines, the third of them the one Mermaid cannot read.
  await source.fill('flowchart LR\n  A --> B\n  B --> --> C');
  await save(broken, 'Broken');

  // The source is drawn as written, so the line Mermaid names is the author's.
  await expect(broken.getByRole('note')).toContainText('Parse error on line 3', {
    timeout: 20_000,
  });
});

test('an edit draws a Mermaid Resource at its Edit size, which a resize writes and the next edit keeps', async ({
  page,
}) => {
  await page.goto('/');
  await settled(page);
  await createResource(page, 'Mermaid Resource');
  const title = page.getByRole('textbox', { name: 'Resource title' });
  await expect(title).toBeFocused();
  await title.fill('Sized');
  await title.press('Enter');

  const sized = nodeByTitle(page, 'Sized').first();
  const rect = async () =>
    sized.evaluate(async (element) => {
      await Promise.all(element.getAnimations().map((animation) => animation.finished));
      return {
        width: Number.parseFloat(getComputedStyle(element).width),
        height: Number.parseFloat(getComputedStyle(element).height),
      };
    });
  const source = page.getByRole('textbox', { name: 'Mermaid source of Sized' });
  const edit = async () => {
    await (
      await resourceControls(page, sized)
    )
      .getByRole('button', { name: 'Edit Resource Sized' })
      .click();
    await expect(source).toBeVisible();
  };
  const cancel = async () => {
    await (
      await resourceControls(page, sized)
    )
      .getByRole('button', { name: 'Cancel editing Resource Sized' })
      .click();
    await expect(source).toHaveCount(0);
  };
  const size = await rect();

  // The empty source takes the plugin's suggestion. A longer draft keeps
  // that size until a later edit measures the saved source again.
  await edit();
  await expect.poll(rect).not.toEqual(size);
  const initial = await rect();
  await source.fill(
    [
      'flowchart LR',
      '  Short --> A_longer_destination',
      '  A --> B',
      '  B --> C',
      '  C --> D',
      '  D --> E',
      '  E --> F',
      '  F --> G',
    ].join('\n'),
  );
  expect(await rect()).toEqual(initial);
  await source.press(`${PRIMARY_MODIFIER}+Enter`);
  await expect(source).toHaveCount(0);
  await edit();
  await expect.poll(async () => (await rect()).width).toBeGreaterThan(initial.width);
  await expect.poll(async () => (await rect()).height).toBeGreaterThan(initial.height);
  const measured = await rect();

  // A resize while editing writes the Edit size, and leaves the size alone.
  await selectResource(sized);
  const handle = await boxOf(
    sized.locator('.react-flow__resize-control.handle.bottom.right'),
    'resize control',
  );
  await page.mouse.move(handle.x + handle.width / 2, handle.y + handle.height / 2);
  await page.mouse.down();
  await page.mouse.move(handle.x + handle.width / 2 + 120, handle.y + handle.height / 2 + 90, {
    steps: 5,
  });
  await page.mouse.up();
  await expect(page.getByTestId('persistence-status')).toHaveText('Persisted');
  await sized.evaluate(async (element) => {
    await Promise.all(element.getAnimations().map((animation) => animation.finished));
  });
  const edited = await rect();
  expect(edited.width).toBeGreaterThan(measured.width);
  expect(edited.height).toBeGreaterThan(measured.height);
  await expect(source).toBeVisible();

  // Cancel draws it at its size again; the next edit draws it at the Edit size.
  await cancel();
  await expect.poll(rect).toEqual(size);
  await edit();
  await expect.poll(rect).toEqual(edited);
});

/**
 * How the diagram is drawn in `resource`, in the Resource's own pixels: the
 * box the SVG fills, below the Title, and the size Mermaid's view box is drawn
 * at inside it. Mermaid needs a browser's layout, so only a browser can see
 * the diagram scaled (ADR 0191).
 */
const mermaidDrawing = (resource: Locator) =>
  resource.evaluate(async (element) => {
    await Promise.all(element.getAnimations().map((animation) => animation.finished));
    const resourceBox = element.getBoundingClientRect();
    const zoom = resourceBox.width / Number.parseFloat(getComputedStyle(element).width);
    const svg = element.querySelector('svg[aria-roledescription]');
    if (!(svg instanceof SVGSVGElement)) throw new Error('No diagram is drawn.');
    const box = svg.getBoundingClientRect();
    const view = svg.viewBox.baseVal;
    const matrix = svg.getScreenCTM();
    if (matrix === null) throw new Error('The diagram is not on screen.');
    return {
      room: { width: box.width / zoom, height: box.height / zoom },
      drawn: { width: (view.width * matrix.a) / zoom, height: (view.height * matrix.d) / zoom },
      natural: { width: view.width, height: view.height },
      inside:
        box.left >= resourceBox.left - 1 &&
        box.top >= resourceBox.top - 1 &&
        box.right <= resourceBox.right + 1 &&
        box.bottom <= resourceBox.bottom + 1,
    };
  });

interface Extent {
  readonly width: number;
  readonly height: number;
}

/** Whether the diagram meets its room on one axis and fits inside it on both. */
const fitsRoom = ({ room, drawn }: { readonly room: Extent; readonly drawn: Extent }): boolean =>
  drawn.width <= room.width + 1 &&
  drawn.height <= room.height + 1 &&
  (Math.abs(drawn.width - room.width) <= 1 || Math.abs(drawn.height - room.height) <= 1);

test('an Open Mermaid diagram is scaled to fit its rect, keeping its proportions, and again on every Resize', async ({
  page,
}) => {
  await page.goto('/');
  await settled(page);
  // Taller than the Closed Size at Mermaid's own size.
  const tall = await createSaved(page, 'Tall', 'flowchart TD\n  Alpha --> Bravo --> Charlie');
  await expect(tall.locator('svg[aria-roledescription] .node')).toHaveCount(3, {
    timeout: 20_000,
  });

  // Smaller than its diagram: the whole diagram is drawn, scaled down, not clipped.
  await expect.poll(async () => fitsRoom(await mermaidDrawing(tall))).toBe(true);
  const small = await mermaidDrawing(tall);
  expect(small.natural.height).toBeGreaterThan(small.room.height);
  expect(small.inside).toBe(true);
  expect(small.drawn.height).toBeLessThan(small.natural.height);
  expect(small.drawn.width / small.drawn.height).toBeCloseTo(
    small.natural.width / small.natural.height,
    1,
  );

  // A Resize rescales the diagram, and writes nothing but the Resize.
  const revision = await persistedRevision(page);
  await selectResource(tall);
  const handle = await boxOf(
    tall.locator('.react-flow__resize-control.handle.bottom.right'),
    'resize control',
  );
  await page.mouse.move(handle.x + handle.width / 2, handle.y + handle.height / 2);
  await page.mouse.down();
  await page.mouse.move(handle.x + handle.width / 2 + 300, handle.y + handle.height / 2 + 250, {
    steps: 8,
  });
  await page.mouse.up();
  await persistedAt(page, revision + 1);

  // Larger than its diagram: scaled up to fill the rect on its limiting axis.
  await expect.poll(async () => fitsRoom(await mermaidDrawing(tall))).toBe(true);
  const large = await mermaidDrawing(tall);
  expect(large.drawn.height).toBeGreaterThan(large.natural.height);
  expect(large.drawn.height).toBeGreaterThan(small.drawn.height);
  expect(large.drawn.width / large.drawn.height).toBeCloseTo(
    large.natural.width / large.natural.height,
    1,
  );
  expect(await persistedRevision(page)).toBe(revision + 1);
});

test('a Reference Resource draws its Mermaid Target’s diagram whole, scaled to fit its own rect', async ({
  page,
}) => {
  await page.goto('/');
  await settled(page);
  const tall = await createSaved(page, 'Tall', 'flowchart TD\n  Alpha --> Bravo --> Charlie');

  await selectResource(tall);
  await (
    await resourceToolbar(page, tall)
  )
    .getByRole('button', { name: 'Actions for Resource Tall' })
    .click({ delay: 120 });
  await page.getByRole('menu').last().getByRole('menuitem', { name: 'Create Reference' }).click();
  const rename = page.getByRole('textbox', { name: 'Resource title' });
  await expect(rename).toBeFocused();
  await rename.press('Enter');
  await expect(rename).toHaveCount(0);
  await settled(page);

  const reference = nodeByTitle(page, 'Tall').filter({
    has: page.locator('[data-kind="reference"]'),
  });
  await expect(reference).toHaveCount(1);
  await openResource(reference, 'Tall');
  await expect(reference.locator('svg[aria-roledescription] .node')).toHaveCount(3, {
    timeout: 20_000,
  });

  // At the Closed Size the diagram is taller than the room: drawn whole, scaled down.
  await expect.poll(async () => fitsRoom(await mermaidDrawing(reference))).toBe(true);
  const embedded = await mermaidDrawing(reference);
  expect(embedded.natural.height).toBeGreaterThan(embedded.room.height);
  expect(embedded.inside).toBe(true);
  expect(embedded.drawn.height).toBeLessThan(embedded.natural.height);
});

test('a Mermaid Resource created from the Command Dock stores Open on the Map it is created on', async ({
  page,
}) => {
  const seeded = await seedPositionedMap(page, 'Diagrams', () => ({}));
  await page.goto(`/spaces/${encodeCompactUuid(seeded.snapshot.id)}`);
  await expect(selectedCanvas(page)).toContainText('Diagrams');
  await settled(page);
  await createResource(page, 'Mermaid Resource');
  const rename = page.getByRole('textbox', { name: 'Resource title' });
  await expect(rename).toBeFocused();
  await rename.fill('Fresh');
  await rename.press('Enter');
  await expect(rename).toHaveCount(0);

  const id = uuidSchema.parse(await nodeByTitle(page, 'Fresh').first().getAttribute('data-id'));
  await expect
    .poll(async () => {
      const response = await page.request.get(`/api/spaces/${seeded.snapshot.id}`);
      expect(response.ok()).toBe(true);
      const { snapshot } = decodeLoadedSpace(await response.json());
      return snapshot.document.maps?.find(({ id: mapId }) => mapId === SEEDED_MAP_ID)?.positions[id]
        ?.content;
    })
    .toEqual({ open: true });
});

/** Only a Mermaid diagram is scaled to fit (ADR 0191): Open Markdown longer than its rect is clipped there (RD-5). */
test('Open Markdown longer than its rect is clipped at its own size, not scaled to fit', async ({
  page,
}) => {
  await page.goto('/');
  await settled(page);
  await createResource(page, 'Markdown Resource');
  const title = page.getByRole('textbox', { name: 'Resource title' });
  await expect(title).toBeFocused();
  await title.fill('Long');
  await title.press('Enter');
  const long = nodeByTitle(page, 'Long').first();
  await (
    await resourceControls(page, long)
  )
    .getByRole('button', { name: 'Edit Resource Long' })
    .click();
  const source = page.getByRole('textbox', { name: 'Markdown source of Long' });
  await expect(source).toBeFocused();
  await source.fill(
    Array.from({ length: 12 }, (_, line) => `Paragraph ${String(line + 1)}`).join('\n\n'),
  );
  await source.press(`${PRIMARY_MODIFIER}+Enter`);
  await expect(source).toHaveCount(0);
  await openResource(long, 'Long');

  const rendered = long.locator('.markdown-resource-body__rendered');
  await expect(rendered).toContainText('Paragraph 12');
  const drawn = await rendered.evaluate((body) => {
    const resource = body.closest('.react-flow__node');
    if (resource === null) throw new Error('The body is drawn outside a Resource.');
    const last = [...body.children].at(-1);
    if (last === undefined) throw new Error('The body draws nothing.');
    const resourceBottom = resource.getBoundingClientRect().bottom;
    // The boxes from the body out to the rect that clip what they hold.
    const clips: number[] = [];
    for (let box: Element | null = body; box !== null && box !== resource.parentElement;) {
      if (['hidden', 'clip'].includes(getComputedStyle(box).overflowY)) {
        clips.push(box.getBoundingClientRect().bottom);
      }
      box = box.parentElement;
    }
    return {
      lastTop: last.getBoundingClientRect().top,
      clipBottom: Math.min(...clips),
      resourceBottom,
    };
  });
  // Drawn at its own size, not shrunk to fit, its last paragraph lies past
  // the rect, clipped there.
  expect(drawn.lastTop).toBeGreaterThan(drawn.resourceBottom);
  expect(drawn.clipBottom).toBeLessThanOrEqual(drawn.resourceBottom + 1);
});
