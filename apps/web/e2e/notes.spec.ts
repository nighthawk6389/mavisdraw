import { test, expect, type Page } from '@playwright/test';
import { mockAuthAndOpenEditor } from './helpers/auth';

/** Sticky notes: placed with a click, written on at once, their words sized to fit. */

type El = {
  id: string;
  type: string;
  stencil?: string | null;
  x: number;
  y: number;
  width: number;
  height: number;
  backgroundColor: string;
  strokeWidth: number;
  fontSize?: number;
  text?: string;
  containerId?: string | null;
};

const elements = (page: Page) =>
  page.evaluate(() =>
    (
      window as unknown as { __MAVISDRAW__: { getActiveElements: () => El[] } }
    ).__MAVISDRAW__.getActiveElements(),
  );
const notes = async (page: Page) =>
  (await elements(page)).filter((el) => el.stencil === 'sticky-note');
const labelOf = async (page: Page, id: string) =>
  (await elements(page)).find((el) => el.containerId === id);

async function clickCanvas(page: Page, x: number, y: number) {
  const box = await page.locator('canvas').last().boundingBox();
  await page.mouse.click(box!.x + x, box!.y + y);
}

test.beforeEach(async ({ page }) => {
  await mockAuthAndOpenEditor(page);
});

test('N and a click place a note, ready to write on', async ({ page }) => {
  await page.keyboard.press('n');
  await clickCanvas(page, 400, 300);
  await expect(page.getByRole('textbox', { name: 'Text' })).toBeFocused();
  await page.keyboard.type('Ask the payments team');
  await page.keyboard.press('Escape');

  const [note] = await notes(page);
  expect(note).toMatchObject({ x: 320, y: 220, width: 160, height: 160, strokeWidth: 0 });
  expect((await labelOf(page, note.id))?.text).toBe('Ask the payments team');
});

test('more words make the writing smaller, not the note bigger', async ({ page }) => {
  await page.keyboard.press('n');
  await clickCanvas(page, 400, 300);
  await page.keyboard.type('Short');
  await page.keyboard.press('Escape');
  const [note] = await notes(page);
  const large = (await labelOf(page, note.id))!.fontSize!;

  await page.keyboard.press('Enter');
  await page.keyboard.type(
    ' but then it goes on: who owns retries, what happens when the queue is full, and when do we page someone?',
  );
  await page.keyboard.press('Escape');
  const [after] = await notes(page);
  expect(after).toMatchObject({ width: 160, height: 160 });
  const small = (await labelOf(page, note.id))!.fontSize!;
  expect(small).toBeLessThan(large);
  expect(small).toBeGreaterThanOrEqual(10);
});

test('Tab while writing adds the next note beside it', async ({ page }) => {
  await page.keyboard.press('n');
  await clickCanvas(page, 300, 300);
  await page.keyboard.type('One');
  await page.keyboard.press('Tab');
  await page.keyboard.type('Two');
  await page.keyboard.press('Escape');

  const all = await notes(page);
  expect(all).toHaveLength(2);
  expect(all[1].x).toBe(all[0].x + 180);
  expect(all[1].y).toBe(all[0].y);
  expect((await labelOf(page, all[1].id))?.text).toBe('Two');
  // Beside it, not joined to it
  expect((await elements(page)).some((el) => el.type === 'arrow')).toBe(false);
});

test('notes written one after another stay in their frame, and an empty one goes', async ({
  page,
}) => {
  await page.keyboard.press('f');
  const box = (await page.locator('canvas').last().boundingBox())!;
  await page.mouse.move(box.x + 200, box.y + 80);
  await page.mouse.down();
  await page.mouse.move(box.x + 600, box.y + 560, { steps: 4 });
  await page.mouse.up();
  await page.keyboard.press('Escape');
  await page.keyboard.press('n');
  await clickCanvas(page, 310, 190);
  for (const words of ['One', 'Two', 'Three']) {
    await page.keyboard.type(words);
    await page.keyboard.press('Tab');
  }
  // Nothing written on the last: Escape takes it back, and the one before is selected
  await page.keyboard.press('Escape');
  const all = await notes(page);
  expect(all).toHaveLength(3);
  expect(all.map((n) => [n.x - all[0].x, n.y - all[0].y])).toEqual([
    [0, 0],
    [180, 0],
    [0, 180],
  ]);
  // Undo takes back the last words written, not the note that went
  await page.keyboard.press('Control+z');
  const written = async () => (await elements(page)).flatMap((el) => el.text || []);
  await expect.poll(written).toEqual(['One', 'Two']);
  expect(await notes(page)).toHaveLength(3);
});

test('a note keeps its colour to notes', async ({ page }) => {
  await page.keyboard.press('n');
  await clickCanvas(page, 300, 250);
  await page.keyboard.type('Pink');
  await page.keyboard.press('Escape');
  const toolbar = page.getByTestId('selection-toolbar');
  await toolbar.getByRole('button', { name: 'Note colour' }).click();
  await page.getByTestId('selection-palette').getByRole('button', { name: 'Light pink' }).click();
  await expect.poll(async () => (await notes(page))[0].backgroundColor).toBe('#fcc2d7');
  await page.keyboard.press('Escape');

  // The next note is pink too; the next box isn't
  await page.keyboard.press('n');
  await clickCanvas(page, 600, 250);
  await page.keyboard.press('Escape');
  await page.keyboard.press('r');
  await clickCanvas(page, 450, 500);
  const all = await elements(page);
  expect(all.filter((el) => el.stencil === 'sticky-note').map((n) => n.backgroundColor)).toEqual([
    '#fcc2d7',
    '#fcc2d7',
  ]);
  expect(all.find((el) => el.type === 'rectangle' && !el.stencil)?.backgroundColor).toBe(
    'transparent',
  );
});

test('a note is paper in the dark theme too: its colour, with dark ink on it', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await expect(page.locator('html')).toHaveClass(/dark/);
  await page.keyboard.press('n');
  await clickCanvas(page, 400, 300);
  await page.keyboard.type('Ask');
  // The words as they're written…
  const ink = await page
    .getByRole('textbox', { name: 'Text', exact: true })
    .evaluate((el) => getComputedStyle(el).color);
  expect(
    ink
      .match(/\d+/g)!
      .slice(0, 3)
      .every((v) => Number(v) > 200),
  ).toBe(true); // (inverted for display)
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');

  // …and the paper, as it shows on the screen
  const [note] = await notes(page);
  const box = (await page.locator('canvas').last().boundingBox())!;
  const shot = await page.screenshot({
    clip: { x: box.x + note.x + 8, y: box.y + note.y + 8, width: 4, height: 4 },
  });
  const [r, g, b] = await page.evaluate(async (png) => {
    const image = new Image();
    image.src = `data:image/png;base64,${png}`;
    await image.decode();
    const ctx = document.createElement('canvas').getContext('2d')!;
    ctx.drawImage(image, 0, 0);
    return Array.from(ctx.getImageData(1, 1, 1, 1).data);
  }, shot.toString('base64'));
  expect(r).toBeGreaterThan(190);
  expect(g).toBeGreaterThan(170);
  expect(b).toBeLessThan(g);
});
