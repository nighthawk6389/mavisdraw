import { expect, type Page } from '@playwright/test';

/** Where things are on the canvas, and what the pointer would find there. */

type Spot = { position: string; x: number; y: number };
interface Hook<E> {
  getActiveElements: () => E[];
  getQuickAddSpots: () => Spot[];
  getViewport: () => { zoom: number; scrollX: number; scrollY: number };
}

/** Read something off the app's test hook. */
export const hook = <T, E = unknown>(page: Page, read: (h: Hook<E>) => T) =>
  page.evaluate(`(${read.toString()})(window.__MAVISDRAW__)`) as Promise<T>;

export const canvasBox = async (page: Page) => (await page.locator('canvas').last().boundingBox())!;

/** A spot on the diagram, on the page. */
export async function onPage(page: Page, x: number, y: number): Promise<[number, number]> {
  const box = await canvasBox(page);
  const v = await hook(page, (h) => h.getViewport());
  return [box.x + x * v.zoom + v.scrollX, box.y + y * v.zoom + v.scrollY];
}

/** Until the view has stopped gliding or zooming. */
export async function viewIsStill(page: Page): Promise<void> {
  let last = '';
  await expect
    .poll(async () => {
      const now = JSON.stringify(await hook(page, (h) => h.getViewport()));
      const still = now === last;
      last = now;
      return still;
    })
    .toBe(true);
}

/** Where the add-next arrow on a side of the shape under the pointer is, on the page. */
export async function addNextArrow(page: Page, side: string): Promise<[number, number]> {
  const spot = async () =>
    (await hook(page, (h) => h.getQuickAddSpots())).find((s) => s.position === side);
  await expect.poll(spot).toBeTruthy();
  const { x, y } = (await spot())!;
  return onPage(page, x, y);
}
