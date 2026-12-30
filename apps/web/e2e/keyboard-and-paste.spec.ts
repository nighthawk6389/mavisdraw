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
};
type Hooks = {
  getActiveElements: () => El[];
  getSelectedIds: () => string[];
  getViewport: () => { zoom: number; scrollX: number; scrollY: number };
};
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
const selected = (page: Page) => hooks(page, (h) => h.getSelectedIds());
const mod = process.platform === 'darwin' ? 'Meta' : 'Control';

async function canvasBox(page: Page) {
  return (await page.locator('canvas').nth(1).boundingBox())!;
}
async function drawBox(page: Page, x: number, y: number) {
  const b = await canvasBox(page);
  await page.keyboard.press('r');
  await page.mouse.move(b.x + x, b.y + y);
  await page.mouse.down();
  await page.mouse.move(b.x + x + 120, b.y + y + 60, { steps: 4 });
  await page.mouse.up();
}

test.describe('Keyboard, undo and paste', () => {
  test.beforeEach(async ({ page }) => {
    await mockAuthAndOpenEditor(page);
  });

  test('in the context menu, arrow keys move between items and Enter runs one; the shape stays put', async ({
    page,
  }) => {
    await drawBox(page, 200, 200);
    const [box] = await shapes(page);
    const b = await canvasBox(page);
    await page.mouse.click(b.x + 260, b.y + 230, { button: 'right' });
    const menu = page.getByRole('menu');
    await expect(menu).toBeVisible();
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('ArrowDown');
    expect((await shapes(page))[0].x).toBe(box.x);
    // Walk to "Duplicate" and run it
    const items = menu.getByRole('menuitem');
    const names = await items.allTextContents();
    const target = names.findIndex((n) => n.startsWith('Duplicate'));
    await items.nth(target).focus();
    await page.keyboard.press('Enter');
    await expect(menu).toHaveCount(0);
    await expect.poll(async () => (await shapes(page)).length).toBe(2);
  });

  test('the context menu keeps your place when the canvas behind it changes', async ({ page }) => {
    await drawBox(page, 200, 200);
    const b = await canvasBox(page);
    await page.mouse.click(b.x + 260, b.y + 230, { button: 'right' });
    const duplicate = page.getByRole('menuitem', { name: 'Duplicate' });
    await duplicate.focus();
    await page.keyboard.press('Shift+Alt+D');
    await expect(page.locator('html')).toHaveClass(/dark/);
    await expect(duplicate).toBeFocused();
  });

  test('undo of a delete brings the shape back selected', async ({ page }) => {
    await drawBox(page, 200, 200);
    const [box] = await shapes(page);
    await page.keyboard.press('Delete');
    await expect.poll(async () => (await shapes(page)).length).toBe(0);
    await page.keyboard.press(`${mod}+z`);
    await expect.poll(() => selected(page)).toEqual([box.id]);
  });

  test('paste lands where the pointer is now, after scrolling; again steps along', async ({
    page,
  }) => {
    await drawBox(page, 200, 200);
    await page.keyboard.press(`${mod}+c`);
    const b = await canvasBox(page);
    // Scroll far away, then paste under the pointer
    await page.mouse.move(b.x + 500, b.y + 300);
    await page.keyboard.down('Shift');
    for (let i = 0; i < 10; i++) await page.mouse.wheel(0, 300);
    await page.keyboard.up('Shift');
    await page.mouse.move(b.x + 500, b.y + 300);
    await page.keyboard.press(`${mod}+v`);
    const vp = await hooks(page, (h) => h.getViewport());
    const pasted = (await shapes(page)).at(-1)!;
    const centreOnScreen = (pasted.x + pasted.width / 2) * vp.zoom + vp.scrollX;
    expect(Math.abs(centreOnScreen - 500)).toBeLessThan(5);
    await page.keyboard.press(`${mod}+v`);
    const again = (await shapes(page)).at(-1)!;
    expect(again.x - pasted.x).toBeCloseTo(20 / vp.zoom, 0);
  });

  test('Escape leaves a group entered with Ctrl/Cmd+click, selecting the whole group', async ({
    page,
  }) => {
    await drawBox(page, 100, 100);
    await drawBox(page, 300, 100);
    await page.keyboard.press(`${mod}+a`);
    await page.keyboard.press(`${mod}+g`);
    await page.keyboard.press('Escape');
    const b = await canvasBox(page);
    await page.keyboard.down(mod);
    await page.mouse.click(b.x + 160, b.y + 130);
    await page.keyboard.up(mod);
    expect(await selected(page)).toHaveLength(1);
    await page.keyboard.press('Escape');
    expect(await selected(page)).toHaveLength(2);
    await page.keyboard.press('Escape');
    expect(await selected(page)).toHaveLength(0);
  });

  test('typing with a shape selected writes its label; a tool letter then a drag still draws', async ({
    page,
  }) => {
    const label = () =>
      hooks(page, (h) =>
        (h.getActiveElements() as unknown as Array<{ type: string; text?: string }>)
          .filter((e) => e.type === 'text')
          .map((e) => e.text),
      );
    const tool = () =>
      page.evaluate(
        async () => (await import('/src/stores/toolStore.ts')).useToolStore.getState().activeTool,
      );

    // A word, starting with a tool's letter: it's the label, and no tool changed
    await drawBox(page, 200, 200);
    await page.keyboard.type('hello');
    await page.keyboard.press('Escape');
    expect(await label()).toEqual(['hello']);
    expect(await tool()).toBe('select');

    // Typed onto it again: the words are replaced
    await page.keyboard.type('Payments');
    await page.keyboard.press('Escape');
    expect(await label()).toEqual(['Payments']);

    // A tool's letter, then drawing: the tool, as before
    await page.keyboard.press('e');
    expect(await tool()).toBe('ellipse');
    const b = await canvasBox(page);
    await page.mouse.move(b.x + 400, b.y + 200);
    await page.mouse.down();
    await page.mouse.move(b.x + 500, b.y + 260, { steps: 4 });
    await page.mouse.up();
    expect((await shapes(page)).map((e) => e.type).sort()).toEqual(['ellipse', 'rectangle']);
    expect(await label()).toEqual(['Payments']);
  });

  test('a slow typist’s word is still the label; a tool letter, a pause, another, a drag: that tool', async ({
    page,
  }) => {
    const label = () =>
      hooks(page, (h) =>
        (h.getActiveElements() as unknown as Array<{ type: string; text?: string }>)
          .filter((e) => e.type === 'text')
          .map((e) => e.text),
      );
    const tool = () =>
      page.evaluate(
        async () => (await import('/src/stores/toolStore.ts')).useToolStore.getState().activeTool,
      );

    // a … p … i, well apart: its first letters picked tools on the way, but it's a word
    await drawBox(page, 200, 200);
    await page.keyboard.type('api', { delay: 700 });
    await page.keyboard.press('Escape');
    expect(await label()).toEqual(['api']);
    expect(await tool()).toBe('select');

    // One letter, a space, and more: the space is in it (it doesn't start a pan)
    await page.keyboard.type('a cache', { delay: 60 });
    await page.keyboard.press('Escape');
    expect(await label()).toEqual(['a cache']);

    // R, then (thinking better of it) E, then drawing: an ellipse
    await page.keyboard.press('r');
    await page.waitForTimeout(700);
    await page.keyboard.press('e');
    expect(await tool()).toBe('ellipse');
    const b = await canvasBox(page);
    await page.mouse.move(b.x + 400, b.y + 200);
    await page.mouse.down();
    await page.mouse.move(b.x + 500, b.y + 260, { steps: 4 });
    await page.mouse.up();
    expect((await shapes(page)).map((e) => e.type).sort()).toEqual(['ellipse', 'rectangle']);
    expect(await label()).toEqual(['a cache']);
  });

  test('a flow from the keyboard: type a label, Ctrl+Arrow for the next shape, type its label', async ({
    page,
  }) => {
    await drawBox(page, 150, 200);
    await page.keyboard.type('Web');
    await page.keyboard.press('Escape');
    await page.keyboard.press(`${mod}+ArrowRight`);
    await page.keyboard.type('API');
    await page.keyboard.press('Escape');
    await page.keyboard.press(`${mod}+ArrowRight`);
    await page.keyboard.type('Orders DB');
    await page.keyboard.press('Escape');

    const els = (await hooks(page, (h) => h.getActiveElements())) as unknown as Array<{
      id: string;
      type: string;
      x: number;
      text?: string;
      containerId?: string;
      startBinding?: { elementId: string } | null;
      endBinding?: { elementId: string } | null;
    }>;
    const nameOf = (id?: string) =>
      els.find((e) => e.type === 'text' && e.containerId === id)?.text;
    const boxes = els.filter((e) => e.type === 'rectangle').sort((a, b) => a.x - b.x);
    expect(boxes.map((b) => nameOf(b.id))).toEqual(['Web', 'API', 'Orders DB']);
    const links = els
      .filter((e) => e.type === 'arrow')
      .map((a) => `${nameOf(a.startBinding?.elementId)} → ${nameOf(a.endBinding?.elementId)}`)
      .sort();
    expect(links).toEqual(['API → Orders DB', 'Web → API']);
  });
});
