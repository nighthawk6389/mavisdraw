import { test, expect, type Page } from '@playwright/test';
import { mockAuthAndOpenEditor } from './helpers/auth';

/** Frames: named areas; what's in one moves, copies and is laid out with it. */

type El = {
  id: string;
  type: string;
  name?: string;
  x: number;
  y: number;
  width: number;
  height: number;
};

const elements = (page: Page) =>
  page.evaluate(() =>
    (
      window as unknown as { __MAVISDRAW__: { getActiveElements: () => El[] } }
    ).__MAVISDRAW__.getActiveElements(),
  );
const ofType = async (page: Page, type: string) =>
  (await elements(page)).filter((el) => el.type === type);
const selected = (page: Page) =>
  page.evaluate(() =>
    (
      window as unknown as { __MAVISDRAW__: { getSelectedIds: () => string[] } }
    ).__MAVISDRAW__.getSelectedIds(),
  );

async function at(page: Page, x: number, y: number) {
  const box = (await page.locator('canvas').last().boundingBox())!;
  return [box.x + x, box.y + y] as const;
}
async function click(page: Page, x: number, y: number, options?: { button: 'right' }) {
  await page.mouse.click(...(await at(page, x, y)), options);
}
async function drag(page: Page, from: [number, number], to: [number, number], release = true) {
  await page.mouse.move(...(await at(page, ...from)));
  await page.mouse.down();
  await page.mouse.move(...(await at(page, (from[0] + to[0]) / 2, (from[1] + to[1]) / 2)));
  await page.mouse.move(...(await at(page, ...to)), { steps: 4 });
  if (release) await page.mouse.up();
}
const nameBox = (page: Page) => page.getByRole('textbox', { name: 'Frame name' });

/** A frame from (200, 150) to (600, 450) with a box at (260, 220), and the frame's name typed. */
async function framed(page: Page, name = 'Payments') {
  await page.keyboard.press('f');
  await drag(page, [200, 150], [600, 450]);
  await expect(nameBox(page)).toBeFocused();
  await page.keyboard.type(name);
  await page.keyboard.press('Enter');
  await expect(nameBox(page)).toHaveCount(0);
  await page.keyboard.press('r');
  await drag(page, [260, 220], [360, 280]);
  await page.keyboard.press('Escape');
}

test.beforeEach(async ({ page }) => {
  await mockAuthAndOpenEditor(page);
});

test('F draws a frame, ready to name; a double-click on its name renames it', async ({ page }) => {
  await framed(page);
  const [frame] = await ofType(page, 'frame');
  expect(frame).toMatchObject({ name: 'Payments', x: 200, y: 150, width: 400, height: 300 });

  await page.mouse.dblclick(...(await at(page, 220, 137)));
  await expect(nameBox(page)).toHaveValue('Payments');
  await page.keyboard.type('Billing');
  // A click elsewhere keeps it
  await click(page, 700, 300);
  await expect(nameBox(page)).toHaveCount(0);
  expect((await ofType(page, 'frame'))[0].name).toBe('Billing');

  // Escape leaves it as it was, and so does emptying it
  await click(page, 220, 137);
  await page.keyboard.press('Enter');
  await page.keyboard.type('Oops');
  await page.keyboard.press('Escape');
  expect((await ofType(page, 'frame'))[0].name).toBe('Billing');

  await page.keyboard.press('Escape');
  await page.keyboard.press('Control+z');
  expect((await ofType(page, 'frame'))[0].name).toBe('Payments');
});

