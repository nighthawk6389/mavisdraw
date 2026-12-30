import { test, expect, type Page } from '@playwright/test';
import { mockAuthAndOpenEditor, collectErrors } from './helpers/auth';

/** How shapes come out: their colours, their icons beside their names, the board in the dark. */

interface El {
  id: string;
  type: string;
  x: number;
  y: number;
  width: number;
  height: number;
  strokeColor: string;
  backgroundColor: string;
  strokeWidth: number;
  text?: string;
  containerId?: string | null;
}

const elements = (page: Page) =>
  page.evaluate(() =>
    (
      window as unknown as { __MAVISDRAW__: { getActiveElements: () => El[] } }
    ).__MAVISDRAW__.getActiveElements(),
  );

/** Draw a shape with a tool, corner to corner, and let go of it. */
async function draw(page: Page, tool: string, x: number, y: number, w: number, h: number) {
  await page.keyboard.press(tool);
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + w, y + h, { steps: 4 });
  await page.mouse.up();
}

/** The colour drawn on the diagram's canvas at a place in the window (before the dark theme's filter). */
const drawnAt = (page: Page, x: number, y: number) =>
  page.evaluate(
    ([px, py]) => {
      const canvas = document.querySelector('canvas')!;
      const box = canvas.getBoundingClientRect();
      const k = canvas.width / box.width;
      const at = [(px - box.left) * k, (py - box.top) * k];
      const [r, g, b, a] = canvas.getContext('2d')!.getImageData(at[0], at[1], 1, 1).data;
      return a === 0 ? null : (r + g + b) / 3;
    },
    [x, y],
  );

test.describe('How shapes look', () => {
  test.beforeEach(async ({ page }) => {
    await mockAuthAndOpenEditor(page);
  });

  test('a database, a queue and a nested system are drawn in their colours; a box in ink', async ({
    page,
  }) => {
    const errors = collectErrors(page);
    await draw(page, 'b', 300, 150, 140, 110);
    await page.keyboard.press('Escape');
    await draw(page, 'u', 500, 150, 180, 70);
    await page.keyboard.press('Escape');
    await draw(page, 'r', 740, 150, 160, 80);
    await page.keyboard.press('Escape');
    await draw(page, 'o', 300, 350, 220, 140);
    await expect.poll(async () => (await elements(page)).length).toBe(4);
    const look = Object.fromEntries((await elements(page)).map((e) => [e.type, e]));
    expect(look.cylinder).toMatchObject({ strokeColor: '#1971c2', strokeWidth: 1.5 });
    expect(look.queue).toMatchObject({ strokeColor: '#f08c00', strokeWidth: 1.5 });
    expect(look.portal).toMatchObject({ strokeColor: '#0c8599', strokeWidth: 1.5 });
    expect(look.rectangle).toMatchObject({ strokeColor: '#1e1e1e', strokeWidth: 2 });
    expect(errors).toEqual([]);
  });

  test('a service from the library has its name beside its icon, whole', async ({ page }) => {
    await page.getByTestId('library-button').click();
    const search = page.getByRole('searchbox', { name: 'Search the library' });
    for (const name of ['payments', 'service']) {
      await search.fill(name);
      await page.getByTestId('library-item').first().click();
    }
    await expect.poll(async () => (await elements(page)).length).toBe(4);
    const all = await elements(page);
    for (const label of all.filter((e) => e.type === 'text')) {
      const shape = all.find((e) => e.id === label.containerId)!;
      // To the right of a tile a good part of the shape's height wide
      expect(label.x - shape.x).toBeGreaterThan(shape.height * 0.5);
      expect(label.x + label.width).toBeLessThan(shape.x + shape.width);
      // One line of it: measured here as the canvas draws it
      const drawn = await page.evaluate((text) => {
        const ctx = document.querySelector('canvas')!.getContext('2d')!;
        ctx.save();
        ctx.font = '20px "Helvetica Neue", Helvetica, Arial, sans-serif';
        const { width } = ctx.measureText(text);
        ctx.restore();
        return width;
      }, label.text!);
      expect(drawn).toBeLessThanOrEqual(label.width);
    }
  });

  test('a triangle grows so its word isn’t broken', async ({ page }) => {
    await draw(page, 's', 400, 200, 120, 100);
    await page.keyboard.type('Escalations');
    await page.keyboard.press('Escape');
    await expect
      .poll(async () => (await elements(page)).find((e) => e.type === 'triangle')!.width)
      .toBeGreaterThan(160);
  });

  test('the library pictures what each service is drawn as', async ({ page }) => {
    await page.getByTestId('library-button').click();
    const search = page.getByRole('searchbox', { name: 'Search the library' });
    for (const name of ['postgres', 'sqs', 'payments']) {
      await search.fill(name);
      const item = page.getByTestId('library-item').first();
      // Its icon, and the shape
      await expect(item.locator('svg')).toHaveCount(2);
    }
  });

  test('on the dark board, a plain shape is lighter than the board around it', async ({ page }) => {
    await draw(page, 'r', 400, 250, 200, 120);
    await page.keyboard.press('Escape');
    await page.getByTestId('view-menu-button').click();
    await page.getByTestId('board-look-toggle').click();
    await page.keyboard.press('Escape');
    const lightness = async () => ({
      board: await drawnAt(page, 350, 310),
      card: await drawnAt(page, 450, 340),
    });
    // White on grey by day
    await expect.poll(async () => (await lightness()).card).toBe(255);
    await page.emulateMedia({ colorScheme: 'dark' });
    // The dark theme shows the canvas inverted: darker here is lighter there
    await expect
      .poll(async () => {
        const { board, card } = await lightness();
        return board! - card!;
      })
      .toBeGreaterThan(8);
  });
});

