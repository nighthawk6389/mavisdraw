import { test, expect, type Page } from '@playwright/test';
import { mockAuthAndOpenEditor } from './helpers/auth';

type El = {
  id: string;
  type: string;
  x: number;
  y: number;
  width: number;
  height: number;
  groupIds: string[];
  strokeColor: string;
  backgroundColor: string;
  fillStyle: string;
  strokeWidth: number;
};
type Hooks = { getActiveElements: () => El[]; getSelectedIds: () => string[] };
const hooks = <T>(page: Page, fn: (h: Hooks) => T) =>
  page.evaluate(
    (src) =>
      new Function('h', `return (${src})(h)`)(
        (window as unknown as { __MAVISDRAW__: Hooks }).__MAVISDRAW__,
      ),
    fn.toString(),
  ) as Promise<T>;
const shapes = (page: Page) =>
  hooks(page, (h) => h.getActiveElements().filter((e) => e.type !== 'text'));
const mod = process.platform === 'darwin' ? 'Meta' : 'Control';

async function canvasBox(page: Page) {
  return (await page.locator('canvas').nth(1).boundingBox())!;
}
async function drawBox(page: Page, x: number, y: number, w = 120, h = 60) {
  await page.keyboard.press('r');
  const b = await canvasBox(page);
  await page.mouse.move(b.x + x, b.y + y);
  await page.mouse.down();
  await page.mouse.move(b.x + x + w, b.y + y + h, { steps: 4 });
  await page.mouse.up();
}

test.describe('Styles', () => {
  test.beforeEach(async ({ page }) => {
    await mockAuthAndOpenEditor(page);
  });

  test('a background colour fills a shape that had none', async ({ page }) => {
    await drawBox(page, 200, 200);
    const [box] = await shapes(page);
    expect(box.backgroundColor).toBe('transparent');
    const style = page.getByTestId('style-panel');
    await style.getByRole('button', { name: 'Background colour: Light blue' }).click();
    const [filled] = await shapes(page);
    expect(filled.backgroundColor).toBe('#a5d8ff');
    expect(filled.fillStyle).not.toBe('none');
  });

  test('the next shape gets the last style picked, and the panel can set it before drawing', async ({
    page,
  }) => {
    await drawBox(page, 100, 100);
    const style = page.getByTestId('style-panel');
    await style.getByRole('button', { name: 'Stroke colour: Red' }).click();
    await page.keyboard.press('Escape');

    // Nothing selected, rectangle tool on: the panel styles the next one
    await page.keyboard.press('r');
    await expect(page.getByTestId('next-shape-style')).toHaveText(
      'For the next rectangle you draw',
    );
    await style.getByRole('button', { name: 'Background colour: Light green' }).click();
    // Picking doesn't drop the tool
    await drawBox(page, 400, 100);
    const all = await shapes(page);
    expect(all).toHaveLength(2);
    expect(all[1]).toMatchObject({ strokeColor: '#e03131', backgroundColor: '#b2f2bb' });
    // ...and the first box kept its own look
    expect(all[0].backgroundColor).toBe('transparent');
  });

  test('Alt+A lines shapes up on the left; a whole group moves as one', async ({ page }) => {
    await drawBox(page, 100, 100);
    await drawBox(page, 300, 200);
    await page.keyboard.press(`${mod}+a`);
    await page.keyboard.press(`${mod}+g`);
    await page.keyboard.press('Escape');
    await drawBox(page, 400, 350);

    const before = await shapes(page);
    await page.keyboard.press(`${mod}+a`);
    await page.keyboard.press('Alt+KeyD');
    const after = await shapes(page);
    // The group kept its layout (both moved the same distance)
    expect(after[1].x - after[0].x).toBeCloseTo(before[1].x - before[0].x);
    expect(after[0].y).toBe(before[0].y);
    // Right edges: the group's (its second box) and the lone box line up
    expect(after[1].x + after[1].width).toBeCloseTo(after[2].x + after[2].width);

    await page.keyboard.press('Alt+KeyA');
    const left = await shapes(page);
    expect(left[0].x).toBeCloseTo(left[2].x);
    expect(left[1].x - left[0].x).toBeCloseTo(before[1].x - before[0].x);

    // One undo puts it back as it was after the first alignment
    await page.keyboard.press(`${mod}+z`);
    expect((await shapes(page))[2].x).toBeCloseTo(after[2].x);
  });

  test('the Arrange buttons are at the top of the panel for several shapes', async ({ page }) => {
    await drawBox(page, 100, 100);
    await drawBox(page, 300, 250);
    await page.keyboard.press(`${mod}+a`);
    const style = page.getByTestId('style-panel');
    const arrange = style.getByRole('group', { name: 'Arrange' });
    await expect(arrange).toBeVisible();
    await arrange.getByRole('button', { name: /Align top/ }).click();
    const [a, b] = await shapes(page);
    expect(a.y).toBe(b.y);
  });
});
