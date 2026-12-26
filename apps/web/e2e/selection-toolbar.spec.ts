import { test, expect, type Page } from '@playwright/test';
import { mockAuthAndOpenEditor } from './helpers/auth';

/** The small toolbar by the selection: the common changes, one click away. */

interface El {
  id: string;
  type: string;
  x: number;
  y: number;
  width: number;
  height: number;
  backgroundColor: string;
  fillStyle: string;
  strokeColor: string;
  routingMode?: string;
  isDeleted: boolean;
}

const elements = (page: Page) =>
  page.evaluate(() => {
    const w = window as unknown as { __MAVISDRAW__: { getActiveElements: () => unknown[] } };
    return w.__MAVISDRAW__.getActiveElements() as El[];
  });

const canvas = (page: Page) => page.locator('canvas').last();
const toolbar = (page: Page) => page.getByTestId('selection-toolbar');

async function draw(page: Page, key: string, from: [number, number], to: [number, number]) {
  const b = (await canvas(page).boundingBox())!;
  await page.keyboard.press(key);
  await page.mouse.move(b.x + from[0], b.y + from[1]);
  await page.mouse.down();
  await page.mouse.move(b.x + to[0], b.y + to[1], { steps: 5 });
  await page.mouse.up();
}

test.describe('The toolbar by the selection', () => {
  test.beforeEach(({ page }) => mockAuthAndOpenEditor(page));

  test('sits above what’s selected, clear of it, and moves with it', async ({ page }) => {
    await draw(page, 'r', [500, 300], [660, 380]);
    await expect(toolbar(page)).toBeVisible();
    // The full style panel waits to be asked for
    await expect(page.getByTestId('style-panel')).toHaveCount(0);
    const b = (await canvas(page).boundingBox())!;
    const bar = (await toolbar(page).boundingBox())!;
    expect(bar.y + bar.height).toBeLessThan(b.y + 300);
    expect(Math.abs(bar.x + bar.width / 2 - (b.x + 580))).toBeLessThan(3);

    // Out of the way while dragging, back beside it after
    await page.mouse.move(b.x + 580, b.y + 340);
    await page.mouse.down();
    await page.mouse.move(b.x + 640, b.y + 400, { steps: 5 });
    await expect(toolbar(page)).toHaveCount(0);
    await page.mouse.up();
    await expect(toolbar(page)).toBeVisible();
    await expect
      .poll(async () => Math.round((await toolbar(page).boundingBox())!.x - bar.x))
      .toBeGreaterThan(50);

    await page.keyboard.press('Escape');
    await expect(toolbar(page)).toHaveCount(0);
  });

  test('changes the fill and the line, one undo each', async ({ page }) => {
    await draw(page, 'r', [500, 300], [660, 380]);
    await toolbar(page).getByRole('button', { name: 'Fill colour', exact: true }).click();
    await page.getByRole('button', { name: 'Fill colour: Light green' }).click();
    await toolbar(page).getByRole('button', { name: 'Line colour', exact: true }).click();
    await page.getByRole('button', { name: 'Line colour: Red' }).click();
    let [box] = await elements(page);
    expect(box).toMatchObject({
      backgroundColor: '#b2f2bb',
      fillStyle: 'solid',
      strokeColor: '#e03131',
    });
    // Escape puts the palette away and leaves the selection
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('selection-palette')).toHaveCount(0);
    await expect(toolbar(page)).toBeVisible();

    await page.keyboard.press('Control+z');
    [box] = await elements(page);
    expect(box.strokeColor).not.toBe('#e03131');
    expect(box.backgroundColor).toBe('#b2f2bb');
  });

  test('a connector gets its route there', async ({ page }) => {
    await draw(page, 'a', [400, 300], [700, 420]);
    await toolbar(page).getByRole('combobox', { name: 'Route' }).click();
    await page.getByRole('option', { name: 'Elbow' }).click();
    expect((await elements(page))[0].routingMode).toBe('elbow');
  });

  test('opens the style panel, and it stays open next time', async ({ page }) => {
    await draw(page, 'r', [500, 300], [660, 380]);
    await toolbar(page).getByRole('button', { name: 'All styles' }).click();
    await expect(page.getByTestId('style-panel')).toBeVisible();
    await page.reload();
    await draw(page, 'r', [500, 300], [660, 380]);
    await expect(page.getByTestId('style-panel')).toBeVisible();
    await page.getByRole('button', { name: 'Close style panel' }).click();
    await expect(page.getByTestId('style-panel')).toHaveCount(0);
    await expect(toolbar(page)).toBeVisible();
  });

  test('has the rest in a menu, and deletes', async ({ page }) => {
    await draw(page, 'r', [500, 300], [660, 380]);
    await toolbar(page).getByRole('button', { name: 'More actions' }).click();
    await page.getByRole('menuitem', { name: /^Lock/ }).click();
    // Locked: all there is to do is unlock it
    await expect(toolbar(page).getByRole('button', { name: 'Fill colour' })).toHaveCount(0);
    await toolbar(page).getByRole('button', { name: 'Unlock' }).click();
    await toolbar(page).getByRole('button', { name: 'Delete' }).click();
    expect((await elements(page)).filter((e) => !e.isDeleted)).toHaveLength(0);
    await expect(toolbar(page)).toHaveCount(0);
  });

  test('fits on a phone', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await draw(page, 'r', [200, 560], [320, 620]);
    await expect(toolbar(page)).toBeVisible();
    const bar = (await toolbar(page).boundingBox())!;
    expect(bar.x).toBeGreaterThanOrEqual(0);
    expect(bar.x + bar.width).toBeLessThanOrEqual(390);
  });
});
