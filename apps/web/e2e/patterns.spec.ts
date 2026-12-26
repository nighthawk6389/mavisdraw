import { test, expect, type Page } from '@playwright/test';
import { mockAuthAndOpenEditor, collectErrors } from './helpers/auth';
import { keepStylePanelOpen } from './helpers/stylePanel';

test.beforeEach(({ page }) => keepStylePanelOpen(page));

interface El {
  id: string;
  type: string;
  points?: [number, number][];
  stencil?: string | null;
  icon?: string;
  strokeColor: string;
  backgroundColor: string;
  x: number;
  y: number;
  width: number;
  height: number;
  text?: string;
  containerId?: string | null;
  isDeleted?: boolean;
}

const elements = (page: Page) =>
  page.evaluate(() =>
    (
      window as unknown as { __MAVISDRAW__: { getActiveElements: () => El[] } }
    ).__MAVISDRAW__.getActiveElements(),
  );
const shapes = async (page: Page) =>
  (await elements(page)).filter((e) => e.type !== 'text' && !e.isDeleted);
const labelOf = async (page: Page, id: string) =>
  (await elements(page)).find((e) => e.containerId === id)?.text;

async function clickCanvas(page: Page, x: number, y: number) {
  const box = (await page.locator('canvas').last().boundingBox())!;
  await page.mouse.click(box.x + x, box.y + y);
}

