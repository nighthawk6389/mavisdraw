import { test, expect, type Page } from '@playwright/test';
import { dragOnCanvas, getActiveElements, screenCenterOf, twoPeople } from './helpers';

/** Whether the remote-cursor overlay has paint at a page point. */
async function paintedAt(page: Page, point: { x: number; y: number }): Promise<boolean> {
  const overlay = page.getByTestId('remote-cursors');
  const box = await overlay.boundingBox();
  if (!box) return false;
  return overlay.evaluate(
    (canvas, at) => {
      const c = canvas as HTMLCanvasElement;
      const dpr = c.width / c.clientWidth;
      const pixel = c
        .getContext('2d')!
        .getImageData(Math.round(at.x * dpr), Math.round(at.y * dpr), 1, 1).data;
      return pixel[3] > 0;
    },
    { x: point.x - box.x, y: point.y - box.y },
  );
}

test('a teammate’s cursor shows where they point on the map, whatever each one’s zoom', async ({
  browser,
}) => {
  const { ctxA, ctxB, a, b } = await twoPeople(browser, 'editor', {
    owner: 'Ana Owner',
    guest: 'Ben Editor',
  });

  // Ana draws a box; Ben looks at the map zoomed in
  await a.keyboard.press('r');
  await dragOnCanvas(a, { x: 300, y: 200 }, { x: 460, y: 300 });
  await expect.poll(async () => (await getActiveElements(b)).length).toBe(1);
  await b.keyboard.press('Escape');
  await b.keyboard.press('ControlOrMeta+=');
  await b.keyboard.press('ControlOrMeta+=');
  const [box] = await getActiveElements(b);

  // Ana points at the middle of the box
  const target = await screenCenterOf(a, box);
  await a.mouse.move(target.x - 40, target.y - 40);
  await a.mouse.move(target.x, target.y, { steps: 6 });

  // Ben sees her arrow's tip at the box's middle in *his* view (a point
  // just inside the arrow, below and right of its tip, has paint)
  const seen = await screenCenterOf(b, box);
  await expect(b.getByTestId('remote-cursors')).toBeVisible();
  await expect.poll(() => paintedAt(b, { x: seen.x + 2, y: seen.y + 10 })).toBe(true);

  // Not where Ana's own screen has it (the old bug: drawn at her pixels)
  const bCanvas = (await b.locator('canvas').nth(1).boundingBox())!;
  const aCanvas = (await a.locator('canvas').nth(1).boundingBox())!;
  const wrong = {
    x: bCanvas.x + (target.x - aCanvas.x) + 2,
    y: bCanvas.y + (target.y - aCanvas.y) + 10,
  };
  expect(Math.hypot(wrong.x - seen.x, wrong.y - seen.y)).toBeGreaterThan(30);
  expect(await paintedAt(b, wrong)).toBe(false);

  await ctxA.close();
  await ctxB.close();
});