test.describe('A label beside its shape', () => {
  test('goes below it from the Style panel, is typed there, and comes back with undo', async ({
    page,
  }) => {
    const errors = collectErrors(page);
    await mockAuthAndOpenEditor(page);
    await draw(page, 'r', 420, 220, 90, 90);
    await page.keyboard.type('Files');
    await page.keyboard.press('Escape');
    const found = async () => {
      const all = await elements(page);
      const box = all.find((e) => e.type === 'rectangle')!;
      return { box, label: all.find((e) => e.containerId === box.id)! };
    };
    const { box } = await found();

    const bar = page.getByRole('toolbar', { name: 'Selection' });
    await bar.getByRole('button', { name: 'All styles' }).click();
    const below = page.getByTestId('style-panel').getByRole('button', { name: 'Label below' });
    await below.click();
    await expect(below).toHaveAttribute('aria-pressed', 'true');
    await expect.poll(async () => (await found()).label.y).toBeGreaterThan(box.y + box.height);

    // Typed where it is, and the shape stays the size it was
    await page.mouse.dblclick(465, 265);
    await page.keyboard.press('ControlOrMeta+a');
    // (With a word wider than the shape in any machine's letters)
    await page.keyboard.type('Customer documentation');
    const field = page.locator('[contenteditable="true"], textarea').first();
    const at = (await field.boundingBox())!;
    expect(at.y).toBeGreaterThan(305);
    await page.keyboard.press('Escape');
    await expect.poll(async () => (await found()).label.text).toBe('Customer documentation');
    const after = await found();
    expect(after.box).toMatchObject({ width: box.width, height: box.height });
    expect(after.label.width).toBeGreaterThan(box.width);
    const middle = (e: El) => e.x + e.width / 2;
    expect(middle(after.label)).toBeCloseTo(middle(box), 0);

    await page.keyboard.press('ControlOrMeta+z');
    await page.keyboard.press('ControlOrMeta+z');
    await expect
      .poll(async () => (await found()).label)
      .toMatchObject({ text: 'Files', y: expect.any(Number) });
    expect((await found()).label.y).toBeLessThan(box.y + box.height);
    expect(errors).toEqual([]);
  });
});