test('moving a frame moves what is in it, and so do the arrow keys', async ({ page }) => {
  await framed(page);
  await page.keyboard.press('r');
  await drag(page, [700, 200], [800, 260]);
  await page.keyboard.press('Escape');

  // By its edge
  await drag(page, [200, 300], [240, 330]);
  const frame = (await ofType(page, 'frame'))[0];
  expect(frame.x).toBeGreaterThan(230);
  const dx = frame.x - 200;
  const dy = frame.y - 150;
  let [inside, outside] = await ofType(page, 'rectangle');
  expect([inside.x, inside.y]).toEqual([260 + dx, 220 + dy]);
  expect([outside.x, outside.y]).toEqual([700, 200]);

  await page.keyboard.press('ArrowRight');
  const nudged = (await ofType(page, 'frame'))[0].x - frame.x;
  expect(nudged).toBeGreaterThan(0);
  [inside, outside] = await ofType(page, 'rectangle');
  expect(inside.x).toBe(260 + dx + nudged);
  expect(outside.x).toBe(700);
});

test('a shape dropped in a frame is in it; making the frame larger leaves it alone', async ({
  page,
}) => {
  await framed(page);
  await page.keyboard.press('r');
  await drag(page, [700, 200], [800, 260]);
  await drag(page, [750, 230], [500, 350]);
  const dropped = (await ofType(page, 'rectangle'))[1];

  // Resized by its corner: only the frame changes
  await click(page, 220, 137);
  await drag(page, [600, 450], [680, 500]);
  expect((await ofType(page, 'frame'))[0].width).toBeGreaterThan(450);
  expect((await ofType(page, 'rectangle'))[1]).toMatchObject({ x: dropped.x, width: 100 });

  // Moved by its name: both come along
  const before = (await ofType(page, 'frame'))[0].y;
  await drag(page, [220, 137], [220, 187]);
  const dy = (await ofType(page, 'frame'))[0].y - before;
  expect(dy).toBeGreaterThan(30);
  expect((await ofType(page, 'rectangle')).map((el) => el.y)).toEqual([220 + dy, dropped.y + dy]);
});

test('inside a frame the canvas is open: a drag there selects what is in it', async ({ page }) => {
  await framed(page);
  await click(page, 700, 500);
  await drag(page, [240, 200], [420, 320]);
  const [box] = await ofType(page, 'rectangle');
  expect(await selected(page)).toEqual([box.id]);
});

test('Delete takes the frame away and leaves what was in it; the menu can take both', async ({
  page,
}) => {
  await framed(page);
  await click(page, 220, 137);
  await page.keyboard.press('Delete');
  expect(await ofType(page, 'frame')).toHaveLength(0);
  expect(await ofType(page, 'rectangle')).toHaveLength(1);

  await page.keyboard.press('Control+z');
  expect(await ofType(page, 'frame')).toHaveLength(1);
  await click(page, 220, 137, { button: 'right' });
  await expect(page.getByRole('menuitem', { name: /Delete frame, keep contents/ })).toBeVisible();
  await page.getByRole('menuitem', { name: 'Delete frame and contents' }).click();
  expect(await elements(page)).toHaveLength(0);
});

test('a selection is put in a frame from its menu, and duplicated with it', async ({ page }) => {
  await page.keyboard.press('r');
  await drag(page, [260, 220], [360, 280]);
  await page.keyboard.press('Escape');
  await click(page, 310, 250);
  await click(page, 310, 250, { button: 'right' });
  await page.getByRole('menuitem', { name: 'Put in a frame' }).click();
  await expect(nameBox(page)).toBeFocused();
  await page.keyboard.type('Core');
  await page.keyboard.press('Enter');
  expect((await ofType(page, 'frame'))[0]).toMatchObject({ name: 'Core', x: 220, y: 180 });

  await page.keyboard.press('Control+d');
  const frames = await ofType(page, 'frame');
  expect(frames).toHaveLength(2);
  expect(await ofType(page, 'rectangle')).toHaveLength(2);
  expect(await selected(page)).toEqual([frames[1].id]);
});

test('the command palette goes to a frame by name', async ({ page }) => {
  await framed(page, 'Fraud checks');
  await page.keyboard.press('Control+k');
  await page.keyboard.type('fraud');
  await expect(page.getByRole('option', { name: /Fraud checks/ })).toContainText('Frame in');
  await page.keyboard.press('Enter');
  const [frame] = await ofType(page, 'frame');
  await expect.poll(() => selected(page)).toEqual([frame.id]);
});
