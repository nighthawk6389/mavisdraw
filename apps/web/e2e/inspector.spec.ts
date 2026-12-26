import { test, expect, type Page } from '@playwright/test';
import { mockAuthAndOpenEditor } from './helpers/auth';
import { keepStylePanelOpen } from './helpers/stylePanel';

test.beforeEach(({ page }) => keepStylePanelOpen(page));

/**
 * Selecting a shape shows the inspector (style, and the component it shows)
 * floating over the canvas: the canvas keeps its size and the view stays put.
 */

type Hooks = {
  getActiveElements: () => Array<{ id: string; x: number; width: number }>;
  getSelectedIds: () => string[];
  getViewport: () => { zoom: number; scrollX: number; scrollY: number };
};
const hooks = (page: Page) =>
  page.evaluate(() => {
    const h = (window as unknown as { __MAVISDRAW__: Hooks }).__MAVISDRAW__;
    return { els: h.getActiveElements(), selected: h.getSelectedIds(), vp: h.getViewport() };
  });

test('selecting a shape on the right neither resizes the canvas nor moves the view', async ({
  page,
}) => {
  await mockAuthAndOpenEditor(page);
  const canvas = page.locator('canvas').last();
  const before = (await canvas.boundingBox())!;

  // Picking a tool shows the style for the next shape: the canvas doesn't change
  await page.keyboard.press('r');
  await expect(page.getByTestId('next-shape-style')).toBeVisible();
  expect((await canvas.boundingBox())!.width).toBe(before.width);

  // Draw a box just left of the panel (it's selected after)
  const viewBefore = (await hooks(page)).vp;
  await page.mouse.move(before.x + before.width - 400, before.y + 200);
  await page.mouse.down();
  await page.mouse.move(before.x + before.width - 280, before.y + 260, { steps: 6 });
  await page.mouse.up();
  await expect(page.getByTestId('style-panel')).toBeVisible();
  await expect(page.getByTestId('next-shape-style')).toBeHidden();

  expect((await canvas.boundingBox())!.width).toBe(before.width);
  const { selected, vp } = await hooks(page);
  expect(selected).toHaveLength(1);
  expect(vp).toEqual(viewBefore);

  // Deselecting doesn't move it either
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('style-panel')).toBeHidden();
  expect((await hooks(page)).vp).toEqual(viewBefore);
});

test('zoom to fit frames a selection beside the style panel, not under it', async ({ page }) => {
  await mockAuthAndOpenEditor(page);
  const canvas = page.locator('canvas').last();
  const b = (await canvas.boundingBox())!;
  for (const x of [100, 400, 700]) {
    await page.keyboard.press('r');
    await page.mouse.move(b.x + x, b.y + 150);
    await page.mouse.down();
    await page.mouse.move(b.x + x + 160, b.y + 230, { steps: 4 });
    await page.mouse.up();
  }
  await page.keyboard.press('Control+a');
  await page.keyboard.press('Shift+1');
  await expect(page.getByTestId('style-panel')).toBeVisible();
  const panel = (await page.getByTestId('style-panel').boundingBox())!;
  const { els, vp } = await hooks(page);
  const right = Math.max(...els.map((e) => (e.x + e.width) * vp.zoom + vp.scrollX));
  expect(b.x + right).toBeLessThan(panel.x);
});

test('a shape selected under where the inspector opens slides out from under it', async ({
  page,
}) => {
  await mockAuthAndOpenEditor(page);
  const canvas = page.locator('canvas').last();
  const b = (await canvas.boundingBox())!;
  // A box, then the view scrolled so it sits at the right edge, where the
  // inspector will float
  await page.keyboard.press('r');
  await page.mouse.move(b.x + 200, b.y + 200);
  await page.mouse.down();
  await page.mouse.move(b.x + 320, b.y + 260, { steps: 6 });
  await page.mouse.up();
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('style-panel')).toBeHidden();
  await page.mouse.move(b.x + b.width / 2, b.y + 400);
  await page.mouse.wheel(-(b.width - 330), 0);
  await expect
    .poll(async () => {
      const { els, vp } = await hooks(page);
      return els[0].x * vp.zoom + vp.scrollX;
    })
    .toBeGreaterThan(b.width - 200);
  const { els, vp } = await hooks(page);
  await page.mouse.click(b.x + (els[0].x + 60) * vp.zoom + vp.scrollX, b.y + 230);
  const panel = page.getByTestId('style-panel');
  await expect(panel).toBeVisible();
  await expect
    .poll(async () => {
      const { els, vp } = await hooks(page);
      const box = els.find((e) => e.width > 100)!;
      const left = (await panel.boundingBox())!.x;
      return b.x + (box.x + box.width) * vp.zoom + vp.scrollX < left;
    })
    .toBe(true);
});