test.describe('Pattern shapes', () => {
  test.beforeEach(async ({ page }) => {
    await mockAuthAndOpenEditor(page);
  });

  test('the library has the patterns, by what they’re for, and puts one on the canvas', async ({
    page,
  }) => {
    const errors = collectErrors(page);
    await page.getByTestId('library-button').click();
    const panel = page.getByTestId('library-panel');
    await panel.getByRole('button', { name: 'Patterns', exact: true }).click();

    // Grouped: messaging, data, systems; each says what it means
    const patterns = panel.getByTestId('library-patterns');
    for (const group of ['Messaging', 'Data', 'Systems']) {
      await expect(patterns.getByRole('region', { name: group })).toBeVisible();
    }
    const topic = patterns.getByRole('button', { name: 'Add Topic (pub-sub)' });
    await expect(topic).toHaveAttribute('title', /every subscriber gets its own copy/);
    await expect(panel.getByTestId('library-pattern')).toHaveCount(21);

    await topic.click();
    await expect.poll(async () => (await shapes(page)).length).toBe(1);
    const [shape] = await shapes(page);
    expect(shape).toMatchObject({ type: 'rectangle', stencil: 'topic', width: 210, height: 64 });
    // In messaging's colours
    expect(shape).toMatchObject({ strokeColor: '#f08c00', backgroundColor: '#fff4e6' });
    expect(await labelOf(page, shape.id)).toBe('Topic');

    // Searching everything: the patterns that match come first, and Enter adds the first
    await panel.getByRole('button', { name: 'All', exact: true }).click();
    const search = panel.getByRole('searchbox', { name: 'Search the library' });
    await search.fill('dlq');
    await expect(panel.getByTestId('library-pattern').first()).toHaveAttribute(
      'data-pattern',
      'dead-letter',
    );
    await search.press('Enter');
    await expect
      .poll(async () => (await shapes(page)).map((s) => s.stencil).sort())
      .toEqual(['dead-letter', 'topic']);

    // A service the catalog draws as a pattern shows it
    await search.fill('redis');
    await expect(
      panel.locator('[data-entry="generic-cache"]').getByTitle('Drawn as this pattern'),
    ).toBeVisible();
    expect(errors).toEqual([]);
  });

  test('a box becomes a pattern from the style panel, and back, in an undo step each', async ({
    page,
  }) => {
    const errors = collectErrors(page);
    await page.keyboard.press('r');
    await clickCanvas(page, 300, 250);
    await expect.poll(async () => (await shapes(page)).length).toBe(1);
    const [box] = await shapes(page);

    const picker = page.getByTestId('pattern-picker');
    await expect(picker).toHaveAccessibleName('Drawn as: Box');
    await picker.click();
    const grid = page.getByRole('group', { name: 'Choose a shape' });
    await expect(grid.getByRole('group', { name: 'Messaging' })).toBeVisible();
    await grid.getByRole('searchbox', { name: 'Search patterns' }).fill('cache');
    await grid.getByRole('button', { name: 'Cache', exact: true }).click();
    await expect(grid).toHaveCount(0);

    // At least the pattern's own size, about the same centre
    await expect.poll(async () => (await shapes(page))[0].stencil).toBe('cache');
    const cache = (await shapes(page))[0];
    expect(cache.width).toBeGreaterThanOrEqual(160);
    expect(cache.height).toBeGreaterThanOrEqual(96);
    expect(cache.x + cache.width / 2).toBeCloseTo(box.x + box.width / 2, 0);
    await expect(picker).toHaveAccessibleName('Drawn as: Cache');
    // A plain box takes the cache's colours
    expect(cache).toMatchObject({ strokeColor: '#1971c2', backgroundColor: '#e7f5ff' });

    // A database is a shape of its own
    await picker.click();
    await page.getByRole('button', { name: 'Database', exact: true }).click();
    await expect.poll(async () => (await shapes(page))[0].type).toBe('cylinder');
    await expect(picker).toHaveAccessibleName('Drawn as: Database');

    await page.keyboard.press('Escape');
    await page.keyboard.press('Control+z');
    await expect
      .poll(async () => (await shapes(page))[0])
      .toMatchObject({
        type: 'rectangle',
        stencil: 'cache',
      });
    await page.keyboard.press('Control+z');
    await expect.poll(async () => (await shapes(page))[0].stencil ?? null).toBeNull();
    expect(errors).toEqual([]);
  });

  test('an arrow meets a person at the head, and a click beside the head misses it', async ({
    page,
  }) => {
    await page.getByTestId('library-button').click();
    const panel = page.getByTestId('library-panel');
    await panel.getByRole('button', { name: 'Patterns', exact: true }).click();
    await panel.getByRole('button', { name: 'Add Person', exact: true }).click();
    await page.keyboard.press('Escape');
    await expect.poll(async () => (await shapes(page)).length).toBe(1);
    const [person] = await shapes(page);

    // Canvas and screen are the same scale here (100%): find the person on screen
    const canvas = (await page.locator('canvas').last().boundingBox())!;
    const vp = await page.evaluate(() =>
      (
        window as unknown as {
          __MAVISDRAW__: { getViewport: () => { scrollX: number; scrollY: number; zoom: number } };
        }
      ).__MAVISDRAW__.getViewport(),
    );
    const toScreen = (x: number, y: number) => ({
      x: canvas.x + (x + vp.scrollX) * vp.zoom,
      y: canvas.y + (y + vp.scrollY) * vp.zoom,
    });
    const centre = toScreen(person.x + person.width / 2, person.y + person.height / 2);
    const above = toScreen(person.x + person.width / 2, person.y - 160);

    // Beside the head is empty space: clicking there selects nothing
    const besideHead = toScreen(person.x + 6, person.y + 6);
    await page.keyboard.press('Escape');
    await page.mouse.click(besideHead.x, besideHead.y);
    const selected = () =>
      page.evaluate(() =>
        (
          window as unknown as { __MAVISDRAW__: { getSelectedIds: () => string[] } }
        ).__MAVISDRAW__.getSelectedIds(),
      );
    expect(await selected()).toEqual([]);

    // An arrow from above, dropped on the person, ends at the top of the head
    await page.keyboard.press('a');
    await page.mouse.move(above.x, above.y);
    await page.mouse.down();
    await page.mouse.move(centre.x, centre.y, { steps: 8 });
    await page.mouse.up();
    await expect
      .poll(async () => (await elements(page)).some((e) => e.type === 'arrow'))
      .toBe(true);
    const arrow = (await elements(page)).find((e) => e.type === 'arrow')!;
    const [ex, ey] = arrow.points!.at(-1)!;
    expect(arrow.x + ex).toBeCloseTo(person.x + person.width / 2, 0);
    // The head's top (within the arrow's small gap), not the box's middle
    expect(arrow.y + ey).toBeLessThan(person.y + 12);
    expect(arrow.y + ey).toBeGreaterThan(person.y - 12);
  });
});
